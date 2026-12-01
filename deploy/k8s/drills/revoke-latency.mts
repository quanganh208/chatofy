/**
 * Revoke drill on staging: how fast a revoked user's live sockets close.
 *
 *   npx tsx deploy/k8s/drills/revoke-latency.mts \
 *     --api https://chatofy-next-api.quanganh208.dev \
 *     [--sockets translate,conference] [--budget-ms 5000]
 *
 * With a throwaway account, twice:
 *   1. password change: open the sockets, POST /auth/change-password, and
 *      time each close from the moment the request was sent;
 *   2. refresh-token reuse: rotate the new session's refresh token twice, open
 *      the sockets on the newest access token, wait out the rotation grace
 *      window, then present the first, spent token again (must answer 401 and
 *      revoke the family) and time the closes.
 * Each socket must close with 1008 within --budget-ms. Then reads identity's
 * `revoke published` line and each consumer's `socket(s) closed` line from
 * `kubectl logs`. Exits 1 if any check fails. Tokens are never printed.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

import {
  api,
  createThrowawayAccount,
  requireStagingApi,
  type SessionData,
} from './drill-account.mts';

type SocketName = 'translate' | 'conference';
const GATEWAY_SERVICE: Record<SocketName, string> = {
  translate: 'realtime-translate',
  conference: 'conference',
};
/** ROTATION_GRACE_SECONDS on the identity side, plus a margin. */
const PAST_GRACE_MS = 12_000;

const argv = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const at = argv.indexOf(name);
  return at >= 0 ? argv[at + 1] : undefined;
};

interface Watched {
  name: SocketName;
  closed: Promise<{ code: number; at: number }>;
}

function wsUrl(base: string, name: SocketName): URL {
  const url = new URL(base);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = `/ws/${name}`;
  return url;
}

/** Opens a socket and resolves once it is open; its close is watched. */
async function openWatched(base: string, name: SocketName, token: string): Promise<Watched> {
  const ws = new WebSocket(wsUrl(base, name), ['chatofy-v1', token]);
  const closed = new Promise<{ code: number; at: number }>((resolve) =>
    ws.addEventListener('close', (ev) => resolve({ code: ev.code, at: Date.now() })),
  );
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`/ws/${name} did not open in 15 s`)), 15_000);
    ws.addEventListener('open', () => {
      clearTimeout(timer);
      resolve();
    });
    void closed.then(({ code }) => {
      clearTimeout(timer);
      reject(new Error(`/ws/${name} closed before opening (code ${code})`));
    });
  });
  return { name, closed };
}

interface Row {
  round: string;
  socket: SocketName;
  closeCode: number | null;
  ms: number | null;
  pass: boolean;
}

async function timeCloses(
  round: string,
  sockets: Watched[],
  t0: number,
  budgetMs: number,
): Promise<Row[]> {
  const waitMs = budgetMs + 10_000;
  return Promise.all(
    sockets.map(async ({ name, closed }) => {
      const outcome = await Promise.race([
        closed,
        new Promise<null>((r) => setTimeout(() => r(null), waitMs)),
      ]);
      if (!outcome) return { round, socket: name, closeCode: null, ms: null, pass: false };
      const ms = outcome.at - t0;
      return { round, socket: name, closeCode: outcome.code, ms, pass: outcome.code === 1008 && ms <= budgetMs };
    }),
  );
}

function logLines(service: string, pattern: string): string {
  const res = spawnSync(
    'kubectl',
    ['-n', 'chatofy', 'logs', `deploy/${service}`, '--since=10m'],
    { encoding: 'utf8', timeout: 30_000 },
  );
  if (res.status !== 0) return `(kubectl logs failed: ${(res.stderr || '').trim().split('\n')[0]})`;
  const hits = res.stdout.split('\n').filter((l) => l.includes(pattern));
  return hits.length ? hits.map((l) => l.replace(/\x1b\[[0-9;]*m/g, '').trim()).join('\n    ') : '(none)';
}

async function main(): Promise<void> {
  const base = requireStagingApi(flag('--api') ?? 'https://chatofy-next-api.quanganh208.dev');
  const budgetMs = Number(flag('--budget-ms') ?? '5000');
  if (!Number.isInteger(budgetMs) || budgetMs <= 0) throw new Error('--budget-ms must be a positive integer');
  const names = (flag('--sockets') ?? 'translate,conference').split(',') as SocketName[];
  for (const n of names) {
    if (!(n in GATEWAY_SERVICE)) throw new Error(`unknown socket ${n}; use translate and/or conference`);
  }

  const account = await createThrowawayAccount(base);
  console.error(`throwaway account ready: ${account.email}`);
  const rows: Row[] = [];

  // Round 1: password change.
  let sockets = await Promise.all(names.map((n) => openWatched(base, n, account.accessToken)));
  const newPassword = `Dr1ll-${randomBytes(12).toString('base64url')}`;
  let t0 = Date.now();
  const changed = await api<SessionData>(
    base,
    'POST',
    '/auth/change-password',
    { currentPassword: account.password, newPassword },
    account.accessToken,
  );
  if (changed.status !== 200 || !changed.data?.token.refreshToken) {
    throw new Error(`change-password answered ${changed.status}`);
  }
  rows.push(...(await timeCloses('password change', sockets, t0, budgetMs)));

  // Round 2: refresh-token reuse. Reuse is a token presented after a LATER
  // generation was already used, so rotate twice (R1 -> R2 -> R3), then
  // present R1 once the grace window is over.
  const spent = changed.data.token.refreshToken;
  let current = spent;
  let access = '';
  for (let i = 0; i < 2; i++) {
    const rotated = await api<{ accessToken: string; refreshToken?: string }>(
      base,
      'POST',
      '/auth/refresh',
      { refreshToken: current },
    );
    if (rotated.status !== 200 || !rotated.data?.refreshToken) {
      throw new Error(`refresh answered ${rotated.status}`);
    }
    current = rotated.data.refreshToken;
    access = rotated.data.accessToken;
  }
  sockets = await Promise.all(names.map((n) => openWatched(base, n, access)));
  await new Promise((r) => setTimeout(r, PAST_GRACE_MS));
  t0 = Date.now();
  const reuse = await api(base, 'POST', '/auth/refresh', { refreshToken: spent });
  const reuseRows = await timeCloses('refresh reuse', sockets, t0, budgetMs);
  rows.push(...reuseRows);

  console.log('| round | socket | close code | ms after request | result |');
  console.log('|---|---|---|---|---|');
  for (const r of rows) {
    console.log(`| ${r.round} | /ws/${r.socket} | ${r.closeCode ?? 'none'} | ${r.ms ?? '-'} | ${r.pass ? 'PASS' : 'FAIL'} |`);
  }
  const reuseRefused = reuse.status === 401;
  console.log(`spent refresh token presented again: ${reuse.status} (${reuseRefused ? 'PASS' : 'FAIL, want 401'})`);

  console.log(`identity: \n    ${logLines('identity', `revoke published for ${account.userId}`)}`);
  for (const n of names) {
    console.log(`${GATEWAY_SERVICE[n]}: \n    ${logLines(GATEWAY_SERVICE[n], `revoke for ${account.userId}`)}`);
  }

  if (!reuseRefused || rows.some((r) => !r.pass)) process.exit(1);
}

main().catch((err: unknown) => {
  console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
