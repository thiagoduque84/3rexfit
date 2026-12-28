package br.com.trexfit.sistema;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.LocalDate;
import org.json.JSONObject;

/** Ultima leitura guardada na pasta privada do aplicativo, para o widget aparecer na hora e tambem sem internet. */
final class Dados {
  private Dados() {}
  static final String SISTEMA = "https://thiagoduque84.github.io/3rexfit/";
  static final int TRANSPARENCIA = 60;
  static volatile boolean buscando;

  static SharedPreferences pref(Context c) { return c.getSharedPreferences("sistema", Context.MODE_PRIVATE); }
  static int transparencia(Context c) { return pref(c).getInt("transparencia", TRANSPARENCIA); }
  static boolean olho(Context c) { return pref(c).getBoolean("esconde", false); }
  static String erro(Context c) { return pref(c).getString("erro", ""); }
  private static File arq(Context c) { return new File(c.getFilesDir(), "dados.json"); }

  static JSONObject le(Context c) {
    try { return new JSONObject(new String(Files.readAllBytes(arq(c).toPath()), StandardCharsets.UTF_8)); } catch (Exception e) { return new JSONObject(); }
  }
  private static void grava(Context c, JSONObject d) throws Exception {
    File n = new File(arq(c).getPath() + ".novo"); try (FileOutputStream o = new FileOutputStream(n)) { o.write(d.toString().getBytes(StandardCharsets.UTF_8)); }
    if (!n.renameTo(arq(c))) throw new Exception("gravar");
  }

  /** Busca tudo de novo. Roda fora da tela principal. Devolve se deu certo. */
  static synchronized boolean atualiza(Context c) {
    String t = Cofre.le(c); if (t == null) { if (Cofre.tem(c)) sai(c); return false; }
    String erro; buscando = true;
    try {
      JSONObject r = Banco.renova(t); if (!t.equals(r.getString("refresh_token"))) Cofre.guarda(c, r.getString("refresh_token"));
      grava(c, Leitura.faz(new Banco(r.getString("id_token")), le(c), LocalDate.now(), System.currentTimeMillis())); erro = "";
    } catch (Banco.Erro e) {
      if (e.motivo.matches("(?s).*(TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND|INVALID_REFRESH_TOKEN).*")) { sai(c); erro = "login"; } else erro = e.codigo == 0 ? "internet" : e.codigo == 403 ? "acesso" : "banco " + e.codigo;
    } catch (Exception e) { erro = "leitura"; } finally { buscando = false; }
    pref(c).edit().putString("erro", erro).commit(); return erro.isEmpty();
  }
  static synchronized void sai(Context c) { Cofre.apaga(c); arq(c).delete(); }
}
