package br.com.trexfit.duda;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.LayerDrawable;
import android.graphics.drawable.RippleDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.DocumentsContract;
import android.provider.Settings;
import android.text.SpannableString;
import android.text.TextPaint;
import android.text.style.MetricAffectingSpan;
import android.view.Gravity;
import android.view.View;
import android.widget.ImageView;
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

/** O visual e o do site de vendas da 3REX (planos/): fundo escuro com azul e roxo, icones azul e rosa alternados, botao cinza-claro.
    Tela unica: em cima, como a Duda esta; no meio, o proximo passo; embaixo, o que se usa de vez em quando. */
public class Tela extends Activity {
  private static final int TINTA = 0xFF10131C, CINZA = 0xFFDFE3EA, LINHA = 0x2EFFFFFF, TEXTO = 0xFFFFFFFF, APOIO = 0xFFC3CAD8, AZUL = 0xFF0C86B5, CIANO = 0xFF5FE3F0, ROSA = 0xFFFF6BDC, AMBAR = 0xFFFFC24B;
  private Typeface leve, medio, forte, extra;
  private final Handler relogio = new Handler(Looper.getMainLooper());
  private TextView titulo, frase, selo, recado; private LinearLayout linhas, cartao;
  private TextView chaves, bateria, avisos, valer, sistema, voz, atualizar, copiar, parar, apagar; private String jaLinhas = "";
  private final Runnable passo = new Runnable() { @Override public void run() { mostra(); relogio.postDelayed(this, 2000); } };

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b); leve = getResources().getFont(R.font.montserrat_300); medio = getResources().getFont(R.font.montserrat_500); forte = getResources().getFont(R.font.montserrat_700); extra = getResources().getFont(R.font.montserrat_800);
    getWindow().setBackgroundDrawable(fundo()); getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    LinearLayout l = coluna(); l.setPadding(px(20), px(20), px(20), px(32));
    LinearLayout topo = coluna(); topo.setGravity(Gravity.CENTER_HORIZONTAL);
    ImageView duda = new ImageView(this); duda.setImageResource(R.drawable.duda); topo.addView(duda, new LinearLayout.LayoutParams(px(172), px(172)));
    selo = texto("", 14, TEXTO, forte); selo.setPadding(px(16), px(6), px(16), px(6)); topo.addView(selo, em(-2, 6));
    titulo = texto("", 31, TEXTO, leve); titulo.setLetterSpacing(-.02f); titulo.setGravity(Gravity.CENTER); topo.addView(titulo, em(-1, 14));
    frase = texto("", 16, APOIO, medio); frase.setGravity(Gravity.CENTER); frase.setLineSpacing(0, 1.15f); topo.addView(frase, em(-1, 8));
    l.addView(topo, em(-1, 4));

    LinearLayout acoes = coluna(); l.addView(acoes, em(-1, 8));
    chaves = principal(acoes, "Escolher o arquivo das chaves", v -> startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
      .putExtra(DocumentsContract.EXTRA_INITIAL_URI, DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Download")), 1));
    bateria = principal(acoes, "Deixar ligada o tempo todo", v -> libera());
    avisos = principal(acoes, "Liberar os avisos", v -> startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())));
    valer = principal(acoes, "Começar a atender por aqui", v -> pergunta("Atender por este celular?", "A Duda vai responder o WhatsApp por aqui. Ela só começa quando o notebook estiver desconectado.", "Começar", () -> { try { Servico.valer(this).createNewFile(); } catch (Exception e) { aviso("Sem espaço no celular."); } Servico.recomeca(); }));
    sistema = principal(acoes, "Abrir o sistema da academia", v -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(Servico.SISTEMA + (Servico.valer(this).exists() ? "#atendimento" : "")))); } catch (RuntimeException e) { aviso("Abra o sistema no navegador."); } });

    cartao = coluna(); cartao.setPadding(px(20), px(10), px(20), px(10)); l.addView(cartao, em(-1, 22)); linhas = cartao;
    recado = texto("", 15, CIANO, forte); recado.setBackground(caixa(0x14FFFFFF, 18, LINHA)); recado.setPadding(px(18), px(14), px(18), px(14)); l.addView(recado, em(-1, 12));

    voz = secundario(l, "Baixar a parte que entende áudio", v -> pergunta("Entender áudio", "São 375 MB, baixados uma vez só. Use o Wi-Fi.", "Baixar", Servico::baixaVoz));
    atualizar = secundario(l, "Atualizar atendimento 3REX", v -> { Servico.atualiza(); mostra(); });
    copiar = discreto(l, "Copiar a situação para o Claude", v -> { getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Duda 3REX", relatorio())); aviso("Copiado. Cole na conversa com o Claude."); });
    parar = discreto(l, "Parar de atender por aqui", v -> pergunta("Parar a Duda?", "Ela deixa de responder no WhatsApp até você ligar de novo.", "Parar", () -> { Servico.valer(this).delete(); Servico.recomeca(); }));
    apagar = discreto(l, "Apagar as chaves deste celular", v -> pergunta("Apagar as chaves?", "A Duda para neste celular. Para voltar, você vai precisar de um arquivo de chaves novo.", "Apagar", () -> { Servico.desliga(this); Servico.valer(this).delete(); Chaves.apaga(this); new File(getFilesDir(), Servico.ESTADO).delete(); }));
    ScrollView s = new ScrollView(this); s.setFillViewport(true); s.setVerticalScrollBarEnabled(false); s.setFitsSystemWindows(true);
    LinearLayout meio = coluna(); meio.setGravity(Gravity.CENTER_HORIZONTAL); meio.addView(l, new LinearLayout.LayoutParams(Math.min(getResources().getDisplayMetrics().widthPixels, px(520)), -2)); s.addView(meio); setContentView(s);
    Servico.liga(this); mostra();
  }
  @Override protected void onResume() { super.onResume(); relogio.post(passo); }
  @Override protected void onPause() { relogio.removeCallbacks(passo); super.onPause(); }

  /* ---------- o que aparece ---------- */
  private void mostra() {
    boolean tem = Chaves.tem(this), v = Servico.valer(this).exists(), temVoz = Servico.temVoz(this), livre = !Servico.tarefa.endsWith("..."); JSONObject e = Servico.estado(this);
    String x = v ? Servico.problema(e) : ""; boolean bem = false, conecta = false; JSONArray c = v ? Servico.esperando(this) : null; int q = c == null ? 0 : c.length();
    if (!tem) topo("Falta um passo", AZUL, "Vamos ligar a Duda", "Escolha o arquivo chaves-duda.txt que você baixou do Google.");
    else if (!Servico.fase.isEmpty()) topo("Preparando", AZUL, "Quase lá", Servico.fase);
    else if (!v) topo("Em teste", AZUL, "Pronta para atender", "A Duda está ligada neste celular, mas ainda não responde o WhatsApp por aqui.");
    else if (x.isEmpty()) { bem = true; topo("Atendendo", AZUL, "Duda no WhatsApp", "Pode fechar o aplicativo. Ela continua atendendo."); }
    else { String[] p = x.split("\n", 2); conecta = e != null && ("desconectado".equals(e.optString("st")) || "espera".equals(e.optString("st")) || "qr".equals(e.optString("st"))); topo("Atenção", AMBAR, p[0], p.length > 1 ? p[1] : ""); }
    ve(chaves, !tem); ve(bateria, tem && !semLimite()); ve(avisos, tem && semLimite() && !avisa()); ve(valer, tem && !v && Servico.fase.isEmpty()); ve(sistema, conecta || q > 0); sistema.setText(q > 0 && !conecta ? "Ver as conversas" : "Abrir o sistema da academia"); if (cartao.getTag() == null || !cartao.getTag().equals(bem)) { cartao.setTag(bem); cartao.setBackground(bem ? destaque() : caixa(0x14FFFFFF, 28, LINHA)); } ve(voz, tem && !temVoz && Servico.fase.isEmpty()); ve(atualizar, tem && Servico.fase.isEmpty()); ve(copiar, tem); ve(parar, tem && v); ve(apagar, tem && !v);
    for (TextView b : new TextView[] { voz, atualizar }) { b.setEnabled(livre); b.setAlpha(livre ? 1f : .45f); }
    ve(recado, !Servico.tarefa.isEmpty()); recado.setText(Servico.tarefa);
    lista(tem && Servico.fase.isEmpty() ? e : null, v, temVoz, c);
  }
  private void topo(String s, int cor, String t, String f) {
    selo.setText(s); selo.setTextColor(cor == AMBAR ? TINTA : TEXTO); selo.setBackground(caixa(cor, 99, 0)); frase.setText(f); if (t.contentEquals(titulo.getText())) return;
    SpannableString x = new SpannableString(t); x.setSpan(new Fonte(extra), t.lastIndexOf(' ') + 1, t.length(), 0); titulo.setText(x); // como no site: comeca fino e termina em negrito
  }
  private static final class Fonte extends MetricAffectingSpan {
    private final Typeface f; Fonte(Typeface f) { this.f = f; }
    @Override public void updateMeasureState(TextPaint p) { p.setTypeface(f); }
    @Override public void updateDrawState(TextPaint p) { p.setTypeface(f); }
  }
  private void lista(JSONObject e, boolean v, boolean temVoz, JSONArray c) {
    ve(cartao, e != null); if (e == null) return;
    JSONArray l = new JSONArray(); int n = e.optInt("paradas"), q = c == null ? 0 : c.length();
    if (c != null) item(l, R.drawable.ic_conversa, "Conversas", q == 0 ? "Nenhuma espera você" : q == 1 ? "1 pessoa espera você" : q + " pessoas esperam você", q == 0);
    if (v) { item(l, R.drawable.ic_audio, "Áudio", temVoz ? "Entende" : "Pede para escrever", temVoz); if (e.has("matricula")) item(l, R.drawable.ic_matricula, "Matrícula", e.optBoolean("matricula") ? "Faz sozinha" : "Passa para a equipe", e.optBoolean("matricula")); }
    else { JSONArray p = e.optJSONArray("provas"); if (p != null) for (int i = 0; i < p.length(); i++) { JSONObject o = p.optJSONObject(i); item(l, R.drawable.ic_certo, o.optString("nome"), o.optBoolean("ok") ? "Funciona" : "Falhou", o.optBoolean("ok")); } }
    item(l, R.drawable.ic_sino, "Avisos no celular", avisa() ? "Liberados" : "Falta liberar", avisa()); item(l, R.drawable.ic_bateria, "Bateria", semLimite() ? "Liberada" : "Falta liberar", semLimite());
    item(l, R.drawable.ic_tempo, "Ligada há", tempo(System.currentTimeMillis() - e.optLong("desde")), true); item(l, R.drawable.ic_pausa, "Paradas", n == 0 ? "Nenhuma" : n + ", a maior de " + tempo(e.optLong("maior")), true);
    if (l.toString().equals(jaLinhas)) return; jaLinhas = l.toString(); linhas.removeAllViews();
    for (int i = 0; i < l.length(); i++) {
      JSONArray o = l.optJSONArray(i); LinearLayout r = new LinearLayout(this); r.setGravity(Gravity.CENTER_VERTICAL); r.setPadding(0, px(11), 0, px(11)); int cor = i % 2 == 0 ? CIANO : ROSA;
      ImageView d = new ImageView(this); d.setImageResource(o.optInt(0)); d.setImageTintList(ColorStateList.valueOf(cor)); d.setScaleType(ImageView.ScaleType.CENTER); d.setBackground(caixa(cor & 0x00FFFFFF | 0x24000000, 99, 0)); LinearLayout.LayoutParams k = new LinearLayout.LayoutParams(px(42), px(42)); k.rightMargin = px(14); r.addView(d, k);
      LinearLayout w = coluna(); w.addView(texto(o.optString(1), 16, TEXTO, forte)); w.addView(texto(o.optString(2), 15, o.optBoolean(3) ? APOIO : AMBAR, o.optBoolean(3) ? medio : forte)); r.addView(w, new LinearLayout.LayoutParams(0, -2, 1)); linhas.addView(r);
    }
  }
  private static void item(JSONArray l, int icone, String a, String b, boolean bom) { l.put(new JSONArray().put(icone).put(a).put(b).put(bom)); }

  /* ---------- chaves e permissoes ---------- */
  private boolean semLimite() { return getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName()); }
  private boolean avisa() { return getSystemService(NotificationManager.class).areNotificationsEnabled(); }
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

  private String relatorio() {
    JSONObject e = Servico.estado(this); StringBuilder s = new StringBuilder().append(selo.getText()).append(": ").append(titulo.getText()).append(". ").append(frase.getText());
    s.append("\n").append(Build.MANUFACTURER).append(' ').append(Build.MODEL).append(", Android ").append(Build.VERSION.RELEASE).append(semLimite() ? ", bateria liberada" : ", bateria NÃO liberada");
    if (e != null) s.append("\n").append(e);
    try { String d = new String(Files.readAllBytes(new File(getFilesDir(), Servico.DIARIO).toPath()), StandardCharsets.UTF_8); s.append("\n").append(d.substring(Math.max(0, d.length() - 1500))); } catch (Exception x) { /* ainda sem diario */ }
    return s.toString();
  }

  /* ---------- pecas da tela ---------- */
  private static String tempo(long ms) { long m = Math.max(0, ms) / 60_000; return m < 60 ? m + " min" : m < 2880 ? m / 60 + " h " + m % 60 + " min" : m / 1440 + " dias"; }
  private static void ve(View b, boolean sim) { b.setVisibility(sim ? View.VISIBLE : View.GONE); }
  private int px(int d) { return Math.round(d * getResources().getDisplayMetrics().density); }
  private LinearLayout coluna() { LinearLayout l = new LinearLayout(this); l.setOrientation(LinearLayout.VERTICAL); return l; }
  private LinearLayout.LayoutParams em(int larg, int topo) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(larg, -2); p.topMargin = px(topo); return p; }
  private GradientDrawable caixa(int cor, int raio, int borda) { GradientDrawable g = new GradientDrawable(); g.setColor(cor); g.setCornerRadius(px(raio)); if (borda != 0) g.setStroke(px(2), borda); return g; }
  /* Fundo do site: azul-petroleo no alto, roxo embaixo. */
  private Drawable fundo() {
    int w = getResources().getDisplayMetrics().widthPixels;
    return new LayerDrawable(new Drawable[] { new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[] { 0xFF04161D, 0xFF080B18, 0xFF0D0A20, 0xFF160A26 }), luz(0xFF0A4650, .08f, .04f, w * 1.1f), luz(0xFF43093F, 1f, 1f, w * 1.1f) });
  }
  private static GradientDrawable luz(int cor, float x, float y, float raio) { GradientDrawable g = new GradientDrawable(); g.setGradientType(GradientDrawable.RADIAL_GRADIENT); g.setGradientCenter(x, y); g.setGradientRadius(raio); g.setColors(new int[] { cor, cor & 0x00FFFFFF }); return g; }
  /* Cartao em destaque do site: borda que vai do azul ao rosa. */
  private Drawable destaque() {
    GradientDrawable b = new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, new int[] { 0xFF1FB6DC, 0xFF7A5FD0, 0xFFE000B4 }), d = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[] { 0xFF12303F, 0xFF1C1534 }); b.setCornerRadius(px(28)); d.setCornerRadius(px(26));
    LayerDrawable l = new LayerDrawable(new Drawable[] { b, d }); l.setLayerInset(1, px(2), px(2), px(2), px(2)); return l;
  }
  private TextView texto(String t, int tam, int cor, Typeface f) { TextView v = new TextView(this); v.setText(t); v.setTextSize(tam); v.setTextColor(cor); v.setTypeface(f); return v; }
  private TextView botao(LinearLayout l, String t, int cor, Drawable fundo, int alt, int topo, View.OnClickListener c) {
    TextView b = texto(t, 17, cor, forte); b.setGravity(Gravity.CENTER); b.setMinHeight(px(alt)); b.setPadding(px(16), px(10), px(16), px(10)); b.setAccessibilityDelegate(new View.AccessibilityDelegate() { @Override public void onInitializeAccessibilityNodeInfo(View v, android.view.accessibility.AccessibilityNodeInfo i) { super.onInitializeAccessibilityNodeInfo(v, i); i.setClassName("android.widget.Button"); } });
    b.setBackground(new RippleDrawable(ColorStateList.valueOf(cor == TINTA ? 0x33000000 : 0x33FFFFFF), fundo, caixa(0xFFFFFFFF, 16, 0))); b.setOnClickListener(c); l.addView(b, em(-1, topo)); return b;
  }
  private TextView principal(LinearLayout l, String t, View.OnClickListener c) { return botao(l, t, TINTA, caixa(CINZA, 16, 0), 56, 14, c); }
  private TextView secundario(LinearLayout l, String t, View.OnClickListener c) { return botao(l, t, TEXTO, caixa(0x14FFFFFF, 16, LINHA), 56, 12, c); }
  private TextView discreto(LinearLayout l, String t, View.OnClickListener c) { TextView b = botao(l, t, APOIO, null, 48, 6, c); b.setTextSize(15); return b; }
  private void pergunta(String t, String m, String sim, Runnable f) { new AlertDialog.Builder(this).setTitle(t).setMessage(m).setNegativeButton("Cancelar", null).setPositiveButton(sim, (d, w) -> { f.run(); mostra(); }).show(); }
  private void aviso(String t) { Toast.makeText(this, t, Toast.LENGTH_LONG).show(); }
}
