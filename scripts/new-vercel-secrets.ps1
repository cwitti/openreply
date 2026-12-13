# Erzeugt die Zufalls-Secrets fuer OpenReply und legt sie als .env-Block in die
# Zwischenablage. In Vercel: Project > Settings > Environment Variables, in das
# Feld "Key" einfuegen (Strg+V) - Vercel verteilt die Zeilen automatisch.
# Nichts wird auf die Platte geschrieben.
#
# WICHTIG: ENCRYPTION_KEY danach nie mehr aendern, sonst lassen sich die
# gespeicherten Instagram-Tokens nicht mehr entschluesseln.

function New-HexSecret([int]$bytes) {
  $b = New-Object byte[] $bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  -join ($b | ForEach-Object { $_.ToString('x2') })
}

$block = @"
NEXTAUTH_SECRET=$(New-HexSecret 32)
CRON_SECRET=$(New-HexSecret 32)
ENCRYPTION_KEY=$(New-HexSecret 32)
WEBHOOK_VERIFY_TOKEN=$(New-HexSecret 16)
"@

Set-Clipboard -Value $block
Write-Host "4 Secrets erzeugt und in die Zwischenablage kopiert:" -ForegroundColor Green
Write-Host "NEXTAUTH_SECRET, CRON_SECRET, ENCRYPTION_KEY, WEBHOOK_VERIFY_TOKEN"
Write-Host "Jetzt in Vercel unter Settings > Environment Variables einfuegen (Production)."
