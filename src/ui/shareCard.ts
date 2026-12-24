// Shareable result card, drawn on a single 1080x1350 canvas (no libraries, no assets).
// Colours follow the active pixel theme (CSS variables on <html>).
import { readThemeColors } from './theme';

export interface ShareCardData {
  title: string;
  won: boolean;
  score: number;
  nearMiss: string;
  dayReached: number;
  daysSurvived: number;
  weakSpotLabel: string;
  weakSpotFound: boolean;
  autopsy: string;
  best: number;
  isNewBest: boolean;
  streak: number;
  date: string;
  dismissed: number;
  kept: number;
  maxCombo: number;
  aiLabel: string;
}

const W = 1080;
const H = 1350;
const MONO = '"DejaVu Sans Mono", "Ubuntu Mono", ui-monospace, monospace';
const SANS = '"DejaVu Sans", "Ubuntu", system-ui, sans-serif';
const PIX = '"Press Start 2P", "DejaVu Sans Mono", monospace';

function hexA(hex: string, alpha: number): string {
  const h = hex.replace('#', '').trim();
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n)) return `rgba(198,255,61,${alpha})`;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines) {
    // trim last line with ellipsis if there is more text
    const joined = lines.join(' ');
    if (joined.length < text.length - 2) {
      let last = lines[maxLines - 1];
      while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
      lines[maxLines - 1] = `${last.trimEnd()}…`;
    }
  }
  return lines;
}

function chip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  label: string,
  value: string,
  color: string,
  theme: { surface: string; ink: string; dim: string; lime: string },
): void {
  ctx.save();
  ctx.fillStyle = theme.surface;
  ctx.strokeStyle = theme.ink;
  ctx.globalAlpha = 0.95;
  ctx.lineWidth = 3;
  ctx.fillRect(x, y, w, 132);
  ctx.strokeRect(x, y, w, 132);
  ctx.fillStyle = theme.lime;
  ctx.fillRect(x, y, w, 8);
  ctx.globalAlpha = 1;
  ctx.fillStyle = theme.dim;
  ctx.font = `700 22px ${MONO}`;
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 24, y + 48);
  ctx.fillStyle = color;
  ctx.font = `800 54px ${MONO}`;
  ctx.fillText(value, x + 24, y + 112);
  ctx.restore();
}

