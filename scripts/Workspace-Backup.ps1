param(
 [Parameter(Mandatory)][ValidateSet('Backup','Restore')][string]$Mode,
 [Parameter(Mandatory)][string]$Source,
 [Parameter(Mandatory)][string]$Destination
)
$ErrorActionPreference = 'Stop'
if (Get-Process -Name Traverse -ErrorAction SilentlyContinue) { throw 'Close Traverse before backing up or restoring a workspace' }
$sourceRoot = (Resolve-Path -LiteralPath $Source).Path.TrimEnd('\','/')
$destinationRoot = [IO.Path]::GetFullPath($Destination).TrimEnd('\','/')
if ($destinationRoot.Equals($sourceRoot,[StringComparison]::OrdinalIgnoreCase) -or $destinationRoot.StartsWith($sourceRoot+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) { throw 'Destination must be outside the source workspace' }
if (Test-Path -LiteralPath $destinationRoot) { throw 'Choose a new destination; existing files will never be overwritten' }
if ((Get-Item -LiteralPath $sourceRoot).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Symbolic workspace roots are not accepted' }
$entries = @(Get-ChildItem -LiteralPath $sourceRoot -Recurse -Force)
if ($entries | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint }) { throw 'Symbolic links are not accepted in a workspace backup' }
if (-not (Test-Path -LiteralPath (Join-Path $sourceRoot 'workspace.enc'))) { throw 'workspace.enc is missing' }
if ($Mode -eq 'Restore') {
 $manifest = Get-Content -LiteralPath (Join-Path $sourceRoot 'TraverseBackup.json') -Raw | ConvertFrom-Json
 if ($manifest.version -ne 1) { throw 'Unsupported backup format' }
 $actualFiles = @($entries | Where-Object { -not $_.PSIsContainer -and [IO.Path]::GetRelativePath($sourceRoot,$_.FullName) -ne 'TraverseBackup.json' })
 if ($actualFiles.Count -ne $manifest.files.Count) { throw 'Backup inventory changed' }
 $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
 foreach ($entry in $manifest.files) {
  if (-not $seen.Add($entry.path)) { throw 'Duplicate backup entry' }
  if ($entry.sha256 -notmatch '^[a-fA-F0-9]{64}$') { throw 'Invalid backup digest' }
  if ([IO.Path]::IsPathRooted($entry.path) -or $entry.path -match '(^|[\/])\.\.([\/]|$)|:') { throw 'Unsafe backup path' }
  $full = [IO.Path]::GetFullPath((Join-Path $sourceRoot $entry.path))
  if (-not $full.StartsWith($sourceRoot+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) { throw 'Backup path escaped root' }
  if ((Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash -ne $entry.sha256) { throw "Backup file changed: $($entry.path)" }
 }
}
New-Item -ItemType Directory -Path $destinationRoot | Out-Null
Set-Acl -LiteralPath $destinationRoot -AclObject (Get-Acl -LiteralPath $sourceRoot)
foreach ($entry in Get-ChildItem -LiteralPath $sourceRoot -Force) {
 if ($entry.Name -ne 'TraverseBackup.json') { Copy-Item -LiteralPath $entry.FullName -Destination $destinationRoot -Recurse -Force }
}
if ($Mode -eq 'Backup') {
 $files = @(Get-ChildItem -LiteralPath $destinationRoot -File -Recurse -Force | ForEach-Object { [pscustomobject]@{path=[IO.Path]::GetRelativePath($destinationRoot,$_.FullName);sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash} })
 [pscustomobject]@{version=1;createdAt=[DateTime]::UtcNow.ToString('o');files=$files;notice='Integrity inventory, not publisher authentication. Same OS account is required to decrypt metadata. Source files need access-controlled backup storage.'} | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $destinationRoot 'TraverseBackup.json') -Encoding utf8
}
[pscustomobject]@{Status='Completed';Mode=$Mode;Files=@(Get-ChildItem -LiteralPath $destinationRoot -File -Recurse -Force).Count;Destination=$destinationRoot}
