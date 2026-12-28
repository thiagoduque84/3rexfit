package br.com.trexfit.sistema;

import java.io.IOException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import org.json.JSONException;
import org.json.JSONObject;

/** O que buscar no banco a cada vez. O que muda pouco (alunos, grade) e lido menos vezes, para gastar pouca internet e poucas leituras do banco. */
final class Leitura {
  private Leitura() {}
  private static final long HORA = 3_600_000;

  static JSONObject faz(Banco b, JSONObject ant, LocalDate t, long ms) throws IOException, JSONException {
    String h = t.toString(), a = t.plusDays(1).toString(), mes = h.substring(0, 7);
    JSONObject x = b.docs("agenda/" + h, "agenda/" + a, "checkins/" + h, "vendas/" + mes, "diasEspeciais/" + h, "diasEspeciais/" + a, "atendimento/estado", "atendimento/config");
    JSONObject d = new JSONObject().put("dia", h).put("mes", mes).put("em", ms).put("checkins", l(x, "checkins/" + h)).put("vendas", l(x, "vendas/" + mes))
      .put("agenda", new JSONObject().put(h, l(x, "agenda/" + h)).put(a, l(x, "agenda/" + a)));
    JSONObject dias = new JSONObject(); for (String q : new String[] { h, a }) if (x.has("diasEspeciais/" + q)) dias.put(q, x.get("diasEspeciais/" + q)); d.put("dias", dias);
    JSONObject s = Regras.o(x, "atendimento/estado"); boolean viva = ms - s.optLong("em") < 240_000, ligada = Regras.o(x, "atendimento/config").optBoolean("ligado");
    d.put("duda", !viva ? "parada" : !"conectado".equals(s.optString("st")) ? "desconectada" : ligada ? "atendendo" : "desligada");
    d.put("conversas", b.colecao("conversas", "espera", "espera").length());

    // so das mensalidades por link de hoje: o caminho do pedido, uma vez cada
    JSONObject vias = new JSONObject(), antes = Regras.o(ant, "vias"), vs = Regras.o(d, "vendas"); List<String> falta = new ArrayList<>();
    for (Iterator<String> i = vs.keys(); i.hasNext(); ) { String id = i.next(); if (id.matches(Regras.MN) && h.equals(Regras.o(vs, id).optString("pagoEm"))) { if (antes.has(id)) vias.put(id, antes.get(id)); else falta.add("pagamentos/" + id); } }
    if (!falta.isEmpty()) { JSONObject p = b.docs(falta.toArray(new String[0])); for (String c : falta) { String via = Regras.o(p, c).optString("via"); vias.put(c.substring(11), via.isEmpty() ? "app" : via); } }
    d.put("vias", vias);

    boolean outroDia = !h.equals(ant.optString("dia"));
    if (outroDia || ms - ant.optLong("emGrade") > HORA || !ant.has("aulas")) {
      d.put("aulas", b.colecao("aulas", null, "mod", "hora", "fim", "dias", "vagas")).put("modalidades", b.colecao("modalidades", null, "nome")).put("planos", b.colecao("planos", null, "periodo")).put("emGrade", ms);
    } else for (String k : new String[] { "aulas", "modalidades", "planos", "emGrade" }) d.put(k, ant.get(k));
    if (outroDia || ms - ant.optLong("emClientes") > 6 * HORA || !ant.has("clientes") || Regras.o(ant, "vendas").length() != Regras.o(d, "vendas").length()) {
      JSONObject c = b.colecao("clientes", null, "nome", "nascimento", "contratos", "contrato"), e = new JSONObject();
      for (Iterator<String> i = c.keys(); i.hasNext(); ) { String k = i.next(); e.put(k, Regras.enxuga(c.getJSONObject(k))); }
      d.put("clientes", e).put("emClientes", ms);
    } else for (String k : new String[] { "clientes", "emClientes" }) d.put(k, ant.get(k));
    return d;
  }
  private static JSONObject l(JSONObject x, String k) { return Regras.o(Regras.o(x, k), "lista"); }
}
