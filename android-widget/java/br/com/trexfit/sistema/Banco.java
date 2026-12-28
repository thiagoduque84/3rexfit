package br.com.trexfit.sistema;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Conversa com o banco pela internet. Só lê: não existe aqui nenhuma chamada que grave. A chave abaixo é a mesma, pública, da página do sistema; quem libera os dados é o login. */
final class Banco {
  static final String CHAVE = "AIzaSyDGHSS8ZGUGrEY-9-XUE5QUB1eZc6WoHPc";
  static String projeto = "rex-fit-10f0d", login = "https://identitytoolkit.googleapis.com", troca = "https://securetoken.googleapis.com", dados = "https://firestore.googleapis.com";

  /** Resposta de erro do servidor. codigo 0 = sem internet. */
  static final class Erro extends IOException { final int codigo; final String motivo; Erro(int c, String m) { super(c + " " + m); codigo = c; motivo = m; } }

  private final String cracha;
  Banco(String idToken) { cracha = idToken; }

  /** Devolve {idToken, refreshToken}. */
  static JSONObject entra(String email, String senha) throws IOException, JSONException {
    return pede(login + "/v1/accounts:signInWithPassword?key=" + CHAVE, new JSONObject().put("email", email).put("password", senha).put("returnSecureToken", true).toString(), "application/json", null);
  }
  static void esqueci(String email) throws IOException, JSONException {
    pede(login + "/v1/accounts:sendOobCode?key=" + CHAVE, new JSONObject().put("requestType", "PASSWORD_RESET").put("email", email).toString(), "application/json", null);
  }
  /** Devolve {id_token, refresh_token}. */
  static JSONObject renova(String refresh) throws IOException, JSONException {
    return pede(troca + "/v1/token?key=" + CHAVE, "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(refresh, "UTF-8"), "application/x-www-form-urlencoded", null);
  }

  private String raiz() { return "projects/" + projeto + "/databases/(default)/documents"; }

  /** Lê vários documentos de uma vez: {caminho: dados}. O que não existe fica de fora. */
  JSONObject docs(String... caminhos) throws IOException, JSONException {
    JSONArray l = new JSONArray(); for (String c : caminhos) l.put(raiz() + "/" + c);
    JSONArray v = new JSONArray(pedeTexto(dados + "/v1/" + raiz() + ":batchGet", new JSONObject().put("documents", l).toString(), "application/json", cracha));
    JSONObject r = new JSONObject();
    for (int i = 0; i < v.length(); i++) { JSONObject d = v.getJSONObject(i).optJSONObject("found"); if (d != null) r.put(d.getString("name").substring(raiz().length() + 1), campos(d.optJSONObject("fields"))); }
    return r;
  }

  /** Lê uma coleção, só com os campos pedidos: {id: dados}. filtro: campo que precisa ser verdadeiro, ou null. */
  JSONObject colecao(String nome, String filtro, String... campos) throws IOException, JSONException {
    JSONArray s = new JSONArray(); for (String c : campos) s.put(new JSONObject().put("fieldPath", c));
    JSONObject q = new JSONObject().put("from", new JSONArray().put(new JSONObject().put("collectionId", nome))).put("select", new JSONObject().put("fields", s));
    if (filtro != null) q.put("where", new JSONObject().put("fieldFilter", new JSONObject().put("field", new JSONObject().put("fieldPath", filtro)).put("op", "EQUAL").put("value", new JSONObject().put("booleanValue", true))));
    JSONArray v = new JSONArray(pedeTexto(dados + "/v1/" + raiz() + ":runQuery", new JSONObject().put("structuredQuery", q).toString(), "application/json", cracha));
    JSONObject r = new JSONObject();
    for (int i = 0; i < v.length(); i++) { JSONObject d = v.getJSONObject(i).optJSONObject("document"); if (d != null) { String n = d.getString("name"); r.put(n.substring(n.lastIndexOf('/') + 1), campos(d.optJSONObject("fields"))); } }
    return r;
  }

  /* ---------- formato do banco para JSON comum ---------- */
  static JSONObject campos(JSONObject f) throws JSONException {
    JSONObject r = new JSONObject(); if (f != null) for (Iterator<String> i = f.keys(); i.hasNext(); ) { String k = i.next(); r.put(k, valor(f.getJSONObject(k))); }
    return r;
  }
  private static Object valor(JSONObject v) throws JSONException {
    String k = v.keys().next();
    switch (k) {
      case "mapValue": return campos(v.getJSONObject(k).optJSONObject("fields"));
      case "arrayValue": { JSONArray r = new JSONArray(), l = v.getJSONObject(k).optJSONArray("values"); if (l != null) for (int i = 0; i < l.length(); i++) r.put(valor(l.getJSONObject(i))); return r; }
      case "integerValue": return Long.parseLong(v.getString(k));
      case "doubleValue": return v.optDouble(k, 0);
      case "nullValue": return JSONObject.NULL;
      default: return v.get(k);
    }
  }

  /* ---------- internet ---------- */
  private static JSONObject pede(String url, String corpo, String tipo, String token) throws IOException, JSONException { return new JSONObject(pedeTexto(url, corpo, tipo, token)); }
  private static String pedeTexto(String url, String corpo, String tipo, String token) throws IOException {
    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection(); int n; String t;
    try {
      c.setConnectTimeout(15000); c.setReadTimeout(40000); c.setRequestMethod("POST"); c.setDoOutput(true); c.setRequestProperty("Content-Type", tipo); if (token != null) c.setRequestProperty("Authorization", "Bearer " + token);
      try (OutputStream o = c.getOutputStream()) { o.write(corpo.getBytes(StandardCharsets.UTF_8)); }
      n = c.getResponseCode(); InputStream i = n < 400 ? c.getInputStream() : c.getErrorStream(); ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] p = new byte[16384];
      if (i != null) for (int x; (x = i.read(p)) > 0; ) b.write(p, 0, x);
      t = b.toString("UTF-8");
    } catch (IOException e) { throw new Erro(0, e.toString()); } finally { c.disconnect(); }
    if (n < 400) return t;
    String m = ""; try { Object o = t.trim().startsWith("[") ? new JSONArray(t).get(0) : new JSONObject(t); m = ((JSONObject) o).getJSONObject("error").optString("message"); } catch (JSONException | ClassCastException e) { /* resposta sem motivo */ }
    throw new Erro(n, m);
  }
}
