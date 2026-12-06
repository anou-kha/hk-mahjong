/**
 * Small decorative drawings used from CSS: cloud-scroll corners, the
 * auspicious-cloud (祥雲) pattern on the felt and the felt's grain. They are
 * SVG strings turned into data URIs and installed as CSS custom properties
 * once at startup, so the stylesheet can place them without extra elements.
 */

import { XIANGYUN } from './cloud';

const GOLD = '#c79a42';

const svg = (viewBox: string, body: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='${viewBox}'>${body}</svg>`)}")`;

/**
 * A ruyi cloud curl tucked into a corner, with tapering tendrils along the two
 * edges. Drawn for the top-left corner in a 48x48 box.
 */
const CORNER = `
<g fill='none' stroke='${GOLD}' stroke-linecap='round' stroke-linejoin='round'>
  <path d='M4 30 C4 14 14 4 30 4' stroke-width='1.2' opacity='0.55'/>
  <path d='M9 21 C9 13 13 9 21 9 C26 9 29 12 29 16 C29 19.5 26.5 21.5 23.5 21.5 C21 21.5 19.5 20 19.5 18 C19.5 16.4 20.6 15.4 22 15.4' stroke-width='1.6'/>
  <path d='M9 21 C9 26 12 29 16 29 C19 29 20.6 27.2 20.6 25.2 C20.6 23.6 19.5 22.6 18.2 22.6' stroke-width='1.3'/>
  <path d='M29 16 C34 15.5 38 13 44 13' stroke-width='1.1' opacity='0.8'/>
  <path d='M16 29 C15.5 34 13 38 13 44' stroke-width='1.1' opacity='0.8'/>
</g>
<circle cx='5.5' cy='5.5' r='1.8' fill='${GOLD}'/>`;

const corner = (transform: string) => svg('0 0 48 48', `<g transform='${transform}'>${CORNER}</g>`);

/** Auspicious clouds as a faint repeating watermark on the felt. */
const cloud = (t: string) =>
  `<g transform='${t}'><path d='${XIANGYUN.outline}'/><path d='${XIANGYUN.curls}'/><path d='${XIANGYUN.tail}'/><path d='${XIANGYUN.tail2}'/></g>`;
const cloudTile = svg(
  '0 0 360 220',
  `<g fill='none' stroke='${GOLD}' stroke-width='1.3' stroke-linecap='round'>${cloud('translate(10 10)')}${cloud('translate(350 120) scale(-0.85 0.85)')}</g>`,
);

/** Fine noise that gives the felt a woven grain (rendered once by the browser). */
const feltGrain = svg(
  '0 0 160 160',
  `<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.55 0'/></filter><rect width='160' height='160' filter='url(#n)' opacity='0.5'/>`,
);

/** Install the drawings as CSS custom properties on :root. */
export function installOrnaments(): void {
  const s = document.documentElement.style;
  s.setProperty('--corner-tl', corner(''));
  s.setProperty('--corner-tr', corner('translate(48 0) scale(-1 1)'));
  s.setProperty('--corner-bl', corner('translate(0 48) scale(1 -1)'));
  s.setProperty('--corner-br', corner('translate(48 48) scale(-1 -1)'));
  s.setProperty('--cloud-pattern', cloudTile);
  s.setProperty('--felt-grain', feltGrain);
}
