param(
    [string]$BaseUrl = "http://localhost:5022",
    [switch]$NoStartServer,
    [switch]$ResetDatabase
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$serverProc = $null
$createdLocationId = $null
$createdInventoryId = $null
$signalRInventoryId = $null
$originalInventorySnapshot = $null
$adminHeaders = $null
$volHeaders = $null

function Write-Step($message) {
    Write-Host "`n==> $message" -ForegroundColor Cyan
}
function Write-Info($message) {
    Write-Host "    $message" -ForegroundColor DarkGray
}
function Write-Pass($message) {
    Write-Host "  [OK] $message" -ForegroundColor Green
}
function Invoke-Api {
    param(
        [Parameter(Mandatory)][string]$Method,
        [Parameter(Mandatory)][string]$Path,
        $Body,
        $Headers
    )
    $verb = $Method.ToUpperInvariant()
    $uri = if ($Path.StartsWith('http')) { $Path } else { "$BaseUrl$Path" }
    $params = @{ Uri = $uri; Method = $verb }
    if ($Headers) { $params.Headers = $Headers }
    if ($verb -in @('POST','PUT','PATCH')) {
        $params.ContentType = 'application/json'
        if ($null -ne $Body) {
            if ($Body -is [string]) { $params.Body = $Body } else { $params.Body = ($Body | ConvertTo-Json -Depth 8) }
        } else {
            $params.Body = '{}'
        }
    }
    return Invoke-RestMethod @params
}
function To-Array {
    param($value)
    if ($null -eq $value) { return @() }
    if ($value -is [System.Array]) { return $value }
    $props = @()
    if ($value -is [psobject]) { $props = $value.PSObject.Properties.Name }
    if ($props -contains 'value') {
        $inner = $value.value
        if ($null -eq $inner) { return @() }
        if ($inner -is [System.Array]) { return $inner }
        return @($inner)
    }
    if ($value -is [System.Collections.IEnumerable] -and -not ($value -is [string])) {
        return @($value)
    }
    return @($value)
}
function Wait-ForApi([int]$timeoutSeconds = 45) {
    $deadline = (Get-Date).AddSeconds($timeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            Invoke-WebRequest -Uri "$BaseUrl/api/locations" -Method Get -UseBasicParsing | Out-Null
            return
        } catch {
            Start-Sleep -Milliseconds 500
        }
    }
    throw "API did not respond at $BaseUrl within $timeoutSeconds seconds."
}
function Stop-Server($proc) {
    if ($null -eq $proc) { return }
    try {
        if (-not $proc.HasExited) {
            $proc.CloseMainWindow() | Out-Null
            Start-Sleep -Seconds 1
            if (-not $proc.HasExited) { $proc.Kill() }
        }
    } catch {
        Write-Info "Server shutdown warning: $($_.Exception.Message)"
    }
}
function Ensure-StatusCode($errorRecord, [int]$expected) {
    if ($null -eq $errorRecord) { throw "Expected HTTP $expected but no error record was provided." }
    $statusCode = $null
    if ($errorRecord.Exception -and $errorRecord.Exception.Response) {
        $statusCode = $errorRecord.Exception.Response.StatusCode.value__
    }
    if ($statusCode -ne $expected) {
        throw "Expected HTTP $expected but received $statusCode"
    }
}
function IsoString($value) {
    if ($value -is [datetime]) { return $value.ToUniversalTime().ToString('o') }
    $parsed = [datetime]::MinValue
    if ([datetime]::TryParse($value, [ref]$parsed)) {
        return $parsed.ToUniversalTime().ToString('o')
    }
    throw "Cannot convert $value to ISO date string."
}