export function drawShareCard(canvas: HTMLCanvasElement, d: ShareCardData): void {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const T = readThemeColors();
  const LIME = T.lime;
  const ORANGE = T.orange;
  const RED = T.red;
  const CREAM = T.ink;
  const DIM = T.dim;
  const AMBER = T.amber;
  const CYAN = T.cyan;

  // background
  ctx.fillStyle = T.bg;
  ctx.fillRect(0, 0, W, H);
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, hexA(T.surface, 0.4));
  bg.addColorStop(0.6, hexA(T.bg, 0.2));
  bg.addColorStop(1, hexA(d.won ? LIME : RED, 0.14));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // glow
  const glow = ctx.createRadialGradient(W * 0.86, H * 0.1, 10, W * 0.86, H * 0.1, 620);
  glow.addColorStop(0, hexA(d.won ? ORANGE : RED, 0.28));
  glow.addColorStop(1, hexA(T.bg, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // theme grid + CRT scanlines
  ctx.strokeStyle = hexA(LIME, 0.07);
  ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y <= H; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.fillStyle = hexA('#000000', 0.055);
  for (let y = 0; y <= H; y += 6) ctx.fillRect(0, y, W, 2);

  // top bar
  ctx.fillStyle = T.surface;
  ctx.fillRect(0, 0, W, 88);
  ctx.fillStyle = hexA(CREAM, 0.25);
  ctx.fillRect(0, 86, W, 3);
  ctx.fillStyle = DIM;
  ctx.font = `700 26px ${MONO}`;
  ctx.textAlign = 'left';
  ctx.fillText('cooked@ubuntu:~$ ./result --share', 72, 56);
  ctx.textAlign = 'right';
  ctx.fillStyle = LIME;
  ctx.fillText('COOKED', W - 72, 56);

  // pixel flame mark (blocky, no curves)
  ctx.save();
  ctx.translate(72, 128);
  const block = 14;
  const flame = [
    '....X....',
    '...XX....',
    '..XXX..X.',
    '.XXXX.XX.',
    '.XXXXXXX.',
    'XXXXXXXXX',
    'XXXYYYXXX',
    'XXYYYYYXX',
    'XXYYYYYXX',
    '.XXXXXXX.',
    '..XXXXX..',
  ];
  flame.forEach((row, ry) => {
    row.split('').forEach((c, rx) => {
      if (c === '.') return;
      ctx.fillStyle = c === 'Y' ? AMBER : ORANGE;
      ctx.fillRect(rx * block, ry * block, block, block);
    });
  });
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.fillStyle = DIM;
  ctx.font = `700 26px ${MONO}`;
  ctx.fillText(d.won ? 'SEMESTER SURVIVED' : `COOKED ON DAY ${d.dayReached} OF 7`, 178, 178);

  // big pixel verdict title (auto-fit)
  ctx.fillStyle = d.won ? LIME : RED;
  let titleSize = 84;
  ctx.font = `400 ${titleSize}px ${PIX}`;
  while (ctx.measureText(d.title).width > W - 144 && titleSize > 44) {
    titleSize -= 4;
    ctx.font = `400 ${titleSize}px ${PIX}`;
  }
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(d.title, 66, 342);
  // hard pixel shadow line under the title
  ctx.fillStyle = hexA(CREAM, 0.28);
  ctx.fillRect(72, 372, Math.min(W - 144, ctx.measureText(d.title).width), 5);

  // score row
  ctx.fillStyle = CREAM;
  ctx.font = `800 104px ${MONO}`;
  ctx.fillText(String(d.score), 72, 498);
  const scoreW = ctx.measureText(String(d.score)).width;
  ctx.fillStyle = DIM;
  ctx.font = `700 30px ${MONO}`;
  ctx.fillText('PTS', 72 + scoreW + 20, 494);

  // near miss, right aligned
  ctx.textAlign = 'right';
  ctx.fillStyle = d.won ? AMBER : ORANGE;
  ctx.font = `700 30px ${MONO}`;
  const nmLines = wrapLines(ctx, d.nearMiss, 470, 2);
  nmLines.forEach((line, i) => ctx.fillText(line, W - 72, 442 + i * 40));
  ctx.textAlign = 'left';

  // divider
  ctx.fillStyle = hexA(CREAM, 0.22);
  ctx.fillRect(72, 560, W - 144, 3);

  // weak spot
  ctx.fillStyle = d.weakSpotFound ? ORANGE : DIM;
  ctx.font = `700 24px ${MONO}`;
  ctx.fillText(d.weakSpotFound ? 'WEAK SPOT FOUND' : 'NO WEAK SPOT YET', 72, 618);
  ctx.fillStyle = CREAM;
  ctx.font = `700 40px ${SANS}`;
  const wsLines = wrapLines(ctx, d.weakSpotLabel, W - 144, 2);
  wsLines.forEach((line, i) => ctx.fillText(line, 72, 672 + i * 48));

  // stat chips
  const chipY = 772;
  const chipW = (W - 144 - 2 * 24) / 3;
  chip(ctx, 72, chipY, chipW, 'NOISE SWIPED', String(d.dismissed), LIME, { surface: T.surface, ink: CREAM, dim: DIM, lime: LIME });
  chip(ctx, 72 + chipW + 24, chipY, chipW, 'REAL KEPT', String(d.kept), CYAN, { surface: T.surface, ink: CREAM, dim: DIM, lime: LIME });
  chip(ctx, 72 + (chipW + 24) * 2, chipY, chipW, 'BEST COMBO', `x${d.maxCombo}`, AMBER, { surface: T.surface, ink: CREAM, dim: DIM, lime: LIME });

  // autopsy
  ctx.fillStyle = DIM;
  ctx.font = `700 24px ${MONO}`;
  ctx.fillText(`THE DAY-${d.dayReached} AUTOPSY`, 72, 976);
  ctx.fillStyle = CREAM;
  ctx.font = `400 33px ${SANS}`;
  const aLines = wrapLines(ctx, d.autopsy, W - 144, 5);
  aLines.forEach((line, i) => ctx.fillText(line, 72, 1028 + i * 46));

  // footer
  ctx.fillStyle = hexA(CREAM, 0.2);
  ctx.fillRect(72, 1248, W - 144, 3);
  ctx.fillStyle = LIME;
  ctx.font = `700 25px ${MONO}`;
  ctx.fillText('PLAY: cooked-game.vercel.app', 72, 1298);
  ctx.fillStyle = DIM;
  ctx.font = `700 22px ${MONO}`;
  ctx.textAlign = 'right';
  const meta = `${d.isNewBest ? 'NEW BEST' : `BEST ${d.best}`} · ${d.streak}d streak · ${d.date}`;
  ctx.fillText(meta, W - 72, 1297);
  ctx.textAlign = 'left';
  ctx.fillStyle = hexA(LIME, 0.85);
  ctx.font = `700 20px ${MONO}`;
  ctx.fillText(`AI mode: ${d.aiLabel}`, 72, 1332);
  ctx.textAlign = 'right';
  ctx.fillText('Swipe the noise. Keep what matters.', W - 72, 1332);
  ctx.textAlign = 'left';
}

export function shareCardBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}
