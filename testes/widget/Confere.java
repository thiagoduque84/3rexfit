package br.com.trexfit.sistema;

import java.time.LocalDateTime;
import java.time.ZoneId;
import org.json.JSONArray;
import org.json.JSONObject;

/** Roda no computador a mesma leitura e as mesmas contas do widget, contra o banco de mentira. Argumentos: login, banco, e-mail, senha. */
public class Confere {
  public static void main(String[] a) throws Exception {
    Banco.projeto = "rex-fit-10f0d"; Banco.login = a[0] + "/identitytoolkit.googleapis.com"; Banco.troca = a[0] + "/securetoken.googleapis.com"; Banco.dados = a[1];
    JSONObject r = Banco.renova(Banco.entra(a[2], a[3]).getString("refreshToken")); Banco b = new Banco(r.getString("id_token")); b.docs("config/acesso");
    LocalDateTime t = LocalDateTime.now(); long ms = t.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
    JSONObject d = Leitura.faz(b, new JSONObject(), t.toLocalDate(), ms), d2 = Leitura.faz(b, d, t.toLocalDate(), ms + 60_000); d2.put("em", ms);
    if (!d.similar(d2)) throw new Exception("a segunda leitura, que reaproveita os alunos, saiu diferente"); if (d.toString().contains("11111111111")) throw new Exception("CPF guardado no celular");
    Regras.Resumo q = Regras.resumo(d, t); JSONArray l = new JSONArray(); for (Regras.Aula x : q.aulas) l.put(new JSONArray().put(x.dia).put(x.id).put(x.reservas).put(x.vieram).put(x.agora));
    JSONArray t2 = new JSONArray(); for (Regras.Transacao x : q.transacoes) t2.put(x.hora + "|" + x.tipo + "|" + x.origem + "|" + x.nome + "|" + x.cancelada);
    System.out.println(new JSONObject().put("dados", d).put("resumo", new JSONObject().put("checkins", q.checkins).put("experimentais", q.experimentais).put("transacoes", t2).put("vencidos", q.vencidos).put("vencendo", q.vencendo).put("ativos", q.ativos).put("cadastrados", q.cadastrados)
      .put("conversas", q.conversas).put("aniversarios", q.aniversarios).put("mes", Math.round(q.mes * 100)).put("hoje", Math.round(q.hoje * 100)).put("aviso", q.aviso).put("aulas", l)));
  }
}
