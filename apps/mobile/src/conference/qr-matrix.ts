/**
 * The module grid of a QR code, and the one SVG path that draws its dark modules —
 * web's `apps/web/src/lib/qr-matrix.ts`, so the invite code a phone shows is the
 * symbol a laptop shows for the same link.
 *
 * Encoding is done by `qrcode-generator` (MIT, no dependencies, plain JavaScript: no
 * native module). This only reads its grid back, so the call screen can draw the
 * symbol with react-native-svg.
 *
 * Error correction is level M (about 15% of the symbol can be damaged and still
 * scan), the usual balance for a code held up to a phone camera. The version is
 * chosen automatically (`0`) from the length of the text.
 *
 * Pure (no React Native imports), so it runs under `node --test`.
 */
import qrcode from 'qrcode-generator';

export interface QrMatrix {
  size: number;
  modules: boolean[][];
  path: string;
}

export function qrMatrix(text: string): QrMatrix {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();

  const modules: boolean[][] = [];
  for (let row = 0; row < size; row++) {
    const cells: boolean[] = [];
    for (let col = 0; col < size; col++) cells.push(qr.isDark(row, col));
    modules.push(cells);
  }

  // One `M x y h<run> v1 h-<run> z` per horizontal run of dark modules, not one square
  // per module: a symbol this size has hundreds of dark modules and far fewer runs.
  let path = '';
  modules.forEach((cells, row) => {
    let col = 0;
    while (col < size) {
      if (!cells[col]) {
        col++;
        continue;
      }
      let end = col;
      while (end < size && cells[end]) end++;
      const run = end - col;
      path += `M${col} ${row}h${run}v1h-${run}z`;
      col = end;
    }
  });

  return { size, modules, path };
}
