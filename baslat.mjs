// ============================================================================
//  DSN Etiket — başlatıcı ve otomatik güncelleyici
//  Kurulu düzen (%LOCALAPPDATA%\DSN Etiket):
//    veri.json            → kayıtlar ve ayarlar (güncelleme dokunmaz)
//    node\node.exe        → imzalı Node.js
//    uygulama\            → bu program (güncellemede üzerine yazılır)
//    pencere\             → Edge pencere profili
// ============================================================================
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const APP = import.meta.dirname;
const LOCAL = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const DATA = process.env.DSN_DATA || path.join(LOCAL, 'DSN Etiket');
const INSTALLED = path.resolve(path.dirname(APP)) === path.resolve(DATA);
const PROFILE = path.join(DATA, 'pencere');
const LOG = path.join(DATA, 'baslatici.log');
const PORT = Number(process.env.DSN_PORT) || 8091;
const TAR = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
fs.mkdirSync(DATA, { recursive: true });

function log(...a) {
  try {
    if (fs.existsSync(LOG) && fs.statSync(LOG).size > 500_000) fs.renameSync(LOG, LOG + '.eski');
    fs.appendFileSync(LOG, `[${new Date().toLocaleString('tr-TR')}] ${a.join(' ')}\n`);
  } catch {}
}
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } };
const cmp = (a, b) => {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
};

// ---------- Güncelleme ----------
async function update() {
  const pkg = readJson(path.join(APP, 'package.json'));
  if (!pkg.repo) return;
  const raw = `https://raw.githubusercontent.com/${pkg.repo}/main/package.json`;
  const remote = await (await fetch(raw, { signal: AbortSignal.timeout(4000), headers: { 'User-Agent': 'DSN-Etiket' } })).json();
  if (!remote.version || cmp(remote.version, pkg.version) <= 0) return;
  log('Yeni sürüm bulundu:', pkg.version, '→', remote.version);
  const r = await fetch(`https://codeload.github.com/${pkg.repo}/tar.gz/refs/heads/main`, { signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`İndirilemedi (${r.status})`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsn-guncelle-'));
  try {
    const file = path.join(tmp, 'paket.tar.gz');
    fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    const out = path.join(tmp, 'acik');
    fs.mkdirSync(out);
    execFileSync(TAR, ['-xzf', file, '-C', out, '--strip-components=1'], { windowsHide: true });
    const np = readJson(path.join(out, 'package.json'));
    if (np.version !== remote.version || !fs.existsSync(path.join(out, 'server.mjs'))) throw new Error('Paket içeriği hatalı');
    fs.cpSync(out, APP, { recursive: true, force: true });
    log('Güncellendi:', np.version);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ---------- Pencere ----------
function edgePath() {
  return [
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(LOCAL, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ].find((p) => fs.existsSync(p));
}
function openWindow(url) {
  const edge = edgePath();
  if (!edge) {
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    return null;
  }
  return spawn(edge, [
    `--app=${url}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check',
    '--window-size=1280,860', '--hide-crash-restore-bubble', '--disable-features=Translate,msEdgeSidebarV2,msHubApps',
  ], { stdio: 'ignore' });
}
async function alive() {
  try {
    const j = await (await fetch(`http://127.0.0.1:${PORT}/api/ping`, { signal: AbortSignal.timeout(1200) })).json();
    return j.app === 'dsn-etiket';
  } catch { return false; }
}

// Ana süreç: zaten açıksa pencereyi getir; değilse güncelle → gizli arka plan sürecini başlat
async function main() {
  if (await alive()) { openWindow(`http://localhost:${PORT}`); return setTimeout(() => process.exit(0), 300); }
  if (INSTALLED) { try { await update(); } catch (e) { log('Güncelleme atlandı:', e.message); } }
  spawn(process.execPath, [path.join(APP, 'baslat.mjs'), '--child'], { detached: true, windowsHide: true, stdio: 'ignore', cwd: APP }).unref();
  setTimeout(() => process.exit(0), 200);
}

async function child() {
  try {
    const { startServer } = await import(pathToFileURL(path.join(APP, 'server.mjs')).href);
    const { url } = await startServer({ port: PORT });
    log('Çalışıyor:', url, 'sürüm', readJson(path.join(APP, 'package.json')).version);
    const win = openWindow(url);
    if (win) win.on('exit', () => { log('Pencere kapandı'); setTimeout(() => process.exit(0), 300); });
  } catch (e) {
    log('BAŞLATMA HATASI:', e?.stack || e);
    process.exit(1);
  }
}

process.on('uncaughtException', (e) => log('Beklenmeyen hata:', e?.stack || e));
if (process.argv.includes('--child')) child(); else main();
