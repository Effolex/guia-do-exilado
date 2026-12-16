# Baixa um Node.js portatil (usado pelo executar.bat quando o Node do sistema e antigo).
# Confere o SHA-256 com o SHASUMS256.txt oficial antes de extrair.
param(
  [Parameter(Mandatory = $true)][string]$Versao,
  [Parameter(Mandatory = $true)][string]$Destino
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
New-Item -ItemType Directory -Force $Destino | Out-Null
$nome = "node-v$Versao-win-x64.zip"
$base = "https://nodejs.org/dist/v$Versao/"
$zip = Join-Path $Destino $nome
Invoke-WebRequest ($base + $nome) -OutFile $zip -UseBasicParsing
$sums = (Invoke-WebRequest ($base + 'SHASUMS256.txt') -UseBasicParsing).Content
$linha = ($sums -split "`n") | Where-Object { $_ -match [regex]::Escape($nome) + '$' } | Select-Object -First 1
$esperado = ($linha -split '\s+')[0].ToLower()
$real = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
if ($real -ne $esperado) { Remove-Item $zip; throw "SHA-256 do Node nao confere ($real <> $esperado)" }
Expand-Archive $zip -DestinationPath $Destino -Force
Remove-Item $zip
