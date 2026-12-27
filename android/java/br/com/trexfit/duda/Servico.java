package br.com.trexfit.duda;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Handler;
import android.os.Looper;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.json.JSONArray;
import org.json.JSONObject;

/** Mantem a Duda ligada: aviso fixo, processador acordado e Wi-Fi ativo. Se o programa cair, abre de novo. */
public class Servico extends Service {
  static final String ESTADO = "estado.json", DIARIO = "diario.log", ESPERANDO = "esperando.json", SISTEMA = "https://thiagoduque84.github.io/3rexfit/";
  static volatile String fase = "", tarefa = "";
  private static final String[][] VOZ = {
    { "small-encoder.int8.onnx", "4cbe7b22fa9026b843b60a68640c747de05bafb1a11b57edc0e66c232d9f33a9" },
    { "small-decoder.int8.onnx", "acad50b5c782696e91b55914cc5ab4f756f1532f76e22aa6fc615f39fb69a8ee" },
    { "small-tokens.txt", "b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126" } };
  private static Servico eu;
  private final Handler vigia = new Handler(Looper.getMainLooper()); private volatile boolean jaVolta; private long ruim; private String avisado = "";
  private volatile boolean vivo; private volatile Process p; private Thread t;
  private PowerManager.WakeLock acordado; private WifiManager.WifiLock wifi;

  static void liga(Context c) {
    if (!Chaves.tem(c)) return;
    try { c.startForegroundService(new Intent(c, Servico.class)); }
    catch (RuntimeException e) { Log.w("duda", "o Android nao deixou ligar agora", e); avisa(c, "A Duda parou", "O Android fechou a Duda. Toque aqui para ligar de novo."); }
    confere(c, 15 * 60_000L);
  }
  /* Atender de verdade so depois que a pessoa toca no botao. Sem isso, roda o teste, que nao mexe em nada. */
  static File valer(Context c) { return new File(c.getFilesDir(), "valer"); }
  static File voz(Context c) { return new File(c.getFilesDir(), "ouvido"); }
  static boolean temVoz(Context c) { for (String[] v : VOZ) if (!new File(voz(c), v[0]).exists()) return false; return true; }
  static void recomeca() { Servico s = eu; if (s != null) { s.jaVolta = true; Process x = s.p; if (x != null) x.destroy(); else if (s.t != null) s.t.interrupt(); } }
  static void desliga(Context c) {
    c.getSystemService(AlarmManager.class).cancel(alarme(c)); c.stopService(new Intent(c, Servico.class));
  }
  private static PendingIntent alarme(Context c) { return PendingIntent.getBroadcast(c, 1, new Intent(c, Religa.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT); }
  /* Se o Android fechar tudo, esta conferencia abre de novo. */
  private static void confere(Context c, long ms) { c.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + ms, alarme(c)); }

