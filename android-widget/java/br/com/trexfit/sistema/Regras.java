package br.com.trexfit.sistema;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * As contas do widget, iguais às da página inicial do sistema (index.html: FILL.inicio, iniMat, iniAgora, aulasDia).
 * Mudou a regra lá, muda aqui: testes/widget.test.js compara as duas.
 */
final class Regras {
  private Regras() {}
  /** Dias de carência depois do vencimento e dias bloqueado antes de ficar inativo (CAR e BLQ no sistema). */
  static final int CAR = 1, BLQ = 15;

  static final class Aula { String id, dia, hora, fim, nome; int vagas, reservas, vieram; boolean agora, amanha; }
  static final class Resumo {
    int checkins, experimentais, matriculas, vencidos, vencendo, ativos, cadastrados, conversas, aniversarios;
    String ultimoCheckin = "", proximaExp = "", ultimaMatricula = "", aniversariante = "", aviso = "";
    double mes, hoje; final List<Aula> aulas = new ArrayList<>();
  }

  /** d: o que Dados guardou (agenda, amanha, checkins, vendas, dias, aulas, modalidades, planos, clientes, conversas). */
  static Resumo resumo(JSONObject d, LocalDateTime agora) {
    Resumo r = new Resumo(); LocalDate t = agora.toLocalDate(); String hoje = t.toString(), h = agora.toLocalTime().toString().substring(0, 5);
    JSONObject clientes = o(d, "clientes"), aulas = o(d, "aulas"), agenda = o(o(d, "agenda"), hoje), checkins = hoje.equals(d.optString("dia")) ? o(d, "checkins") : new JSONObject();

    r.checkins = checkins.length();
    for (JSONObject x : lista(checkins)) if (x.optString("hora").compareTo(r.ultimoCheckin) > 0) r.ultimoCheckin = x.optString("hora");

    for (JSONObject x : lista(agenda)) {
      if (!x.optBoolean("exp")) continue;
      r.experimentais++; String q = x.optString("hora"); if (q.isEmpty()) q = o(aulas, x.optString("aula")).optString("hora");
      if (x.optString("pres").isEmpty() && q.compareTo(h) >= 0 && (r.proximaExp.isEmpty() || q.compareTo(r.proximaExp) < 0)) r.proximaExp = q;
    }

    Set<String> pessoas = new HashSet<>(); String ult = "";
    JSONObject vendas = hoje.startsWith(d.optString("mes", "-")) ? o(d, "vendas") : new JSONObject();
    for (Iterator<String> i = vendas.keys(); i.hasNext(); ) {
      String id = i.next(); JSONObject v = o(vendas, id); r.mes += v.optDouble("valor", 0); if (hoje.equals(v.optString("pagoEm"))) r.hoje += v.optDouble("valor", 0);
      if (!matricula(id, v, hoje, clientes, o(d, "planos"))) continue;
      pessoas.add(v.optString("cid").isEmpty() ? v.optString("nome") : v.optString("cid"));
      if (v.optString("hora").compareTo(ult) >= 0) { ult = v.optString("hora"); r.ultimaMatricula = primeiroNome(v.optString("nome")); }
    }
    r.matriculas = pessoas.size();

    for (JSONObject c : lista(clientes)) {
      r.cadastrados++; List<JSONObject> ks = lista(o(c, "ks")); boolean ativo = false;
      for (JSONObject k : ks) ativo |= vale(k, t);
      if (ativo) r.ativos++;
      for (JSONObject k : ks) {
        if (k.has("canc") || k.optBoolean("diaria") || k.optString("fim").length() != 10) continue;
        long n = ChronoUnit.DAYS.between(t, LocalDate.parse(k.optString("fim"))); if (n > 5 || n < -30) continue;
        if (ativo && !vale(k, t) && !bloqueado(k, t)) continue;
        if (n < 0) r.vencidos++; else r.vencendo++;
      }
      if (c.optString("nasc").length() == 10 && c.optString("nasc").substring(5).equals(hoje.substring(5))) { r.aniversarios++; if (r.aniversariante.isEmpty()) r.aniversariante = primeiroNome(c.optString("nome")); }
    }
    r.conversas = d.optInt("conversas");

    JSONObject dia = o(d, "dias").optJSONObject(hoje);
    if (dia != null) r.aviso = (dia.optBoolean("fechado") ? "Fechado" : "Horário especial") + (dia.optString("nome").isEmpty() ? "" : " · " + dia.optString("nome"));
    aulas(r, d, t, h, false); aulas(r, d, t.plusDays(1), "", true);
    return r;
  }

