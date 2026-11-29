[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [ValidateSet('devices', 'status', 'message', 'lock', 'browse')]
    [string] $Action = 'devices',

    [string] $Computer,
    [string] $Text,
    [string] $Sender = 'ULTRON',
    [string] $Folder = ''
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Relay = 'https://aryan-device-relay.jarvis-omega-2c17ab.workers.dev'
$Uuid = '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'
$CommandId = $null

function Invoke-Ultron {
    param([string] $Method, [string] $Route, [hashtable] $Payload)
    $request = @{
        Uri = $Relay + $Route
        Method = $Method
        Headers = $Headers
        TimeoutSec = 12
        MaximumRedirection = 0
    }
    if ($null -ne $Payload) {
        $request.ContentType = 'application/json; charset=utf-8'
        $request.Body = [Text.Encoding]::UTF8.GetBytes(($Payload | ConvertTo-Json -Depth 5 -Compress))
    }
    Invoke-RestMethod @request
}

try {
    if ($Action -ne 'devices' -and [string]::IsNullOrWhiteSpace($Computer)) {
        throw 'Enter a paired computer name or its device ID with -Computer.'
    }
    if ($Action -eq 'message' -and (
        [string]::IsNullOrWhiteSpace($Text) -or
        $Sender.Length -gt 40 -or $Sender -match '[\x00-\x1f\x7f]' -or
        ($Text.Trim().Length + $Sender.Trim().Length + 3) -gt 2000
    )) {
        throw 'Enter a message up to 2,000 characters including the sender, with a sender name up to 40 characters.'
    }
    $entered = Read-Host 'Cloudflare owner access key' -AsSecureString
    $memory = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($entered)
    try {
        $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($memory).Trim()
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($memory)
        $entered.Dispose()
    }
    if ($key -cnotmatch '^[A-Za-z0-9_-]{43}$') {
        throw 'Enter the 43-character owner access key.'
    }
    $Headers = @{ Authorization = 'Bearer ' + $key }
    $key = $null

    if ($Action -eq 'devices') {
        (Invoke-Ultron GET '/v1/devices').devices |
            Select-Object name, online, id | Format-Table -AutoSize
        return
    }

    if ($Computer -match $Uuid) {
        $DeviceId = $Computer.ToLowerInvariant()
        $DeviceName = $DeviceId
    } else {
        $deviceMatches = @((Invoke-Ultron GET '/v1/devices').devices | Where-Object { $_.name -eq $Computer })
        if ($deviceMatches.Count -ne 1) {
            throw 'Enter an exact unique name from the devices list or supply the device ID.'
        }
        $DeviceId = $deviceMatches[0].id
        $DeviceName = $deviceMatches[0].name
    }

    if ($Action -eq 'lock' -and (Read-Host ('Type YES to lock ' + $DeviceName)) -cne 'YES') {
        return
    }
    $argsForDevice = @{}
    $deviceAction = $Action
    if ($Action -eq 'message') {
        $argsForDevice.text = $Text.Trim()
        if ($Sender.Trim()) {
            $argsForDevice.text = $Sender.Trim() + ' - ' + $argsForDevice.text
        }
    } elseif ($Action -eq 'browse') {
        $deviceAction = 'files.list'
        $argsForDevice.path = $Folder
    }

    $CommandId = [Guid]::NewGuid().ToString()
    $receiptPath = '/v1/commands/' + $CommandId
    try {
        $receipt = Invoke-Ultron POST ('/v1/devices/' + $DeviceId + '/commands') @{
            id = $CommandId
            action = $deviceAction
            args = $argsForDevice
        }
    } catch {
        try {
            $receipt = Invoke-Ultron GET $receiptPath
        } catch {
            throw ('Delivery could not be confirmed. Command ID ' + $CommandId)
        }
    }

    $deadline = [datetime]::UtcNow.AddSeconds(50)
    while ($receipt.status -in @('SENT', 'RUNNING') -and [datetime]::UtcNow -lt $deadline) {
        Start-Sleep -Milliseconds 1400
        $receipt = Invoke-Ultron GET $receiptPath
    }
    $receipt | Select-Object id, status, result, error | ConvertTo-Json -Depth 8
    if ($receipt.status -ne 'SUCCEEDED') { exit 1 }
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    if ($CommandId) { [Console]::Error.WriteLine('Command ID ' + $CommandId) }
    exit 1
} finally {
    $Headers = $null
    $key = $null
}
