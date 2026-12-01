param([string]$EmailRemitente)
$ErrorActionPreference = 'Stop'
$backendDir = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $backendDir
$email = if ($EmailRemitente) { $EmailRemitente.Trim().ToLowerInvariant() } else { (Read-Host 'Gmail que enviará los códigos').Trim().ToLowerInvariant() }
if ($email -notmatch '^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$') { throw 'Correo inválido.' }
Write-Host 'Usa una contraseña de aplicación de Google de 16 letras, no tu contraseña habitual.'
$secret = Read-Host 'Contraseña de aplicación (entrada oculta)' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try {
  $appPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer).Replace(' ', '')
  if ($appPassword -notmatch '^[a-zA-Z]{16}$') { throw 'La contraseña de aplicación debe contener 16 letras.' }
  $envPath = Join-Path $backendDir '.env'
  $contents = [IO.File]::ReadAllText($envPath)
  $backupDir = Join-Path $backendDir '.local-backups'
  [IO.Directory]::CreateDirectory($backupDir) | Out-Null
  Copy-Item -LiteralPath $envPath -Destination (Join-Path $backupDir ('env-antes-gmail-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.env'))
  $settings = @{EMAIL_PROVIDER='smtp'; SMTP_HOST='smtp.gmail.com'; SMTP_PORT='465'; SMTP_SECURE='true'; SMTP_USER=$email; SMTP_FROM=$email; SMTP_PASSWORD=$appPassword}
  foreach ($key in $settings.Keys) {
    $line = $key + '=' + $settings[$key]
    $pattern = '(?m)^' + [Regex]::Escape($key) + '=.*$'
    if ([Regex]::IsMatch($contents, $pattern)) { $contents = [Regex]::Replace($contents, $pattern, [Text.RegularExpressions.MatchEvaluator]{ param($m) $line }.GetNewClosure()) }
    else { $contents += "`n" + $line }
  }
  [IO.File]::WriteAllText($envPath, $contents.TrimEnd() + "`n", [Text.UTF8Encoding]::new($false))
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  $appPassword = $null; $settings = $null; $secret = $null; $contents = $null
}
& node scripts/verificar-correo.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
# Nodemon watches source, not .env: this triggers the local backend to reload configuration.
(Get-Item -LiteralPath (Join-Path $backendDir 'src/server.js')).LastWriteTime = Get-Date
Write-Host 'Configuración guardada en .env privado. El backend local recargará los datos de Gmail.'
Write-Host 'Si el servidor se ejecuta con npm start, reinícialo manualmente.'
