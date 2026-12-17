// DSN Etiket — yerel sunucu (bağımlılık yok, sadece Node.js)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';

const ROOT = import.meta.dirname;
const PUBLIC = path.join(ROOT, 'public');
const LOCAL = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
export const DATA = process.env.DSN_DATA || path.join(LOCAL, 'DSN Etiket');
const DB = path.join(DATA, 'veri.json');
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

export const DEFAULTS = {
  yazici: '',
  yontem: 'ham',          // ham = doğrudan TSPL (önerilen) | gdi = Windows sürücüsü
  genislikMm: 60,
  yukseklikMm: 40,
  bosluMm: 2,             // etiketler arası boşluk
  baslik: 'DSN TEKNOLOJİ',
  onEk: 'UV',
  basamak: 3,
  paraBirimi: 'TL',
  binlikAyirici: false,
  buyukHarf: true,
  koyuluk: 8,             // 0-15
  hiz: 4,                 // inç/sn
  kaydirXMm: 0,
  kaydirYMm: 0,
  ters: false,            // 180° çevir
  tersRenk: false,        // bitmap bit polaritesi (yazıcı tamamen siyah basarsa aç)
};

// ---------- Veri ----------
function load() {
  try {
    const j = JSON.parse(fs.readFileSync(DB, 'utf8'));
    return { ayarlar: { ...DEFAULTS, ...(j.ayarlar || {}) }, siradaki: j.siradaki || 1, kayitlar: j.kayitlar || [] };
  } catch {
    return { ayarlar: { ...DEFAULTS }, siradaki: 1, kayitlar: [] };
  }
}
let db = load();
function save() {
  fs.mkdirSync(DATA, { recursive: true });
  const tmp = DB + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
  if (fs.existsSync(DB)) fs.copyFileSync(DB, DB + '.yedek');
  fs.renameSync(tmp, DB);
}
const makeCode = (n) => `${db.ayarlar.onEk || ''}${String(n).padStart(Number(db.ayarlar.basamak) || 1, '0')}`;
function nextCode() {
  // Elle girilmiş kodlarla çakışmasın
  while (db.kayitlar.some((k) => k.kod === makeCode(db.siradaki))) db.siradaki++;
  return makeCode(db.siradaki);
}

// ---------- Yazıcı ----------
const PS_SCRIPT = fs.readFileSync(path.join(ROOT, 'yazici.ps1'), 'utf8');
const PS_ENCODED = Buffer.from(PS_SCRIPT, 'utf16le').toString('base64');
function ps(env) {
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', PS_ENCODED],
      { env: { ...process.env, ...env }, windowsHide: true, timeout: 60_000, maxBuffer: 4 << 20 },
      (err, stdout) => {
        try { resolve(JSON.parse(String(stdout).trim())); }
        catch { resolve({ ok: false, hata: err?.message || 'PowerShell yanıt vermedi' }); }
      });
  });
}

function tspl(s, bits, widthBytes, height, copies, { calibrate = false } = {}) {
  const head = [
    `SIZE ${s.genislikMm} mm,${s.yukseklikMm} mm`,
    `GAP ${s.bosluMm} mm,0 mm`,
    `DIRECTION ${s.ters ? 0 : 1},0`,
    'REFERENCE 0,0',
    'OFFSET 0 mm',
    `SPEED ${s.hiz}`,
    `DENSITY ${s.koyuluk}`,
    'SET TEAR ON',
  ];
  if (calibrate) return Buffer.from([...head, 'GAPDETECT', ''].join('\r\n'), 'latin1');
  const data = Buffer.from(bits);
  if (!s.tersRenk) for (let i = 0; i < data.length; i++) data[i] = ~data[i] & 0xff; // TSPL: 0 = nokta bas
  return Buffer.concat([
    Buffer.from([...head, 'CLS', `BITMAP 0,0,${widthBytes},${height},0,`].join('\r\n'), 'latin1'),
    data,
    Buffer.from(`\r\nPRINT 1,${copies}\r\n`, 'latin1'),
  ]);
}

async function sendToPrinter(file, extraEnv) {
  const s = db.ayarlar;
  if (!s.yazici) return { ok: false, hata: 'Önce Ayarlar\'dan yazıcıyı seçin.' };
  return ps({ DSN_YAZICI: s.yazici, DSN_DOSYA: file, ...extraEnv });
}

async function print(body) {
  const s = db.ayarlar;
  const copies = Math.max(1, Math.min(500, Number(body.adet) || 1));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsn-'));
  try {
    if (s.yontem === 'gdi') {
      const png = Buffer.from(String(body.png || '').replace(/^data:image\/png;base64,/, ''), 'base64');
      const f = path.join(tmpDir, 'etiket.png');
      fs.writeFileSync(f, png);
      return await sendToPrinter(f, { DSN_ISLEM: 'gdi', DSN_GEN_MM: String(s.genislikMm), DSN_YUK_MM: String(s.yukseklikMm), DSN_ADET: String(copies) });
    }
    const bits = Buffer.from(String(body.bits || ''), 'base64');
    const wb = Number(body.widthBytes), h = Number(body.height);
    if (!wb || !h || bits.length !== wb * h) return { ok: false, hata: 'Etiket görüntüsü hatalı' };
    const f = path.join(tmpDir, 'etiket.prn');
    fs.writeFileSync(f, tspl(s, bits, wb, h, copies));
    return await sendToPrinter(f, { DSN_ISLEM: 'ham' });
  } finally {
    setTimeout(() => fs.rmSync(tmpDir, { recursive: true, force: true }), 30_000);
  }
}

