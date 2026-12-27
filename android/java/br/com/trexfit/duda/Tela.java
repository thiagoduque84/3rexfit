package br.com.trexfit.duda;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.DocumentsContract;
import android.provider.Settings;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.json.JSONArray;
import org.json.JSONObject;

/** Tela unica: colocar as chaves, liberar a bateria e ver se a Duda esta ligada. */
public class Tela extends Activity {
  private final Handler relogio = new Handler(Looper.getMainLooper());
  private TextView situacao, sub; private Button chaves, bateria, copiar, apagar, valer, voz, atualizar, parar;
  private final Runnable passo = new Runnable() { @Override public void run() { mostra(); relogio.postDelayed(this, 2000); } };

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    LinearLayout l = new LinearLayout(this); l.setOrientation(LinearLayout.VERTICAL); int m = px(24); l.setPadding(m, m, m, m);
    TextView tit = texto("Duda 3REX", 28); l.addView(tit);
    l.addView(sub = texto("", 16));
    situacao = texto("", 18); situacao.setPadding(0, px(20), 0, px(20)); l.addView(situacao);
    chaves = botao(l, "1. Escolher o arquivo das chaves", v -> startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
      .putExtra(DocumentsContract.EXTRA_INITIAL_URI, DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Download")), 1));
    bateria = botao(l, "2. Deixar ligada o tempo todo", v -> libera());
    valer = botao(l, "Começar a atender por este celular", v -> pergunta("A Duda vai atender o WhatsApp por este celular. Ela só começa quando o notebook estiver desconectado. Começar?", "Começar", () -> { try { Servico.valer(this).createNewFile(); } catch (Exception e) { aviso("Sem espaço no celular."); } Servico.recomeca(); }));
    voz = botao(l, "Baixar a parte que entende áudio (375 MB)", v -> pergunta("São 375 MB. Use o Wi-Fi.", "Baixar", Servico::baixaVoz));
    atualizar = botao(l, "Atualizar atendimento 3REX", v -> Servico.atualiza());
    copiar = botao(l, "Copiar a situação", v -> { getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Duda 3REX", relatorio())); aviso("Copiado. Cole na conversa com o Claude."); });
    parar = botao(l, "Parar de atender por este celular", v -> pergunta("A Duda deixa de responder no WhatsApp. Parar?", "Parar", () -> { Servico.valer(this).delete(); Servico.recomeca(); }));
    apagar = botao(l, "Apagar as chaves deste aparelho", v -> pergunta("A Duda para neste aparelho e as chaves são apagadas. Continuar?", "Apagar", () -> { Servico.desliga(this); Servico.valer(this).delete(); Chaves.apaga(this); new File(getFilesDir(), Servico.ESTADO).delete(); }));
    ScrollView s = new ScrollView(this); s.setFitsSystemWindows(true); s.addView(l); setContentView(s);
    Servico.liga(this);
  }
  private void pergunta(String t, String sim, Runnable f) { new AlertDialog.Builder(this).setMessage(t).setNegativeButton("Não", null).setPositiveButton(sim, (d, w) -> { f.run(); mostra(); }).show(); }
  @Override protected void onResume() { super.onResume(); relogio.post(passo); }
  @Override protected void onPause() { relogio.removeCallbacks(passo); super.onPause(); }

  private boolean semLimite() { return getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName()); }
  private void libera() {
    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) { requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 2); return; }
    pedeBateria();
  }
  @Override public void onRequestPermissionsResult(int r, String[] p, int[] g) { if (r == 2) pedeBateria(); }
  private void pedeBateria() { if (!semLimite()) startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()))); }

  @Override protected void onActivityResult(int r, int res, Intent d) {
    super.onActivityResult(r, res, d);
    if (r != 1 || res != RESULT_OK || d == null || d.getData() == null) return;
    Uri u = d.getData();
    try (InputStream i = getContentResolver().openInputStream(u)) {
      ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[8192];
      for (int n; (n = i.read(b)) > 0; ) { o.write(b, 0, n); if (o.size() > 65536) throw new Exception("grande"); }
      Chaves.guarda(this, o.toString("UTF-8"));
    } catch (Exception e) { aviso("Esse não é o arquivo das chaves. Escolha o chaves-duda.txt."); return; }
    boolean foi = false; try { foi = DocumentsContract.deleteDocument(getContentResolver(), u); } catch (Exception e) { /* avisa abaixo */ }
    aviso(foi ? "Chaves guardadas. Apaguei o arquivo baixado." : "Chaves guardadas. Agora apague o arquivo chaves-duda.txt dos Downloads.");
    Servico.desliga(this); Servico.liga(this); mostra();
  }

  private void mostra() {
    boolean tem = Chaves.tem(this), v = Servico.valer(this).exists(); ve(chaves, !tem); ve(apagar, tem && !v); ve(copiar, tem); ve(valer, tem && !v); ve(parar, tem && v); ve(voz, tem && !Servico.temVoz(this)); ve(atualizar, tem);
    boolean livre = !Servico.tarefa.endsWith("..."); voz.setEnabled(livre); atualizar.setEnabled(livre);
    sub.setText(v ? "Atendimento do WhatsApp neste celular." : "Em teste. A Duda ainda não atende o WhatsApp por aqui.");
    bateria.setVisibility(semLimite() ? View.GONE : View.VISIBLE); situacao.setText(resumo() + (Servico.tarefa.isEmpty() ? "" : "\n\n" + Servico.tarefa));
  }
  private static void ve(View b, boolean sim) { b.setVisibility(sim ? View.VISIBLE : View.GONE); }
  private String resumo() {
    if (!Chaves.tem(this)) return "Faltam as chaves. Toque no botão 1.";
    if (!Servico.fase.isEmpty()) return Servico.fase;
    JSONObject e = Servico.estado(this); if (e == null) return "Ligando...";
    if (Servico.valer(this).exists()) {
      String x = Servico.problema(e);
      return (x.isEmpty() ? "✅ Atendendo o WhatsApp" : "⚠️ " + x) + (e.optBoolean("audio") ? "\n✅ Entende áudio" : "\nSem áudio: pede para a pessoa escrever") + (e.optBoolean("matricula") ? "\n✅ Faz matrícula" : "\nMatrícula: passa para a equipe")
        + "\nParadas: " + e.optInt("paradas") + (e.optInt("paradas") > 0 ? ", a maior de " + tempo(e.optLong("maior")) : "");
    }
    long agora = System.currentTimeMillis(), bate = e.optLong("em"); StringBuilder s = new StringBuilder();
    s.append(agora - bate < 90_000 ? "✅ Ligada agora" : "❌ Parada há " + tempo(agora - bate)).append("\nTeste começou há ").append(tempo(agora - e.optLong("desde")));
    JSONArray v = e.optJSONArray("provas"); if (v != null) for (int i = 0; i < v.length(); i++) { JSONObject x = v.optJSONObject(i); s.append('\n').append(x.optBoolean("ok") ? "✅ " : "❌ ").append(x.optString("nome")); if (!x.optBoolean("ok")) s.append(": ").append(x.optString("erro")); }
    s.append("\nParadas: ").append(e.optInt("paradas")); if (e.optInt("paradas") > 0) s.append(", a maior de ").append(tempo(e.optLong("maior")));
    return s.toString();
  }
  private String relatorio() {
    JSONObject e = Servico.estado(this); StringBuilder s = new StringBuilder(resumo());
    s.append("\n").append(Build.MANUFACTURER).append(' ').append(Build.MODEL).append(", Android ").append(Build.VERSION.RELEASE).append(", ").append(Build.SUPPORTED_ABIS[0]).append(semLimite() ? ", bateria liberada" : ", bateria NÃO liberada");
    if (e != null) s.append("\nMemória: ").append(e.optInt("memoria")).append(" MB, livre no aparelho: ").append(e.optInt("livre")).append(" de ").append(e.optInt("total")).append(" MB\n").append(e.optJSONArray("lista"));
    else try { String d = new String(Files.readAllBytes(new File(getFilesDir(), Servico.DIARIO).toPath()), StandardCharsets.UTF_8); s.append('\n').append(d.substring(Math.max(0, d.length() - 1500))); } catch (Exception x) { /* ainda sem diario */ }
    return s.toString();
  }
  private static String tempo(long ms) { long m = Math.max(0, ms) / 60_000; return m < 60 ? m + " min" : m / 60 + " h " + m % 60 + " min"; }
  private int px(int d) { return Math.round(d * getResources().getDisplayMetrics().density); }
  private TextView texto(String t, int tam) { TextView v = new TextView(this); v.setText(t); v.setTextSize(tam); return v; }
  private Button botao(LinearLayout l, String t, View.OnClickListener c) { Button b = new Button(this); b.setText(t); b.setAllCaps(false); b.setTextSize(18); b.setOnClickListener(c); b.setMinHeight(px(64)); l.addView(b, new LinearLayout.LayoutParams(-1, -2)); return b; }
  private void aviso(String t) { Toast.makeText(this, t, Toast.LENGTH_LONG).show(); }
}
