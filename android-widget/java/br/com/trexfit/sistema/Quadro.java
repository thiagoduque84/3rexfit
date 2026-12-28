package br.com.trexfit.sistema;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;
import java.text.NumberFormat;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import org.json.JSONObject;

/** O widget: desenha a ultima leitura. Cada quadro leva a uma parte do sistema. */
public class Quadro extends AppWidgetProvider {
  private static final Locale BR = Locale.forLanguageTag("pt-BR");
  private static final int BRANCO = 0xFFFFFFFF, VERDE = 0xFF5EE08F, ROSA = 0xFFFF7DB5, AZUL = 0xFF7FD8FF, AMBAR = 0xFFFFD166;

  @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { Busca.liga(c); mostra(c); if (System.currentTimeMillis() - Dados.le(c).optLong("em") > 5 * 60_000) Busca.ja(c); }
  @Override public void onDisabled(Context c) { c.getSystemService(android.app.job.JobScheduler.class).cancelAll(); c.getSystemService(AlarmManager.class).cancel(hora(c)); }

  static boolean naTela(Context c) { return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, Quadro.class)).length > 0; }
  static void mostra(Context c) {
    if (!naTela(c)) return; Map<SizeF, RemoteViews> t = new LinkedHashMap<>(); JSONObject d = Dados.le(c); LocalDateTime agora = LocalDateTime.now(); Regras.Resumo r = Regras.resumo(d, agora);
    // Do menor para o maior: quando a pessoa diminui o widget, saem primeiro o rodape, depois os quadros, e ficam as aulas.
    // Na tela inicial de 5 colunas, 4 delas dao um widget estreito: as palavras encurtam para nao cortar.
    for (int larg : new int[] { 200, 335 }) for (int alt : new int[] { 100, 230, 310, 365 }) t.put(new SizeF(larg, alt), tela(c, d, r, agora, alt > 100, alt > 230, alt > 310, larg > 200));
    AppWidgetManager.getInstance(c).updateAppWidget(new ComponentName(c, Quadro.class), new RemoteViews(t));
    c.getSystemService(AlarmManager.class).setWindow(AlarmManager.RTC, Regras.proximaMudanca(r, agora).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli() + 1000, 10 * 60_000L, hora(c)); // 10 minutos e a menor folga que o Android aceita sem permissao especial
  }
  private static PendingIntent hora(Context c) { return botao(c, Toque.HORA); }
  private static PendingIntent botao(Context c, String acao) { return PendingIntent.getBroadcast(c, 0, new Intent(c, Toque.class).setAction(acao), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT); }
  private static PendingIntent abre(Context c, String parte) { return PendingIntent.getActivity(c, 0, Abre.em(c, parte), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT); }

  static RemoteViews tela(Context c, JSONObject d, Regras.Resumo r, LocalDateTime agora, boolean quadros, boolean rodape, boolean alto, boolean largo) {
    RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.quadro); long em = d.optLong("em"); String erro = Dados.erro(c);
    v.setInt(R.id.fundo, "setImageAlpha", 255 * (100 - Dados.transparencia(c)) / 100);
    boolean entrou = Cofre.tem(c), tem = entrou && em > 0;
    v.setViewVisibility(R.id.corpo, tem ? View.VISIBLE : View.GONE); v.setViewVisibility(R.id.recado, tem ? View.GONE : View.VISIBLE); v.setViewVisibility(R.id.atualizar, entrou ? View.VISIBLE : View.GONE);
    v.setOnClickPendingIntent(R.id.marca, abre(c, "inicio")); v.setOnClickPendingIntent(R.id.atualizar, botao(c, Toque.ATUALIZA));
    String dia = agora.format(DateTimeFormatter.ofPattern("EEE, d MMM", BR)).replace(".", "");
    v.setTextViewText(R.id.dia, r.aviso.isEmpty() ? dia : r.aviso); v.setTextColor(R.id.dia, r.aviso.isEmpty() ? BRANCO : AMBAR); v.setTextViewText(R.id.quando, "");
    if (!tem) {
      v.setTextViewText(R.id.recado, !entrou ? "Toque para entrar com o seu login do sistema" : erro.isEmpty() || Dados.buscando ? "Buscando os dados…" : "acesso".equals(erro) ? "Este login não tem acesso ao sistema. Toque para trocar." : "Não consegui buscar os dados. Toque na seta para tentar de novo.");
      v.setOnClickPendingIntent(R.id.recado, PendingIntent.getActivity(c, 0, new Intent(c, Tela.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE)); return v;
    }
    LocalDateTime q = LocalDateTime.ofInstant(Instant.ofEpochMilli(em), ZoneId.systemDefault()); boolean velho = System.currentTimeMillis() - em > 60 * 60_000;
    v.setTextViewText(R.id.quando, Dados.buscando ? "agora…" : velho && !q.toLocalDate().equals(agora.toLocalDate()) ? "parado desde " + q.format(DateTimeFormatter.ofPattern("d/M")) : q.format(DateTimeFormatter.ofPattern("HH:mm")));
    v.setTextColor(R.id.quando, velho && !Dados.buscando ? AMBAR : 0xCCFFFFFF); v.setContentDescription(R.id.atualizar, "Atualizar. Última atualização às " + q.format(DateTimeFormatter.ofPattern("HH:mm")));

    v.removeAllViews(R.id.aulas); int n = 0;
    for (Regras.Aula a : r.aulas) { if (n++ == 2) break; v.addView(R.id.aulas, aula(c, a, largo)); }
    if (n == 0) { RemoteViews x = new RemoteViews(c.getPackageName(), R.layout.aula); x.setTextViewText(R.id.a_tag, "Aulas"); x.setTextViewText(R.id.a_nome, "Nada até amanhã"); x.setTextViewText(R.id.a_info, "Ver a agenda"); x.setViewVisibility(R.id.a_barra, View.GONE); x.setOnClickPendingIntent(R.id.aula, abre(c, "agenda")); v.addView(R.id.aulas, x); }

    v.setViewVisibility(R.id.linha1, quadros ? View.VISIBLE : View.GONE); v.setViewVisibility(R.id.linha2, quadros ? View.VISIBLE : View.GONE); v.setViewVisibility(R.id.rodape, rodape ? View.VISIBLE : View.GONE);
    v.removeAllViews(R.id.linha1); v.removeAllViews(R.id.linha2); String duda = d.optString("duda"); boolean bem = "atendendo".equals(duda);
    v.addView(R.id.linha1, cartao(c, R.drawable.ic_checkin, VERDE, r.checkins, largo ? "check-ins hoje" : "check-ins", r.ultimoCheckin.isEmpty() ? largo ? "nenhum ainda" : "hoje" : (largo ? "último às " : "às ") + r.ultimoCheckin, 0, "recepcao"));
    v.addView(R.id.linha1, cartao(c, R.drawable.ic_conversa, r.conversas > 0 ? BRANCO : VERDE, r.conversas, largo ? "no WhatsApp" : "WhatsApp", !bem ? "Duda " + duda : r.conversas > 0 ? (r.conversas == 1 ? "espera" : "esperam") + (largo ? " você" : "") : "Duda atendendo", r.conversas > 0 || !bem ? R.drawable.cartao_ambar : 0, "atendimento"));
    v.addView(R.id.linha1, cartao(c, R.drawable.ic_experimental, AZUL, r.experimentais, !largo ? "experim." : r.experimentais == 1 ? "experimental" : "experimentais", r.experimentais == 0 ? largo ? "nenhuma hoje" : "hoje" : r.proximaExp.isEmpty() ? "hoje" : (largo ? "próxima " : "às ") + r.proximaExp, 0, "inicio-experimentais"));
    Regras.Transacao u = null; for (Regras.Transacao x : r.transacoes) if (!x.cancelada) { u = x; break; } int nt = r.transacoes.size();
    RemoteViews tr = cartao(c, R.drawable.ic_transacao, AZUL, nt, (nt == 1 ? "transação" : "transações") + (largo ? " hoje" : ""), u == null ? largo ? "nenhuma ainda" : "hoje" : !largo && u.tipo.startsWith("Compra") ? "Plano" : u.tipo, 0, "inicio-matriculas");
    if (u != null && alto) {
      String origem = "App do aluno".equals(u.origem) ? "App" : u.origem; tr.setViewVisibility(R.id.c_mais, View.VISIBLE); tr.setTextViewText(R.id.c_mais, largo && !u.nome.isEmpty() ? u.nome + " · " + origem : origem);
      tr.setContentDescription(R.id.cartao, nt + (nt == 1 ? " transação hoje. " : " transações hoje. ") + "A última: " + u.tipo + ", " + u.nome + ", " + u.origem);
    }
    v.addView(R.id.linha2, tr);
    v.addView(R.id.linha2, cartao(c, R.drawable.ic_vencido, r.vencidos > 0 ? BRANCO : VERDE, r.vencidos, (largo ? r.vencidos == 1 ? "plano " : "planos " : "") + (r.vencidos == 1 ? "vencido" : "vencidos"), !largo ? "+" + r.vencendo + " em 5 d" : r.vencendo == 0 ? "nenhum vencendo" : r.vencendo == 1 ? "+1 em 5 dias" : "+" + r.vencendo + " em 5 dias", r.vencidos > 0 ? R.drawable.cartao_rosa : 0, "inicio-vencendo"));
    v.addView(R.id.linha2, cartao(c, R.drawable.ic_alunos, VERDE, r.ativos, largo ? r.ativos == 1 ? "aluno ativo" : "alunos ativos" : r.ativos == 1 ? "ativo" : "ativos", "de " + r.cadastrados, 0, "clientes"));

    boolean esconde = Dados.olho(c); NumberFormat f = NumberFormat.getCurrencyInstance(BR); if (!largo) f.setMaximumFractionDigits(0);
    v.setTextViewText(R.id.mes, esconde ? "R$ •••" : f.format(r.mes)); v.setTextViewText(R.id.hoje, esconde ? "recebido no mês" : "no mês · hoje " + (largo ? f.format(r.hoje) : NumberFormat.getIntegerInstance(BR).format(r.hoje)));
    v.setImageViewResource(R.id.olho, esconde ? R.drawable.ic_olho_fechado : R.drawable.ic_olho); v.setContentDescription(R.id.olho, esconde ? "Mostrar valores" : "Esconder valores");
    v.setOnClickPendingIntent(R.id.olho, botao(c, Toque.OLHO)); v.setOnClickPendingIntent(R.id.dinheiro, abre(c, "financeiro"));
    v.setTextViewText(R.id.niver_n, String.valueOf(r.aniversarios)); v.setTextViewText(R.id.niver, r.aniversarios == 0 ? largo ? "aniversários" : "aniver." : r.aniversarios == 1 ? r.aniversariante : r.aniversariante + " +" + (r.aniversarios - 1));
    v.setContentDescription(R.id.festa, r.aniversarios == 1 ? "1 aniversário hoje" : r.aniversarios + " aniversários hoje"); v.setOnClickPendingIntent(R.id.festa, abre(c, "inicio-aniversarios"));
    return v;
  }

  private static RemoteViews cartao(Context c, int icone, int cor, int n, String nome, String sub, int fundo, String parte) {
    RemoteViews x = new RemoteViews(c.getPackageName(), R.layout.cartao);
    x.setImageViewResource(R.id.c_icone, icone); x.setInt(R.id.c_icone, "setColorFilter", cor); x.setTextViewText(R.id.c_numero, NumberFormat.getIntegerInstance(BR).format(n)); x.setTextViewText(R.id.c_nome, nome); x.setTextViewText(R.id.c_sub, sub);
    if (fundo != 0) x.setInt(R.id.cartao, "setBackgroundResource", fundo);
    x.setContentDescription(R.id.cartao, n + " " + nome + ", " + sub); x.setOnClickPendingIntent(R.id.cartao, abre(c, parte)); return x;
  }

  private static RemoteViews aula(Context c, Regras.Aula a, boolean largo) {
    RemoteViews x = new RemoteViews(c.getPackageName(), R.layout.aula); String tag = a.agora ? "Agora" + (a.fim.isEmpty() ? "" : ", até " + a.fim) : (a.amanha ? "Amanhã às " : "Às ") + a.hora;
    String info = a.agora ? a.vieram + " de " + a.reservas + (a.vieram == 1 ? " chegou" : " chegaram") : a.reservas >= a.vagas ? "Lotada, " + a.reservas + "/" + a.vagas : a.reservas + (largo ? " de " : "/") + a.vagas + " agendados";
    x.setTextViewText(R.id.a_tag, tag); x.setTextColor(R.id.a_tag, a.agora ? VERDE : AZUL); x.setTextViewText(R.id.a_nome, a.nome); x.setTextViewText(R.id.a_info, info);
    x.setProgressBar(R.id.a_barra, a.agora ? Math.max(1, a.reservas) : a.vagas, a.agora ? a.vieram : a.reservas, false);
    x.setContentDescription(R.id.aula, a.nome + ", " + tag + ", " + info); x.setOnClickPendingIntent(R.id.aula, abre(c, "inicio-aula-" + a.dia + "-" + a.id)); return x;
  }
}
