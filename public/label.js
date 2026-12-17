// Etiketi yazıcının kendi çözünürlüğünde (203 dpi = 8 nokta/mm) çizer ve 1-bit görüntüye çevirir.
// Önizleme ile yazıcıya giden görüntü birebir aynıdır.
import { code128Modules } from './code128.js';

export const DOTS_PER_MM = 8;

const FONT = '"Arial", "Segoe UI", sans-serif';

/** Yazıyı verilen genişliğe sığacak en büyük boyutta ortalı yazar. */
function fitText(g, text, cx, cy, maxW, maxH, weight = 'bold') {
  let size = Math.floor(maxH);
  g.font = `${weight} ${size}px ${FONT}`;
  while (size > 8 && g.measureText(text).width > maxW) {
    size -= 1;
    g.font = `${weight} ${size}px ${FONT}`;
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // Büyük harflerin optik ortası için hafif aşağı kaydır
  g.fillText(text, cx, cy + size * 0.04);
  return size;
}

function formatPrice(price, s) {
  const n = Number(price);
  if (!Number.isFinite(n)) return String(price || '');
  const whole = Math.round(n * 100) % 100 === 0;
  const txt = s.binlikAyirici
    ? n.toLocaleString('tr-TR', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })
    : (whole ? String(Math.round(n)) : n.toFixed(2).replace('.', ','));
  return `${txt} ${s.paraBirimi || 'TL'}`.trim();
}

/**
 * @param {{name:string, price:number|string, code:string}} item
 * @param {object} s ayarlar
 * @param {{test?:boolean}} opt
 * @returns {{canvas:HTMLCanvasElement, bits:Uint8Array, widthBytes:number, width:number, height:number}}
 */
export function renderLabel(item, s, opt = {}) {
  const W = Math.round(s.genislikMm * DOTS_PER_MM);
  const H = Math.round(s.yukseklikMm * DOTS_PER_MM);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  g.save();
  g.translate(Math.round((s.kaydirXMm || 0) * DOTS_PER_MM), Math.round((s.kaydirYMm || 0) * DOTS_PER_MM));
  g.fillStyle = '#000';

  if (opt.test) drawTest(g, W, H, s);
  else drawLabel(g, W, H, item, s);
  g.restore();

  // 1-bit'e çevir (eşik 50%)
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  const widthBytes = Math.ceil(W / 8);
  const bits = new Uint8Array(widthBytes * H); // 1 = siyah
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      const black = lum < 140;
      if (black) bits[y * widthBytes + (x >> 3)] |= 0x80 >> (x & 7);
      const v = black ? 0 : 255;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return { canvas: c, bits, widthBytes, width: W, height: H };
}

function drawLabel(g, W, H, item, s) {
  const mx = Math.round(W * 0.035);
  const innerW = W - mx * 2;
  const y = (f) => Math.round(H * f);

  // 1) Siyah başlık bandı + beyaz firma adı
  const hTop = y(0.04), hBot = y(0.25);
  g.fillRect(mx, hTop, innerW, hBot - hTop);
  g.fillStyle = '#fff';
  fitText(g, (s.baslik || '').trim(), W / 2, (hTop + hBot) / 2, innerW * 0.92, (hBot - hTop) * 0.74);
  g.fillStyle = '#000';

  // 2) Ürün adı
  let name = String(item.name || '').trim();
  // Marka/model adları için i → I (iPhone → IPHONE). Elle yazılan İ olduğu gibi kalır.
  if (s.buyukHarf) name = name.toUpperCase();
  fitText(g, name, W / 2, y(0.335), innerW, H * 0.105);

  // 3) Fiyat
  fitText(g, formatPrice(item.price, s), W / 2, y(0.465), innerW, H * 0.12);

  // 4) Barkod (tam sayı modül genişliği → keskin ve okunur)
  const code = String(item.code || '');
  if (code) {
    const mods = code128Modules(code);
    const total = mods.reduce((a, b) => a + b, 0);
    const quiet = 10;
    const mw = Math.max(1, Math.min(4, Math.floor((innerW * 0.9) / (total + quiet * 2))));
    const bw = total * mw;
    let x = Math.round((W - bw) / 2);
    const bTop = y(0.56), bH = y(0.84) - bTop;
    let black = true;
    for (const m of mods) {
      if (black) g.fillRect(x, bTop, m * mw, bH);
      x += m * mw;
      black = !black;
    }
    // 5) Kod yazısı
    fitText(g, code, W / 2, y(0.905), innerW, H * 0.085, '600');
  }
}

function drawTest(g, W, H, s) {
  const lw = 3;
  g.fillRect(0, 0, W, lw); g.fillRect(0, H - lw, W, lw);
  g.fillRect(0, 0, lw, H); g.fillRect(W - lw, 0, lw, H);
  g.fillRect(W / 2 - 1, 0, 2, H); g.fillRect(0, H / 2 - 1, W, 2);
  g.fillStyle = '#fff';
  g.fillRect(W * 0.18, H * 0.3, W * 0.64, H * 0.4);
  g.fillStyle = '#000';
  fitText(g, 'TEST ETİKETİ', W / 2, H * 0.42, W * 0.6, H * 0.11);
  fitText(g, `${s.genislikMm} x ${s.yukseklikMm} mm`, W / 2, H * 0.58, W * 0.6, H * 0.09, '600');
}
