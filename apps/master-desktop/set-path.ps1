param([Parameter(Mandatory=$true)][ValidateSet('Install','Remove')][string]$Action,
      [Parameter(Mandatory=$true)][string]$Bin)
$ErrorActionPreference = 'Stop'
$normal = [IO.Path]::GetFullPath($Bin).TrimEnd('\')
$existing = [Environment]::GetEnvironmentVariable('Path', 'User')
$pieces = @($existing -split ';' | Where-Object { $_.Trim() -ne '' })
$pieces = @($pieces | Where-Object { $_.TrimEnd('\') -ine $normal })
if ($Action -eq 'Install') { $pieces += $normal }
[Environment]::SetEnvironmentVariable('Path', ($pieces -join ';'), 'User')
Write-Output "JARVIS Master PATH $Action complete"
