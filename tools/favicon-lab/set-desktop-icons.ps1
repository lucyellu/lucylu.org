# Point two Desktop shortcuts at the rounded LL tiles. Changes only each shortcut's icon, nothing else.
#   lucylu.org.lnk  -> terracotta tile
#   Favicon Lab.lnk -> bone tile
$icons = 'L:\Projects\lucylu.org\assets\images\favicon-candidates'
$map = [ordered]@{
  'lucylu.org'  = "$icons\ll-terracotta-desktop.ico"
  'Favicon Lab' = "$icons\ll-bone-desktop.ico"
}
$shell = New-Object -ComObject WScript.Shell
foreach ($name in $map.Keys) {
  $path = Join-Path ([Environment]::GetFolderPath('Desktop')) "$name.lnk"
  if (-not (Test-Path $path)) { Write-Warning "Not found: $path"; continue }
  $lnk = $shell.CreateShortcut($path)
  Write-Host "$name : $($lnk.IconLocation)  ->  $($map[$name]),0"
  $lnk.IconLocation = "$($map[$name]),0"
  $lnk.Save()
}
ie4uinit.exe -show   # ask Explorer to refresh icons
