$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$electron = Join-Path $root 'node_modules\electron\dist\electron.exe'
$appDir = Join-Path $root 'apps\desktop'

if (-not (Test-Path $electron)) {
  throw "Electron is not installed. Run: npm install --workspace=apps/desktop"
}

$desktop = [Environment]::GetFolderPath('Desktop')
$shortcutPath = Join-Path $desktop 'MyStudy.lnk'

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $electron
$shortcut.Arguments = '"' + $appDir + '"'
$shortcut.WorkingDirectory = $root
$shortcut.IconLocation = "$electron,0"
$shortcut.Description = 'MyStudy - personal learning platform'
$shortcut.Save()

Write-Output "Created $shortcutPath"