  /** Aulas com vaga que estão acontecendo ou ainda vão começar, em ordem de horário. */
  private static void aulas(Resumo r, JSONObject d, LocalDate t, String h, boolean amanha) {
    JSONObject todas = o(d, "aulas"), ag = o(o(d, "agenda"), t.toString()), esp = o(d, "dias").optJSONObject(t.toString()); List<Aula> l = new ArrayList<>();
    for (Iterator<String> i = todas.keys(); i.hasNext(); ) {
      String id = i.next(); JSONObject a = o(todas, id); int vagas = (int) num(a.opt("vagas")); String hora = a.optString("hora"), fim = a.optString("fim").isEmpty() ? hora : a.optString("fim");
      if (vagas <= 0 || !(esp != null ? tem(esp.optJSONArray("aulas"), id) : tem(a.optJSONArray("dias"), String.valueOf(semana(t))))) continue;
      if (hora.compareTo(h) <= 0 && fim.compareTo(h) <= 0) continue;
      Aula x = new Aula(); x.id = id; x.dia = t.toString(); x.hora = hora; x.fim = a.optString("fim"); x.vagas = vagas; x.amanha = amanha; x.agora = !amanha && hora.compareTo(h) <= 0;
      x.nome = o(o(d, "modalidades"), a.optString("mod")).optString("nome", a.optString("mod"));
      for (JSONObject y : lista(ag)) if (id.equals(y.optString("aula"))) { x.reservas++; if (!y.optString("pres").isEmpty()) x.vieram++; }
      l.add(x);
    }
    l.sort((a, b) -> (a.hora + a.nome).compareTo(b.hora + b.nome)); r.aulas.addAll(l);
  }

  /** Plano vendido hoje para quem não tinha plano. Renovação, troca de plano e diária ficam de fora (iniMat no sistema). */
  private static boolean matricula(String id, JSONObject v, String hoje, JSONObject clientes, JSONObject planos) {
    boolean mt = id.matches("mt[a-f0-9]{32}");
    if (v.optBoolean("renovacao") || cheio(v.opt("cancelado")) || !("plano".equals(v.optString("tipo")) || mt) || !hoje.equals(v.optString("pagoEm"))) return false;
    if (id.matches("hx[a-f0-9]{32}") || "Diária".equals(o(planos, v.optString("planoId")).optString("periodo"))) return false;
    if (mt) return true;
    JSONObject ks = o(o(clientes, v.optString("cid")), "ks");
    for (Iterator<String> i = ks.keys(); i.hasNext(); ) {
      String kid = i.next(); JSONObject k = o(ks, kid);
      if (kid.equals(id) || k.optBoolean("diaria") || id.equals(k.optString("ant")) || k.optString("fim").length() != 10) continue;
      if (!cancelou(k, hoje) && k.optString("inicio").compareTo(hoje) < 0 && LocalDate.parse(k.optString("fim")).plusDays(CAR + BLQ).toString().compareTo(hoje) >= 0) return false;
    }
    return true;
  }

