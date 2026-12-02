$ErrorActionPreference = 'Stop'
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { throw 'Node.js 18 or newer is required. Install Node.js, then rerun this command.' }

$tempFile = Join-Path ([IO.Path]::GetTempPath()) ("alharih-setup-$([guid]::NewGuid().ToString('N')).mjs")
try {
    Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/ALHarih/alharih-llm-guide/main/setup.mjs' -OutFile $tempFile
    & node $tempFile
    if ($LASTEXITCODE -ne 0) { throw "ALHarih LLM setup exited with code $LASTEXITCODE." }
}
finally {
    Remove-Item -LiteralPath $tempFile -Force -ErrorAction SilentlyContinue
}
