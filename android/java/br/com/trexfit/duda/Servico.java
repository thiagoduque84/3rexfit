package br.com.trexfit.duda;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/** Mantem a Duda ligada: aviso fixo, processador acordado e Wi-Fi ativo. Se o programa cair, abre de novo. */
public class Servico extends Service {
  static final String ESTADO = "estado.json", DIARIO = "diario.log";
  static volatile String fase = "";
  private volatile boolean vivo; private volatile Process p; private Thread t;
  private PowerManager.WakeLock acordado; private WifiManager.WifiLock wifi;

  static void liga(Context c) {
    if (!Chaves.tem(c)) return;
    try { c.startForegroundService(new Intent(c, Servico.class)); }
    catch (RuntimeException e) { Log.w("duda", "o Android nao deixou ligar agora", e); }
    confere(c, 15 * 60_000L);
  }
  static void desliga(Context c) {
    c.getSystemService(AlarmManager.class).cancel(alarme(c)); c.stopService(new Intent(c, Servico.class));
  }
  private static PendingIntent alarme(Context c) { return PendingIntent.getBroadcast(c, 1, new Intent(c, Religa.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT); }
  /* Se o Android fechar tudo, esta conferencia abre de novo. */
  private static void confere(Context c, long ms) { c.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + ms, alarme(c)); }

  @Override public IBinder onBind(Intent i) { return null; }
  @Override public int onStartCommand(Intent i, int f, int id) {
    NotificationManager nm = getSystemService(NotificationManager.class);
    nm.createNotificationChannel(new NotificationChannel("duda", "Duda ligada", NotificationManager.IMPORTANCE_LOW));
    PendingIntent abre = PendingIntent.getActivity(this, 0, new Intent(this, Tela.class), PendingIntent.FLAG_IMMUTABLE);
    Notification n = new Notification.Builder(this, "duda").setSmallIcon(android.R.drawable.stat_notify_chat).setContentTitle("Duda ligada").setContentText("Toque para ver como está").setContentIntent(abre).setOngoing(true).build();
    if (Build.VERSION.SDK_INT >= 34) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE); else startForeground(1, n);
    if (!Chaves.tem(this)) { stopSelf(); return START_NOT_STICKY; }
    if (t == null) {
      vivo = true;
      acordado = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "duda:ligada"); acordado.acquire();
      wifi = getApplicationContext().getSystemService(WifiManager.class).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "duda:wifi"); wifi.acquire();
      t = new Thread(this::roda, "duda"); t.start();
    }
    return START_STICKY;
  }
  /* Deslizar para fechar so tira a tela: o servico segue. Se algum fabricante fechar tudo junto, a conferencia de 5 segundos abre de novo. */
  @Override public void onTaskRemoved(Intent i) { confere(this, 5_000); super.onTaskRemoved(i); }
  @Override public void onDestroy() {
    vivo = false; if (p != null) p.destroy(); if (t != null) t.interrupt();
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
        ProcessBuilder b = new ProcessBuilder(new File(lib, "libduda_node.so").getPath(), "--use-bundled-ca", "--dns-result-order=ipv4first", "--env-file=" + Chaves.env(this).getPath(), "ensaio.js");
        Map<String, String> e = b.environment();
        e.put("LD_LIBRARY_PATH", lib.getPath()); e.put("HOME", getFilesDir().getPath()); e.put("TMPDIR", getCacheDir().getPath());
        e.put("OPENSSL_CONF", "/dev/null");
        e.put("GOOGLE_APPLICATION_CREDENTIALS", Chaves.conta(this).getPath());
        e.put("DUDA_ESTADO", new File(getFilesDir(), ESTADO).getPath());
        b.directory(app).redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.appendTo(diario));
        p = b.start(); if (!vivo) p.destroy();
        Log.i("duda", "programa saiu: " + p.waitFor());
      } catch (InterruptedException e) { break; }
      catch (Exception e) { Log.e("duda", "nao ligou", e); fase = "Não consegui ligar: " + e.getMessage(); }
      if (SystemClock.elapsedRealtime() - ini > 10 * 60_000L) espera = 5_000;
      try { Thread.sleep(espera); } catch (InterruptedException e) { break; }
      espera = Math.min(espera * 2, 5 * 60_000L);
    }
  }

  /* Abre o programa que vem no APK, uma vez por versao instalada. */
  private File prepara() throws Exception {
    long v = getPackageManager().getPackageInfo(getPackageName(), 0).lastUpdateTime;
    File dir = new File(getFilesDir(), "app-" + v), ok = new File(dir, ".pronto");
    if (ok.exists()) return dir;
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
  private static void copia(InputStream i, OutputStream o, byte[] b) throws Exception { for (int n; (n = i.read(b)) > 0; ) o.write(b, 0, n); }
  private static void apaga(File f) { File[] l = f.listFiles(); if (l != null) for (File x : l) apaga(x); f.delete(); }
}
