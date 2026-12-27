package br.com.trexfit.duda;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Liga de novo quando o aparelho reinicia, quando o aplicativo e atualizado e a cada conferencia de 15 minutos. */
public class Religa extends BroadcastReceiver {
  @Override public void onReceive(Context c, Intent i) { Servico.liga(c); }
}
