# Draws the app icon (blue tile, white TV, play triangle) at 512 px.  Run: powershell -File build/make-icon.ps1
Add-Type -AssemblyName System.Drawing
function RoundRect($x, $y, $w, $h, $r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90); $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90); $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure(); return $p
}
$bmp = New-Object System.Drawing.Bitmap 512, 512
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'
$g.Clear([System.Drawing.Color]::Transparent)
$tile = RoundRect 16 16 480 480 96
$grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush ((New-Object System.Drawing.Point 0, 0), (New-Object System.Drawing.Point 0, 512), [System.Drawing.Color]::FromArgb(255, 64, 150, 255), [System.Drawing.Color]::FromArgb(255, 31, 106, 225))
$g.FillPath($grad, $tile)
$white = [System.Drawing.Brushes]::White
$pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), 26
$pen.LineJoin = 'Round'
$g.DrawPath($pen, (RoundRect 112 138 288 196 26))
$g.FillPath($white, (RoundRect 196 372 120 26 13))
$g.FillRectangle($white, 244, 334, 24, 44)
$tri = New-Object System.Drawing.Drawing2D.GraphicsPath
$tri.AddPolygon(@((New-Object System.Drawing.PointF 228, 190), (New-Object System.Drawing.PointF 228, 282), (New-Object System.Drawing.PointF 304, 236)))
$g.FillPath($white, $tri)
$g.Dispose()
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$bmp.Save((Join-Path $dir 'icon.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$small = New-Object System.Drawing.Bitmap $bmp, 256, 256
$small.Save((Join-Path $dir '..\app\icon.png'), [System.Drawing.Imaging.ImageFormat]::Png)
