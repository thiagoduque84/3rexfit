package br.com.trexfit.sistema;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.widget.Toast;

/** Botoes do widget que nao abrem o sistema: atualizar, esconder valores e a virada de horario das aulas. */
public class Toque extends BroadcastReceiver {
  static final String ATUALIZA = "atualiza", OLHO = "olho", HORA = "hora";
  @Override public void onReceive(Context c, Intent i) {
    String a = String.valueOf(i.getAction());
    if (a.equals(OLHO)) Dados.pref(c).edit().putBoolean("esconde", !Dados.olho(c)).commit();
    if (a.equals(ATUALIZA)) {
      if (c.getSystemService(ConnectivityManager.class).getActiveNetwork() != null) Dados.buscando = true; else Toast.makeText(c, "Sem internet agora. O widget atualiza quando ela voltar.", Toast.LENGTH_LONG).show();
    }
    if (!a.equals(OLHO)) Busca.ja(c);
    Quadro.mostra(c);
  }
}
