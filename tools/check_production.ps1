# Run in a separate PowerShell process from the repository root.
param([ValidateRange(1024,65535)][int]$Port=18791)
$ErrorActionPreference = 'Stop'
$project = 'km-check-' + [guid]::NewGuid().ToString('N').Substring(0,12)
$env:DJANGO_SECRET_KEY = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
$env:POSTGRES_DB = 'km_smoke'
$env:POSTGRES_USER = 'km_smoke'
$env:POSTGRES_PASSWORD = [guid]::NewGuid().ToString('N')
$env:GF_SECURITY_ADMIN_PASSWORD = [guid]::NewGuid().ToString('N')
$env:EMAIL_HOST_USER = ''
$env:EMAIL_HOST_PASSWORD = ''
$env:ALLOWED_HOSTS = 'localhost'
$env:KM_HTTP_PORT = "$Port"
$env:FRONTEND_URL = "http://127.0.0.1:$Port"
$empty = New-TemporaryFile

function Invoke-CheckCompose {
    docker compose --env-file $empty.FullName -p $project -f docker-compose.prod.yml --profile monitoring @args
    if ($LASTEXITCODE) { throw "Compose failed: $($args[0])" }
}

function Get-CheckPage($path, $type) {
    $r = Invoke-WebRequest -UseBasicParsing -Uri ($env:FRONTEND_URL + $path) -TimeoutSec 10
    if ($r.StatusCode -ne 200 -or "$($r.Headers['Content-Type'])" -notmatch $type) {
        throw "Unexpected response for $path"
    }
    Write-Host "OK $path"
    return $r.Content
}

try {
    Invoke-CheckCompose config --quiet
    Invoke-CheckCompose up -d --build --wait --wait-timeout 180
    Invoke-CheckCompose exec -T core_service python manage.py check
    Invoke-CheckCompose exec -T core_service python manage.py migrate --check
    Invoke-CheckCompose exec -T core_service python manage.py shell -c "from django.conf import settings as s; assert not s.DEBUG and s.EMAIL_HOST != 'mailpit' and not s.CORS_ALLOW_ALL_ORIGINS"
    Invoke-CheckCompose exec -T nginx nginx -t
    $index = Get-CheckPage '/' 'text/html'
    if ($index -match '@vite/client' -or $index -notmatch 'src="(/assets/[^"]+\.js)"') { throw 'Vite bundle missing' }
    $null = Get-CheckPage $Matches[1] 'javascript'
    foreach ($path in '/welcome','/register','/exams','/courses') {
        if ((Get-CheckPage $path 'text/html') -ne $index) { throw "SPA fallback failed for $path" }
    }
    $null = Get-CheckPage '/api/static/admin/css/base.css' 'text/css'
    $null = Get-CheckPage '/ocr/v7/worker.min.js' 'javascript'
    if (((Get-CheckPage '/api/health/' 'application/json') | ConvertFrom-Json).status -ne 'ok') { throw 'API failed' }
    foreach ($path in '/api/prometheus/metrics','/assets/missing.js') {
        $status = curl.exe -s -o NUL -w '%{http_code}' ($env:FRONTEND_URL + $path)
        if ($status -ne '404') { throw "Expected 404 at $path, got $status" }
    }
    $published = docker ps --filter "label=com.docker.compose.project=$project" --format '{{.Ports}}' |
        Where-Object { $_ -match '->' }
    if (@($published).Count -ne 1 -or $published -ne "127.0.0.1:${Port}->80/tcp") { throw "Unexpected mappings: $published" }
    Write-Host "Only published port: $published"
    # Use the isolated application's own service network, without exposing monitoring.
    $internal = @'
import json, time
from pathlib import Path
from urllib.request import urlopen

Path('/app/media/stand-check.txt').write_text('temporary file')
with urlopen('http://nginx/api/media/stand-check.txt', timeout=5) as response:
    assert response.read() == b'temporary file'
print('OK media volume')
for attempt in range(20):
    try:
        with urlopen('http://grafana:3000/api/health', timeout=3) as response:
            assert json.load(response)['database'] == 'ok'
        with urlopen('http://prometheus:9090/api/v1/targets', timeout=3) as response:
            targets = json.load(response)['data']['activeTargets']
            assert any(t['labels']['job'] == 'django_core' and t['health'] == 'up' for t in targets)
        break
    except (AssertionError, OSError):
        if attempt == 19:
            raise
        time.sleep(2)
print('OK Grafana and Prometheus scraping Django')
'@
    $internal | docker compose --env-file $empty.FullName -p $project -f docker-compose.prod.yml exec -T core_service python -
    if ($LASTEXITCODE) { throw 'Internal checks failed' }
    Invoke-CheckCompose ps
} catch {
    Invoke-CheckCompose logs --tail 12 prepare core_service nginx
    throw
} finally {
    try { Invoke-CheckCompose down --volumes --timeout 10 }
    finally { Remove-Item -LiteralPath $empty.FullName }
}
