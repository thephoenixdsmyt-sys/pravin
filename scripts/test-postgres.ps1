$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$testFolder = Join-Path ([IO.Path]::GetTempPath()) ('rescrap-pg-' + [guid]::NewGuid())
$null = New-Item -ItemType Directory -Path $testFolder
$cluster = Join-Path $testFolder 'cluster'
& initdb -D $cluster -U postgres -A trust --no-sync --no-locale -E UTF8 | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL initialization failed.' }
$files = @((Join-Path $project 'tests/integration/supabase-stub.sql'))
$files += @(Get-ChildItem (Join-Path $project 'supabase/migrations') -Filter '*.sql' | Sort-Object Name | Select-Object -ExpandProperty FullName)
$files += (Join-Path $project 'tests/integration/marketplace.sql')
$sql = (($files | ForEach-Object { Get-Content -Raw -LiteralPath $_ }) -join "`n") -split '\r?\n' |
  Where-Object { $_.Trim() -and -not $_.Trim().StartsWith('--') }
$inputFile = Join-Path $testFolder 'input.sql'
$stdout = Join-Path $testFolder 'output.txt'
$stderr = Join-Path $testFolder 'errors.txt'
[IO.File]::WriteAllText($inputFile, ($sql -join "`n") + "`n`n", [Text.UTF8Encoding]::new($false))
$process = Start-Process postgres -ArgumentList @('--single','-j','-D',('"{0}"' -f $cluster),'-c','wal_level=logical','postgres') -RedirectStandardInput $inputFile -RedirectStandardOutput $stdout -RedirectStandardError $stderr -WindowStyle Hidden -Wait -PassThru
$errors = Select-String -LiteralPath $stderr -Pattern 'ERROR:|FATAL:|PANIC:'
$passed = Select-String -LiteralPath $stderr -SimpleMatch 'RESCRAP SQL INTEGRATION PASSED'
if ($process.ExitCode -ne 0 -or $errors -or -not $passed) {
 $errors | ForEach-Object { Write-Output $_.Line }
 Select-String -LiteralPath $stderr -Pattern 'CONTEXT:|DETAIL:' | Select-Object -First 10 | ForEach-Object { Write-Output $_.Line }
 throw "PostgreSQL test failed. Logs are in $testFolder"
}
Select-String -LiteralPath $stderr -SimpleMatch 'Standalone mode bypasses row-level security' | ForEach-Object { Write-Output $_.Line }
Write-Output 'RESCRAP SQL INTEGRATION PASSED'