async function calibrate() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsn-'));
  const f = path.join(tmpDir, 'kalibrasyon.prn');
  fs.writeFileSync(f, tspl(db.ayarlar, null, 0, 0, 0, { calibrate: true }));
  const r = await sendToPrinter(f, { DSN_ISLEM: 'ham' });
  setTimeout(() => fs.rmSync(tmpDir, { recursive: true, force: true }), 30_000);
  return r;
}

// ---------- HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png' };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
const readBody = (req) => new Promise((resolve, reject) => {
  const chunks = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > 20 << 20) { reject(new Error('Çok büyük')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(e); } });
});
const state = () => ({ surum: VERSION, ayarlar: db.ayarlar, siradakiKod: nextCode(), kayitlar: db.kayitlar });

function cleanItem(b) {
  const name = String(b.ad ?? '').trim().slice(0, 120);
  const price = typeof b.fiyat === 'number' ? b.fiyat : Number(String(b.fiyat ?? '').trim().replace(/\./g, '').replace(',', '.'));
  if (!name) throw new Error('Ürün adını yazın');
  if (b.fiyat === '' || b.fiyat == null) throw new Error('Fiyatı yazın');
  if (!Number.isFinite(price) || price < 0) throw new Error('Fiyat geçersiz');
  return { ad: name, fiyat: price };
}

async function api(req, res, url) {
  const p = url.pathname;
  const m = req.method;
  if (p === '/api/ping') return send(res, 200, { app: 'dsn-etiket', surum: VERSION });
  if (p === '/api/durum' && m === 'GET') return send(res, 200, state());
  if (p === '/api/yazicilar' && m === 'GET') return send(res, 200, await ps({ DSN_ISLEM: 'liste' }));
  const b = m === 'GET' ? {} : await readBody(req);

  if (p === '/api/ayarlar' && m === 'PUT') {
    const a = { ...db.ayarlar };
    for (const k of Object.keys(DEFAULTS)) if (k in b) a[k] = typeof DEFAULTS[k] === 'number' ? Number(b[k]) : typeof DEFAULTS[k] === 'boolean' ? !!b[k] : String(b[k]);
    if (!(a.genislikMm >= 10 && a.genislikMm <= 110) || !(a.yukseklikMm >= 10 && a.yukseklikMm <= 300)) throw new Error('Etiket ölçüsü geçersiz');
    a.koyuluk = Math.max(0, Math.min(15, Math.round(a.koyuluk)));
    a.hiz = Math.max(1, Math.min(6, Math.round(a.hiz)));
    a.basamak = Math.max(1, Math.min(8, Math.round(a.basamak)));
    db.ayarlar = a;
    if ('siradaki' in b && Number(b.siradaki) >= 1) db.siradaki = Math.floor(Number(b.siradaki));
    save();
    return send(res, 200, state());
  }
  if (p === '/api/kayit' && m === 'POST') {
    const it = cleanItem(b);
    let kod = String(b.kod ?? '').trim();
    if (kod && db.kayitlar.some((k) => k.kod === kod)) throw new Error(`${kod} kodu zaten kullanılmış`);
    if (!kod) { kod = nextCode(); db.siradaki++; }
    const rec = { kod, ...it, tarih: new Date().toISOString(), basilan: 0 };
    db.kayitlar.unshift(rec);
    save();
    return send(res, 200, { kayit: rec, ...state() });
  }
  const km = /^\/api\/kayit\/(.+)$/.exec(p);
  if (km) {
    const kod = decodeURIComponent(km[1]);
    const rec = db.kayitlar.find((k) => k.kod === kod);
    if (!rec) return send(res, 404, { hata: 'Kayıt bulunamadı' });
    if (m === 'PUT') { Object.assign(rec, cleanItem(b), { guncelleme: new Date().toISOString() }); save(); return send(res, 200, { kayit: rec, ...state() }); }
    if (m === 'DELETE') { db.kayitlar = db.kayitlar.filter((k) => k !== rec); save(); return send(res, 200, state()); }
  }
  if (p === '/api/yazdir' && m === 'POST') {
    const r = await print(b);
    if (r.ok && b.kod) {
      const rec = db.kayitlar.find((k) => k.kod === b.kod);
      if (rec) { rec.basilan = (rec.basilan || 0) + (Number(b.adet) || 1); save(); }
    }
    return send(res, r.ok ? 200 : 500, r);
  }
  if (p === '/api/kalibrasyon' && m === 'POST') { const r = await calibrate(); return send(res, r.ok ? 200 : 500, r); }
  return send(res, 404, { hata: 'Bulunamadı' });
}

export function startServer({ port = 8091, host = '127.0.0.1' } = {}) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
      const file = path.resolve(PUBLIC, rel);
      if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      fs.createReadStream(file).pipe(res);
    } catch (e) {
      send(res, 400, { hata: e.message || String(e) });
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve({ server, url: `http://localhost:${port}` }));
  });
}

// Doğrudan çalıştırılırsa (geliştirme): node server.mjs
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const port = Number(process.env.PORT) || 8091;
  startServer({ port }).then(({ url }) => console.log('DSN Etiket:', url, '| veri:', DATA));
}
