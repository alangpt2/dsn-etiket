import { renderLabel } from './label.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let S = null;            // sunucu durumu
let editKod = null;      // düzenlenen kayıt
let printers = [];

async function call(method, url, body) {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(j.hata || `Hata (${r.status})`);
  return j;
}

let toastT;
function toast(msg, err = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'show' + (err ? ' err' : '');
  clearTimeout(toastT);
  toastT = setTimeout(() => (t.className = err ? 'err' : ''), err ? 6000 : 2600);
}

const fmtPrice = (n) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 2 }) + ' TL';
const fmtDate = (s) => new Date(s).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// ---------- Önizleme ----------
function currentItem() {
  return { name: $('#ad').value || 'ÜRÜN ADI', price: parsePrice($('#fiyat').value) ?? 0, code: $('#kod').value.trim() || S.siradakiKod };
}
function parsePrice(v) {
  v = String(v).trim();
  if (!v) return null;
  const n = Number(v.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
function drawPreview() {
  if (!S) return;
  let r;
  try { r = renderLabel(currentItem(), S.ayarlar); }
  catch (e) { toast(e.message, true); return; }
  const cv = $('#onizleme');
  cv.width = r.width; cv.height = r.height;
  cv.getContext('2d').drawImage(r.canvas, 0, 0);
  $('#olcu').textContent = `${S.ayarlar.genislikMm} × ${S.ayarlar.yukseklikMm} mm · ${r.width}×${r.height} nokta`;
}

// ---------- Liste ----------
function renderList() {
  const q = $('#ara').value.trim().toLocaleLowerCase('tr-TR');
  const rows = S.kayitlar.filter((k) => !q || k.kod.toLocaleLowerCase('tr-TR').includes(q) || k.ad.toLocaleLowerCase('tr-TR').includes(q));
  $('#liste').innerHTML = rows.slice(0, 500).map((k) => `
    <tr data-kod="${esc(k.kod)}" class="${q && k.kod.toLocaleLowerCase('tr-TR') === q ? 'hit' : ''}">
      <td class="kod">${esc(k.kod)}</td>
      <td class="ad">${esc(k.ad)}</td>
      <td class="r">${esc(fmtPrice(k.fiyat))}</td>
      <td class="tarih">${esc(fmtDate(k.tarih))}</td>
      <td class="islem">
        <button class="btn sm" data-a="yazdir">🖨 Yazdır</button>
        <button class="btn sm ghost" data-a="duzenle">Düzenle</button>
        <button class="btn sm ghost" data-a="sil" title="Sil">✕</button>
      </td>
    </tr>`).join('');
  $('#bos').hidden = S.kayitlar.length > 0;
  $('#sayi').textContent = S.kayitlar.length ? `(${S.kayitlar.length})` : '';
  const names = [...new Set(S.kayitlar.map((k) => k.ad))].slice(0, 300);
  $('#adlar').innerHTML = names.map((n) => `<option value="${esc(n)}">`).join('');
}

function renderHeader() {
  $('#surum').textContent = 'sürüm ' + S.surum;
  const y = S.ayarlar.yazici;
  const found = printers.find((p) => p.ad === y);
  const off = !y || (printers.length && !found) || found?.cevrimdisi;
  $('#yaziciDurum').innerHTML = `<span class="dot ${off ? 'off' : ''}"></span>${esc(y || 'Yazıcı seçilmedi')}`;
}

function setState(j) {
  S = j;
  $('#kod').placeholder = editKod ? '' : `otomatik: ${S.siradakiKod}`;
  renderHeader();
  renderList();
  drawPreview();
}

// ---------- Yazdırma ----------
function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
async function printItem(item, adet, { test = false } = {}) {
  const r = renderLabel(item, S.ayarlar, { test });
  const body = { adet, kod: test ? null : item.code, widthBytes: r.widthBytes, height: r.height };
  if (S.ayarlar.yontem === 'gdi') body.png = r.canvas.toDataURL('image/png');
  else body.bits = b64(r.bits);
  await call('POST', '/api/yazdir', body);
}

function resetForm() {
  editKod = null;
  $('#form').reset();
  $('#adet').value = 1;
  $('#kod').disabled = false;
  $('#formBaslik').textContent = 'Yeni Etiket';
  $('#yazdirBtn').textContent = '🖨 Kaydet ve Yazdır';
  $('#iptalBtn').hidden = true;
  $('#kodNot').textContent = 'Boş bırakırsan sıradaki kod verilir';
  $('#kod').placeholder = `otomatik: ${S.siradakiKod}`;
  drawPreview();
  $('#ad').focus();
}

$('#form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#yazdirBtn');
  const ad = $('#ad').value.trim();
  const fiyat = $('#fiyat').value.trim();
  const adet = Math.max(1, Number($('#adet').value) || 1);
  if (!ad) return toast('Ürün adını yaz', true);
  if (parsePrice(fiyat) == null) return toast('Fiyatı doğru yaz (örn. 65000)', true);
  btn.disabled = true;
  let rec;
  try {
    const j = editKod
      ? await call('PUT', `/api/kayit/${encodeURIComponent(editKod)}`, { ad, fiyat })
      : await call('POST', '/api/kayit', { ad, fiyat, kod: $('#kod').value.trim() });
    rec = j.kayit;
    setState(j);
  } catch (err) { btn.disabled = false; return toast(err.message, true); }
  try {
    await printItem({ name: rec.ad, price: rec.fiyat, code: rec.kod }, adet);
    toast(`${rec.kod} yazdırıldı (${adet} adet)`);
    resetForm();
  } catch (err) {
    toast(`${rec.kod} kaydedildi ama yazdırılamadı: ${err.message}`, true);
    resetForm();
  } finally {
    btn.disabled = false;
    refresh();
  }
});
$('#iptalBtn').onclick = resetForm;
for (const id of ['#ad', '#fiyat', '#kod']) $(id).addEventListener('input', drawPreview);

