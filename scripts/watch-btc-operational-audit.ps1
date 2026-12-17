param([ValidateSet('Start','Run','Library')][string]$Mode='Start',[string]$Session='')
$ErrorActionPreference='Stop'
$repo=Split-Path -Parent $PSScriptRoot

function Read-AuditJson([string]$File) {
    if(!(Test-Path -LiteralPath $File)){return $null}
    if((Get-Item -LiteralPath $File).Length -gt 65536){throw 'Oversized status/runtime file'}
    return Get-Content -LiteralPath $File -Raw | ConvertFrom-Json
}
function Get-AuditIdentity($Runtime) {
    if(!$Runtime){return [ordered]@{verified=$false;reason='missing runtime'}}
    $exe=$Runtime.executable
    if(!$exe){$exe=$Runtime.nodePath}; if(!$exe){$exe=$Runtime.shellPath}
    $p=Get-Process -Id $Runtime.pid -ErrorAction SilentlyContinue
    if(!$p){return [ordered]@{verified=$false;reason='absent';pid=$Runtime.pid}}
    $ok=$exe -and $p.Path -eq $exe -and $p.StartTime.ToUniversalTime().Ticks -eq ([datetime]$Runtime.startedAt).ToUniversalTime().Ticks
    return [ordered]@{verified=[bool]$ok;pid=$p.Id;startedAt=$p.StartTime.ToUniversalTime().ToString('o');reason=$(if($ok){'matched'}else{'identity mismatch'})}
}
function Read-AuditReceipt([string]$File) {
    if(!(Test-Path -LiteralPath $File)){return $null}
    $f=[IO.File]::Open($File,'Open','Read','ReadWrite')
    try {
        $offset=[math]::Max(0,$f.Length-16384); $null=$f.Seek($offset,'Begin')
        $bytes=New-Object byte[] ([int]($f.Length-$offset)); $n=$f.Read($bytes,0,$bytes.Length)
        $lines=[Text.Encoding]::UTF8.GetString($bytes,0,$n).Split("`n")
        for($i=$lines.Length-2;$i -ge $(if($offset -gt 0){1}else{0});$i--){
            try {$r=$lines[$i] | ConvertFrom-Json} catch {continue}
            if($r.symbol -eq 'BTCUSDT' -and $r.category -eq 'spot' -and $r.recordHash -match '^[a-f0-9]{64}$' -and $r.minute -is [ValueType] -and $r.availableAt -is [ValueType]){
                return [ordered]@{minute=$r.minute;availableAt=$r.availableAt;recordHash=$r.recordHash;originalRecordVerified=$false}
            }
        }
    } finally {$f.Dispose()}
    return $null
}
function Write-AuditJson([string]$File,$Value) {
    $temp="$File.$PID.tmp"
    [IO.File]::WriteAllText($temp,($Value | ConvertTo-Json -Depth 12),[Text.UTF8Encoding]::new($false))
    Move-Item -LiteralPath $temp -Destination $File -Force
}
if($Mode -eq 'Library'){return}
$env:ZGUA_LOCAL_ONLY='1'
. (Join-Path $PSScriptRoot 'btc-collection-authorization.ps1')
$cap=Get-BtcCollectionEnd $repo
$runtimeFile=Join-Path $repo 'config/local/btc-operational-audit-runtime.json'
$base=Join-Path $repo 'reports/research-campaigns/btc-operational-audit-v1'

