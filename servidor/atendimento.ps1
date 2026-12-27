# Instala ou atualiza o atendimento por IA do WhatsApp num computador Windows da academia.
# Quem chama e o arquivo gerado pelo atendimento.sh. So letras sem acento: o Windows le este arquivo em outra codificacao.
param([string]$ZIP = 'https://codeload.github.com/thiagoduque84/3rexfit/zip/refs/heads/main')
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol = 'Tls12'
$D = Join-Path $env:ProgramData '3rex-atendimento'; $TAREFA = '3REX Atendimento WhatsApp'
$NODE = 'node-v22.24.0-win-x64'; $NODESHA = '4263B6F719B291CEEC663D4416100E745429F3981E76EB97D362409E635E3366'; $BAILEYS = '7.3.0'
function Roda([string]$oque, [scriptblock]$b) { $ErrorActionPreference = 'Continue'; $s = & $b 2>&1 | Out-String; if ($LASTEXITCODE -ne 0) { throw "$oque`: $($s.Trim())" } }
function Expande($zip, $dest) { New-Item -ItemType Directory -Force $dest | Out-Null; Roda 'abrir arquivo' { & "$env:SystemRoot\System32\tar.exe" -xf $zip -C $dest } }
try {
  if (-not [Environment]::Is64BitOperatingSystem -or [Environment]::OSVersion.Version.Build -lt 17763) { throw 'Este computador precisa ter Windows 10 ou 11 de 64 bits, atualizado.' }
  Write-Host '1/5 Preparando a pasta...'
  $linhas = @([IO.File]::ReadAllLines($env:ARQ)); $i = [array]::IndexOf($linhas, ':DADOS'); $dados = $null
  if ($i -ge 0) { $dados = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String((($linhas[($i + 1)..($linhas.Count - 1)]) -join ''))) | ConvertFrom-Json }
  elseif (-not (Test-Path "$D\chaves.env")) { throw 'Falta o arquivo de instalacao gerado no Google.' }
  if (Get-ScheduledTask -TaskName $TAREFA -ErrorAction SilentlyContinue) { Disable-ScheduledTask -TaskName $TAREFA | Out-Null; Stop-ScheduledTask -TaskName $TAREFA; Start-Sleep 3 }
  New-Item -ItemType Directory -Force $D, "$D\diario", "$D\whatsapp" | Out-Null
  # so o administrador e o proprio atendimento leem a pasta: ali ficam as chaves. Os codigos sao os mesmos em qualquer idioma do Windows.
  Roda 'permissoes' { icacls $D /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-19:(OI)(CI)RX' }
  foreach ($p in 'diario', 'whatsapp') { Roda 'permissoes' { icacls "$D\$p" /grant:r '*S-1-5-19:(OI)(CI)M' } }
  if ($dados) {
    $u = New-Object Text.UTF8Encoding $false; [IO.File]::WriteAllText("$D\conta.json", $dados.conta, $u)
    $e = @($dados.env) + "GOOGLE_APPLICATION_CREDENTIALS=$D\conta.json", "ZAP_PASTA=$D\whatsapp", "ZAP_DIARIO=$D\diario\atendimento.log"; [IO.File]::WriteAllText("$D\chaves.env", ($e -join "`n") + "`n", $u)
  }
  Write-Host '2/5 Baixando o programa base...'
  if (-not (Test-Path "$D\$NODE\node.exe")) {
    $z = "$D\node.zip"; Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$($NODE.Split('-')[1])/$NODE.zip" -OutFile $z
    if ((Get-FileHash $z -Algorithm SHA256).Hash -ne $NODESHA) { throw 'O programa base chegou alterado. Tente de novo.' }
    Expande $z $D; Remove-Item $z
  }
  Write-Host '3/5 Baixando o atendimento (uns 3 minutos, nao feche)...'
  $novo = "$D\novo"; if (Test-Path $novo) { Remove-Item -Recurse -Force $novo }; New-Item -ItemType Directory $novo | Out-Null
  if (Test-Path "$D\baixado") { Remove-Item -Recurse -Force "$D\baixado" }
  Invoke-WebRequest -UseBasicParsing $ZIP -OutFile "$D\app.zip"; Expande "$D\app.zip" "$D\baixado"
  # a pasta de dentro sai por nome: com * no meio do caminho, o -Include do Windows nao copia nada e nao avisa
  $raiz = (Get-ChildItem "$D\baixado" -Directory | Select-Object -First 1).FullName; Copy-Item "$raiz\servidor\*" $novo -Include '*.js', 'package.json'
  foreach ($x in 'zap.js', 'atendimento.js', 'gemini.js', 'package.json') { if (-not (Test-Path "$novo\$x")) { throw "faltou o arquivo $x." } }
  Remove-Item -Recurse -Force "$D\baixado", "$D\app.zip"
  $env:Path = "$D\$NODE;$env:Path"
  Push-Location $novo; try { Roda 'baixar partes' { & "$D\$NODE\node.exe" "$D\$NODE\node_modules\npm\bin\npm-cli.js" install --omit=dev --ignore-scripts --no-save --no-package-lock --no-audit --no-fund --loglevel=error "@whiskeysockets/baileys@$BAILEYS" "sherpa-onnx-node@2.0.4" "ogg-opus-decoder@1.7.5" } } finally { Pop-Location }
  if (Test-Path "$D\app") { Remove-Item -Recurse -Force "$D\app" }; Rename-Item $novo 'app'
  # modelo que transforma audio em texto aqui mesmo. Fica fora da pasta do programa para baixar uma vez so. Sem ele, o atendimento funciona e pede para escrever.
  $ouv = "$D\ouvido"; New-Item -ItemType Directory -Force $ouv | Out-Null
  $partes = @(@('small-encoder.int8.onnx', '4cbe7b22fa9026b843b60a68640c747de05bafb1a11b57edc0e66c232d9f33a9'), @('small-decoder.int8.onnx', 'acad50b5c782696e91b55914cc5ab4f756f1532f76e22aa6fc615f39fb69a8ee'), @('small-tokens.txt', 'b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126'))
  if ($partes | Where-Object { -not (Test-Path "$ouv\$($_[0])") }) {
    Write-Host '    Baixando a parte que entende audio (380 MB, so na primeira vez)...'
    foreach ($q in $partes) { $f = "$ouv\$($q[0])"; if (Test-Path $f) { continue }
      try { Invoke-WebRequest -UseBasicParsing "https://huggingface.co/csukuangfj/sherpa-onnx-whisper-small/resolve/main/$($q[0])" -OutFile "$f.tmp"; if ((Get-FileHash "$f.tmp" -Algorithm SHA256).Hash -ne $q[1]) { throw 'arquivo alterado' }; Move-Item -Force "$f.tmp" $f }
      catch { Remove-Item -Force -ErrorAction SilentlyContinue "$f.tmp"; Write-Host "    Nao consegui agora ($($_.Exception.Message)). O atendimento funciona sem isso. Para tentar de novo, use o atalho de atualizar."; break } }
  }
  Write-Host '4/5 Deixando ligado sempre...'
  # a tarefa confere de minuto em minuto: se o computador religar ou o programa cair, ele volta sozinho, sem ninguem entrar no Windows
  $gatilhos = (New-ScheduledTaskTrigger -AtStartup), (New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(-1) -RepetitionInterval (New-TimeSpan -Minutes 1))
  $acao = New-ScheduledTaskAction -Execute "$D\$NODE\node.exe" -Argument "--env-file=`"$D\chaves.env`" zap.js" -WorkingDirectory "$D\app"
  $regras = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero)
  $diario = "$D\diario\atendimento.log"; if (Test-Path $diario) { Move-Item -Force $diario "$diario.antigo" }
  Register-ScheduledTask -Force -TaskName $TAREFA -Trigger $gatilhos -Action $acao -Settings $regras -Principal (New-ScheduledTaskPrincipal -UserId 'S-1-5-19' -LogonType ServiceAccount) | Out-Null
  foreach ($x in 'standby-timeout-ac', 'hibernate-timeout-ac') { powercfg /change $x 0 }
  try { Set-Service W32Time -StartupType Automatic; Start-Service W32Time; w32tm /resync | Out-Null } catch { } # hora errada derruba a ligacao com o banco
  Start-ScheduledTask -TaskName $TAREFA
  Write-Host '5/5 Conferindo...'
  $ok = $false; foreach ($n in 1..45) { Start-Sleep 2; if ((Test-Path $diario) -and (Select-String -Quiet -SimpleMatch 'atendimento no ar' $diario)) { $ok = $true; break } }
  if (-not $ok) { if (Test-Path $diario) { Get-Content $diario -Tail 5 | ForEach-Object { $_.Substring(0, [Math]::Min(300, $_.Length)) } }; throw 'O atendimento nao ligou.' }
  # atalho para atualizar, sem nenhuma chave dentro; e apaga o arquivo que trouxe as chaves
  if ($i -gt 0) { [IO.File]::WriteAllLines((Join-Path $env:PUBLIC 'Desktop\Atualizar atendimento 3REX.cmd'), [string[]]$linhas[0..($i - 1)]); Remove-Item -Force $env:ARQ }
  # atalho para tirar tudo deste computador, chaves junto, quando o atendimento for para outro
  [IO.File]::WriteAllLines((Join-Path $env:PUBLIC 'Desktop\Remover atendimento 3REX.cmd'), [string[]]@('@echo off', 'title 3REX FIT - Remover atendimento', 'set "ARQ=%~f0"',
    'net session >nul 2>&1 || (powershell -NoProfile -Command "Start-Process -Verb RunAs -FilePath $env:ARQ" & exit /b)', 'echo Isto tira o atendimento do WhatsApp deste computador.', 'set /p "R=Digite SIM e aperte Enter para continuar: "', 'if /i not "%R%"=="SIM" exit /b',
    ('powershell -NoProfile -ExecutionPolicy Bypass -Command "try{$ErrorActionPreference=''Stop'';$t=''' + $TAREFA + ''';if(Get-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue){Disable-ScheduledTask -TaskName $t|Out-Null;Stop-ScheduledTask -TaskName $t;Start-Sleep 3;Unregister-ScheduledTask -TaskName $t -Confirm:$false};$d=Join-Path $env:ProgramData ''3rex-atendimento'';if(Test-Path $d){Remove-Item -Recurse -Force $d};Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $env:PUBLIC ''Desktop\Atualizar atendimento 3REX.cmd''),$env:ARQ;Write-Host ''PRONTO! O atendimento saiu deste computador.''}catch{Write-Host $_.Exception.Message;Write-Host ''Nao terminou. Tire uma foto desta tela e mande para o Claude.''}" & pause & exit')))
  Write-Host ''; Write-Host 'PRONTO! Pode fechar esta janela.'; Write-Host 'Agora abra o sistema em Atendimento WhatsApp: teste a IA e depois toque em Conectar.'
} catch { Write-Host ''; Write-Host "Parei aqui: $($_.Exception.Message)"; Write-Host 'Tire uma foto desta tela e mande para o Claude.'; exit 1 }