$('#liste').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-a]');
  if (!b) return;
  const kod = b.closest('tr').dataset.kod;
  const k = S.kayitlar.find((x) => x.kod === kod);
  if (!k) return;
  if (b.dataset.a === 'yazdir') {
    const n = prompt(`${k.kod} — ${k.ad}\nKaç adet basılsın?`, '1');
    if (n == null) return;
    const adet = Math.max(1, Math.min(500, Number(n) || 1));
    b.disabled = true;
    try { await printItem({ name: k.ad, price: k.fiyat, code: k.kod }, adet); toast(`${k.kod} yazdırıldı (${adet} adet)`); refresh(); }
    catch (err) { toast(err.message, true); }
    finally { b.disabled = false; }
  } else if (b.dataset.a === 'duzenle') {
    editKod = k.kod;
    $('#ad').value = k.ad;
    $('#fiyat').value = String(k.fiyat).replace('.', ',');
    $('#kod').value = k.kod;
    $('#kod').disabled = true;
    $('#adet').value = 1;
    $('#formBaslik').textContent = `Düzenle: ${k.kod}`;
    $('#yazdirBtn').textContent = '🖨 Güncelle ve Yazdır';
    $('#kodNot').textContent = 'Kod aynı kalır';
    $('#iptalBtn').hidden = false;
    drawPreview();
    $('#fiyat').focus();
    $('#fiyat').select();
  } else if (b.dataset.a === 'sil') {
    if (!confirm(`${k.kod} — ${k.ad} silinsin mi?`)) return;
    try { setState(await call('DELETE', `/api/kayit/${encodeURIComponent(k.kod)}`)); if (editKod === k.kod) resetForm(); toast('Silindi'); }
    catch (err) { toast(err.message, true); }
  }
});

// Arama + barkod okuyucu (okuyucu Enter gönderir)
$('#ara').addEventListener('input', renderList);
$('#ara').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const q = $('#ara').value.trim().toLocaleLowerCase('tr-TR');
  const k = S.kayitlar.find((x) => x.kod.toLocaleLowerCase('tr-TR') === q);
  if (k) { toast(`${k.kod} · ${k.ad} · ${fmtPrice(k.fiyat)}`); renderList(); $('#ara').select(); }
  else toast('Bu kodla kayıt yok', true);
});

