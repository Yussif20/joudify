# Draws the Joudify icon: a violet-to-coral tile, a soft white play button and a sparkle.
# Run: powershell -File build/make-icon.ps1   (writes build/icon.png 512 px and app/icon.png 256 px)
Add-Type -AssemblyName System.Drawing
function RoundRect($x, $y, $w, $h, $r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90); $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90); $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure(); return $p
}
function Col($a, $r, $g, $b) { return [System.Drawing.Color]::FromArgb($a, $r, $g, $b) }
function Pt($x, $y) { return New-Object System.Drawing.PointF $x, $y }
# four-point sparkle centred on (cx, cy)
function Sparkle($g, $cx, $cy, $r, $brush) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $k = $r * 0.22
  $p.AddBezier((Pt $cx ($cy - $r)), (Pt ($cx + $k) ($cy - $k)), (Pt ($cx + $k) ($cy - $k)), (Pt ($cx + $r) $cy))
  $p.AddBezier((Pt ($cx + $r) $cy), (Pt ($cx + $k) ($cy + $k)), (Pt ($cx + $k) ($cy + $k)), (Pt $cx ($cy + $r)))
  $p.AddBezier((Pt $cx ($cy + $r)), (Pt ($cx - $k) ($cy + $k)), (Pt ($cx - $k) ($cy + $k)), (Pt ($cx - $r) $cy))
  $p.AddBezier((Pt ($cx - $r) $cy), (Pt ($cx - $k) ($cy - $k)), (Pt ($cx - $k) ($cy - $k)), (Pt $cx ($cy - $r)))
  $p.CloseFigure(); $g.FillPath($brush, $p)
}
$bmp = New-Object System.Drawing.Bitmap 512, 512
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'; $g.PixelOffsetMode = 'HighQuality'
$g.Clear([System.Drawing.Color]::Transparent)

# tile: violet (top left) -> pink -> coral (bottom right)
$tile = RoundRect 16 16 480 480 112
$grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush ((New-Object System.Drawing.Point 16, 16), (New-Object System.Drawing.Point 496, 496), (Col 255 109 60 240), (Col 255 255 138 92))
$blend = New-Object System.Drawing.Drawing2D.ColorBlend 3
$blend.Colors = @((Col 255 109 60 240), (Col 255 236 72 153), (Col 255 255 150 90))
$blend.Positions = @(0.0, 0.58, 1.0)
$grad.InterpolationColors = $blend
$g.FillPath($grad, $tile)

# soft light from the top left, clipped to the tile
$g.SetClip($tile)
$glowPath = New-Object System.Drawing.Drawing2D.GraphicsPath
$glowPath.AddEllipse(-170, -230, 620, 520)
$glow = New-Object System.Drawing.Drawing2D.PathGradientBrush $glowPath
$glow.CenterColor = Col 95 255 255 255
$glow.SurroundColors = @((Col 0 255 255 255))
$g.FillPath($glow, $glowPath)
$g.ResetClip()

# play button: soft shadow, then a white triangle with round corners
$a = Pt 206 158; $b = Pt 206 354; $c = Pt 368 256
$tri = New-Object System.Drawing.Drawing2D.GraphicsPath
$tri.AddPolygon(@($a, $b, $c))
$m = New-Object System.Drawing.Drawing2D.Matrix
foreach ($i in 1..6) {
  $sh = $tri.Clone(); $m.Reset(); $m.Translate(0, 6 + $i * 2); $sh.Transform($m)
  $sp = New-Object System.Drawing.Pen (Col 10 90 20 90), (56 + $i * 6); $sp.LineJoin = 'Round'
  $g.DrawPath($sp, $sh)
}
$wp = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), 56; $wp.LineJoin = 'Round'
$g.DrawPath($wp, $tri)
$g.FillPath([System.Drawing.Brushes]::White, $tri)

# sparkles
$sw = New-Object System.Drawing.SolidBrush (Col 255 255 255 255)
$sy = New-Object System.Drawing.SolidBrush (Col 255 255 236 170)
Sparkle $g 392 120 46 $sw
Sparkle $g 440 190 20 $sy
Sparkle $g 122 398 24 $sy

$g.Dispose()
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$bmp.Save((Join-Path $dir 'icon.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$small = New-Object System.Drawing.Bitmap 256, 256
$g2 = [System.Drawing.Graphics]::FromImage($small); $g2.InterpolationMode = 'HighQualityBicubic'
$g2.DrawImage($bmp, 0, 0, 256, 256); $g2.Dispose()
$small.Save((Join-Path $dir '..\app\icon.png'), [System.Drawing.Imaging.ImageFormat]::Png)
