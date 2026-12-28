package br.com.trexfit.sistema;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/** Atualiza de 15 em 15 minutos (o minimo que o Android deixa) e na hora quando pedem. */
public class Busca extends JobService {
  private static final int SEMPRE = 1, JA = 2;
  static void liga(Context c) {
    JobScheduler s = c.getSystemService(JobScheduler.class);
    if (!Cofre.tem(c)) { s.cancelAll(); return; }
    if (s.getPendingJob(SEMPRE) == null) s.schedule(obra(c, SEMPRE).setPeriodic(15 * 60_000L).setPersisted(true).build());
  }
  static void ja(Context c) {
    if (!Cofre.tem(c)) return; JobScheduler s = c.getSystemService(JobScheduler.class);
    if (s.schedule(obra(c, JA).setExpedited(true).build()) != JobScheduler.RESULT_SUCCESS) s.schedule(obra(c, JA).build());
  }
  private static JobInfo.Builder obra(Context c, int id) { return new JobInfo.Builder(id, new ComponentName(c, Busca.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY); }

  @Override public boolean onStartJob(JobParameters p) {
    new Thread(() -> { Dados.atualiza(this); Quadro.mostra(this); jobFinished(p, false); }).start(); return true;
  }
  @Override public boolean onStopJob(JobParameters p) { return false; }
}
