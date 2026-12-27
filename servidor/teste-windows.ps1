# Usado so pelo teste automatico do GitHub (atendimento-windows.yml). Nao rodar no computador da academia.
# prova do defeito antigo: * no meio do caminho com -Include
$q = "$env:TEMP\q"; New-Item -ItemType Directory -Force "$q\a\pasta\servidor", "$q\b" | Out-Null; Set-Content "$q\a\pasta\servidor\zap.js" 'x'; Copy-Item "$q\a\*\servidor\*" "$q\b" -Include '*.js', 'package.json'; Write-Host "jeito antigo copiou: $(@(Get-ChildItem "$q\b").Count)"
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol = 'Tls12'
$T = '3REX Atendimento WhatsApp'; $D = "$env:ProgramData\3rex-atendimento"; $BANCO = 'http://127.0.0.1:8088/v1/projects/rex-fit-10f0d/databases/(default)/documents'; $H = @{ Authorization = 'Bearer owner' }
Invoke-WebRequest -UseBasicParsing 'https://storage.googleapis.com/firebase-preview-drop/emulator/cloud-firestore-emulator-v1.19.8.jar' -OutFile "$env:TEMP\e.jar"
$java = if ($env:JAVA_HOME_21_X64) { "$env:JAVA_HOME_21_X64\bin\java.exe" } else { 'java' }
Start-Process $java -ArgumentList '-jar', "$env:TEMP\e.jar", '--port', '8088', '--host', '127.0.0.1' -WindowStyle Hidden; Start-Sleep 10
function Le { try { (Invoke-RestMethod "$BANCO/atendimento/estado" -Headers $H).fields } catch { $null } }
function Espera($nome, $s, [scriptblock]$b) { foreach ($n in 1..$s) { if (& $b) { Write-Host "ok: $nome"; return }; Start-Sleep 1 }; if (Test-Path "$D\diario\atendimento.log") { Get-Content "$D\diario\atendimento.log" -Tail 20 }; throw "falhou: $nome" }
# o mesmo arquivo que o atendimento.sh gera, com o instalador desta copia, que baixa do GitHub como no computador da academia
$sh = [IO.File]::ReadAllLines("$PSScriptRoot\atendimento.sh"); $a = [array]::IndexOf($sh, "{ cat <<'CMD'"); $z = [array]::IndexOf($sh, 'CMD'); $cab = $sh[($a + 1)..($z - 1)]
$cab = $cab | ForEach-Object { $_ -replace "Invoke-WebRequest -UseBasicParsing 'https://raw[^']+' -OutFile \`$p;& \`$p", "& '$PSScriptRoot\atendimento.ps1' -ZIP 'https://codeload.github.com/thiagoduque84/3rexfit/zip/$env:GITHUB_SHA'" }
if (-not ($cab -match 'ZIP')) { throw 'o cabecalho do arquivo mudou' }
$conta = '{"type":"service_account","project_id":"rex-fit-10f0d","private_key_id":"x","private_key":"falsa","client_email":"a@b.c","client_id":"1"}'
$dados = @{ env = @('GEMINI_API_KEY=AIzaFalsa', 'INFINITE_TAG=falsa', 'FIRESTORE_EMULATOR_HOST=127.0.0.1:8088'); conta = $conta } | ConvertTo-Json
$dir = "$env:TEMP\pasta com espaco"; New-Item -ItemType Directory -Force $dir | Out-Null; $arq = "$dir\instalar-atendimento.cmd"
[IO.File]::WriteAllLines($arq, [string[]]($cab + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($dados), 'InsertLineBreaks').Split("`r`n", [StringSplitOptions]::RemoveEmptyEntries)))
function Instala($f) { $ErrorActionPreference = 'Continue'; $s = cmd /c "`"$f`" < nul" 2>&1 | Out-String; Write-Host $s; if ($s -notmatch 'PRONTO' -or $s -match 'cannot be found') { throw 'a instalacao nao terminou' } }
Instala $arq
if (Test-Path $arq) { throw 'o arquivo com as chaves ficou no computador' }
Espera 'banco recebeu a situacao' 30 { (Le).st.stringValue -eq 'desconectado' }
$dono = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'zap\.js' } | ForEach-Object { (Invoke-CimMethod $_ -MethodName GetOwnerSid).Sid }; if ($dono -ne 'S-1-5-19') { throw "rodando como $dono" }
if ((Get-Acl "$D\chaves.env").Access | Where-Object { $_.IdentityReference -match 'Users|Everyone' }) { throw 'chaves abertas para qualquer usuario' }
# o audio de teste e uma voz sintetica. A verificacao roda com a conta do atendimento, entao a copia fica onde ela le
Copy-Item "$PSScriptRoot\teste-audio.ogg" "$D\diario\t.ogg"; $env:VER_AUDIO = "$D\diario\t.ogg"
# verificacao que o Thiago cola no PowerShell quando a instalacao nao liga
$v = powershell -NoProfile -Command "Get-Content -Raw '$PSScriptRoot\atendimento-ver.ps1' | iex" 2>&1 | Out-String; Write-Host $v
if ($v -notmatch 'ok partes' -or $v -notmatch 'ok whatsapp' -or $v -notmatch 'ouviu .*quanto custa o plano' -or $v -notmatch 'FIM\.' -or (Get-ScheduledTask -TaskName '3REX Verificar' -ErrorAction SilentlyContinue)) { throw 'a verificacao falhou' }
# QR de verdade, do WhatsApp; ninguem conecta
Invoke-RestMethod -Method Patch "$BANCO/atendimento/pedido" -Headers $H -ContentType 'application/json' -Body '{"fields":{"acao":{"stringValue":"conectar"},"id":{"stringValue":"t1"}}}' | Out-Null
Espera 'WhatsApp mandou o QR Code' 60 { $e = Le; $e.st.stringValue -eq 'qr' -and $e.qr.stringValue.Length -gt 50 }
# queda: derruba o programa e espera voltar sozinho
$antes = (Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'zap\.js' }).ProcessId; Stop-Process -Force -Id $antes
Espera 'voltou sozinho depois de cair' 100 { $p = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'zap\.js' }; $p -and $p.ProcessId -ne $antes }
# atualizar pelo atalho, que nao pode ter chave
$atalho = "$env:PUBLIC\Desktop\Atualizar atendimento 3REX.cmd"; if ((Get-Content -Raw $atalho) -match 'DADOS') { throw 'o atalho leva dados' }
Instala $atalho; if (-not (Test-Path $atalho)) { throw 'o atalho sumiu' }
# remover, quando o atendimento muda de computador
$tira = "$env:PUBLIC\Desktop\Remover atendimento 3REX.cmd"; $ErrorActionPreference = 'Continue'; $s = cmd /c "echo SIM| `"$tira`"" 2>&1 | Out-String; $ErrorActionPreference = 'Stop'; Write-Host $s
if ($s -notmatch 'PRONTO' -or (Test-Path $D) -or (Test-Path $tira) -or (Test-Path $atalho) -or (Get-ScheduledTask -TaskName $T -ErrorAction SilentlyContinue)) { throw 'a remocao deixou coisa para tras' }; Write-Host 'TUDO CERTO'
