# DSN Etiket - yazici yardimcisi. Sunucu bunu -EncodedCommand ile calistirir; parametreler ortam degiskenlerinden gelir.
#   DSN_ISLEM  = liste | ham | gdi
#   DSN_YAZICI = yazici adi
#   DSN_DOSYA  = ham: TSPL komut dosyasi, gdi: PNG dosyasi
#   DSN_GEN_MM, DSN_YUK_MM, DSN_ADET = gdi icin etiket olcusu ve adet
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false

function Cikis($o) { [Console]::Out.Write(($o | ConvertTo-Json -Compress -Depth 4)); exit 0 }

try {
  switch ($env:DSN_ISLEM) {
    'liste' {
      $list = @(Get-CimInstance Win32_Printer | ForEach-Object {
        [pscustomobject]@{ ad = $_.Name; surucu = $_.DriverName; port = $_.PortName; varsayilan = [bool]$_.Default; cevrimdisi = [bool]$_.WorkOffline }
      })
      Cikis @{ ok = $true; yazicilar = $list }
    }
    'ham' {
      if (-not ('DsnRaw' -as [type])) {
        Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class DsnRaw {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO { public string pDocName; public string pOutputFile; public string pDataType; }
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool OpenPrinter(string n, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] static extern int StartDocPrinter(IntPtr h, int level, [In] DOCINFO di);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool WritePrinter(IntPtr h, byte[] b, int n, out int w);
  public static void Send(string printer, byte[] data) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) throw new Exception("Yazici acilamadi (" + Marshal.GetLastWin32Error() + ")");
    try {
      DOCINFO di = new DOCINFO(); di.pDocName = "DSN Etiket"; di.pDataType = "RAW";
      if (StartDocPrinter(h, 1, di) == 0) throw new Exception("Yazdirma baslatilamadi (" + Marshal.GetLastWin32Error() + ")");
      try {
        StartPagePrinter(h);
        int w;
        if (!WritePrinter(h, data, data.Length, out w) || w != data.Length) throw new Exception("Veri yaziciya gonderilemedi (" + Marshal.GetLastWin32Error() + ")");
        EndPagePrinter(h);
      } finally { EndDocPrinter(h); }
    } finally { ClosePrinter(h); }
  }
}
'@
      }
      [DsnRaw]::Send($env:DSN_YAZICI, [IO.File]::ReadAllBytes($env:DSN_DOSYA))
      Cikis @{ ok = $true }
    }
    'gdi' {
      Add-Type -AssemblyName System.Drawing
      $img = [Drawing.Image]::FromFile($env:DSN_DOSYA)
      $w = [int][Math]::Round([double]$env:DSN_GEN_MM / 25.4 * 100)
      $h = [int][Math]::Round([double]$env:DSN_YUK_MM / 25.4 * 100)
      $pd = New-Object Drawing.Printing.PrintDocument
      $pd.DocumentName = 'DSN Etiket'
      $pd.PrinterSettings.PrinterName = $env:DSN_YAZICI
      if (-not $pd.PrinterSettings.IsValid) { throw 'Yazici bulunamadi' }
      $pd.PrinterSettings.Copies = [int16]$env:DSN_ADET
      $pd.DefaultPageSettings.PaperSize = New-Object Drawing.Printing.PaperSize('DSN', $w, $h)
      $pd.DefaultPageSettings.Margins = New-Object Drawing.Printing.Margins(0, 0, 0, 0)
      $pd.DefaultPageSettings.Landscape = $false
      $pd.OriginAtMargins = $false
      $pd.add_PrintPage({
        param($s, $e)
        $e.Graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
        $e.Graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
        $hx = $e.PageSettings.HardMarginX; $hy = $e.PageSettings.HardMarginY
        $e.Graphics.DrawImage($img, [single](-$hx), [single](-$hy), [single]$w, [single]$h)
        $e.HasMorePages = $false
      })
      $pd.Print()
      $img.Dispose()
      Cikis @{ ok = $true }
    }
    default { throw "Bilinmeyen islem: $($env:DSN_ISLEM)" }
  }
} catch {
  $ex = $_.Exception
  while ($ex.InnerException) { $ex = $ex.InnerException }
  $msg = $ex.Message
  if ($msg -match '\((1801|1797)\)') { $msg = "Yazici bulunamadi: '$($env:DSN_YAZICI)'. Yazici takili ve acik mi? Ayarlar'dan tekrar secin." }
  Cikis @{ ok = $false; hata = $msg }
}
