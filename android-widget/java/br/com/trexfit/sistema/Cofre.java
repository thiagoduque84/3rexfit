package br.com.trexfit.sistema;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Guarda a autorizacao do login, cifrada com uma chave que nao sai do chip do celular. A senha nunca e guardada. */
final class Cofre {
  private Cofre() {}
  private static final String NOME = "login", LOJA = "AndroidKeyStore";
  static boolean tem(Context c) { return Dados.pref(c).contains(NOME); }
  static void apaga(Context c) { Dados.pref(c).edit().remove(NOME).commit(); }
  static void guarda(Context c, String t) throws Exception {
    Cipher x = Cipher.getInstance("AES/GCM/NoPadding"); x.init(Cipher.ENCRYPT_MODE, chave());
    Dados.pref(c).edit().putString(NOME, b(x.getIV()) + "." + b(x.doFinal(t.getBytes(StandardCharsets.UTF_8)))).commit();
  }
  /** null quando ninguem entrou ou quando o celular perdeu a chave. */
  static String le(Context c) {
    String v = Dados.pref(c).getString(NOME, null); if (v == null) return null;
    try {
      String[] p = v.split("\\."); Cipher x = Cipher.getInstance("AES/GCM/NoPadding"); x.init(Cipher.DECRYPT_MODE, chave(), new GCMParameterSpec(128, Base64.decode(p[0], Base64.NO_WRAP)));
      return new String(x.doFinal(Base64.decode(p[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
    } catch (Exception e) { return null; }
  }
  private static String b(byte[] x) { return Base64.encodeToString(x, Base64.NO_WRAP); }
  private static SecretKey chave() throws Exception {
    KeyStore k = KeyStore.getInstance(LOJA); k.load(null); SecretKey s = (SecretKey) k.getKey(NOME, null); if (s != null) return s;
    KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, LOJA);
    g.init(new KeyGenParameterSpec.Builder(NOME, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
    return g.generateKey();
  }
}
