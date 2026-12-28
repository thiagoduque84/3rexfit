package br.com.trexfit.sistema;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONObject;

/** Entrar uma vez, colocar o widget e acertar a transparencia. */
public class Tela extends Activity {
  private static final int FUNDO = 0xFF0B0D12, CAMPO = 0xFF1B202B, LINHA = 0xFF394152, TEXTO = 0xFFF4F6FA, APOIO = 0xFFB4BCCB, ROSA = 0xFFE5287F, ERRO = 0xFFFF8FB6;
  private LinearLayout l; private boolean noLogin;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b); l = new LinearLayout(this); l.setOrientation(LinearLayout.VERTICAL); l.setPadding(px(24), px(48), px(24), px(32));
    ScrollView s = new ScrollView(this); s.setBackgroundColor(FUNDO); s.setFillViewport(true); s.setFitsSystemWindows(true); s.addView(l); setContentView(s);
  }
  @Override protected void onStart() { super.onStart(); if (!noLogin || Cofre.tem(this)) desenha(); } // quem foi copiar a senha em outro aplicativo volta com o e-mail ainda escrito

  private void desenha() {
    l.removeAllViews(); ImageView m = new ImageView(this); m.setImageResource(R.drawable.marca); m.setAdjustViewBounds(true); m.setContentDescription("3REX FIT"); l.addView(m, new LinearLayout.LayoutParams(px(200), -2));
    noLogin = !Cofre.tem(this); if (noLogin) entrar(); else pronto();
  }

  private void entrar() {
    texto("Entre com o seu login do sistema", 24, TEXTO, true, 28); texto("É o mesmo e-mail e a mesma senha que você usa no 3REX FIT. A senha não fica guardada no celular.", 16, APOIO, false, 8);
    EditText e = campo("E-mail", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS, View.AUTOFILL_HINT_EMAIL_ADDRESS), p = campo("Senha", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD, View.AUTOFILL_HINT_PASSWORD);
    e.setImeOptions(EditorInfo.IME_ACTION_NEXT); p.setImeOptions(EditorInfo.IME_ACTION_DONE);
    TextView er = texto("", 15, ERRO, false, 12); er.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
    TextView b = botao("Entrar", true); b.setOnClickListener(v -> {
      String em = e.getText().toString().trim(), pw = p.getText().toString(); if (em.isEmpty() || pw.isEmpty()) { er.setText("Preencha o e-mail e a senha."); return; }
      getSystemService(InputMethodManager.class).hideSoftInputFromWindow(p.getWindowToken(), 0); b.setEnabled(false); b.setText("Entrando…"); er.setText("");
      new Thread(() -> { String x = entra(em, pw); runOnUiThread(() -> { if (isDestroyed()) return; if (x.isEmpty()) desenha(); else { er.setText(x); b.setEnabled(true); b.setText("Entrar"); } }); }).start();
    });
    p.setOnEditorActionListener((v, a, k) -> { if (b.isEnabled()) b.performClick(); return true; });
    botao("Esqueci a senha", false).setOnClickListener(v -> {
      String em = e.getText().toString().trim(); if (em.isEmpty()) { er.setText("Escreva o seu e-mail acima e toque de novo."); return; }
      new Thread(() -> { String x; try { Banco.esqueci(em); x = "Enviamos um e-mail para criar uma nova senha."; } catch (Exception f) { x = motivo(f); } String y = x; runOnUiThread(() -> er.setText(y)); }).start();
    });
  }

  /** Vazio quando deu certo. So guarda o login depois de conferir que ele abre os dados do sistema. */
  private String entra(String em, String pw) {
    try {
      JSONObject r = Banco.entra(em, pw); new Banco(r.getString("idToken")).docs("config/acesso");
      Cofre.guarda(this, r.getString("refreshToken")); Dados.pref(this).edit().putString("erro", "").commit(); Dados.atualiza(this); Busca.liga(this); Quadro.mostra(this); return "";
    } catch (Exception e) { return motivo(e); }
  }
  private static String motivo(Exception e) {
    if (!(e instanceof Banco.Erro)) return "Não foi possível entrar agora. Tente de novo."; Banco.Erro x = (Banco.Erro) e;
    if (x.codigo == 0) return "Sem internet. Confira a conexão."; if (x.codigo == 403) return "Esta conta não tem acesso ao sistema.";
    if (x.motivo.startsWith("TOO_MANY")) return "Muitas tentativas. Espere alguns minutos."; if (x.motivo.matches("(INVALID_LOGIN|INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_EMAIL).*")) return "E-mail ou senha incorretos.";
    return "Não foi possível entrar (" + x.codigo + ").";
  }

  private void pronto() {
    boolean na = Quadro.naTela(this); String erro = Dados.erro(this);
    texto(na ? "O widget está na sua tela" : "Falta colocar o widget", 24, TEXTO, true, 28);
    texto(!erro.isEmpty() ? "A última busca não funcionou. O widget tenta de novo sozinho." : "Ele se atualiza sozinho a cada 15 minutos, mais ou menos. A seta no canto dele atualiza na hora.", 16, APOIO, false, 8);
    if (!na) botao("Colocar na tela inicial", true).setOnClickListener(v -> { AppWidgetManager w = getSystemService(AppWidgetManager.class); if (!w.isRequestPinAppWidgetSupported() || !w.requestPinAppWidget(new ComponentName(this, Quadro.class), null, null)) Toast.makeText(this, "Segure um espaço vazio da tela inicial, toque em Widgets e escolha 3REX FIT.", Toast.LENGTH_LONG).show(); });
    botao("Abrir o sistema", na).setOnClickListener(v -> startActivity(Abre.em(this, "inicio")));
    TextView t = texto("", 18, TEXTO, true, 32); SeekBar k = new SeekBar(this); k.setMax(20); k.setProgress(Dados.transparencia(this) / 5); k.setPadding(px(16), px(16), px(16), px(16)); k.setProgressTintList(ColorStateList.valueOf(ROSA)); k.setThumbTintList(ColorStateList.valueOf(ROSA));
    t.setText("Transparência do fundo: " + Dados.transparencia(this) + "%"); k.setContentDescription("Transparência do fundo");
    k.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
      @Override public void onProgressChanged(SeekBar s, int p, boolean u) { t.setText("Transparência do fundo: " + p * 5 + "%"); }
      @Override public void onStartTrackingTouch(SeekBar s) {}
      @Override public void onStopTrackingTouch(SeekBar s) { salva(s); }
    });
    l.addView(k, new LinearLayout.LayoutParams(-1, px(56))); texto("Se o papel de parede for claro, diminua um pouco para ler melhor.", 15, APOIO, false, 0);
    botao("Sair desta conta", false).setOnClickListener(v -> new Thread(() -> { Dados.sai(this); Busca.liga(this); Quadro.mostra(this); runOnUiThread(this::desenha); }).start());
  }
  private void salva(SeekBar s) { Dados.pref(this).edit().putInt("transparencia", s.getProgress() * 5).commit(); Quadro.mostra(this); }

  /* ---------- pecas da tela ---------- */
  private int px(int d) { return Math.round(d * getResources().getDisplayMetrics().density); }
  private GradientDrawable caixa(int cor, int linha) { GradientDrawable g = new GradientDrawable(); g.setColor(cor); g.setCornerRadius(px(14)); if (linha != 0) g.setStroke(px(1), linha); return g; }
  private void poe(View v, int topo) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2); p.topMargin = px(topo); l.addView(v, p); }
  private TextView texto(String t, int sp, int cor, boolean forte, int topo) { TextView v = new TextView(this); v.setText(t); v.setTextSize(sp); v.setTextColor(cor); v.setLineSpacing(0, 1.15f); if (forte) v.setTypeface(Typeface.DEFAULT_BOLD); poe(v, topo); return v; }
  private EditText campo(String nome, int tipo, String dica) {
    texto(nome, 15, TEXTO, false, 20); EditText e = new EditText(this); e.setSingleLine(true); e.setInputType(tipo); e.setAutofillHints(dica); e.setContentDescription(nome); e.setTextSize(17); e.setTextColor(TEXTO); e.setBackground(caixa(CAMPO, LINHA)); e.setPadding(px(16), 0, px(16), 0); e.setMinHeight(px(54)); poe(e, 6); return e;
  }
  private TextView botao(String t, boolean cheio) {
    TextView b = new TextView(this); b.setText(t); b.setTextSize(17); b.setTypeface(Typeface.DEFAULT_BOLD); b.setTextColor(TEXTO); b.setGravity(Gravity.CENTER); b.setMinHeight(px(54)); b.setClickable(true); b.setFocusable(true);
    b.setBackground(new RippleDrawable(ColorStateList.valueOf(0x33FFFFFF), caixa(cheio ? ROSA : FUNDO, cheio ? 0 : LINHA), null)); poe(b, cheio ? 16 : 12); return b;
  }
}
