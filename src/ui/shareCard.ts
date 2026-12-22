// Shareable result card, drawn on a single 1080x1350 canvas (no libraries, no assets).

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
const LIME = '#c6ff3d';
const ORANGE = '#ff7a1a';
const CREAM = '#f4f1e6';
const DIM = '#8b968f';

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

function chip(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, label: string, value: string, color: string): void {
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 132, 18);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = DIM;
  ctx.font = `700 22px ${MONO}`;
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 24, y + 44);
  ctx.fillStyle = color;
  ctx.font = `800 54px ${MONO}`;
  ctx.fillText(value, x + 24, y + 106);
  ctx.restore();
}

export function drawShareCard(canvas: HTMLCanvasElement, d: ShareCardData): void {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#070a09');
  bg.addColorStop(0.6, '#0a100e');
  bg.addColorStop(1, d.won ? '#141008' : '#160b09');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // glow
  const glow = ctx.createRadialGradient(W * 0.86, H * 0.1, 10, W * 0.86, H * 0.1, 620);
  glow.addColorStop(0, d.won ? 'rgba(255,122,26,0.30)' : 'rgba(255,59,48,0.26)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // grid
  ctx.strokeStyle = 'rgba(198,255,61,0.045)';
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

  // scanline-ish top bar
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, 0, W, 88);
  ctx.fillStyle = '#6f7c74';
  ctx.font = `700 26px ${MONO}`;
  ctx.textAlign = 'left';
  ctx.fillText('cooked@ubuntu:~$ ./result --share', 72, 56);
  ctx.textAlign = 'right';
  ctx.fillStyle = LIME;
  ctx.fillText('COOKED', W - 72, 56);

  // logo mark
  ctx.save();
  ctx.translate(72, 132);
  ctx.fillStyle = ORANGE;
  ctx.beginPath();
  ctx.moveTo(36, 0);
  ctx.bezierCurveTo(40, 18, 66, 26, 64, 58);
  ctx.bezierCurveTo(62, 82, 48, 94, 36, 100);
  ctx.bezierCurveTo(24, 94, 10, 82, 8, 58);
  ctx.bezierCurveTo(6, 34, 22, 26, 26, 8);
  ctx.bezierCurveTo(30, 22, 36, 28, 40, 34);
  ctx.bezierCurveTo(42, 22, 38, 10, 36, 0);
  ctx.fill();
  ctx.fillStyle = '#ffd84d';
  ctx.beginPath();
  ctx.ellipse(36, 70, 14, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.fillStyle = DIM;
  ctx.font = `700 26px ${MONO}`;
  ctx.fillText(d.won ? 'SEMESTER SURVIVED' : `COOKED ON DAY ${d.dayReached} OF 7`, 162, 176);

  // big verdict title (auto-fit)
  ctx.fillStyle = d.won ? LIME : '#ff5a3d';
  let titleSize = 148;
  ctx.font = `800 ${titleSize}px ${SANS}`;
  while (ctx.measureText(d.title).width > W - 144 && titleSize > 64) {
    titleSize -= 4;
    ctx.font = `800 ${titleSize}px ${SANS}`;
  }
  ctx.fillText(d.title, 66, 340);

  // score row
  ctx.fillStyle = CREAM;
  ctx.font = `800 104px ${MONO}`;
  ctx.fillText(String(d.score), 72, 486);
  const scoreW = ctx.measureText(String(d.score)).width;
  ctx.fillStyle = DIM;
  ctx.font = `700 30px ${MONO}`;
  ctx.fillText('PTS', 72 + scoreW + 20, 482);

  // near miss, right aligned
  ctx.textAlign = 'right';
  ctx.fillStyle = d.won ? '#ffd84d' : ORANGE;
  ctx.font = `700 30px ${MONO}`;
  const nmLines = wrapLines(ctx, d.nearMiss, 470, 2);
  nmLines.forEach((line, i) => ctx.fillText(line, W - 72, 430 + i * 40));
  ctx.textAlign = 'left';

  // divider
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(72, 548);
  ctx.lineTo(W - 72, 548);
  ctx.stroke();

  // weak spot
  ctx.fillStyle = d.weakSpotFound ? ORANGE : DIM;
  ctx.font = `700 24px ${MONO}`;
  ctx.fillText(d.weakSpotFound ? 'WEAK SPOT FOUND' : 'NO WEAK SPOT YET', 72, 606);
  ctx.fillStyle = CREAM;
  ctx.font = `700 40px ${SANS}`;
  const wsLines = wrapLines(ctx, d.weakSpotLabel, W - 144, 2);
  wsLines.forEach((line, i) => ctx.fillText(line, 72, 660 + i * 48));

  // stat chips
  const chipY = 760;
  const chipW = (W - 144 - 2 * 24) / 3;
  chip(ctx, 72, chipY, chipW, 'NOISE SWIPED', String(d.dismissed), LIME);
  chip(ctx, 72 + chipW + 24, chipY, chipW, 'REAL KEPT', String(d.kept), '#7fe3ff');
  chip(ctx, 72 + (chipW + 24) * 2, chipY, chipW, 'BEST COMBO', `x${d.maxCombo}`, '#ffd84d');

  // autopsy
  ctx.fillStyle = DIM;
  ctx.font = `700 24px ${MONO}`;
  ctx.fillText(`THE DAY-${d.dayReached} AUTOPSY`, 72, 964);
  ctx.fillStyle = '#dfe4dd';
  ctx.font = `400 33px ${SANS}`;
  const aLines = wrapLines(ctx, d.autopsy, W - 144, 5);
  aLines.forEach((line, i) => ctx.fillText(line, 72, 1016 + i * 46));

  // footer
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.moveTo(72, 1244);
  ctx.lineTo(W - 72, 1244);
  ctx.stroke();
  ctx.fillStyle = LIME;
  ctx.font = `700 25px ${MONO}`;
  ctx.fillText('PLAY: cooked-game.vercel.app', 72, 1296);
  ctx.fillStyle = DIM;
  ctx.font = `700 22px ${MONO}`;
  ctx.textAlign = 'right';
  const meta = `${d.isNewBest ? 'NEW BEST' : `BEST ${d.best}`} · ${d.streak}d streak · ${d.date}`;
  ctx.fillText(meta, W - 72, 1295);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(198,255,61,0.75)';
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
