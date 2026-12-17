# ============================================================================
#  DSN ETIKET - Kurulum
#  PowerShell'e su satiri yapistirin:
#    irm https://raw.githubusercontent.com/alangpt2/dsn-etiket/main/kur.ps1 | iex
#  - Kayitlara ve ayarlara (veri.json) dokunmaz. Tekrar calistirmak guvenlidir (= guncelleme).
#  - Node.js'i resmi sitesinden indirir ve dijital imzasini dogrular. Yonetici yetkisi gerekmez.
# ============================================================================
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo = 'alangpt2/dsn-etiket'
$Data = Join-Path $env:LOCALAPPDATA 'DSN Etiket'
$App = Join-Path $Data 'uygulama'
$NodeDir = Join-Path $Data 'node'
$node = Join-Path $NodeDir 'node.exe'

function Adim($m) { Write-Host "  > $m" -ForegroundColor Gray }
function ImzaTamam($f) {
  $sig = Get-AuthenticodeSignature $f
  return ($sig.Status -eq 'Valid' -and $sig.SignerCertificate.Subject -match 'OpenJS Foundation')
}

Write-Host ''
Write-Host '  =============================================' -ForegroundColor White
Write-Host '     DSN ETIKET  -  Kurulum' -ForegroundColor White
Write-Host '  =============================================' -ForegroundColor White
Write-Host ''

try {
  New-Item -ItemType Directory -Force $App, $NodeDir | Out-Null

  # 1) Node.js
  if (-not (Test-Path $node)) {
    $vuslatNode = Join-Path $env:LOCALAPPDATA 'Vuslat GSM\uygulama\node\node.exe'
    if ((Test-Path $vuslatNode) -and (ImzaTamam $vuslatNode)) {
      Adim 'Node.js Vuslat GSM kurulumundan kopyalaniyor...'
      Copy-Item $vuslatNode $node -Force
    } else {
      Adim 'Node.js indiriliyor (yaklasik 80 MB)...'
      $tmp = "$node.indir"
      Invoke-WebRequest 'https://nodejs.org/dist/latest-v24.x/win-x64/node.exe' -OutFile $tmp -UseBasicParsing
      if (-not (ImzaTamam $tmp)) { Remove-Item $tmp -Force; throw 'Node.js dijital imzasi dogrulanamadi, kurulum durduruldu.' }
      Move-Item $tmp $node -Force
    }
  } else { Adim 'Node.js zaten kurulu.' }

  # 2) Program dosyalari
  Adim 'DSN Etiket indiriliyor...'
  $pkg = Join-Path $env:TEMP 'dsn-etiket.tar.gz'
  Invoke-WebRequest "https://codeload.github.com/$Repo/tar.gz/refs/heads/main" -OutFile $pkg -UseBasicParsing
  $tmpDir = Join-Path $env:TEMP 'dsn-etiket-kurulum'
  if (Test-Path $tmpDir) { Remove-Item $tmpDir -Recurse -Force }
  New-Item -ItemType Directory -Force $tmpDir | Out-Null
  & "$env:SystemRoot\System32\tar.exe" -xzf $pkg -C $tmpDir --strip-components=1
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path (Join-Path $tmpDir 'server.mjs'))) { throw 'Paket acilamadi.' }
  # Calisan program varsa kapat (sadece DSN Etiket'in kendi Node'u)
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.ExecutablePath -eq $node } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Copy-Item (Join-Path $tmpDir '*') $App -Recurse -Force
  Remove-Item $tmpDir -Recurse -Force
  Remove-Item $pkg -Force
  $ver = ((Get-Content (Join-Path $App 'package.json') -Raw -Encoding UTF8) | ConvertFrom-Json).version

  # 3) Kisayollar
  Adim 'Kisayollar olusturuluyor...'
  $sh = New-Object -ComObject WScript.Shell
  $places = @([Environment]::GetFolderPath('Desktop'), (Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs'))
  foreach ($dir in $places) {
    $lnk = $sh.CreateShortcut((Join-Path $dir 'DSN Etiket.lnk'))
    $lnk.TargetPath = $node
    $lnk.Arguments = '"' + (Join-Path $App 'baslat.mjs') + '"'
    $lnk.WorkingDirectory = $App
    $lnk.IconLocation = (Join-Path $App 'simge.ico') + ',0'
    $lnk.WindowStyle = 7
    $lnk.Description = 'DSN Etiket - barkodlu fiyat etiketi'
    $lnk.Save()
  }

  Write-Host ''
  Write-Host "  Kurulum tamamlandi: DSN Etiket $ver" -ForegroundColor Green
  Write-Host '  Masaustundeki "DSN Etiket" simgesiyle acabilirsiniz. Program simdi aciliyor...' -ForegroundColor Green
  Write-Host ''
  Start-Process $node -ArgumentList ('"' + (Join-Path $App 'baslat.mjs') + '"') -WorkingDirectory $App -WindowStyle Hidden
}
catch {
  Write-Host ''
  Write-Host "  KURULUM HATASI: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host ''
}
