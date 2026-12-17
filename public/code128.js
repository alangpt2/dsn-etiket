// Code 128 barkod kodlayıcı (B alt kümesi; uzun rakam dizileri için C).
// Çıktı: modül genişlikleri dizisi [bar, boşluk, bar, ...] — siyahla başlar.

const P = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];
const START_B = 104, START_C = 105, CODE_B = 100, CODE_C = 99, STOP = 106;

/** Metni Code128 kod değerlerine çevirir (checksum dahil, stop hariç). */
export function code128Values(text) {
  const s = String(text);
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    if (c < 32 || c > 126) throw new Error(`Barkodda kullanılamayan karakter: "${ch}"`);
  }
  const vals = [];
  const digitsAt = (i) => { let n = 0; while (i + n < s.length && s[i + n] >= '0' && s[i + n] <= '9') n++; return n; };
  let i = 0;
  let set;
  // Başlangıç: en az 4 rakamla başlıyorsa C
  if (digitsAt(0) >= 4) { set = 'C'; vals.push(START_C); } else { set = 'B'; vals.push(START_B); }
  while (i < s.length) {
    const d = digitsAt(i);
    if (set === 'C') {
      if (d >= 2) { vals.push(Number(s.substr(i, 2))); i += 2; continue; }
      vals.push(CODE_B); set = 'B'; continue;
    }
    // B kümesindeyken 6+ rakam (sonda 4+) varsa C'ye geç
    if ((d >= 6 || (d >= 4 && i + d === s.length)) && d % 2 === 0) { vals.push(CODE_C); set = 'C'; continue; }
    vals.push(s.charCodeAt(i) - 32); i++;
  }
  let sum = vals[0];
  for (let k = 1; k < vals.length; k++) sum += vals[k] * k;
  vals.push(sum % 103);
  return vals;
}

/** Modül genişlikleri (1..4) — siyah bar ile başlar, sırayla bar/boşluk. */
export function code128Modules(text) {
  const out = [];
  for (const v of [...code128Values(text), STOP]) for (const w of P[v]) out.push(Number(w));
  return out;
}

/** "1101..." biçiminde ikili dizi (test için). */
export function code128Binary(text) {
  let b = '', black = true;
  for (const w of code128Modules(text)) { b += (black ? '1' : '0').repeat(w); black = !black; }
  return b;
}
