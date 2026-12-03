import { Inject, Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import {
  ConferenceMediaPublishSchema,
  ConferenceMediaRenegotiateSchema,
  ConferenceMediaSubscribeSchema,
} from '@chatofy/types';
import type { z } from 'zod';
import {
  AUTH_ADAPTER,
  type AuthAdapter,
} from '../../../libs/auth-guard/auth-adapter.interface';
import {
  SessionTerminator,
  type TerminableTransport,
} from '../../../libs/session-revocation/session-terminator';
import {
  createVerifyClient,
  handleProtocols,
  tokenFromUpgradeRequest,
  verifiedIssuedAt,
  verifiedUserId,
  closeCodeForFailedRecheck,
} from '../../../libs/auth-guard/ws-auth';
import { ConferenceParticipantState } from './conference-participant-state.service';
import {
  ConferencePeerLifecycle,
  type Seat,
} from './conference-peer-lifecycle.service';
import { ConferenceSfuSignaling } from './conference-sfu-signaling.service';
import { ConferenceSocketRegistry } from './conference-socket-registry.service';
import {
  parsePayload,
  sendEvent,
  type ConferenceSocket,
} from './conference-socket';
import { ConferenceChat } from './services/conference-chat.service';
import { ConferenceTranslationRelay } from './services/conference-translation-relay.service';

/** How often a ping goes out; a socket that missed the previous one is dropped. */
const PING_INTERVAL_MS = 30_000;

/**
 * Largest frame the conference socket accepts. The biggest legitimate message
 * is a translated-speech frame (at most 320 000 base64 characters); `ws`
 * would otherwise buffer up to 100 MiB per message before any handler runs.
 */
const MAX_PAYLOAD_BYTES = 512 * 1024;

/** The parts of the `ws` server the gateway touches at init. */
interface ConferenceServer {
  options: { verifyClient?: unknown; handleProtocols?: unknown };
  clients: Set<ConferenceSocket & { ping(): void }>;
  on(event: 'close', listener: () => void): void;
}

/** A conference socket as `ws` hands it over, with its event emitter. */
type ConnectingSocket = ConferenceSocket & {
  on(event: 'pong', listener: () => void): void;
};

/**
 * WebSocket transport for `/ws/conference`.
 *
 * Transport only: authenticates the upgrade, keeps sockets alive, and hands
 * each event body — untyped, as it arrived — to the service that owns it.
 * Those services `safeParse` every body against `@chatofy/types` and reply on
 * the same event name, with `{ error: <code> }` on failure.
 */
@WebSocketGateway({ path: '/ws/conference', maxPayload: MAX_PAYLOAD_BYTES })
export class ConferenceGateway
  implements
    OnGatewayInit,
    OnGatewayConnection,
    OnGatewayDisconnect,
    TerminableTransport
{
  private readonly logger = new Logger(ConferenceGateway.name);

  constructor(
    private readonly sockets: ConferenceSocketRegistry,
    private readonly lifecycle: ConferencePeerLifecycle,
    private readonly sfu: ConferenceSfuSignaling,
    private readonly participantState: ConferenceParticipantState,
    private readonly translation: ConferenceTranslationRelay,
    private readonly chat: ConferenceChat,
    @Inject(AUTH_ADAPTER) private readonly auth: AuthAdapter,
    terminator: SessionTerminator,
  ) {
    // A revoked session must not keep its camera, microphone and the room's
    // media open: register so a password reset or refresh-reuse detection
    // closes this user's conference sockets too.
    terminator.register(this);
  }

  /**
   * Install upgrade-time auth (same pattern as TranslateGateway.afterInit).
   * Decorator options are evaluated at class definition time — before DI exists —
   * so verifyClient must be set here, after the adapter is injected.
   */
  afterInit(server: ConferenceServer): void {
    server.options.verifyClient = createVerifyClient(
      (token) => this.auth.verifyToken(token),
      this.logger,
    );
    server.options.handleProtocols = handleProtocols;

    // Heartbeat. A peer that missed a pong is dropped with `terminate()`: a
    // dead TCP peer never completes a closing handshake, so `close()` would
    // keep its ghost in the room for ws's whole close timeout.
    const pingInterval = setInterval(() => {
      server.clients.forEach((ws) => {
        if (ws._isAlive === false) {
          ws.terminate();
          return;
        }
        ws._isAlive = false;
        ws.ping();
      });
    }, PING_INTERVAL_MS);
    pingInterval.unref();
    server.on('close', () => clearInterval(pingInterval));
  }

  handleConnection(ws: ConnectingSocket, req: unknown): void {
    const userId = verifiedUserId(req);
    if (userId === undefined) {
      ws.close(1008, 'unauthorized');
      return;
    }
    ws._userId = userId;
    ws._issuedAt = verifiedIssuedAt(req);
    ws._socketId = crypto.randomUUID();
    ws._isAlive = true;
    ws.on('pong', () => {
      ws._isAlive = true;
    });
    this.sockets.add(ws);
    this.closeIfRevokedSinceUpgrade(ws, req);
  }

  handleDisconnect(ws: ConferenceSocket): void {
    this.sockets.remove(ws);
    this.lifecycle.leave(ws);
  }

  closeSessionsFor(userId: string, revokedAt: Date): number {
    return this.lifecycle.closeSessionsFor(userId, revokedAt);
  }

  @SubscribeMessage('conference.join')
  handleJoin(
    @ConnectedSocket() ws: ConferenceSocket,
    @MessageBody() body: unknown,
  ): Promise<void> {
    return this.lifecycle.join(ws, body);
  }

  @SubscribeMessage('conference.leave')
  handleLeave(@ConnectedSocket() ws: ConferenceSocket): void {
    this.lifecycle.leave(ws);
    sendEvent(ws, 'conference.leave', { left: true });
  }

  @SubscribeMessage('conference.media.publish')
  handleMediaPublish(
    @ConnectedSocket() ws: ConferenceSocket,
    @MessageBody() body: unknown,
  ): Promise<void> {
    return this.media(
      ws,
      'conference.media.publish',
      ConferenceMediaPublishSchema,
      body,
      (input, seat) => this.sfu.publish(seat, input),
    );
  }

  @SubscribeMessage('conference.media.subscribe')
  handleMediaSubscribe(
    @ConnectedSocket() ws: ConferenceSocket,
    @MessageBody() body: unknown,
  ): Promise<void> {
    return this.media(
      ws,
      'conference.media.subscribe',
      ConferenceMediaSubscribeSchema,
      body,
      (_input, seat) => this.sfu.subscribe(seat),
    );
  }

  @SubscribeMessage('conference.media.renegotiate')
  handleMediaRenegotiate(
    @ConnectedSocket() ws: ConferenceSocket,
    @MessageBody() body: unknown,
  ): Promise<void> {
    return this.media(
      ws,
      'conference.media.renegotiate',
      ConferenceMediaRenegotiateSchema,
      body,
      (input, seat) => this.sfu.renegotiate(seat, input),
    );
  }

  @SubscribeMessage('conference.participant.mute')
  handleParticipantMute(
    @ConnectedSocket() ws: ConferenceSocket,
    @MessageBody() body: unknown,
  ): void {
    this.participantState.setMuted(ws, body);
  }

  @SubscribeMessage('conference.participant.video')
  handleParticipantVideo(
    @ConnectedSocket() ws: ConferenceSocket,
    @MessageBody() body: unknown,
  ): void {
    this.participantState.setVideoEnabled(ws, body);
  }

  @SubscribeMessage('conference.translation.broadcast')
  handleTranslationBroadcast(
    @ConnectedSocket() ws: ConferenceSocket,
    @MessageBody() body: unknown,
  ): void {
    this.translation.relay(ws, body);
  }

  @SubscribeMessage('conference.chat')
  handleChat(
    @ConnectedSocket() ws: ConferenceSocket,
    @MessageBody() body: unknown,
  ): Promise<void> {
    return this.chat.send(ws, body);
  }

  /**
   * The media envelope: parse against the shared contract, require a seated
   * peer, hand both to the SFU signaling, and reply on the same event name.
   * Anything unexpected becomes `internal_error`; its message never leaves.
   */
  private async media<T>(
    ws: ConferenceSocket,
    event: string,
    schema: z.ZodType<T>,
    body: unknown,
    handler: (input: T, seat: Seat) => Promise<unknown>,
  ): Promise<void> {
    const input = parsePayload(schema, body);
    if (input === null) {
      sendEvent(ws, event, { error: 'invalid_payload' });
      return;
    }
    const seat = this.lifecycle.resolvePeer(ws);
    if ('error' in seat) {
      sendEvent(ws, event, seat);
      return;
    }
    try {
      sendEvent(ws, event, await handler(input, seat));
    } catch (err) {
      this.logger.error(`${event} failed for ${seat.socketId}`, err);
      sendEvent(ws, event, { error: 'internal_error' });
    }
  }

  /**
   * Re-check the token once the socket is registered, and close it if a reset
   * landed between the upgrade check and the registration — the same window
   * TranslateGateway closes, for the same reason: a reset that ran in it found
   * nothing to close.
   */
  private closeIfRevokedSinceUpgrade(ws: ConferenceSocket, req: unknown) {
    const token = tokenFromUpgradeRequest(req);
    if (token === null) return;
    this.auth.verifyToken(token).catch((err: unknown) => {
      // 1008 for a revoked token; 1013 when the check itself could not run,
      // which the client's leg restarts after instead of giving up.
      const code = closeCodeForFailedRecheck(err);
      this.logger.warn(
        code === 1008
          ? 'closing a conference socket revoked during its upgrade'
          : 'closing a conference socket whose re-check could not run',
      );
      try {
        ws.close(
          code,
          code === 1008 ? 'Credentials changed' : 'Try again later',
        );
      } catch {
        // Already gone.
      }
    });
  }
}