try {
    if ($ResetDatabase) {
        $dbPath = Join-Path $projectRoot 'emergency.db'
        if (Test-Path $dbPath) {
            Write-Info "Removing existing database at $dbPath"
            Remove-Item $dbPath -Force
        } else {
            Write-Info "No existing database to remove"
        }
    }

    if (-not $NoStartServer) {
        Write-Step "Starting API server"
        $serverProc = Start-Process -FilePath 'dotnet' -ArgumentList "run --no-build --urls $BaseUrl" -WorkingDirectory $projectRoot -PassThru
        Write-Info "Process Id = $($serverProc.Id)"
        Wait-ForApi
        Write-Pass "API reachable at $BaseUrl"
    } else {
        Write-Step "Verifying API availability"
        Wait-ForApi
        Write-Pass "API already running at $BaseUrl"
    }

    Write-Step "Authentication"
    $adminLogin = Invoke-Api 'POST' '/api/auth/login' @{ username = 'admin'; password = 'Admin#123' }
    $volLogin = Invoke-Api 'POST' '/api/auth/login' @{ username = 'vol'; password = 'Volunteer#123' }
    $adminToken = $adminLogin.token
    $volToken = $volLogin.token
    $adminHeaders = @{ Authorization = "Bearer $adminToken" }
    $volHeaders = @{ Authorization = "Bearer $volToken" }
    Write-Pass "Admin login succeeded (role $($adminLogin.user.role))"
    Write-Pass "Volunteer login succeeded (role $($volLogin.user.role))"

    Write-Step "Locations API"
    $locations = To-Array (Invoke-Api 'GET' '/api/locations')
    Write-Pass "Retrieved $($locations.Count) locations"
    $locDetails = Invoke-Api 'GET' '/api/locations/1'
    Write-Pass "Fetched location 1 ($($locDetails.name))"

    try {
        Invoke-Api 'POST' '/api/locations' @{
            name = 'Unauthorized Test'
            address = 'Should Fail'
            latitude = 0
            longitude = 0
            organization = 'None'
        }
        throw "Anonymous create should have failed"
    } catch {
        Ensure-StatusCode $_ 401
        Write-Pass "Anonymous create blocked (401)"
    }

    $newLocationBody = @{
        name = 'South Relief Depot'
        address = '400 South Ave'
        latitude = 33.7402
        longitude = -84.3801
        organization = 'County'
    }
    $newLocation = Invoke-Api 'POST' '/api/locations' $newLocationBody $adminHeaders
    $createdLocationId = $newLocation.id
    Write-Pass "Created location $createdLocationId"
    $updateLocationBody = @{
        id = $createdLocationId
        name = $newLocation.name
        address = '402 South Ave'
        latitude = $newLocation.latitude
        longitude = $newLocation.longitude
        organization = $newLocation.organization
    }
    Invoke-Api 'PUT' "/api/locations/$createdLocationId" $updateLocationBody $adminHeaders | Out-Null
    Write-Pass "Updated location $createdLocationId address"
    Invoke-Api 'DELETE' "/api/locations/$createdLocationId" $null $adminHeaders | Out-Null
    Write-Pass "Deleted location $createdLocationId"
    $createdLocationId = $null
    try {
        Invoke-Api 'GET' "/api/locations/$($newLocation.id)" $null $adminHeaders | Out-Null
        throw "Expected 404 after delete"
    } catch {
        Ensure-StatusCode $_ 404
        Write-Pass "Deletion confirmed with 404 lookup"
    }

    Write-Step "Inventory API"
    $inventory = To-Array (Invoke-Api 'GET' '/api/inventory/location/1')
    Write-Pass "Location 1 inventory has $($inventory.Count) items"
    $inventoryName = 'DemoMealKits'
    $createInventoryBody = @{
        foodType = $inventoryName
        quantity = 50
        expirationDate = ([datetime]::UtcNow.AddMonths(12).ToString('o'))
        locationId = 1
    }
    $newInventory = Invoke-Api 'POST' '/api/inventory' $createInventoryBody $adminHeaders
    $createdInventoryId = $newInventory.id
    Write-Pass "Created inventory item $createdInventoryId"
    $updateInventoryBody = @{
        id = $createdInventoryId
        foodType = $inventoryName
        quantity = 45
        expirationDate = $createInventoryBody.expirationDate
        locationId = 1
    }
    Invoke-Api 'PUT' "/api/inventory/$createdInventoryId" $updateInventoryBody $adminHeaders | Out-Null
    Write-Pass "Updated inventory item $createdInventoryId quantity to 45"
    Invoke-Api 'DELETE' "/api/inventory/$createdInventoryId" $null $adminHeaders | Out-Null
    Write-Pass "Deleted inventory item $createdInventoryId"
    $createdInventoryId = $null

    Write-Step "Distribution API"
    $inventory = To-Array (Invoke-Api 'GET' '/api/inventory/location/1')
    $targetItem = $inventory | Where-Object { $_.id -eq 1 } | Select-Object -First 1
    if (-not $targetItem) { throw "Inventory item 1 not found for distribution test." }
    $originalInventorySnapshot = @{
        id = $targetItem.id
        foodType = $targetItem.foodType
        quantity = $targetItem.quantity
        expirationDate = IsoString $targetItem.expirationDate
        locationId = $targetItem.locationId
    }
    $distQty = [Math]::Min(10, [Math]::Max(1, $targetItem.quantity - 1))
    $logsBefore = To-Array (Invoke-Api 'GET' '/api/distribution/location/1' $null $volHeaders)
    $newDistribution = Invoke-Api 'POST' '/api/distribution' @{
        inventoryItemId = $targetItem.id
        quantity = $distQty
        recipientName = 'Demo Family'
        recipientIdentifier = "DEMO-$([Guid]::NewGuid().ToString('N').Substring(0,6))"
    } $volHeaders
    Write-Pass "Logged distribution $($newDistribution.id) for $distQty units"
    $logsAfter = To-Array (Invoke-Api 'GET' '/api/distribution/location/1' $null $volHeaders)
    if ($logsAfter.Count -le $logsBefore.Count) { throw "Distribution log count did not increase." }
    Write-Pass "Distribution history now shows $($logsAfter.Count) entries"
    Invoke-Api 'PUT' "/api/inventory/$($targetItem.id)" $originalInventorySnapshot $adminHeaders | Out-Null
    Write-Pass "Restored inventory item $($targetItem.id) quantity back to $($originalInventorySnapshot.quantity)"

    Write-Step "Search API"
    $searchResults = To-Array (Invoke-Api 'GET' '/api/search/nearest?lat=33.75&lng=-84.39&foodType=Rice&max=3')
    if ($searchResults.Count -eq 0) { throw "Search returned no results." }
    Write-Pass "Search returned $($searchResults.Count) nearby locations for Rice"

    Write-Step "SignalR Inventory Hub"
    $negotiate = Invoke-Api 'POST' '/hubs/inventory/negotiate?negotiateVersion=1' '{}' $volHeaders
    $connectionToken = [Uri]::EscapeDataString($negotiate.connectionToken)
    $accessToken = [Uri]::EscapeDataString($volToken)
    $baseUri = [Uri]$BaseUrl
    $wsUri = "ws://$($baseUri.Authority)/hubs/inventory?id=$connectionToken&access_token=$accessToken"
    $socket = [System.Net.WebSockets.ClientWebSocket]::new()
    $socket.ConnectAsync([Uri]$wsUri, [System.Threading.CancellationToken]::None).GetAwaiter().GetResult() | Out-Null
    function Send-HubMessage([System.Net.WebSockets.ClientWebSocket]$ws, [string]$payload) {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($payload + [char]0x1e)
        $segment = [System.ArraySegment[byte]]::new($bytes)
        $ws.SendAsync($segment, [System.Net.WebSockets.WebSocketMessageType]::Text, $true, [System.Threading.CancellationToken]::None).GetAwaiter().GetResult() | Out-Null
    }
    $buffer = New-Object byte[] 4096
    Send-HubMessage $socket '{"protocol":"json","version":1}'
    $socket.ReceiveAsync([System.ArraySegment[byte]]::new($buffer), [System.Threading.CancellationToken]::None).GetAwaiter().GetResult() | Out-Null
    Send-HubMessage $socket '{"type":1,"target":"JoinLocationGroup","arguments":[1]}'
    Start-Sleep -Seconds 1
    $signalRInventory = Invoke-Api 'POST' '/api/inventory' @{
        foodType = 'SignalRTest'
        quantity = 3
        expirationDate = ([datetime]::UtcNow.AddMonths(6).ToString('o'))
        locationId = 1
    } $adminHeaders
    $signalRInventoryId = $signalRInventory.id
    $receive = $socket.ReceiveAsync([System.ArraySegment[byte]]::new($buffer), [System.Threading.CancellationToken]::None).GetAwaiter().GetResult()
    $messageText = [System.Text.Encoding]::UTF8.GetString($buffer, 0, $receive.Count).TrimEnd([char]0x1e)
    if ($messageText -notmatch 'SignalRTest') { throw "SignalR message missing expected payload: $messageText" }
    Write-Pass "Received SignalR broadcast: $messageText"
    $socket.CloseAsync([System.Net.WebSockets.WebSocketCloseStatus]::NormalClosure, 'done', [System.Threading.CancellationToken]::None).GetAwaiter().GetResult() | Out-Null
    Invoke-Api 'DELETE' "/api/inventory/$signalRInventoryId" $null $adminHeaders | Out-Null
    Write-Pass "Cleaned up SignalR test item $signalRInventoryId"
    $signalRInventoryId = $null

    Write-Host "`nAll API and real-time checks passed." -ForegroundColor Green
} catch {
    Write-Host "`nFAILED: $($_.Exception.Message)" -ForegroundColor Red
    throw
} finally {
    if ($createdLocationId -and $adminHeaders) {
        try { Invoke-Api 'DELETE' "/api/locations/$createdLocationId" $null $adminHeaders | Out-Null } catch { }
    }
    if ($createdInventoryId -and $adminHeaders) {
        try { Invoke-Api 'DELETE' "/api/inventory/$createdInventoryId" $null $adminHeaders | Out-Null } catch { }
    }
    if ($signalRInventoryId -and $adminHeaders) {
        try { Invoke-Api 'DELETE' "/api/inventory/$signalRInventoryId" $null $adminHeaders | Out-Null } catch { }
    }
    if ($originalInventorySnapshot -and $adminHeaders) {
        try { Invoke-Api 'PUT' "/api/inventory/$($originalInventorySnapshot.id)" $originalInventorySnapshot $adminHeaders | Out-Null } catch { }
    }
    Stop-Server $serverProc
}