if($Mode -eq 'Start'){
    $lock=New-Object Threading.Mutex($false,'Local\ZguaBtcOperationalAuditLauncherV1')
    if(!$lock.WaitOne(10000)){throw 'Audit launcher busy'}
    try {
        $saved=Read-AuditJson $runtimeFile
        if($saved){
            $identity=Get-AuditIdentity $saved
            if($identity.verified){Write-Output "Audit already running: $($saved.pid); original end $($saved.endsAt)";return}
            throw 'Saved audit ended or identity is absent/ambiguous. Preserve its evidence and audit before starting another session.'
        }
        $orphans=@(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object {$_.CommandLine -match 'watch-btc-operational-audit\.ps1' -and $_.CommandLine -match '-Mode\s+Run'})
        if($orphans.Count){throw 'Unsaved audit worker detected; manual identity audit required'}
        $start=[datetime]::UtcNow; $end=$start.AddHours(24); if($end -gt $cap){$end=$cap}
        $Session=$start.ToString('yyyyMMddTHHmmssZ')
        $dir=Join-Path $base $Session
        $null=New-Item -ItemType Directory -Path $dir
        $manifest=[ordered]@{version=1;symbol='BTCUSDT';paperOnly=$true;localOnly=$true;readOnlySources=$true;startedAt=$start.ToString('o');endsAt=$end.ToString('o');intervalSeconds=60;maxSamples=1441;maxBytes=33554432;sources=@{sampler=(Get-FileHash -LiteralPath $PSCommandPath -Algorithm SHA256).Hash.ToLower();reporter=(Get-FileHash -LiteralPath (Join-Path $PSScriptRoot 'report_btc_operational_audit.js') -Algorithm SHA256).Hash.ToLower()}}
        Write-AuditJson (Join-Path $dir 'manifest.json') $manifest
        $exe=(Get-Command powershell.exe).Source
        $p=Start-Process -FilePath $exe -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/watch-btc-operational-audit.ps1','-Mode','Run','-Session',$Session) -WorkingDirectory $repo -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $dir 'out.log') -RedirectStandardError (Join-Path $dir 'err.log')
        Write-AuditJson $runtimeFile ([ordered]@{pid=$p.Id;executable=$exe;startedAt=$p.StartTime.ToUniversalTime().ToString('o');endsAt=$end.ToString('o');session=$Session;localOnly=$true;paperOnly=$true})
        Write-Output "Started hidden read-only audit $Session, PID $($p.Id), ends $($end.ToString('o'))"
    } finally {$lock.ReleaseMutex();$lock.Dispose()}
    return
}
if($Session -notmatch '^\d{8}T\d{6}Z$'){throw 'Invalid session'}
$dir=Join-Path $base $Session
$manifest=Read-AuditJson (Join-Path $dir 'manifest.json')
$end=[datetimeoffset]::Parse($manifest.endsAt).UtcDateTime
if($manifest.symbol -ne 'BTCUSDT' -or !$manifest.localOnly -or !$manifest.paperOnly -or $manifest.intervalSeconds -ne 60 -or $end -gt $cap -or $end -gt ([datetimeoffset]::Parse($manifest.startedAt).UtcDateTime.AddHours(24))){throw 'Invalid bounded manifest'}
if((Get-FileHash -LiteralPath $PSCommandPath -Algorithm SHA256).Hash.ToLower() -ne $manifest.sources.sampler){throw 'Sampler source changed'}
$lock=New-Object Threading.Mutex($false,'Local\ZguaBtcOperationalAuditWorkerV1')
if(!$lock.WaitOne(0)){throw 'Audit worker already active'}
$samples=Join-Path $dir 'samples.jsonl'; $statusFile=Join-Path $dir 'status.json'
$roles=[ordered]@{paper='paper-watcher';linear='flow-collector';spot='btc-spot-flow';spotSupervisor='btc-spot-flow-supervisor';guardian='btc-guardian';shadow='btc-shadow';recovery='btc-recovery';event='btc-event';eventSupervisor='btc-event-supervisor'}
$feeds=[ordered]@{spot='reports/market-flow-spot/status.json';shadow='reports/market-execution-shadow/status.json';event='reports/market-event-flow-v1/status.json';paper='config/local/paper-watch-health.json';guardian='config/local/btc-continuity-health.json';recovery='config/local/btc-worker-recovery-health.json';eventSupervisor='config/local/btc-event-supervisor-health.json'}
$previous=@{}; $count=0; $clock=[Diagnostics.Stopwatch]::StartNew(); $next=0.0
try {
    if(Test-Path -LiteralPath $samples){throw 'Samples already exist; refusing to overwrite/resume'}
    while([datetime]::UtcNow -lt $end -and $count -lt 1441){
        $tick=[Diagnostics.Stopwatch]::StartNew(); $now=[datetime]::UtcNow
        $row=[ordered]@{at=$now.ToString('o');symbol='BTCUSDT';localOnly=$true;host=$null;workers=@{};feeds=@{};receipt=$null;warnings=@();schedulingDelaySeconds=[math]::Max(0,$clock.Elapsed.TotalSeconds-$next)}
        try {
            $cpu=Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'" -OperationTimeoutSec 5
            $os=Get-CimInstance Win32_OperatingSystem -OperationTimeoutSec 5
            $disk=Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk -Filter "Name='_Total'" -OperationTimeoutSec 5
            if($null -eq $cpu.PercentProcessorTime -or $null -eq $os.FreePhysicalMemory -or $null -eq $os.TotalVisibleMemorySize -or $null -eq $disk.CurrentDiskQueueLength -or $null -eq $disk.DiskBytesPersec){throw 'Required host counter is missing'}
            $row.host=@{cpuPercent=[double]$cpu.PercentProcessorTime;memoryAvailableBytes=[double]$os.FreePhysicalMemory*1024;memoryTotalBytes=[double]$os.TotalVisibleMemorySize*1024;diskQueue=[double]$disk.CurrentDiskQueueLength;diskBytesPerSecond=[double]$disk.DiskBytesPersec;diskScope='all physical disks';logicalProcessors=[Environment]::ProcessorCount;workspaceFreeBytes=[double]([IO.DriveInfo]::new([IO.Path]::GetPathRoot($repo))).AvailableFreeSpace}
        } catch {$row.warnings+='host counters unavailable: '+$_.Exception.Message}
        foreach($role in $roles.Keys){
            try {
                $r=Read-AuditJson (Join-Path $repo "config/local/$($roles[$role])-runtime.json")
                $id=Get-AuditIdentity $r; $details=@()
                if($id.verified){
                    $children=@(Get-CimInstance Win32_Process -Filter "ParentProcessId=$($id.pid)" -OperationTimeoutSec 5)
                    foreach($processId in @($id.pid)+@($children | ForEach-Object {$_.ProcessId})){
                        $p=Get-Process -Id $processId -ErrorAction SilentlyContinue
                        if(!$p){continue}
                        $key="$($p.Id):$($p.StartTime.ToUniversalTime().Ticks)"; $cpuSeconds=$p.TotalProcessorTime.TotalSeconds; $pc=$null
                        if($previous.ContainsKey($key)){
                            $delta=($now-$previous[$key].at).TotalSeconds
                            if($delta -gt 0){$pc=100*($cpuSeconds-$previous[$key].cpu)/$delta/[Environment]::ProcessorCount}
                        }
                        $previous[$key]=@{at=$now;cpu=$cpuSeconds}
                        $details+=@{pid=$p.Id;startedAt=$p.StartTime.ToUniversalTime().ToString('o');relation=$(if($p.Id -eq $id.pid){'verified runtime'}else{'observed direct child, not saved identity'});name=$p.ProcessName;cpuPercentHostCapacity=$pc;workingSetBytes=$p.WorkingSet64;privateBytes=$p.PrivateMemorySize64;cpuSeconds=$cpuSeconds}
                    }
                }
                $row.workers[$role]=@{identity=$id;processes=$details}
            } catch {$row.workers[$role]=@{error=$_.Exception.Message}}
        }
        foreach($role in $feeds.Keys){
            try {
                $s=Read-AuditJson (Join-Path $repo $feeds[$role]); if(!$s){$row.feeds[$role]=@{missing=$true};continue}
                $row.feeds[$role]=@{at=$s.at;pid=$s.pid;connected=$s.connected;bookReady=$s.bookReady;lastMessageAt=$s.lastMessageAt;reconnects=$s.reconnects;phase=$s.phase;attentionRequired=$s.attentionRequired;spotFresh=$s.spotFresh;shadowFresh=$s.shadowFresh}
            } catch {$row.feeds[$role]=@{error=$_.Exception.Message}}
        }
        try {
            $day=$now.ToString('yyyy-MM-dd')
            $row.receipt=Read-AuditReceipt (Join-Path $repo "reports/market-flow-spot/availability-$day.jsonl")
            if(!$row.receipt){$row.receipt=Read-AuditReceipt (Join-Path $repo "reports/market-flow-spot/availability-$($now.AddDays(-1).ToString('yyyy-MM-dd')).jsonl")}
        } catch {$row.warnings+='receipt unavailable: '+$_.Exception.Message}
        $row.sampleDurationSeconds=$tick.Elapsed.TotalSeconds
        $line=($row | ConvertTo-Json -Depth 12 -Compress)+"`n"
        $size=if(Test-Path -LiteralPath $samples){(Get-Item -LiteralPath $samples).Length}else{0}
        if($size+[Text.Encoding]::UTF8.GetByteCount($line) -gt 33554432){throw 'Audit 32MiB cap reached'}
        [IO.File]::AppendAllText($samples,$line,[Text.UTF8Encoding]::new($false)); $count++
        Write-AuditJson $statusFile @{at=[datetime]::UtcNow.ToString('o');pid=$PID;phase='observing';samples=$count;endsAt=$manifest.endsAt;localOnly=$true;noWorkerChanges=$true}
        # Monotonic scheduling avoids rapid catch-up loops after sleep or a slow sample.
        $next=([math]::Floor($clock.Elapsed.TotalSeconds/60)+1)*60
        $wait=[math]::Min($next-$clock.Elapsed.TotalSeconds,($end-[datetime]::UtcNow).TotalSeconds)
        if($wait -gt 0){Start-Sleep -Milliseconds ([int]($wait*1000))}
    }
    if([datetime]::UtcNow -lt $end){throw 'Sample limit reached before deadline'}
    & node (Join-Path $PSScriptRoot 'report_btc_operational_audit.js') $Session
    if($LASTEXITCODE -ne 0){throw 'Final audit report failed'}
    Write-AuditJson $statusFile @{at=[datetime]::UtcNow.ToString('o');pid=$PID;phase='completed';samples=$count;endsAt=$manifest.endsAt;localOnly=$true;noWorkerChanges=$true}
} catch {
    Write-AuditJson $statusFile @{at=[datetime]::UtcNow.ToString('o');pid=$PID;phase='failed';samples=$count;error=$_.Exception.Message;endsAt=$manifest.endsAt;localOnly=$true}
    throw
} finally {$lock.ReleaseMutex();$lock.Dispose()}
