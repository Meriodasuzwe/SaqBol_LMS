param([switch]$Apply)
$ErrorActionPreference = 'Stop'
$OutputEncoding=[System.Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
$repoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).ProviderPath
$container = 'saqbol_core_service'
$labelsJson = docker inspect $container --format '{{json .Config.Labels}}'
$workDir = ($labelsJson | ConvertFrom-Json).'com.docker.compose.project.working_dir'
if ($LASTEXITCODE -ne 0 -or -not [string]::Equals($workDir.Trim(),$repoRoot,[StringComparison]::OrdinalIgnoreCase)) {
    throw 'Backend belongs to another checkout or is unavailable. No change made.'
}
$readinessCode = @'
import json
from django.conf import settings
from quizzes.exam_bank_selection import readiness
reports=[readiness(language) for language in ('kk','ru')]
print(json.dumps({'local_debug':settings.DEBUG,'ready':all(report['ready'] for report in reports),'missing':sum(r['missing'] for report in reports for r in report['requirements'])}))
'@
$readyText = docker exec $container python manage.py shell -c $readinessCode
if ($LASTEXITCODE -ne 0) { throw 'Cannot check the local bank. No change made.' }
$ready = $readyText | ConvertFrom-Json
if (-not $ready.local_debug -or -not $ready.ready -or $ready.missing -ne 0) {
    throw 'Requires a local DEBUG backend and complete Kazakh and Russian banks. No change made.'
}
if (-not $Apply) {
    Write-Output 'Ready. Run with -Apply to enable both language pools and recreate only the local backend.'
    exit 0
}
# Opaque runtime environment is passed directly back to Compose in memory.
# Do not print it, write an env file, or call `docker compose config`.
$runtimeEnvironmentJson = docker inspect $container --format '{{json .Config.Env}}'
if ($LASTEXITCODE -ne 0) { throw 'Cannot preserve the runtime environment.' }
$runtimeCommandJson = docker inspect $container --format '{{json .Config.Cmd}}'
if ($LASTEXITCODE -ne 0) { throw 'Cannot preserve the runtime command.' }
$runtimeEnvironment = @{}
foreach ($entry in ($runtimeEnvironmentJson | ConvertFrom-Json)) {
    $pair = $entry.Split('=',2)
    if ($pair.Length -ne 2) { throw 'Invalid runtime environment format.' }
    $runtimeEnvironment[$pair[0]] = $pair[1]
}
if ($runtimeEnvironment['POSTGRES_HOST'] -notin @('db_core','saqbol_db_core')) {
    throw 'Refusing a backend configured outside the local Docker database.'
}
$runtimeEnvironment['EXAM_SOURCE_MODES'] = '{"m094_profile_kk_v1":"question_bank","m094_profile_ru_v1":"question_bank"}'
$environmentFlow = $runtimeEnvironment | ConvertTo-Json -Depth 10 -Compress
$privateRuntime = "services:`n  core_service:`n    env_file: !reset []`n    command: $runtimeCommandJson`n    environment: $environmentFlow`n"
try {
    Push-Location -LiteralPath $repoRoot
    try {
        $privateRuntime | docker compose -f docker-compose.yml -f docker-compose.local.yml -f - up -d --no-deps --no-build core_service
        if ($LASTEXITCODE -ne 0) { throw 'Local backend update failed. No database operations were requested.' }
    } finally { Pop-Location }
} finally {
    $runtimeEnvironmentJson=$null; $runtimeEnvironment=$null; $environmentFlow=$null; $privateRuntime=$null
}
Write-Output 'Local backend updated. No migrations, database recreation, volume deletion or test attempts requested.'
