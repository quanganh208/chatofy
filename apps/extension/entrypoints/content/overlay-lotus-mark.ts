import { brandMark } from '@chatofy/ui';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * The full-dawn lotus, built node by node from `brandMark`.
 *
 * `createElementNS`, because the overlay never parses a string into markup — the
 * same rule that keeps transcript text out of `innerHTML` keeps the mark out of
 * it. Full-dawn because the overlay is permanently dark: ink side petals would
 * vanish into it (`docs/brand-mark.md`).
 *
 * `idPrefix` keeps the gradient and mask ids unique inside the one shadow root,
 * which now holds two marks — the idle pill's and the panel header's. Two marks
 * sharing an id would both resolve `url(#…)` to whichever came first.
 *
 * The gap is widened for small sizes rather than taken as a constant. `gapWidth`
 * is in the mark's 64-unit space, so at 16px it lands on 3/64 × 16 = 0.75 device
 * px at 1x — under one pixel, which rounds away and fuses the three petals into
 * one shape. `viewBox / size` is whatever buys a full pixel back, and `max` keeps
 * it a no-op at every size big enough not to need it.
 */
export function lotusMark(size: number, idPrefix: string): SVGSVGElement {
  const m = brandMark;
  const [bx, by] = m.base;
  const gap = Math.max(m.gapWidth, m.viewBox / size);
  const id = (name: string) => `${idPrefix}-${name}`;
  const node = <K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string | number>,
    children: Element[] = [],
  ): SVGElementTagNameMap[K] => {
    const element = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value));
    element.append(...children);
    return element;
  };
  const gradient = (
    gradientId: string,
    [x1, y1, x2, y2]: [number, number, number, number],
    stops: [number, string][],
  ) =>
    node(
      'linearGradient',
      { id: gradientId, x1, y1, x2, y2 },
      stops.map(([offset, color]) => node('stop', { offset, 'stop-color': color })),
    );
  const side = (angle: number, fill: string) =>
    node('path', { d: m.sidePath, transform: `rotate(${angle} ${bx} ${by})`, fill });

  return node(
    'svg',
    { width: size, height: size, viewBox: `0 0 ${m.viewBox} ${m.viewBox}`, 'aria-hidden': 'true' },
    [
      node('defs', {}, [
        gradient(
          id('d'),
          [0, 0, 0, 1],
          [
            [0, m.stops.tip],
            [0.5, m.stops.body],
            [1, m.stops.root],
          ],
        ),
        gradient(
          id('l'),
          [0, 0, 1, 1],
          [
            [0, m.sideStops.left.from],
            [1, m.sideStops.left.to],
          ],
        ),
        gradient(
          id('r'),
          [1, 0, 0, 1],
          [
            [0, m.sideStops.right.from],
            [1, m.sideStops.right.to],
          ],
        ),
        node(
          'mask',
          {
            id: id('g'),
            maskUnits: 'userSpaceOnUse',
            x: 0,
            y: 0,
            width: m.viewBox,
            height: m.viewBox,
          },
          [
            node('rect', { width: m.viewBox, height: m.viewBox, fill: '#fff' }),
            node('path', {
              d: m.midPath,
              fill: 'none',
              stroke: '#000',
              'stroke-width': gap,
            }),
          ],
        ),
      ]),
      node('g', { mask: `url(#${id('g')})` }, [
        side(-m.sideAngle, `url(#${id('l')})`),
        side(m.sideAngle, `url(#${id('r')})`),
        node('path', { d: m.midPath, fill: `url(#${id('d')})` }),
      ]),
    ],
  );
}
