Add-Type -AssemblyName System.Drawing

$Dir      = $PSScriptRoot
$IconPath = Join-Path $Dir 'favicon-lab.ico'
$BatPath  = Join-Path $Dir 'launch-favicon-lab.bat'
$LinkName = 'Favicon Lab.lnk'
$LinkPath = Join-Path ([Environment]::GetFolderPath('Desktop')) $LinkName

# -- Draw 256x256 icon: dusk sky tile, gold sun setting into dark water --
$size = 256
$bmp  = New-Object System.Drawing.Bitmap $size, $size
$g    = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'

$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$r = 56; $x = 4; $y = 4; $w = 248
$path.AddArc($x, $y, $r, $r, 180, 90)
$path.AddArc($x + $w - $r, $y, $r, $r, 270, 90)
$path.AddArc($x + $w - $r, $y + $w - $r, $r, $r, 0, 90)
$path.AddArc($x, $y + $w - $r, $r, $r, 90, 90)
$path.CloseFigure()
$g.SetClip($path)

$p0  = New-Object System.Drawing.Point 0, 0
$p1  = New-Object System.Drawing.Point 0, 170
$sky = New-Object System.Drawing.Drawing2D.LinearGradientBrush $p0, $p1, ([System.Drawing.Color]::FromArgb(255, 43, 58, 85)), ([System.Drawing.Color]::FromArgb(255, 233, 168, 138))
$g.FillRectangle($sky, 0, 0, 256, 170)
$g.FillEllipse((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 242, 217, 140))), 72, 104, 112, 112)
$g.FillRectangle((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 20, 32, 30))), 0, 160, 256, 96)
$pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(200, 242, 217, 140)), 10
$pen.StartCap = 'Round'; $pen.EndCap = 'Round'
$g.DrawLine($pen, 80, 188, 176, 188)
$g.DrawLine($pen, 100, 214, 156, 214)
$g.Dispose()

# -- Wrap PNGs into a multi-size ICO (16/32/48/256) --
$sizes  = 16, 32, 48, 256
$frames = foreach ($s in $sizes) {
    $f  = New-Object System.Drawing.Bitmap $s, $s
    $fg = [System.Drawing.Graphics]::FromImage($f)
    $fg.InterpolationMode = 'HighQualityBicubic'
    $fg.PixelOffsetMode   = 'HighQuality'
    $fg.DrawImage($bmp, 0, 0, $s, $s)
    $fg.Dispose()
    $ms = New-Object System.IO.MemoryStream
    $f.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $f.Dispose()
    ,$ms.ToArray()
}
$bmp.Dispose()

if (Test-Path $IconPath) { Remove-Item $IconPath -Force }
$fs = New-Object System.IO.FileStream $IconPath, 'Create'
$bw = New-Object System.IO.BinaryWriter $fs
$bw.Write([uint16]0); $bw.Write([uint16]1); $bw.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
    $dim = if ($sizes[$i] -ge 256) { 0 } else { $sizes[$i] }
    $bw.Write([byte]$dim); $bw.Write([byte]$dim); $bw.Write([byte]0); $bw.Write([byte]0)
    $bw.Write([uint16]1); $bw.Write([uint16]32)
    $bw.Write([uint32]$frames[$i].Length); $bw.Write([uint32]$offset)
    $offset += $frames[$i].Length
}
foreach ($png in $frames) { $bw.Write([byte[]]$png) }
$bw.Close(); $fs.Close()

# -- Build .lnk --
$ws  = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut($LinkPath)
$lnk.TargetPath       = $BatPath
$lnk.WorkingDirectory = $Dir
$lnk.IconLocation     = "$IconPath,0"
$lnk.Description      = 'lucylu.org - compare new favicon options'
$lnk.WindowStyle      = 7
$lnk.Save()

Start-Process -FilePath "$env:SystemRoot\System32\ie4uinit.exe" -ArgumentList '-show' -WindowStyle Hidden -ErrorAction SilentlyContinue
Write-Host "[ok] Shortcut placed on Desktop: Favicon Lab"
