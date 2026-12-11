[CmdletBinding()]
param(
  [string]$InterfaceAlias = 'Wi-Fi'
)

$ErrorActionPreference = 'Stop'
$addresses = @(Get-NetIPAddress -InterfaceAlias $InterfaceAlias -AddressFamily IPv4 -AddressState Preferred |
  Where-Object { $_.IPAddress -notmatch '^(127|169\.254)\.' })
if ($addresses.Count -ne 1) {
  throw "Expected one IPv4 address on interface '$InterfaceAlias'; found $($addresses.Count)."
}

$certificateDir = Join-Path $env:LOCALAPPDATA 'Boozer\dev-local'
$key = Join-Path $certificateDir 'server-key.pem'
$certificate = Join-Path $certificateDir 'server-cert.pem'
if (-not (Test-Path -LiteralPath $key) -or -not (Test-Path -LiteralPath $certificate)) {
  throw "Development HTTPS certificate is missing from $certificateDir."
}

$next = Join-Path $PSScriptRoot '..\node_modules\next\dist\bin\next'
& node $next dev --hostname $addresses[0].IPAddress --port 3443 --experimental-https --experimental-https-key $key --experimental-https-cert $certificate
exit $LASTEXITCODE
