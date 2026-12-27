package br.com.trexfit.duda;

import android.content.Context;
import android.util.Base64;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;

/** As chaves chegam por um arquivo gerado no Google e ficam so na pasta privada do aplicativo. Nada disso vai dentro do APK. */
final class Chaves {
  private Chaves() {}
  static File env(Context c) { return new File(c.getFilesDir(), "chaves.env"); }
  static File conta(Context c) { return new File(c.getFilesDir(), "conta.json"); }
  static boolean tem(Context c) { return env(c).exists() && conta(c).exists(); }
  static void apaga(Context c) { env(c).delete(); conta(c).delete(); }

  static void guarda(Context c, String arquivo) throws Exception {
    JSONObject d = new JSONObject(new String(Base64.decode(arquivo.trim(), Base64.DEFAULT), StandardCharsets.UTF_8));
    String conta = d.getString("conta");
    if (!"service_account".equals(new JSONObject(conta).getString("type"))) throw new Exception("conta");
    JSONArray l = d.getJSONArray("env");
    StringBuilder s = new StringBuilder();
    for (int i = 0; i < l.length(); i++) {
      String x = l.getString(i);
      if (!x.matches("(GEMINI_API_KEY|ANTHROPIC_API_KEY|INFINITE_TAG)=[A-Za-z0-9._-]+")) throw new Exception("linha");
      s.append(x).append('\n');
    }
    if (s.indexOf("_API_KEY=") < 0) throw new Exception("sem chave");
    grava(conta(c), conta); grava(env(c), s.toString());
  }
  private static void grava(File f, String t) throws Exception {
    File n = new File(f.getPath() + ".novo");
    try (FileOutputStream o = new FileOutputStream(n)) { o.write(t.getBytes(StandardCharsets.UTF_8)); o.getFD().sync(); }
    if (!n.renameTo(f)) throw new Exception("gravar");
  }
}
