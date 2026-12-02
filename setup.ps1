$ErrorActionPreference = 'Stop'
$baseUrl = 'https://alharih.com/api/llm/v1'
$configDir = Join-Path $HOME '.config\alharih'
$configFile = Join-Path $configDir 'llm-env.ps1'

$secureKey = Read-Host 'ALHarih inference API key' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
try {
    $apiKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    if ([string]::IsNullOrWhiteSpace($apiKey)) { throw 'No key entered; nothing changed.' }
    $headers = @{ Authorization = "Bearer $apiKey" }
    $null = Invoke-RestMethod -Uri "$baseUrl/models" -Headers $headers -Method Get -TimeoutSec 20

    New-Item -ItemType Directory -Path $configDir -Force | Out-Null
    $quotedKey = $apiKey.Replace("'", "''")
    $config = @"
`$env:ALHARIH_API_KEY = '$quotedKey'
`$env:OPENAI_API_KEY = '$quotedKey'
`$env:OPENAI_BASE_URL = '$baseUrl'
`$env:ALHARIH_MODEL = 'claude-haiku-4-5-20251001'
"@
    Set-Content -LiteralPath $configFile -Value $config -Encoding utf8
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    & icacls.exe $configFile /inheritance:r /grant:r "${identity}:(F)" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not restrict the credential file to your Windows account.' }

    $profilePath = $PROFILE.CurrentUserAllHosts
    $profileDir = Split-Path -Parent $profilePath
    New-Item -ItemType Directory -Path $profileDir -Force | Out-Null
    if (-not (Test-Path -LiteralPath $profilePath)) { New-Item -ItemType File -Path $profilePath -Force | Out-Null }
    $loader = ". '$configFile'"
    if (-not (Select-String -LiteralPath $profilePath -SimpleMatch $loader -Quiet)) {
        Add-Content -LiteralPath $profilePath -Value "`n# ALHarih LLM API environment`n$loader" -Encoding utf8
    }
    . $configFile
    Write-Output "Validated ALHarih API access. Credentials saved with account-only permissions at $configFile"
    Write-Output 'Open a new PowerShell terminal to load the shared environment in future sessions.'
    Write-Output 'This prepares credentials only; use a client profile below for each app. It does not reconfigure unsupported protocols.'
}
finally {
    if ($bstr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
    Remove-Variable apiKey, secureKey, headers, quotedKey -ErrorAction SilentlyContinue
}
