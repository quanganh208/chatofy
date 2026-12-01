/**
 * Creates a verified throwaway account on STAGING for the acceptance drills.
 *
 *   npx tsx deploy/k8s/drills/drill-account.mts --api <staging-api> --out <file>
 *
 * register -> the verification mail lands in the in-cluster Mailpit (reached
 * through a `kubectl port-forward deploy/mailpit`) -> verify-email -> login.
 * Writes { email, password, userId, accessToken, refreshToken } to <file>
 * with mode 0600 and prints only the email. Nothing here is mocked.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

export interface DrillAccount {
  email: string;
  password: string;
  userId: string;
  accessToken: string;
  refreshToken: string;
}

const STAGING_API = 'https://chatofy-next-api.quanganh208.dev';
const MAILPIT_PORT = 18025;

/** Only the staging API origin; production hosts are refused by name. */
export function requireStagingApi(api: string): string {
  const origin = api.replace(/\/+$/, '');
  if (/^https?:\/\/chatofy(-api)?\./.test(origin)) {
    throw new Error(`refusing production host ${origin}; drills run against staging only`);
  }
  if (origin !== STAGING_API) {
    throw new Error(`refusing ${origin}; only ${STAGING_API} is allowed`);
  }
  return origin;
}

interface Envelope<T> {
  success?: boolean;
  data?: T;
  error?: { message?: string };
}

/** POST/GET JSON to the API; returns status and the unwrapped `data`. */
export async function api<T>(
  base: string,
  method: string,
  path: string,
  body?: unknown,
  token?: string,
): Promise<{ status: number; data: T | undefined }> {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let parsed: Envelope<T> | undefined;
  try {
    parsed = text ? (JSON.parse(text) as Envelope<T>) : undefined;
  } catch {
    parsed = undefined;
  }
  return { status: res.status, data: parsed?.data };
}

export interface SessionData {
  user: { id: string };
  token: { accessToken: string; refreshToken?: string };
}

async function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer()
      .once('error', () => resolve(false))
      .once('listening', () => probe.close(() => resolve(true)))
      .listen(port, '127.0.0.1');
  });
}

/** Port-forwards Mailpit's HTTP API on a fixed local port; caller kills it. */
async function forwardMailpit(): Promise<ChildProcess> {
  if (!(await portFree(MAILPIT_PORT))) {
    throw new Error(
      `127.0.0.1:${MAILPIT_PORT} is in use; stop the stale port-forward (lsof -i :${MAILPIT_PORT}) and retry`,
    );
  }
  const child = spawn(
    'kubectl',
    ['-n', 'chatofy', 'port-forward', 'deploy/mailpit', `${MAILPIT_PORT}:8025`],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('kubectl port-forward to mailpit exited');
    try {
      const res = await fetch(`http://127.0.0.1:${MAILPIT_PORT}/api/v1/info`, {
        signal: AbortSignal.timeout(2_000),
      });
      if (res.ok) return child;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  child.kill('SIGTERM');
  throw new Error('mailpit port-forward did not come up in 20 s');
}

/** Polls Mailpit for the mail to `email` and returns the verify token. */
async function verifyTokenFromMail(email: string): Promise<string> {
  const base = `http://127.0.0.1:${MAILPIT_PORT}/api/v1`;
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const search = await fetch(
      `${base}/search?query=${encodeURIComponent(`to:"${email}"`)}`,
      { signal: AbortSignal.timeout(5_000) },
    );
    if (search.ok) {
      const found = (await search.json()) as { messages?: { ID: string }[] };
      const id = found.messages?.[0]?.ID;
      if (id) {
        const msg = (await (
          await fetch(`${base}/message/${id}`, { signal: AbortSignal.timeout(5_000) })
        ).json()) as { Text?: string; HTML?: string };
        const body = `${msg.Text ?? ''}\n${msg.HTML ?? ''}`;
        const link = body.match(/https?:\/\/[^\s"'<>]*\/verify-email\?token=([A-Za-z0-9._~%-]+)/);
        if (!link?.[1]) throw new Error('verification mail has no verify-email link');
        return decodeURIComponent(link[1]);
      }
    }
    await new Promise((r) => setTimeout(r, 1_000));
  }
  throw new Error(`no verification mail for ${email} in Mailpit after 60 s`);
}

export async function createThrowawayAccount(apiBase: string): Promise<DrillAccount> {
  const base = requireStagingApi(apiBase);
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  const email = `drill-${stamp}-${randomBytes(3).toString('hex')}@example.com`;
  const password = `Dr1ll-${randomBytes(12).toString('base64url')}`;

  const forward = await forwardMailpit();
  try {
    const reg = await api(base, 'POST', '/auth/register', {
      email,
      password,
      name: 'Drill account',
      locale: 'en',
    });
    if (reg.status !== 202) throw new Error(`register answered ${reg.status}`);
    const token = await verifyTokenFromMail(email);
    const verified = await api(base, 'POST', '/auth/verify-email', { token });
    if (verified.status !== 200) throw new Error(`verify-email answered ${verified.status}`);
  } finally {
    forward.kill('SIGTERM');
  }
  return login(base, email, password);
}

export async function login(base: string, email: string, password: string): Promise<DrillAccount> {
  const res = await api<SessionData>(base, 'POST', '/auth/login', { email, password });
  const session = res.data;
  if (res.status !== 200 || !session?.token.refreshToken) {
    throw new Error(`login answered ${res.status}`);
  }
  return {
    email,
    password,
    userId: session.user.id,
    accessToken: session.token.accessToken,
    refreshToken: session.token.refreshToken,
  };
}

export function writeAccount(file: string, account: DrillAccount): void {
  writeFileSync(file, JSON.stringify(account), { mode: 0o600 });
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const flag = (name: string): string | undefined => {
    const at = argv.indexOf(name);
    return at >= 0 ? argv[at + 1] : undefined;
  };
  const out = flag('--out');
  if (!out) throw new Error('usage: drill-account.mts --api <staging-api> --out <file>');
  const account = await createThrowawayAccount(flag('--api') ?? STAGING_API);
  writeAccount(out, account);
  console.error(`throwaway account ready: ${account.email}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err: unknown) => {
    console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
