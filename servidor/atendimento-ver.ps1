# Mostra por que o atendimento do WhatsApp nao ligou neste computador. So confere: nao muda a instalacao e nao mostra nenhuma chave.
& {
  $ErrorActionPreference = 'Continue'; $ProgressPreference = 'SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol = 'Tls12'
  $D = Join-Path $env:ProgramData '3rex-atendimento'; $T = '3REX Atendimento WhatsApp'; $P = '3REX Verificar'; $S = "$D\diario\ver.log"; $js = "$D\app\ver.js"
  function Limpo($t) { $t = "$t" -replace 'AIza[\w-]+|AQ\.[\w.-]+|sk-ant-[\w-]+|ya29\.[\w.-]+', '***'; $t.Substring(0, [Math]::Min(230, $t.Length)) }
  if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Host 'Abra o PowerShell como administrador e cole a linha de novo.'; return }
  Write-Host '== 3REX: verificando o atendimento (ate 3 minutos) =='
  $k = Get-ScheduledTask -TaskName $T -ErrorAction SilentlyContinue
  if ($k) { $i = $k | Get-ScheduledTaskInfo; Write-Host ('tarefa: {0} | resultado 0x{1:X} | ultima vez {2:HH:mm:ss} | agora {3:HH:mm:ss}' -f $k.State, $i.LastTaskResult, $i.LastRunTime, (Get-Date)) } else { Write-Host 'tarefa: nao existe' }
  Write-Host ('programa rodando: ' + @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'zap\.js' }).Count)
  try { $h = [DateTime]::Parse((Invoke-WebRequest -UseBasicParsing -Method Head -TimeoutSec 15 'https://www.google.com/generate_204').Headers['Date']).ToUniversalTime(); Write-Host ('relogio: diferenca de {0} segundos' -f [int]([DateTime]::UtcNow - $h).TotalSeconds) } catch { Write-Host "relogio: $(Limpo $_.Exception.Message)" }
  try { Write-Host ('antivirus: ' + ((Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct -ErrorAction Stop).displayName -join ', ')) } catch { }
  if (Test-Path "$D\diario\atendimento.log") { Write-Host 'diario:'; Get-Content -Encoding UTF8 "$D\diario\atendimento.log" -Tail 6 | ForEach-Object { Write-Host "  $(Limpo $_)" } } else { Write-Host 'diario: vazio' }
  if (-not (Test-Path "$D\app\zap.js")) { Write-Host 'programa: nao instalado'; return }
  # repete os passos da partida, um por um, com a mesma conta do Windows que o atendimento usa
  $u = New-Object Text.UTF8Encoding $false
  [IO.File]::WriteAllText($js, @'
const t0 = Date.now(), diz = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a);
const passo = async (n, f) => { let t; try { await Promise.race([f(), new Promise((_, r) => { t = setTimeout(() => r(new Error('sem resposta em 30 s')), 30000); })]); diz('ok', n); } catch (e) { diz('FALHOU', n + ':', e.code || '', String(e.message).split('\n')[0]); } clearTimeout(t); };
(async () => {
  diz('ligou', process.version); const E = process.env; diz('chaves', !!(E.GEMINI_API_KEY || E.ANTHROPIC_API_KEY), !!E.INFINITE_TAG, !!E.ZAP_PASTA);
  await passo('partes', async () => { require('firebase-admin/app'); require('firebase-admin/firestore'); require('./atendimento'); require('./gemini'); require('./pagamento'); require('./matricula'); });
  await passo('whatsapp', () => import('@whiskeysockets/baileys'));
  await passo('gravar', async () => { const a = E.ZAP_PASTA + '/ver.txt'; require('fs').writeFileSync(a, 'x'); require('fs').unlinkSync(a); });
  await passo('porta', () => new Promise((ok, ruim) => { const s = require('net').createServer().once('error', ruim).listen(47831, '127.0.0.1', () => s.close(ok)); }));
  await passo('audio', async () => { const o = require('./ouvido').criarOuvido({ pasta: require('path').join(require('path').dirname(E.ZAP_PASTA), 'ouvido'), log: m => { throw new Error(m); } }); if (!o.pronto()) throw new Error('sem o modelo'); const a = process.argv[2]; if (a) diz('ouviu', await o.ouve(require('fs').readFileSync(a))); o.fecha(); });
  const { initializeApp, cert } = require('firebase-admin/app'), { getFirestore, initializeFirestore } = require('firebase-admin/firestore'), c = cert(E.GOOGLE_APPLICATION_CREDENTIALS);
  await passo('conta', () => c.getAccessToken());
  await passo('banco', () => getFirestore(initializeApp({ projectId: 'rex-fit-10f0d' })).doc('atendimento/config').get());
  await passo('banco por outro caminho', () => initializeFirestore(initializeApp({ projectId: 'rex-fit-10f0d' }, 'b'), { preferRest: true }).doc('atendimento/config').get());
  diz('fim'); process.exit(0);
})().catch(e => { diz('PAROU', e.message); process.exit(1); });
'@, $u)
  if (Test-Path $S) { Remove-Item -Force $S }
  $node = (Get-ChildItem $D -Directory -Filter 'node-v*' | Select-Object -First 1).FullName + '\node.exe'
  $a = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\cmd.exe" -Argument "/c `"`"$node`" --env-file=`"$D\chaves.env`" ver.js $env:VER_AUDIO > `"$S`" 2>&1`"" -WorkingDirectory "$D\app"
  try {
    Register-ScheduledTask -Force -TaskName $P -Action $a -Settings (New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries) -Principal (New-ScheduledTaskPrincipal -UserId 'S-1-5-19' -LogonType ServiceAccount) -ErrorAction Stop | Out-Null
    Start-ScheduledTask -TaskName $P -ErrorAction Stop; foreach ($n in 1..80) { Start-Sleep 2; if ((Get-ScheduledTask -TaskName $P).State -ne 'Running') { break } }
    Write-Host ('partida: resultado 0x{0:X}' -f (Get-ScheduledTask -TaskName $P | Get-ScheduledTaskInfo).LastTaskResult)
  } catch { Write-Host "partida: $(Limpo $_.Exception.Message)" }
  if (Test-Path $S) { Get-Content -Encoding UTF8 $S -Tail 16 | ForEach-Object { Write-Host "  $(Limpo $_)" } } else { Write-Host '  nada foi escrito' }
  Stop-ScheduledTask -TaskName $P -ErrorAction SilentlyContinue; Unregister-ScheduledTask -TaskName $P -Confirm:$false -ErrorAction SilentlyContinue; Remove-Item -Force -ErrorAction SilentlyContinue $js, $S
  Write-Host 'FIM. Tire uma foto desta tela e mande para o Claude.'
}
