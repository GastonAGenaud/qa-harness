# Installs (or updates) the "QA Harness" layout in a Herdr app home on Windows. Equivalent to install.sh.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File herdr\install.ps1 <herdr-app-home>
#
# QA_HARNESS_LAUNCHER: program each primary persona starts with (defaults to `claude`). Empty opens PowerShell without an agent.
# QA_HARNESS_ANIMATION=0 turns off the brand animation. QA_HARNESS_TITLE: window title.
# Without an explicit destination it installs nothing, so an installation is never overwritten by accident.
param([string]$Dest = $env:HERDR_APP_HOME)
$ErrorActionPreference = 'Stop'

$Here = $PSScriptRoot
$Root = (Resolve-Path (Join-Path $Here '..')).Path
$Launcher = if ($null -eq $env:QA_HARNESS_LAUNCHER) { 'claude' } else { $env:QA_HARNESS_LAUNCHER }
$Animation = if ($null -eq $env:QA_HARNESS_ANIMATION) { '1' } else { $env:QA_HARNESS_ANIMATION }
$Title = if ($null -eq $env:QA_HARNESS_TITLE) { '' } else { $env:QA_HARNESS_TITLE }

if (-not $Dest) { Write-Error 'Missing destination. Usage: herdr\install.ps1 <herdr-app-home> (or HERDR_APP_HOME).'; exit 2 }
New-Item -ItemType Directory -Force -Path $Dest | Out-Null
$Dest = (Resolve-Path $Dest).Path
foreach ($d in 'mods', 'layouts', 'themes') { New-Item -ItemType Directory -Force -Path (Join-Path $Dest $d) | Out-Null }

# Mirror copy of the mod, like rsync --delete. robocopy returns 0 to 7 when there were no errors.
robocopy (Join-Path $Here 'mods\qa-harness') (Join-Path $Dest 'mods\qa-harness') /MIR /XF .gitkeep /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { Write-Error "robocopy failed with code $LASTEXITCODE"; exit 1 }
Copy-Item (Join-Path $Here 'themes\QA-Harness.json') (Join-Path $Dest 'themes\QA-Harness.json') -Force
$png = Join-Path $Here 'layouts\QA-Harness.png'
if (Test-Path $png) { Copy-Item $png (Join-Path $Dest 'layouts\QA-Harness.png') -Force }

# Values are written escaped as a JSON string. The layout is rewritten only if it changed.
function Json([string]$v) { $j = ConvertTo-Json $v -Compress; $j.Substring(1, $j.Length - 2) }
$utf8 = New-Object System.Text.UTF8Encoding($false)
$text = [IO.File]::ReadAllText((Join-Path $Here 'layouts\QA-Harness.json'), $utf8)
$text = $text.Replace('__ROOT__', (Json $Root)).Replace('__LAUNCHER__', (Json $Launcher)).Replace('__ANIMATION__', (Json $Animation)).Replace('__TITLE__', (Json $Title))
$layout = Join-Path $Dest 'layouts\QA-Harness.json'
if (-not (Test-Path $layout) -or [IO.File]::ReadAllText($layout, $utf8) -ne $text) { [IO.File]::WriteAllText($layout, $text, $utf8) }

# Shortcuts: the missing ones are added to the layout section; the ones the person already defined are kept.
$keys = Join-Path $Dest 'keys.json'
$new = Get-Content -Raw -Encoding UTF8 (Join-Path $Here 'KEYS.json') | ConvertFrom-Json
$current = if (Test-Path $keys) { Get-Content -Raw -Encoding UTF8 $keys | ConvertFrom-Json } else { [pscustomobject]@{} }
$changed = $false
foreach ($section in $new.PSObject.Properties) {
  if (-not $current.PSObject.Properties[$section.Name]) { $current | Add-Member -NotePropertyName $section.Name -NotePropertyValue ([pscustomobject]@{}) }
  $own = $current.($section.Name)
  foreach ($key in $section.Value.PSObject.Properties) {
    $used = @($own.PSObject.Properties | Where-Object { $_.Value -eq $key.Value }).Count -gt 0
    if (-not $own.PSObject.Properties[$key.Name] -and -not $used) { $own | Add-Member -NotePropertyName $key.Name -NotePropertyValue $key.Value; $changed = $true }
  }
}
if ($changed) { [IO.File]::WriteAllText($keys, ($current | ConvertTo-Json -Depth 10), $utf8) }

# A dedicated home starts straight in the QA Harness layout, without the welcome. The rest of shared.json is left alone.
$shared = Join-Path $Dest 'shared.json'
$state = if (Test-Path $shared) { Get-Content -Raw -Encoding UTF8 $shared | ConvertFrom-Json } else { [pscustomobject]@{} }
$before = $state | ConvertTo-Json -Depth 20 -Compress
$state | Add-Member -Force -NotePropertyName 'layout' -NotePropertyValue 'QA-Harness'
if (-not $state.PSObject.Properties['frame.welcomed']) { $state | Add-Member -NotePropertyName 'frame.welcomed' -NotePropertyValue 'skipped' }
if (($state | ConvertTo-Json -Depth 20 -Compress) -ne $before) { [IO.File]::WriteAllText($shared, ($state | ConvertTo-Json -Depth 20), $utf8) }

$who = if ($Launcher) { $Launcher } else { 'PowerShell without an agent' }
Write-Output "QA Harness layout installed in $Dest (harness root: $Root; launcher: $who)."