  /** Guarda de cada aluno só o que as contas usam: nada de CPF, telefone ou foto no celular. */
  static JSONObject enxuga(JSONObject c) throws org.json.JSONException {
    JSONObject ks = new JSONObject(), m = o(c, "contratos"), u = c.optJSONObject("contrato");
    for (Iterator<String> i = m.keys(); i.hasNext(); ) { String id = i.next(); ks.put(id, contrato(o(m, id))); }
    if (u != null && !u.optString("venda").isEmpty() && !ks.has(u.optString("venda"))) ks.put(u.optString("venda"), contrato(u));
    return new JSONObject().put("nome", primeiroNome(c.optString("nome"))).put("nasc", c.optString("nascimento")).put("ks", ks);
  }
  private static JSONObject contrato(JSONObject k) throws org.json.JSONException {
    JSONObject a = o(k, "anterior"), r = new JSONObject(); String ini = k.optString("inicio"), oi = o(a, "k").optString("inicio");
    r.put("inicio", !oi.isEmpty() && oi.compareTo(ini) < 0 ? oi : ini).put("fim", k.optString("fim"));
    if (k.optBoolean("diaria")) r.put("diaria", true);
    if (cheio(k.opt("cancelado"))) r.put("canc", o(k, "cancelado").optString("data"));
    if (!a.optString("venda").isEmpty()) r.put("ant", a.optString("venda"));
    return r;
  }

  private static boolean cancelou(JSONObject k, String hoje) { return k.has("canc") && k.optString("canc").compareTo(hoje) <= 0; }
  private static boolean vale(JSONObject k, LocalDate t) {
    String fim = k.optString("fim"); if (cancelou(k, t.toString()) || fim.length() != 10) return false;
    return k.optBoolean("diaria") ? k.optString("inicio").compareTo(t.toString()) <= 0 && t.toString().compareTo(fim) <= 0 : !t.isAfter(LocalDate.parse(fim).plusDays(CAR));
  }
  private static boolean bloqueado(JSONObject k, LocalDate t) {
    LocalDate f = LocalDate.parse(k.optString("fim")); return !cancelou(k, t.toString()) && !k.optBoolean("diaria") && t.isAfter(f.plusDays(CAR)) && !t.isAfter(f.plusDays(CAR + BLQ));
  }

  /** Próxima hora em que a tela muda sozinha: começo ou fim de aula, ou a virada do dia. */
  static LocalDateTime proximaMudanca(Resumo r, LocalDateTime agora) {
    LocalDateTime m = agora.toLocalDate().plusDays(1).atStartOfDay();
    for (Aula a : r.aulas) if (!a.amanha) for (String x : new String[] { a.hora, a.fim }) if (x.matches("[0-2]\\d:[0-5]\\d")) { LocalDateTime q = LocalDateTime.parse(a.dia + "T" + x); if (q.isAfter(agora) && q.isBefore(m)) m = q; }
    return m;
  }

  static int semana(LocalDate d) { return d.getDayOfWeek() == DayOfWeek.SUNDAY ? 0 : d.getDayOfWeek().getValue(); }
  static String primeiroNome(String n) { String p = n.trim().split("\\s+")[0].toLowerCase(java.util.Locale.ROOT); return p.isEmpty() ? "" : p.substring(0, 1).toUpperCase(java.util.Locale.ROOT) + p.substring(1); }
  static JSONObject o(JSONObject d, String k) { JSONObject x = d == null ? null : d.optJSONObject(k); return x == null ? new JSONObject() : x; }
  static List<JSONObject> lista(JSONObject m) { List<JSONObject> l = new ArrayList<>(); for (Iterator<String> i = m.keys(); i.hasNext(); ) { JSONObject x = m.optJSONObject(i.next()); if (x != null) l.add(x); } return l; }
  private static boolean tem(JSONArray a, String v) { if (a != null) for (int i = 0; i < a.length(); i++) if (v.equals(a.optString(i))) return true; return false; }
  private static boolean cheio(Object x) { return x != null && x != JSONObject.NULL && !Boolean.FALSE.equals(x) && !"".equals(x); }
  private static double num(Object x) { try { return x == null ? 0 : Double.parseDouble(x.toString()); } catch (NumberFormatException e) { return 0; } }
}
