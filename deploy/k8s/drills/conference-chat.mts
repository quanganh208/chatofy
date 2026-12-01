/**
 * Conference text-chat drill on staging: two throwaway accounts in one room,
 * a typed message translated for the other language.
 *
 *   npx tsx deploy/k8s/drills/conference-chat.mts \
 *     --api https://chatofy-next-api.quanganh208.dev
 *
 * 1. two verified throwaway accounts (owner speaks en, guest speaks vi);
 * 2. the owner creates a room with POST /conference;
 * 3. both open /ws/conference and send `conference.join`; each join must
 *    answer with a socketId, and the reply's ICE server list is reported
 *    (TURN entries mean the provider keys are live);
 * 4. the owner sends one `conference.chat`: the owner gets the echo in en,
 *    the guest gets the same message id in vi with text that differs from
 *    the original (translated), within --budget-ms;
 * 5. the owner ends the room with DELETE /conference/:id.
 * Exits 1 if any check fails. Tokens and message text are never printed.
 */
import {
  api,
  createThrowawayAccount,
  requireStagingApi,
  type DrillAccount,
} from './drill-account.mts';

const argv = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const at = argv.indexOf(name);
  return at >= 0 ? argv[at + 1] : undefined;
};

const MESSAGE = 'Good morning everyone, shall we review the quarterly budget together now?';

interface Envelope {
  event?: string;
  data?: Record<string, unknown>;
}

/** One /ws/conference client that keeps every frame it receives. */
class Peer {
  private readonly ws: WebSocket;
  private readonly frames: Envelope[] = [];
  private readonly waiters: (() => void)[] = [];
  closeCode: number | null = null;

  constructor(base: string, token: string) {
    const url = new URL(base);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.pathname = '/ws/conference';
    this.ws = new WebSocket(url, ['chatofy-v1', token]);
    this.ws.addEventListener('message', (ev) => {
      try {
        if (typeof ev.data === 'string') this.frames.push(JSON.parse(ev.data) as Envelope);
      } catch {
        // not JSON; ignored
      }
      this.waiters.splice(0).forEach((w) => w());
    });
    this.ws.addEventListener('close', (ev) => {
      this.closeCode = ev.code;
      this.waiters.splice(0).forEach((w) => w());
    });
  }

  opened(timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.ws.readyState === WebSocket.OPEN) return resolve();
      const timer = setTimeout(() => reject(new Error('/ws/conference did not open')), timeoutMs);
      this.ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      });
      this.ws.addEventListener('close', (ev) => {
        clearTimeout(timer);
        reject(new Error(`/ws/conference closed before opening (code ${ev.code})`));
      });
    });
  }

  send(event: string, data: unknown): void {
    this.ws.send(JSON.stringify({ event, data }));
  }

  /** Resolves with the first frame matching `match`, or null at the deadline. */
  async next(match: (f: Envelope) => boolean, timeoutMs: number): Promise<Envelope | null> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const hit = this.frames.find(match);
      if (hit) return hit;
      const left = deadline - Date.now();
      if (left <= 0 || this.closeCode !== null) return null;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, left);
        this.waiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }

  close(): void {
    this.ws.close();
  }
}

let failed = false;
function check(label: string, pass: boolean, detail: string): void {
  if (!pass) failed = true;
  console.log(`| ${label} | ${detail} | ${pass ? 'PASS' : 'FAIL'} |`);
}

async function join(
  peer: Peer,
  roomId: string,
  displayName: string,
  lang: string,
): Promise<Envelope | null> {
  await peer.opened(15_000);
  peer.send('conference.join', { roomId, displayName, sourceLanguage: lang });
  return peer.next((f) => f.event === 'conference.join', 20_000);
}

async function main(): Promise<void> {
  const base = requireStagingApi(flag('--api') ?? 'https://chatofy-next-api.quanganh208.dev');
  const budgetMs = Number(flag('--budget-ms') ?? '15000');
  if (!Number.isInteger(budgetMs) || budgetMs <= 0)
    throw new Error('--budget-ms must be a positive integer');

  // Sequential: both use the same Mailpit port-forward.
  const owner: DrillAccount = await createThrowawayAccount(base);
  const guest: DrillAccount = await createThrowawayAccount(base);
  console.error(`throwaway accounts ready: ${owner.email}, ${guest.email}`);

  const created = await api<{ id: string }>(
    base,
    'POST',
    '/conference',
    { title: 'Drill room' },
    owner.accessToken,
  );
  const roomId = created.data?.id;
  if (created.status !== 201 && created.status !== 200)
    throw new Error(`POST /conference answered ${created.status}`);
  if (!roomId) throw new Error('POST /conference returned no id');

  const a = new Peer(base, owner.accessToken);
  const b = new Peer(base, guest.accessToken);
  console.log('| check | detail | result |');
  console.log('|---|---|---|');
  check('POST /conference', true, String(created.status));
  try {
    const joinedA = await join(a, roomId, 'Drill owner', 'en');
    const joinedB = await join(b, roomId, 'Drill guest', 'vi');
    for (const [who, joined] of [
      ['owner (en)', joinedA],
      ['guest (vi)', joinedB],
    ] as const) {
      const data = joined?.data ?? {};
      const ice = Array.isArray(data.iceServers)
        ? (data.iceServers as { urls?: string | string[] }[])
        : [];
      const urls = ice.flatMap((s) => (Array.isArray(s.urls) ? s.urls : s.urls ? [s.urls] : []));
      const turn = urls.filter((u) => /^turns?:/.test(u)).length;
      check(
        `join ${who}`,
        typeof data.socketId === 'string',
        typeof data.socketId === 'string'
          ? `socketId ok, ${urls.length} ICE urls (${turn} TURN)`
          : `error ${String(data.error ?? 'no reply')}`,
      );
    }
    const sawGuest = await a.next(
      (f) => f.event === 'conference.peer.joined' && f.data?.sourceLanguage === 'vi',
      10_000,
    );
    check(
      'owner sees guest join',
      sawGuest !== null,
      sawGuest ? 'conference.peer.joined (vi)' : 'none in 10 s',
    );

    const t0 = Date.now();
    a.send('conference.chat', { text: MESSAGE });
    const isMsg = (f: Envelope) => f.event === 'conference.chat.message';
    const [echo, delivered] = await Promise.all([a.next(isMsg, budgetMs), b.next(isMsg, budgetMs)]);
    const ms = Date.now() - t0;
    check(
      'sender echo',
      echo?.data?.lang === 'en' && echo.data.text === MESSAGE,
      echo ? `lang ${String(echo.data?.lang)}, original text` : 'none',
    );
    const translated =
      delivered?.data?.lang === 'vi' &&
      typeof delivered.data.text === 'string' &&
      delivered.data.text.length > 0 &&
      delivered.data.text !== MESSAGE &&
      delivered.data.id === echo?.data?.id;
    check(
      'guest receives translation',
      translated,
      delivered
        ? `lang ${String(delivered.data?.lang)}, same id ${delivered.data?.id === echo?.data?.id}, ` +
            `differs from original ${delivered.data?.text !== MESSAGE}, ${delivered.data && typeof delivered.data.text === 'string' ? delivered.data.text.length : 0} chars, ${ms} ms`
        : `none in ${budgetMs} ms`,
    );
  } finally {
    a.close();
    b.close();
    const ended = await api(base, 'DELETE', `/conference/${roomId}`, undefined, owner.accessToken);
    check(
      'DELETE /conference/:id (end room)',
      ended.status >= 200 && ended.status < 300,
      String(ended.status),
    );
  }
  if (failed) process.exit(1);
}

main().catch((err: unknown) => {
  console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
