#!/usr/bin/env node
// Runs a build command and re-runs it ONLY when it failed on a transient
// network error, so a host DNS blip does not fail a deploy that a plain rerun
// would have finished.
//
// Usage: node scripts/retry-transient-build.mjs -- <command> [args...]
//
// Why a retry is the right tool, and why it is this narrow: the deploy host's
// resolver occasionally answers "server misbehaving" or times out for a few
// seconds, and resolving the Dockerfile `# syntax=` frontend image is the first
// registry lookup a build makes. Those failures say nothing about the code. Any
// OTHER failure — a type error, a broken lockfile, a missing file — fails the
// same way every time, so retrying it only delays the red check; it fails on
// the first attempt.
//
// The command's stdout and stderr stream through unchanged; only a bounded tail
// of the combined output is kept for classification, because a transient error
// is printed where the build stopped, at the end.
//
// BUILD_RETRY_DELAYS_MS (comma-separated) overrides the backoff, one delay per
// retry; the number of attempts is one more than the number of delays.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const DEFAULT_DELAYS_MS = [15_000, 45_000];

// Tail kept for classification; enough for BuildKit's final error block.
const TAIL_BYTES = 64 * 1024;

const TRANSIENT_PATTERNS = [
  // Go's resolver error, as BuildKit prints it:
  // "lookup registry-1.docker.io on 127.0.0.53:53: server misbehaving".
  /\blookup \S+ on \S+: /,
  /\bno such host\b/,
  /temporary failure in name resolution/i,
  /\bdial tcp\b/,
  /i\/o timeout/,
  /TLS handshake timeout/,
  /connection reset/,
  /failed to do request/,
];

/** True when the output of a failed build names a transient network error. */
export function isTransientFailure(output) {
  return TRANSIENT_PATTERNS.some((pattern) => pattern.test(output));
}

/** Parses BUILD_RETRY_DELAYS_MS; throws on anything but non-negative integers. */
export function parseDelays(raw) {
  if (raw === undefined || raw.trim() === '') return DEFAULT_DELAYS_MS;
  return raw.split(',').map((part) => {
    const value = part.trim();
    if (!/^\d+$/.test(value)) {
      throw new Error(`BUILD_RETRY_DELAYS_MS: '${value}' is not a non-negative integer`);
    }
    return Number(value);
  });
}

function runOnce(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['inherit', 'pipe', 'pipe'] });
    let tail = '';
    const keep = (chunk) => {
      tail = (tail + chunk.toString('utf8')).slice(-TAIL_BYTES);
    };
    child.stdout.on('data', (chunk) => {
      process.stdout.write(chunk);
      keep(chunk);
    });
    child.stderr.on('data', (chunk) => {
      process.stderr.write(chunk);
      keep(chunk);
    });
    child.on('error', reject);
    child.on('close', (code, signal) => resolve({ code: code ?? 1, signal, tail }));
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs the command with retries; resolves to the exit code to exit with. */
export async function runWithRetry(command, args, delays) {
  const attempts = delays.length + 1;
  for (let attempt = 1; ; attempt++) {
    const { code, signal, tail } = await runOnce(command, args);
    if (code === 0 && !signal) return 0;
    // A signal means someone stopped the build (a cancelled job); never retry it.
    if (signal || !isTransientFailure(tail)) return code;
    if (attempt >= attempts) {
      console.error(
        `::error::build failed on a transient network error ${attempts} times; giving up`,
      );
      return code;
    }
    const delay = delays[attempt - 1];
    console.error(
      `::warning::build attempt ${attempt}/${attempts} failed on a transient network error; retrying in ${delay / 1000}s`,
    );
    await sleep(delay);
  }
}

async function main(argv) {
  const separator = argv.indexOf('--');
  const commandLine = separator === -1 ? argv : argv.slice(separator + 1);
  if (commandLine.length === 0) {
    console.error('usage: retry-transient-build.mjs -- <command> [args...]');
    return 2;
  }
  const delays = parseDelays(process.env.BUILD_RETRY_DELAYS_MS);
  const [command, ...args] = commandLine;
  return runWithRetry(command, args, delays);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) => {
      console.error(`::error::${error.message}`);
      process.exit(1);
    },
  );
}
