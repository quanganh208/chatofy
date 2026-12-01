// Rewrite the leading `kubectl logs --timestamps` stamp of each stdin line to UTC.
//
// Each node's container runtime stamps logs in that node's own zone: the cloud
// nodes write `…Z`, the desktop node `…+07:00`. Merging services by a plain
// string sort, or cutting a window with `$1 < end`, then silently misorders or
// drops a whole service's lines. Normalising first makes the string compare true.
//
//   for svc in …; do kubectl -n chatofy logs deploy/$svc --since-time=$start --timestamps; done \
//     | node benchmarks/utc-log-timestamps.mjs | sort -s -k1,1 | awk -v end=$end '$1 < end'
//
// Lines without a parseable stamp pass through unchanged.
import { createInterface } from 'node:readline';

createInterface({ input: process.stdin }).on('line', (line) => {
  const space = line.indexOf(' ');
  const when = new Date(space > 0 ? line.slice(0, space) : '');
  process.stdout.write(
    Number.isNaN(when.getTime()) ? `${line}\n` : `${when.toISOString()}${line.slice(space)}\n`,
  );
});
