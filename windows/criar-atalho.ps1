# Compila o Skill Study e cria o atalho "Skill Study" na Área de Trabalho.
# Rode de novo depois de atualizar o código:
#   powershell -ExecutionPolicy Bypass -File windows\criar-atalho.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root 'bin\skillstudy.exe'

foreach ($tool in 'go', 'npm') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "O programa '$tool' não foi encontrado. Instale o Go e o Node.js e tente de novo."
    }
}

# Um app aberto pelo atalho impediria a troca do executável.
try {
    $health = Invoke-RestMethod 'http://127.0.0.1:5174/api/health' -TimeoutSec 2
    if ($health.app -eq 'skill-study') {
        Write-Host 'Encerrando o Skill Study que está aberto...'
        Invoke-RestMethod 'http://127.0.0.1:5174/api/shutdown' -Method Post -Headers @{ 'X-Skill-Study' = '1' } | Out-Null
        Start-Sleep -Seconds 2
    }
} catch { }

Write-Host 'Compilando a interface...'
Push-Location (Join-Path $root 'frontend')
try {
    if (-not (Test-Path 'node_modules')) {
        cmd /c 'npm ci'
        if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar as dependências da interface.' }
    }
    cmd /c 'npm run build --silent >nul 2>&1'
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao compilar a interface. Rode "npm run build" na pasta frontend para ver o erro.' }
} finally { Pop-Location }

Write-Host 'Compilando o servidor...'
Push-Location (Join-Path $root 'backend')
try {
    # windowsgui: abre sem janela de terminal.
    & go build -ldflags '-H=windowsgui' -o $exe ./cmd/skillstudy
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao compilar o servidor.' }
} finally { Pop-Location }

$link = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Skill Study.lnk'
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$shortcut.TargetPath = $exe
$shortcut.Arguments = '-open -log ..\bin\skillstudy.log'
$shortcut.WorkingDirectory = Join-Path $root 'backend' # os dados ficam em ..\knowledge
$shortcut.IconLocation = Join-Path $PSScriptRoot 'skill-study.ico'
$shortcut.Description = 'Abrir o Skill Study no navegador'
$shortcut.Save()
Write-Host "Pronto: atalho criado em $link"
