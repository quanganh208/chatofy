import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { DEFAULT_DELAYS_MS, isTransientFailure, parseDelays } from './retry-transient-build.mjs';

const SCRIPT = fileURLToPath(new URL('./retry-transient-build.mjs', import.meta.url));

const DNS_ERROR =
  'ERROR: failed to solve: docker/dockerfile:1.7: failed to resolve source metadata for ' +
  'docker.io/docker/dockerfile:1.7: failed to do request: Head "https://registry-1.docker.io/v2/' +
  'docker/dockerfile/manifests/1.7": dial tcp: lookup registry-1.docker.io on 127.0.0.53:53: ' +
  'server misbehaving';
const CODE_ERROR =
  'ERROR: failed to solve: process "/bin/sh -c pnpm build" did not complete successfully: exit code: 2';

const dir = mkdtempSync(join(tmpdir(), 'retry-transient-build-'));
after(() => rmSync(dir, { recursive: true, force: true }));

let fakeCount = 0;

/**
 * A fake build: each run appends a line to a counter file, then fails with
 * `failMessage` until it has run `failures` times, after which it succeeds.
 */
function fakeBuild(failMessage, failures) {
  fakeCount += 1;
  const counter = join(dir, `runs-${fakeCount}`);
  const fake = join(dir, `fake-build-${fakeCount}.mjs`);
  writeFileSync(counter, '');
  writeFileSync(
    fake,
    [
      "import { appendFileSync, readFileSync } from 'node:fs';",
      `appendFileSync(${JSON.stringify(counter)}, 'run\\n');`,
      `const runs = readFileSync(${JSON.stringify(counter)}, 'utf8').split('\\n').filter(Boolean).length;`,
      "console.log('building service');",
      `if (runs <= ${failures}) { console.error(${JSON.stringify(failMessage)}); process.exit(17); }`,
      "console.log('built');",
    ].join('\n'),
  );
  return {
    run: () =>
      spawnSync(process.execPath, [SCRIPT, '--', process.execPath, fake], {
        encoding: 'utf8',
        env: { ...process.env, BUILD_RETRY_DELAYS_MS: '10,20' },
      }),
    runs: () => readFileSync(counter, 'utf8').split('\n').filter(Boolean).length,
  };
}

describe('isTransientFailure', () => {
  for (const line of [
    'lookup registry-1.docker.io on 127.0.0.53:53: server misbehaving',
    'dial tcp 104.18.0.1:443: i/o timeout',
    'net/http: TLS handshake timeout',
    'read tcp 10.0.0.2:5555->1.2.3.4:443: read: connection reset by peer',
    'failed to do request: Head "https://registry-1.docker.io/v2/"',
    'dial tcp: lookup auth.docker.io: no such host',
  ]) {
    it(`treats "${line}" as transient`, () => assert.equal(isTransientFailure(line), true));
  }

  it('treats a failing build step as permanent', () => {
    assert.equal(isTransientFailure(CODE_ERROR), false);
    assert.equal(
      isTransientFailure('error TS2322: Type string is not assignable to type number'),
      false,
    );
  });
});

describe('parseDelays', () => {
  it('defaults to a growing 15 s, 45 s backoff', () => {
    assert.deepEqual(parseDelays(undefined), DEFAULT_DELAYS_MS);
    assert.deepEqual(DEFAULT_DELAYS_MS, [15_000, 45_000]);
  });

  it('reads a comma-separated list and rejects anything else', () => {
    assert.deepEqual(parseDelays('5, 10'), [5, 10]);
    assert.throws(() => parseDelays('5,soon'), /not a non-negative integer/);
  });
});

describe('retry-transient-build', () => {
  it('retries a transient failure and then succeeds', () => {
    const build = fakeBuild(DNS_ERROR, 1);
    const result = build.run();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(build.runs(), 2);
    assert.match(result.stdout, /built/);
    assert.match(result.stderr, /server misbehaving/);
    assert.match(result.stderr, /attempt 1\/3 failed on a transient network error/);
  });

  it('gives up after 3 attempts when the transient error persists', () => {
    const build = fakeBuild(DNS_ERROR, 99);
    const result = build.run();
    assert.equal(result.status, 17);
    assert.equal(build.runs(), 3);
    assert.match(result.stderr, /transient network error 3 times; giving up/);
  });

  it('fails at once, with no retry, on a non-transient error', () => {
    const build = fakeBuild(CODE_ERROR, 99);
    const result = build.run();
    assert.equal(result.status, 17);
    assert.equal(build.runs(), 1);
    assert.doesNotMatch(result.stderr, /retrying/);
  });

  it('passes a first-time success straight through', () => {
    const build = fakeBuild(CODE_ERROR, 0);
    const result = build.run();
    assert.equal(result.status, 0);
    assert.equal(build.runs(), 1);
    assert.equal(result.stdout, 'building service\nbuilt\n');
  });

  it('refuses to run without a command', () => {
    const result = spawnSync(process.execPath, [SCRIPT, '--'], { encoding: 'utf8' });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /usage:/);
  });
});
