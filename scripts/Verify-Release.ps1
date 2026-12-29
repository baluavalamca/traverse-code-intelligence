param(
 [Parameter(Mandatory)][string]$Executable,
 [Parameter(Mandatory)][string]$ExpectedThumbprint,
 [Parameter(Mandatory)][string]$ExpectedVersion
)
$ErrorActionPreference = 'Stop'
$resolved = (Resolve-Path -LiteralPath $Executable).Path
if ([IO.Path]::GetExtension($resolved) -ne '.exe') { throw 'Select a Windows executable' }
if ($ExpectedThumbprint -notmatch '^[a-fA-F0-9]{40,64}$') { throw 'Provide the publisher certificate thumbprint through a trusted channel' }
$signature = Get-AuthenticodeSignature -LiteralPath $resolved
if ($signature.Status -ne 'Valid') { throw "Executable signature rejected: $($signature.Status)" }
if ($signature.SignerCertificate.Thumbprint -ne $ExpectedThumbprint) { throw 'Unexpected publisher certificate' }
$version = (Get-Item -LiteralPath $resolved).VersionInfo.ProductVersion
if ($version -ne $ExpectedVersion) { throw "Unexpected product version: $version" }
[pscustomobject]@{ Status='Verified'; Version=$version; SHA256=(Get-FileHash -LiteralPath $resolved -Algorithm SHA256).Hash; Publisher=$signature.SignerCertificate.Subject }
