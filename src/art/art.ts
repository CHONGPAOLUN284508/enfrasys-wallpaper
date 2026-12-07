import wallpaperUrl from '../assets/wallpaper.jpg';

export { wallpaperUrl };

/**
 * Pictures for the site: the gallery prints are crops of the wallpaper
 * photograph (graded a little differently, like prints from the same trip),
 * and the album cover is painted.
 */
function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

export async function makePhotos(): Promise<string[]> {
  const img = await loadImage(wallpaperUrl);
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const crops: [number, number, number, number, string][] = [
    [0.64, 0.34, 0.34, 0.27, 'contrast(1.08) saturate(1.05)'],
    [0.33, 0.66, 0.36, 0.3, 'contrast(1.1) saturate(1.15) brightness(1.04)'],
    [0.26, 0.06, 0.4, 0.31, 'contrast(1.06) saturate(1.1)'],
  ];
  return crops.map(([x, y, w, h, filter]) => {
    const c = document.createElement('canvas');
    c.width = 560;
    c.height = Math.round((560 * (h * H)) / (w * W));
    const ctx = c.getContext('2d')!;
    ctx.filter = filter;
    ctx.drawImage(img, x * W, y * H, w * W, h * H, 0, 0, c.width, c.height);
    ctx.filter = 'none';
    // a hint of film grain so the prints do not look like screenshots
    const d = ctx.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 10;
      d.data[i] += n;
      d.data[i + 1] += n;
      d.data[i + 2] += n;
    }
    ctx.putImageData(d, 0, 0);
    return c.toDataURL('image/jpeg', 0.9);
  });
}

export function makeAlbum(): string {
  const S = 360;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, '#0f2a3f');
  g.addColorStop(0.62, '#123f57');
  g.addColorStop(1, '#0a1820');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  // a low sun
  const sun = ctx.createRadialGradient(S * 0.62, S * 0.56, 2, S * 0.62, S * 0.56, S * 0.3);
  sun.addColorStop(0, 'rgba(255,214,170,0.95)');
  sun.addColorStop(0.18, 'rgba(255,170,120,0.65)');
  sun.addColorStop(1, 'rgba(255,170,120,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, S, S);
  // ripples spreading on still water
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, S * 0.58, S, S);
  ctx.clip();
  for (let i = 0; i < 22; i++) {
    const r = 10 + i * i * 1.6;
    ctx.strokeStyle = `rgba(239,233,222,${0.38 * (1 - i / 22)})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(S * 0.62, S * 0.7, r, r * 0.22, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(255,200,160,0.25)';
  ctx.fillRect(0, S * 0.58, S, 1.2);
  // grain
  const d = ctx.getImageData(0, 0, S, S);
  for (let i = 0; i < d.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 14;
    d.data[i] += n;
    d.data[i + 1] += n;
    d.data[i + 2] += n;
  }
  ctx.putImageData(d, 0, 0);
  ctx.font = "400 30px 'Instrument Serif'";
  ctx.fillStyle = 'rgba(239,233,222,0.92)';
  ctx.fillText('Tidal Memory', 22, 46);
  ctx.font = "500 11px 'Inter'";
  ctx.fillStyle = 'rgba(239,233,222,0.6)';
  ctx.fillText('AQUA ENSEMBLE', 23, 66);
  return c.toDataURL('image/jpeg', 0.92);
}
