/**
 * Refuses to package an extension that does not know where the API and the web
 * app are.
 *
 * WXT deliberately tolerates missing URLs and falls back to localhost, because CI
 * compiles this on every push with no environment configured and a failure there
 * would say nothing useful. That tolerance is exactly what makes a release check
 * necessary: without one, the fallback ships.
 *
 * Two URLs, for two different failures. `WXT_API_BASE_URL` is where every request
 * goes, so a localhost one is an extension that cannot sign in. `WXT_WEB_BASE_URL`
 * is where the popup asks whether a newer release exists, so a localhost one is an
 * extension that never hears about its own updates — the quieter of the two, and
 * the one nobody would notice until the next release went unannounced.
 *
 * Runs as `prezip`, so it guards `pnpm --filter extension zip` — the only release
 * path in this package.
 */
// Node does not read .env; the compiler's own tooling does. Without this the guard
// rejects precisely the developer who followed the instruction in its error message,
// and accepts nobody who used the file it points at. An absent file is the normal
// case in CI, where the values are exported instead.
try {
  process.loadEnvFile(new URL('../.env', import.meta.url));
} catch {
  // No .env here. Either the values are already exported, or they are missing and
  // the checks below are about to say so.
}

const REQUIRED = ['WXT_API_BASE_URL', 'WXT_WEB_BASE_URL'];

// A localhost release is the specific accident this exists to stop: it is what a
// developer's own .env holds, and it is the value WXT falls back to.
const LOOPBACK = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i;

/** Why `name` cannot be released as it is, or null when it can. */
function problemWith(name) {
  const url = process.env[name];
  if (!url) {
    return (
      `${name} is not set.\n\n` +
      'A packaged extension carries this URL; there is no field in the popup to\n' +
      'correct it after install. Set it in apps/extension/.env (see .env.example)\n' +
      'or in the release environment, then package again.'
    );
  }
  let protocol;
  try {
    protocol = new URL(url).protocol;
  } catch {
    return `${name} is not a URL: ${url}`;
  }
  if (protocol !== 'https:' && protocol !== 'http:') {
    return `${name} must be http(s), got ${url}`;
  }
  if (LOOPBACK.test(url)) {
    return (
      `${name} points at ${url}.\n\n` +
      'That host does not exist on the machine this would be installed on. Set a\n' +
      'reachable URL before packaging.'
    );
  }
  return null;
}

const problems = REQUIRED.map(problemWith).filter((problem) => problem !== null);
if (problems.length > 0) {
  for (const problem of problems) console.error(`\n${problem}\n`);
  process.exit(1);
}
