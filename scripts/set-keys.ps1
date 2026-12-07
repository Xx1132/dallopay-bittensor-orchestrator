# Asks for the three subnet API keys (input hidden) and saves them to .env (git-ignored).
# Leave a prompt empty to keep the key already saved. Run: powershell -File scripts/set-keys.ps1
$envFile = Join-Path $PSScriptRoot '..\.env'
$saved = @{}
if (Test-Path $envFile) {
  Get-Content $envFile | ForEach-Object { if ($_ -match '^\s*([A-Z0-9_]+)\s*=\s*(.*)$') { $saved[$Matches[1]] = $Matches[2] } }
}
foreach ($name in 'CHUTES_API_KEY', 'DESEARCH_API_KEY', 'BITMIND_API_KEY') {
  $secure = Read-Host "$name (Enter = keep)" -AsSecureString
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
  if ($plain) { $saved[$name] = $plain.Trim() }
}
($saved.GetEnumerator() | Sort-Object Name | ForEach-Object { "$($_.Name)=$($_.Value)" }) -join "`n" | Set-Content -Encoding utf8NoBOM -Path $envFile -ErrorAction SilentlyContinue
if (-not $?) { ($saved.GetEnumerator() | Sort-Object Name | ForEach-Object { "$($_.Name)=$($_.Value)" }) -join "`n" | Out-File -Encoding ascii $envFile }
Write-Host "Saved to .env:" (($saved.Keys | Sort-Object) -join ', ')