// ---------- Ayarlar ----------
const dlg = $('#ayarlar');
const F = $('#ayarForm');
function fillPrinters() {
  const sel = $('#yaziciSec');
  const cur = S.ayarlar.yazici;
  const opts = printers.map((p) => p.ad);
  if (cur && !opts.includes(cur)) opts.unshift(cur);
  sel.innerHTML = `<option value="">— Yazıcı seç —</option>` + opts.map((n) => {
    const p = printers.find((x) => x.ad === n);
    const extra = p ? ` (${p.port}${p.varsayilan ? ', varsayılan' : ''})` : ' (bulunamadı)';
    return `<option value="${esc(n)}" ${n === cur ? 'selected' : ''}>${esc(n + extra)}</option>`;
  }).join('');
}
async function loadPrinters() {
  try { printers = (await call('GET', '/api/yazicilar')).yazicilar || []; }
  catch (e) { printers = []; toast('Yazıcı listesi alınamadı: ' + e.message, true); }
  renderHeader();
  if (dlg.open) fillPrinters();
}
function openSettings() {
  const a = S.ayarlar;
  for (const el of F.elements) {
    if (!el.name) continue;
    if (el.name === 'siradaki') { el.value = ''; el.placeholder = String(S.siradakiKod).replace(a.onEk, '').replace(/^0+/, '') || '1'; continue; }
    if (el.type === 'checkbox') el.checked = !!a[el.name];
    else if (el.name !== 'yazici') el.value = a[el.name];
  }
  fillPrinters();
  dlg.showModal();
  loadPrinters();
}
function formSettings() {
  const o = {};
  for (const el of F.elements) {
    if (!el.name) continue;
    if (el.name === 'siradaki') { if (el.value) o.siradaki = Number(el.value); continue; }
    o[el.name] = el.type === 'checkbox' ? el.checked : el.value;
  }
  return o;
}
async function saveSettings() {
  setState(await call('PUT', '/api/ayarlar', formSettings()));
}
$('#ayarlarBtn').onclick = openSettings;
$('#yenileBtn').onclick = loadPrinters;
$('#kapatAyar').onclick = () => dlg.close();
$('#kaydetAyar').onclick = async (e) => {
  e.preventDefault();
  try { await saveSettings(); dlg.close(); toast('Ayarlar kaydedildi'); }
  catch (err) { toast(err.message, true); }
};
$('#testBtn').onclick = async (e) => {
  const b = e.currentTarget; b.disabled = true;
  try { await saveSettings(); await printItem({}, 1, { test: true }); toast('Test etiketi gönderildi'); }
  catch (err) { toast(err.message, true); }
  finally { b.disabled = false; }
};
$('#kalibBtn').onclick = async (e) => {
  const b = e.currentTarget; b.disabled = true;
  try { await saveSettings(); await call('POST', '/api/kalibrasyon'); toast('Kalibrasyon gönderildi, yazıcı birkaç etiket ilerletecek'); }
  catch (err) { toast(err.message, true); }
  finally { b.disabled = false; }
};

// ---------- Başlat ----------
async function refresh() { try { setState(await call('GET', '/api/durum')); } catch {} }
(async () => {
  setState(await call('GET', '/api/durum'));
  await loadPrinters();
  if (!S.ayarlar.yazici) {
    const guess = printers.find((p) => /xprinter|xp-|480|490|label|etiket|tsc|tspl/i.test(p.ad + ' ' + p.surucu))
      || printers.find((p) => /^USB/i.test(p.port || ''));
    if (guess) {
      setState(await call('PUT', '/api/ayarlar', { yazici: guess.ad }));
      toast(`Yazıcı seçildi: ${guess.ad}`);
    } else {
      toast('Etiket yazıcısı bulunamadı. Yazıcıyı takıp Ayarlar\'dan seç.', true);
    }
  }
})();
