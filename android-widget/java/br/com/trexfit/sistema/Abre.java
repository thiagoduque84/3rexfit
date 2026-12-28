package br.com.trexfit.sistema;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Browser;
import android.widget.Toast;

/** Abre o sistema no navegador, na parte tocada. O nome do aplicativo no pedido faz o navegador reaproveitar a mesma aba. */
public class Abre extends Activity {
  static Intent em(Context c, String parte) { return new Intent(c, Abre.class).setData(Uri.fromParts("parte", parte, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); }
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b); Busca.ja(this);
    String p = getIntent().getData() == null ? "inicio" : getIntent().getData().getSchemeSpecificPart();
    try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(Dados.SISTEMA + "#" + Uri.encode(p))).putExtra(Browser.EXTRA_APPLICATION_ID, getPackageName()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
    catch (ActivityNotFoundException e) { Toast.makeText(this, "Não achei um navegador neste celular.", Toast.LENGTH_LONG).show(); }
    finish();
  }
}
