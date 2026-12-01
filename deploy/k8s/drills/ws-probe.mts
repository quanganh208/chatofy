/**
 * A real /ws/translate client for the drills, on Node's built-in WebSocket.
 *
 *   npx tsx deploy/k8s/drills/ws-probe.mts start --account <file>
 *     Opens the socket, sends one `client.session.start`, and prints the first
 *     answer as JSON: { opened, event, code, closeCode }.
 *
 *   npx tsx deploy/k8s/drills/ws-probe.mts hold --account <file> \
 *       --mark-file <path> [--max-seconds 600]
 *     Opens a turn, prints READY once the server confirms it, then streams
 *     silence (pcm16, 16 kHz, 100 ms frames) in 20 s turns, one after another,
 *     until the server stops it for credits, closes the socket, or
 *     --max-seconds passes. Time is measured from the
 *     moment <mark-file> appears (the caller creates it when it takes billing
 *     down), and printed as { stoppedBy, code, closeCode, secondsAfterMark,
 *     audioSecondsAfterMark, turns }.
 *
 * The token is read from the 0600 account file and offered as the
 * subprotocol, never put in a URL or printed.
 */
import { existsSync, readFileSync } from 'node:fs';

import { requireStagingApi, type DrillAccount } from './drill-account.mts';

const argv = process.argv.slice(2);
const mode = argv[0];
const flag = (name: string): string | undefined => {
  const at = argv.indexOf(name);
  return at >= 0 ? argv[at + 1] : undefined;
};

interface ServerMessage {
  type?: string;
  code?: string;
  sessionId?: string;
}

const SAMPLE_RATE = 16_000;
const FRAME_MS = 100;
const SILENCE = Buffer.alloc((SAMPLE_RATE * FRAME_MS * 2) / 1000).toString('base64');

function openSocket(api: string, token: string): WebSocket {
  const url = new URL(api);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = '/ws/translate';
  return new WebSocket(url, ['chatofy-v1', token]);
}

/** The server's WsAdapter routes on `{ event, data }`, as the real clients send. */
function frame(event: { type: string; [field: string]: unknown }): string {
  return JSON.stringify({ event: event.type, data: event });
}

function parse(data: unknown): ServerMessage {
  try {
    return typeof data === 'string' ? (JSON.parse(data) as ServerMessage) : {};
  } catch {
    return {};
  }
}

const START = {
  type: 'client.session.start',
  languagePair: { source: 'en', target: 'vi' },
  voiceOutput: false,
};

async function start(api: string, token: string): Promise<void> {
  const ws = openSocket(api, token);
  let opened = false;
  const result = await new Promise<Record<string, unknown>>((resolve) => {
    const timer = setTimeout(() => resolve({ opened, event: 'timeout' }), 20_000);
    ws.addEventListener('open', () => {
      opened = true;
      ws.send(frame(START));
    });
    ws.addEventListener('message', (ev) => {
      const msg = parse(ev.data);
      if (msg.type === 'server.error' || msg.type === 'server.session.ready') {
        clearTimeout(timer);
        resolve({ opened, event: msg.type, code: msg.code ?? null });
      }
    });
    ws.addEventListener('close', (ev) => {
      clearTimeout(timer);
      resolve({ opened, event: 'close', closeCode: ev.code });
    });
  });
  ws.close();
  console.log(JSON.stringify(result));
}

/** Credit stops; anything else ends one turn and the probe opens the next. */
const CREDIT_CODES = new Set(['credits_unavailable', 'credits_exhausted']);
/** Each turn carries this much audio, well under the server's 60 s turn cap. */
const FRAMES_PER_TURN = 200;

async function hold(api: string, token: string, markFile: string, maxSeconds: number): Promise<void> {
  const ws = openSocket(api, token);
  let sessionId: string | undefined;
  let sequence = 0;
  let framesThisTurn = 0;
  let turns = 0;
  let markedAt: number | undefined;
  let framesAfterMark = 0;
  const sinceMark = (): number | null =>
    markedAt === undefined ? null : Math.round((Date.now() - markedAt) / 100) / 10;
  // Audio, not wall time, is what a lease is sized in.
  const audioAfterMark = (): number => Math.round((framesAfterMark * FRAME_MS) / 100) / 10;

  // Like a real conversation: turn after turn on one socket, each one ended by
  // the client, so a credit stop can land on whichever turn is live.
  const nextTurn = (): void => {
    sessionId = undefined;
    framesThisTurn = 0;
    ws.send(frame(START));
  };
  const pump = setInterval(() => {
    if (markedAt === undefined && existsSync(markFile)) markedAt = Date.now();
    if (!sessionId || ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      frame({
        type: 'client.audio.frame',
        frame: {
          sessionId,
          encoding: 'pcm16',
          sampleRate: SAMPLE_RATE,
          sequence: sequence++,
          timestamp: Date.now(),
          payload: SILENCE,
        },
      }),
    );
    if (markedAt !== undefined) framesAfterMark += 1;
    if (++framesThisTurn >= FRAMES_PER_TURN) {
      ws.send(frame({ type: 'client.session.end', sessionId }));
      nextTurn();
    }
  }, FRAME_MS);

  const result = await new Promise<Record<string, unknown>>((resolve) => {
    const deadline = setTimeout(
      () => resolve({ stoppedBy: 'timeout', turns, secondsAfterMark: sinceMark(), audioSecondsAfterMark: audioAfterMark() }),
      maxSeconds * 1000,
    );
    const done = (r: Record<string, unknown>): void => {
      clearTimeout(deadline);
      resolve({ ...r, turns, audioSecondsAfterMark: markedAt === undefined ? null : audioAfterMark() });
    };
    ws.addEventListener('open', nextTurn);
    ws.addEventListener('message', (ev) => {
      const msg = parse(ev.data);
      if (msg.type === 'server.session.ready' && !sessionId) {
        sessionId = msg.sessionId;
        turns += 1;
        if (turns === 1) console.log('READY');
      } else if (msg.type === 'server.error' && msg.code && CREDIT_CODES.has(msg.code)) {
        done({ stoppedBy: 'server.error', code: msg.code, secondsAfterMark: sinceMark() });
      } else if (msg.type === 'server.error' && turns === 0) {
        done({ stoppedBy: 'refused-at-start', code: msg.code ?? null });
      } else if (msg.type === 'server.error' && msg.code === 'turn_too_long') {
        nextTurn();
      }
    });
    ws.addEventListener('close', (ev) =>
      done({ stoppedBy: 'close', closeCode: ev.code, secondsAfterMark: sinceMark() }),
    );
  });
  clearInterval(pump);
  ws.close();
  console.log(JSON.stringify(result));
}

async function main(): Promise<void> {
  const accountFile = flag('--account');
  if (!accountFile || (mode !== 'start' && mode !== 'hold')) {
    throw new Error('usage: ws-probe.mts start|hold --account <file> [--mark-file <path>] [--max-seconds N]');
  }
  const api = requireStagingApi(flag('--api') ?? 'https://chatofy-next-api.quanganh208.dev');
  const account = JSON.parse(readFileSync(accountFile, 'utf8')) as DrillAccount;
  if (mode === 'start') return start(api, account.accessToken);
  const markFile = flag('--mark-file');
  if (!markFile) throw new Error('hold needs --mark-file');
  const maxSeconds = Number(flag('--max-seconds') ?? '600');
  if (!Number.isInteger(maxSeconds) || maxSeconds <= 0) throw new Error('--max-seconds must be a positive integer');
  return hold(api, account.accessToken, markFile, maxSeconds);
}

main().catch((err: unknown) => {
  console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
