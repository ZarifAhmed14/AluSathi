param([switch]$SkipSync)
$ErrorActionPreference = 'Stop'
$releasePrivate = 'D:\AluSathi-private\android'
$releaseKey = Join-Path $releasePrivate 'alusathi-release.p12'
$releaseCredential = Join-Path $releasePrivate 'signing-password.xml'
New-Item -ItemType Directory -Path $releasePrivate -Force | Out-Null
$releaseUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
& icacls $releasePrivate /inheritance:r /grant:r "${releaseUser}:(OI)(CI)F" 'SYSTEM:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not protect the signing directory.' }
$env:JAVA_HOME = 'D:\Android\jdk'
$previousDebugWebView = $env:ALUSATHI_DEBUG_WEBVIEW
$env:ALUSATHI_DEBUG_WEBVIEW = 'false'
try {
    if (!(Test-Path -LiteralPath $releaseKey)) {
        if (Test-Path -LiteralPath $releaseCredential) { throw 'Signing key missing; restore it instead of replacing the app identity.' }
        $releaseBytes = New-Object byte[] 36
        [System.Security.Cryptography.RandomNumberGenerator]::Fill($releaseBytes)
        $releasePassword = [Convert]::ToBase64String($releaseBytes)
        $releaseSecure = ConvertTo-SecureString -String $releasePassword -AsPlainText -Force
        [PSCredential]::new('alusathi-release', $releaseSecure) | Export-Clixml -LiteralPath $releaseCredential
        $env:ALUSATHI_KEYSTORE_PASSWORD = $releasePassword
        & "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -keystore $releaseKey -storetype PKCS12 -alias alusathi-release -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=AluSathi, OU=Android, O=AluSathi, C=BD' -storepass:env ALUSATHI_KEYSTORE_PASSWORD -keypass:env ALUSATHI_KEYSTORE_PASSWORD
        if ($LASTEXITCODE -ne 0) { throw 'Release key generation failed.' }
    }
    $env:ALUSATHI_KEYSTORE = $releaseKey
    $env:ALUSATHI_KEYSTORE_PASSWORD = (Import-Clixml -LiteralPath $releaseCredential).GetNetworkCredential().Password
    Push-Location (Split-Path $PSScriptRoot -Parent)
    try {
        if (!$SkipSync) { & npm.cmd run mobile:sync:android; if ($LASTEXITCODE -ne 0) { throw 'Android asset sync failed.' } }
        $nativeConfig = Get-Content -Raw -LiteralPath 'android/app/src/main/assets/capacitor.config.json' | ConvertFrom-Json
        if ($nativeConfig.android.webContentsDebuggingEnabled -ne $false) { throw 'Release WebView debugging must be disabled. Sync Android assets again.' }
        & node scripts/android-build.mjs --release
        if ($LASTEXITCODE -ne 0) { throw 'Release build failed.' }
        & node scripts/verify-android-release.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Release security verification failed.' }
    } finally { Pop-Location }
} finally {
    Remove-Item Env:ALUSATHI_KEYSTORE_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:ALUSATHI_KEYSTORE -ErrorAction SilentlyContinue
    $releasePassword = $null; $releaseSecure = $null
    if ($null -eq $previousDebugWebView) { Remove-Item Env:ALUSATHI_DEBUG_WEBVIEW -ErrorAction SilentlyContinue } else { $env:ALUSATHI_DEBUG_WEBVIEW = $previousDebugWebView }
}
