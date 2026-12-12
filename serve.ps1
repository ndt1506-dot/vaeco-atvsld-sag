# Web server nho chay app tren may (khong can cai them gi). Dung boi CHAY_TREN_MAY.bat
param([int]$Port = 5500)
$root = [IO.Path]::GetFullPath((Split-Path -Parent $MyInvocation.MyCommand.Path)).TrimEnd('\') + '\'
$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'; '.webmanifest' = 'application/manifest+json'; '.svg' = 'image/svg+xml'
  '.png' = 'image/png'; '.webp' = 'image/webp'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.ico' = 'image/x-icon'
  '.txt' = 'text/plain; charset=utf-8'; '.md' = 'text/plain; charset=utf-8'; '.gs' = 'text/plain; charset=utf-8'
}
# Thu cong 5500; neu dang ban (cua so khac, VS Code Live Server...) thi tu chuyen sang cong ke tiep
$listener = $null
for ($p = $Port; $p -lt $Port + 20; $p++) {
  $l = New-Object System.Net.HttpListener
  $l.Prefixes.Add("http://localhost:$p/")
  try { $l.Start(); $listener = $l; $Port = $p; break } catch { $l.Close() }
}
if (-not $listener) {
  Write-Host "Khong mo duoc cong nao tu $Port den $($Port + 19). Dong bot cac cua so dang chay app roi thu lai." -ForegroundColor Red
  Read-Host "Nhan Enter de thoat"; exit 1
}
Write-Host ""
Write-Host "  App dang chay tai:  http://localhost:$Port/" -ForegroundColor Green
Write-Host "  Sua file xong -> bam F5 tren trinh duyet de thay thay doi."
Write-Host "  Dong cua so nay de tat app."
Write-Host ""
Start-Process "http://localhost:$Port/"
while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $res = $ctx.Response
  try {
    $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
    if ($rel -eq '') { $rel = 'index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $root $rel))
    $blocked = $rel -like '.git*' -or $rel -like '*.local.txt'
    if ($blocked -or -not $file.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $file -PathType Leaf)) {
      $res.StatusCode = 404
      $bytes = [Text.Encoding]::UTF8.GetBytes('404 - khong tim thay ' + $rel)
      $res.ContentType = 'text/plain; charset=utf-8'
    } else {
      $bytes = [IO.File]::ReadAllBytes($file)
      $ext = [IO.Path]::GetExtension($file).ToLower()
      if ($mime.ContainsKey($ext)) { $res.ContentType = $mime[$ext] } else { $res.ContentType = 'application/octet-stream' }
    }
    $res.Headers.Add('Cache-Control', 'no-store')
    $res.ContentLength64 = $bytes.Length
    $res.OutputStream.Write($bytes, 0, $bytes.Length)
    Write-Host ("{0}  {1}  /{2}" -f (Get-Date -Format 'HH:mm:ss'), $res.StatusCode, $rel)
  } catch {
    Write-Host ("Loi: " + $_.Exception.Message) -ForegroundColor Yellow
  } finally { $res.Close() }
}