  @Override public IBinder onBind(Intent i) { return null; }
  @Override public int onStartCommand(Intent i, int f, int id) {
    eu = this; canais(this);
    Notification n = fixo("Toque para ver como está");
    if (Build.VERSION.SDK_INT >= 34) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE); else startForeground(1, n);
    if (!Chaves.tem(this)) { stopSelf(); return START_NOT_STICKY; }
    if (t == null) {
      vivo = true;
      acordado = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "duda:ligada"); acordado.acquire();
      wifi = getApplicationContext().getSystemService(WifiManager.class).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "duda:wifi"); wifi.acquire();
      t = new Thread(this::roda, "duda"); t.start(); vigia.postDelayed(this::olha, 60_000); vigia.post(this::conversas);
    }
    return START_STICKY;
  }
  /* Deslizar para fechar so tira a tela: o servico segue. Se algum fabricante fechar tudo junto, a conferencia de 5 segundos abre de novo. */
  @Override public void onTaskRemoved(Intent i) { confere(this, 5_000); super.onTaskRemoved(i); }
  private static void canais(Context c) {
    NotificationManager nm = c.getSystemService(NotificationManager.class);
    nm.createNotificationChannel(new NotificationChannel("duda", "Duda ligada", NotificationManager.IMPORTANCE_LOW));
    nm.createNotificationChannel(new NotificationChannel("aviso", "Duda parou", NotificationManager.IMPORTANCE_HIGH));
    nm.createNotificationChannel(new NotificationChannel("conversa", "Conversa precisa de você", NotificationManager.IMPORTANCE_HIGH));
  }
  private static PendingIntent tela(Context c) { return PendingIntent.getActivity(c, 0, new Intent(c, Tela.class), PendingIntent.FLAG_IMMUTABLE); }
  private Notification fixo(String t) { return new Notification.Builder(this, "duda").setSmallIcon(R.drawable.aviso).setColor(0xFF18B862).setContentTitle(valer(this).exists() ? "Duda ligada" : "Duda em teste").setContentText(t).setContentIntent(tela(this)).setOngoing(true).setOnlyAlertOnce(true).build(); }
  private static void avisa(Context c, String t, String x) {
    canais(c); c.getSystemService(NotificationManager.class).notify(2, new Notification.Builder(c, "aviso").setSmallIcon(R.drawable.aviso).setColor(0xFF18B862).setContentTitle(t).setContentText(x).setStyle(new Notification.BigTextStyle().bigText(x)).setContentIntent(tela(c)).setAutoCancel(true).build());
  }

  /* A cada minuto: se a Duda ja atendia e ficou 5 minutos sem conseguir, avisa no celular uma vez por problema. */
  private void olha() {
    if (!vivo) return; vigia.postDelayed(this::olha, 60_000);
    if (!valer(this).exists()) { ruim = 0; return; }
    JSONObject e = estado(this); String x = problema(e); NotificationManager nm = getSystemService(NotificationManager.class);
    nm.notify(1, fixo(x.isEmpty() ? "Atendendo o WhatsApp" : x.split("\n")[0]));
    if (x.isEmpty()) { ruim = 0; if (!avisado.isEmpty()) { avisado = ""; nm.cancel(2); } return; }
    long t = SystemClock.elapsedRealtime(); if (ruim == 0) ruim = t;
    if (e != null && e.optBoolean("conectou") && t - ruim >= 5 * 60_000L && !x.equals(avisado)) { avisado = x; avisa(this, "A Duda não está atendendo", x.replace("\n", ". ")); }
  }
  /* A cada 5 segundos: conversa nova em "Precisa de voce" toca no celular. Quando a equipe responde, o aviso some.
     Se a pessoa escreve de novo, toca outra vez, mas no maximo a cada 10 minutos. O que ja tocou fica anotado, para nao repetir depois de reiniciar. */
  private long lido = -1;
  private void conversas() {
    if (!vivo) return; vigia.postDelayed(this::conversas, 5_000);
    File f = new File(getFilesDir(), ESPERANDO); long m = valer(this).exists() ? f.lastModified() : 0; if (m == lido) return;
    JSONArray l = m == 0 ? new JSONArray() : esperando(this); if (l == null) return; lido = m;
    NotificationManager nm = getSystemService(NotificationManager.class); SharedPreferences ja = getSharedPreferences("avisadas", MODE_PRIVATE); SharedPreferences.Editor ed = ja.edit(); Set<String> agora = new HashSet<>(); long t = System.currentTimeMillis();
    for (int i = l.length() - 1; i >= 0; i--) {
      JSONObject o = l.optJSONObject(i); if (o == null || o.optString("id").isEmpty()) continue;
      String id = o.optString("id"); agora.add(id); String[] a = ja.getString(id, "0 0").split(" "); long em = o.optLong("em"), tocou = Long.parseLong(a[1]);
      if (tocou != 0 && (em <= Long.parseLong(a[0]) || Math.abs(t - tocou) < 10 * 60_000L)) continue;
      nm.notify(id, 3, conversa(o, id)); ed.putString(id, em + " " + t);
    }
    for (String id : ja.getAll().keySet()) if (!agora.contains(id)) { nm.cancel(id, 3); ed.remove(id); }
    ed.apply();
  }
  static JSONArray esperando(Context c) { try { return new JSONArray(new String(Files.readAllBytes(new File(c.getFilesDir(), ESPERANDO).toPath()), StandardCharsets.UTF_8)); } catch (Exception e) { return null; } }
  /* Tocar abre a conversa no WhatsApp. O botao abre o sistema, para ver o motivo e devolver para a Duda. */
  private Notification conversa(JSONObject o, String id) {
    String nome = o.optString("nome"), tel = o.optString("tel"), x = o.optString("motivo"); PendingIntent sis = link(SISTEMA + "#atendimento");
    Notification.Builder b = new Notification.Builder(this, "conversa").setSmallIcon(R.drawable.aviso).setColor(0xFF18B862).setCategory(Notification.CATEGORY_MESSAGE).setContentTitle((nome.isEmpty() ? "Uma pessoa" : nome) + " precisa de você").setContentText(x).setStyle(new Notification.BigTextStyle().bigText(x)).setAutoCancel(true)
      .setContentIntent(tel.matches("\\d{10,15}") ? link("https://wa.me/" + tel) : sis).addAction(new Notification.Action.Builder(null, "Ver no sistema", sis).build());
    if (o.optLong("em") > 0) b.setWhen(o.optLong("em")).setShowWhen(true);
    return b.build();
  }
  private PendingIntent link(String u) { return PendingIntent.getActivity(this, 0, new Intent(Intent.ACTION_VIEW, Uri.parse(u)), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT); }
  static JSONObject estado(Context c) { try { return new JSONObject(new String(Files.readAllBytes(new File(c.getFilesDir(), ESTADO).toPath()), StandardCharsets.UTF_8)); } catch (Exception e) { return null; } }
  /* Vazio quando esta atendendo. Senao, titulo curto e o que fazer, separados por uma quebra de linha. */
  static String problema(JSONObject e) {
    if (e == null || !"valer".equals(e.optString("modo"))) return "Ligando\nLeva alguns segundos.";
    if (System.currentTimeMillis() - e.optLong("em") > 150_000 && !"erro".equals(e.optString("st"))) return "Parou de responder\nEstou tentando ligar de novo.";
    switch (e.optString("st")) {
      case "conectado": return e.optString("erro").isEmpty() ? "" : "Respostas paradas\n" + e.optString("erro");
      case "espera": return "Esperando o notebook\nA Duda ainda está ligada nele. No sistema, toque em Desconectar. Se continuar assim, desligue o notebook e espere 3 minutos.";
      case "erro": return "Não consegui ligar\n" + e.optString("erro");
      case "ligando": return "Reconectando\nSem conexão com o WhatsApp. Estou tentando de novo.";
      case "qr": return "Falta o código\nColoque no WhatsApp o código que aparece no sistema.";
      default: return "Falta conectar o WhatsApp\nAbra o sistema, entre em Atendimento WhatsApp e toque em Conectar.";
    }
  }

  @Override public void onDestroy() {
    vivo = false; eu = null; vigia.removeCallbacksAndMessages(null); Process x = p; if (x != null) x.destroy(); if (t != null) t.interrupt();
    if (acordado != null) acordado.release(); if (wifi != null) wifi.release();
    fase = ""; super.onDestroy();
  }

  private void roda() {
    long espera = 5_000;
    while (vivo) {
      long ini = SystemClock.elapsedRealtime();
      try {
        File app = prepara(); fase = "";
        File lib = new File(getApplicationInfo().nativeLibraryDir), diario = new File(getFilesDir(), DIARIO);
        if (diario.length() > 1_000_000) diario.renameTo(new File(getFilesDir(), DIARIO + ".antigo"));
        // --use-bundled-ca: a lista de certificados vem no proprio Node. A do Termux nao existe aqui, e a do Android usa nomes que o OpenSSL novo nao acha.
        ProcessBuilder b = new ProcessBuilder(no(lib), "--use-bundled-ca", "--dns-result-order=ipv4first", "--env-file=" + Chaves.env(this).getPath(), valer(this).exists() ? "zap.js" : "ensaio.js");
        Map<String, String> e = ambiente(b, lib);
        e.put("GOOGLE_APPLICATION_CREDENTIALS", Chaves.conta(this).getPath());
        e.put("DUDA_ESTADO", new File(getFilesDir(), ESTADO).getPath());
        e.put("DUDA_APARELHO", nome()); e.put("DUDA_ESCUTA", new File(lib, "libduda_escuta.so").getPath()); e.put("ZAP_PASTA", new File(getFilesDir(), "whatsapp").getPath());
        b.directory(app).redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.appendTo(diario));
        p = b.start(); if (!vivo) { p.destroy(); break; }
        Log.i("duda", "programa saiu: " + p.waitFor()); p = null;
      } catch (InterruptedException e) { Process x = p; p = null; if (x != null) x.destroy(); if (jaVolta && vivo) { jaVolta = false; continue; } break; }
      catch (Exception e) { Log.e("duda", "nao ligou", e); fase = "Não consegui ligar: " + e.getMessage(); }
      if (jaVolta) { jaVolta = false; espera = 5_000; continue; }
      if (SystemClock.elapsedRealtime() - ini > 10 * 60_000L) espera = 5_000;
      try { Thread.sleep(espera); } catch (InterruptedException e) { if (jaVolta && vivo) { jaVolta = false; espera = 5_000; continue; } break; }
      espera = Math.min(espera * 2, 5 * 60_000L);
    }
  }

  /* Abre o programa que vem no APK, uma vez por versao instalada. */
  private File prepara() throws Exception {
    long v = getPackageManager().getPackageInfo(getPackageName(), 0).lastUpdateTime;
    File dir = new File(getFilesDir(), "app-" + v), ok = new File(dir, ".pronto");
    if (ok.exists()) return codigo(dir);
    fase = "Preparando pela primeira vez. Leva alguns minutos.";
    File[] velhas = getFilesDir().listFiles((d, n) -> n.startsWith("app-")); if (velhas != null) for (File x : velhas) apaga(x);
    String raiz = dir.getCanonicalPath() + File.separator; byte[] buf = new byte[65536];
    try (ZipInputStream z = new ZipInputStream(getAssets().open("duda.zip"))) {
      for (ZipEntry e; (e = z.getNextEntry()) != null; ) {
        File f = new File(dir, e.getName()); if (!f.getCanonicalPath().startsWith(raiz)) throw new Exception("arquivo fora da pasta");
        if (e.isDirectory()) { f.mkdirs(); continue; }
        f.getParentFile().mkdirs(); try (OutputStream o = new FileOutputStream(f)) { copia(z, o, buf); }
      }
    }
    if (!ok.createNewFile()) throw new Exception("sem espaço");
    return dir;
  }
  /* O programa atualizado fica em uma pasta dentro da base, para usar as mesmas pecas. */
  private static File codigo(File base) throws Exception {
    File f = new File(base, "atual"); if (!f.exists()) return base;
    File d = new File(base, new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8).trim()); return new File(d, "zap.js").exists() ? d : base;
  }
  private File base() throws Exception { return new File(getFilesDir(), "app-" + getPackageManager().getPackageInfo(getPackageName(), 0).lastUpdateTime); }
  private static String no(File lib) { return new File(lib, "libduda_node.so").getPath(); }
  private Map<String, String> ambiente(ProcessBuilder b, File lib) {
    Map<String, String> e = b.environment(); e.put("LD_LIBRARY_PATH", lib.getPath()); e.put("HOME", getFilesDir().getPath()); e.put("TMPDIR", getCacheDir().getPath()); e.put("OPENSSL_CONF", "/dev/null"); return e;
  }
  private String nome() throws Exception {
    File f = new File(getFilesDir(), "aparelho"); if (!f.exists()) Files.write(f.toPath(), ("celular-" + UUID.randomUUID().toString().substring(0, 8)).getBytes(StandardCharsets.UTF_8));
    return new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
  }

  interface Trabalho { String faz() throws Exception; }
  private static void emSegundo(String nome, Trabalho w) {
    if (!tarefa.isEmpty() && tarefa.endsWith("...")) return; tarefa = nome + "...";
    new Thread(() -> { try { tarefa = w.faz(); } catch (Exception e) { Log.e("duda", nome, e); tarefa = nome + ": não deu certo agora. Confira a internet e tente de novo."; } }, "tarefa").start();
  }
  private static InputStream abre(String u) throws Exception {
    HttpURLConnection h = (HttpURLConnection) new URL(u).openConnection(); h.setConnectTimeout(20_000); h.setReadTimeout(60_000);
    if (h.getResponseCode() != 200) throw new Exception("resposta " + h.getResponseCode()); return h.getInputStream();
  }

  /* Baixa do repositorio da 3REX o mesmo programa que o computador usa. So troca depois de conferir que ele abre. */
  static void atualiza() { Servico s = eu; if (s != null) emSegundo("Atualizando", s::atualizaJa); }
  private String atualizaJa() throws Exception {
    File base = base(), velho = codigo(base), novo = new File(base, "codigo-" + System.currentTimeMillis()); if (!novo.mkdirs()) throw new Exception("sem espaço");
    byte[] buf = new byte[65536];
    try (ZipInputStream z = new ZipInputStream(abre("https://codeload.github.com/thiagoduque84/3rexfit/zip/refs/heads/main"))) {
      for (ZipEntry e; (e = z.getNextEntry()) != null; ) { Matcher m = ARQ.matcher(e.getName()); if (m.matches()) try (OutputStream o = new FileOutputStream(new File(novo, m.group(1)))) { copia(z, o, buf); } }
    }
    File lib = new File(getApplicationInfo().nativeLibraryDir); ProcessBuilder b = new ProcessBuilder(no(lib), new File(base, "confere.js").getPath(), novo.getPath()); ambiente(b, lib).put("DUDA_BASE", base.getPath());
    int c = b.directory(base).redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.appendTo(new File(getFilesDir(), DIARIO))).start().waitFor();
    if (c != 0) { apaga(novo); return c == 3 ? "Esta atualização precisa de um aplicativo novo. Peça o link ao Claude." : "A atualização veio com defeito e não foi usada. A Duda segue como estava."; }
    File t = new File(base, "atual.novo"); Files.write(t.toPath(), novo.getName().getBytes(StandardCharsets.UTF_8)); if (!t.renameTo(new File(base, "atual"))) throw new Exception("gravar");
    if (!velho.equals(base)) apaga(velho);
    recomeca(); return "Atualizada às " + new SimpleDateFormat("HH:mm", Locale.ROOT).format(new Date()) + ".";
  }
  private static final Pattern ARQ = Pattern.compile("[^/]+/servidor/([a-z-]+\\.js|package\\.json|atendimento\\.ps1)");

  static void baixaVoz() { Servico s = eu; if (s != null) emSegundo("Baixando", s::baixaVozJa); }
  private String baixaVozJa() throws Exception {
    voz(this).mkdirs(); long feito = 0; byte[] b = new byte[65536];
    for (String[] v : VOZ) {
      File f = new File(voz(this), v[0]), n = new File(f.getPath() + ".novo"); if (f.exists()) continue;
      MessageDigest d = MessageDigest.getInstance("SHA-256");
      try (InputStream i = abre("https://huggingface.co/csukuangfj/sherpa-onnx-whisper-small/resolve/main/" + v[0]); OutputStream o = new FileOutputStream(n)) {
        for (int k; (k = i.read(b)) > 0; ) { o.write(b, 0, k); d.update(b, 0, k); feito += k; tarefa = "Baixando a parte que entende áudio: " + feito / 1_000_000 + " de 375 MB..."; }
      }
      StringBuilder h = new StringBuilder(); for (byte x : d.digest()) h.append(String.format("%02x", x)); if (!h.toString().equals(v[1]) || !n.renameTo(f)) { n.delete(); throw new Exception("arquivo alterado"); }
    }
    recomeca(); return "Pronto: a Duda já entende áudio.";
  }
  private static void copia(InputStream i, OutputStream o, byte[] b) throws Exception { for (int n; (n = i.read(b)) > 0; ) o.write(b, 0, n); }
  private static void apaga(File f) { File[] l = f.listFiles(); if (l != null) for (File x : l) apaga(x); f.delete(); }
}
