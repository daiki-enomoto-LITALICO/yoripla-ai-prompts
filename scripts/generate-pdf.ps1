# index.html を印刷レイアウトで PDF に出力（Microsoft Edge ヘッドレス）
# 前提: Windows に Edge が入っていること
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$htmlPath = Join-Path $root 'index.html'
$outPath = Join-Path $root 'yoripla-ai-prompts-handout.pdf'
$uri = ([Uri]$htmlPath).AbsoluteUri

$edge = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'
if (-not (Test-Path $edge)) {
  $edge = Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'
}
if (-not (Test-Path $edge)) {
  Write-Error 'Microsoft Edge が見つかりません。'
}

& $edge --headless=new --disable-gpu --no-pdf-header-footer --print-to-pdf="$outPath" $uri
if (-not (Test-Path $outPath)) {
  Write-Error 'PDF の生成に失敗しました。'
}
Write-Host "PDF を出力しました: $outPath"
