$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$serviceDirectory = Join-Path $root 'backend\valuation_accural'
$logDirectory = Join-Path $root 'app_logs\live-u1-bb-ba-ak-u2-20261111-1255'
$logPath = Join-Path $logDirectory 'valuation.log'

if ([string]::IsNullOrWhiteSpace($env:SPRING_PROFILES_ACTIVE)) {
    $env:SPRING_PROFILES_ACTIVE = 'demo'
}

New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
Set-Location $serviceDirectory
& .\mvnw.cmd spring-boot:run 2>&1 | Tee-Object -Append -FilePath $logPath
exit $LASTEXITCODE
