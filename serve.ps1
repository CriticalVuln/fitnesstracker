param(
  [string]$Root = $PSScriptRoot,
  [int]$Port = 4173,
  [switch]$Open
)

$mime = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".svg"  = "image/svg+xml"
  ".json" = "application/json; charset=utf-8"
  ".png"  = "image/png"
  ".jpg"  = "image/jpeg"
  ".jpeg" = "image/jpeg"
  ".webp" = "image/webp"
  ".woff2"= "font/woff2"
  ".ico"  = "image/x-icon"
}

$rootFull = [System.IO.Path]::GetFullPath($Root)
$url = "http://127.0.0.1:$Port/"

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
try {
  $listener.Start()
} catch {
  Write-Host ""
  Write-Host "Could not start on port $Port (it may already be running)." -ForegroundColor Yellow
  Write-Host "Try opening $url in your browser, or run with a different port:"
  Write-Host "  .\serve.ps1 -Port 4174" -ForegroundColor Cyan
  Write-Host ""
  exit 1
}

Write-Host ""
Write-Host "  Cadence is running at: $url" -ForegroundColor Green
Write-Host "  Serving folder:        $rootFull"
Write-Host "  Caching disabled — just refresh your browser (F5) after editing files."
Write-Host "  Press Ctrl+C or close this window to stop the server." -ForegroundColor DarkGray
Write-Host ""

if ($Open) {
  Start-Process $url
}

try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
      $stream = $client.GetStream()
      $stream.ReadTimeout = 3000
      $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
      $reqLine = $reader.ReadLine()
      if ([string]::IsNullOrWhiteSpace($reqLine)) { continue }
      while ($true) {
        $hdr = $reader.ReadLine()
        if ($null -eq $hdr -or $hdr -eq "") { break }
      }
      $parts = $reqLine.Split(" ")
      $method = if ($parts.Length -ge 1) { $parts[0].ToUpperInvariant() } else { "GET" }
      $rawTarget = if ($parts.Length -ge 2) { $parts[1] } else { "/" }
      $pathOnly = $rawTarget.Split("?")[0]
      $reqPath = [System.Uri]::UnescapeDataString($pathOnly)
      if ($reqPath -eq "/" -or [string]::IsNullOrWhiteSpace($reqPath)) { $reqPath = "/index.html" }
      $rel = $reqPath.TrimStart("/").Replace("/", "\")
      $full = [System.IO.Path]::GetFullPath((Join-Path $rootFull $rel))

      if ($full.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $full -PathType Leaf)) {
        $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
        $ct = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { "application/octet-stream" }
        $body = [System.IO.File]::ReadAllBytes($full)
        $headers = "HTTP/1.1 200 OK`r`nContent-Type: $ct`r`nContent-Length: $($body.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n"
      } else {
        $body = [System.Text.Encoding]::UTF8.GetBytes("Not Found")
        $headers = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n"
      }
      $hBytes = [System.Text.Encoding]::ASCII.GetBytes($headers)
      $stream.Write($hBytes, 0, $hBytes.Length)
      if ($method -ne "HEAD") {
        $stream.Write($body, 0, $body.Length)
      }
      $stream.Flush()
    } catch {
      # Ignore aborted client connections
    } finally {
      $client.Close()
    }
  }
} finally {
  $listener.Stop()
}
