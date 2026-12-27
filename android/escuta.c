/* Transforma voz em texto no proprio celular, com o Whisper pequeno (sherpa-onnx).
   Uso: escuta <encoder> <decoder> <tokens>. Entrada: para cada pedaco, um int32 com a quantidade e os float32 a 16 kHz. Saida: uma linha de texto por pedaco. */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include "c-api.h"
int main(int argc, char **argv) {
  if (argc != 4) return 2;
  SherpaOnnxOfflineRecognizerConfig c; memset(&c, 0, sizeof c);
  c.feat_config.sample_rate = 16000; c.feat_config.feature_dim = 80; c.decoding_method = "greedy_search";
  c.model_config.whisper.encoder = argv[1]; c.model_config.whisper.decoder = argv[2]; c.model_config.tokens = argv[3];
  c.model_config.whisper.language = "pt"; c.model_config.whisper.task = "transcribe"; c.model_config.whisper.tail_paddings = -1;
  long n = sysconf(_SC_NPROCESSORS_ONLN) / 2; c.model_config.num_threads = n < 1 ? 1 : n > 4 ? 4 : (int32_t)n; c.model_config.provider = "cpu";
  const SherpaOnnxOfflineRecognizer *r = SherpaOnnxCreateOfflineRecognizer(&c); if (!r) return 3;
  int32_t q;
  while (fread(&q, 4, 1, stdin) == 1) {
    if (q <= 0 || q > 16000 * 31) return 4;
    float *x = malloc((size_t)q * 4); if (!x || fread(x, 4, (size_t)q, stdin) != (size_t)q) return 4;
    const SherpaOnnxOfflineStream *s = SherpaOnnxCreateOfflineStream(r); SherpaOnnxAcceptWaveformOffline(s, 16000, x, q); SherpaOnnxDecodeOfflineStream(r, s);
    const SherpaOnnxOfflineRecognizerResult *t = SherpaOnnxGetOfflineStreamResult(s);
    for (const char *p = t && t->text ? t->text : ""; *p; p++) putchar(*p == '\n' || *p == '\r' ? ' ' : *p);
    putchar('\n'); fflush(stdout); SherpaOnnxDestroyOfflineRecognizerResult(t); SherpaOnnxDestroyOfflineStream(s); free(x);
  }
  SherpaOnnxDestroyOfflineRecognizer(r); return 0;
}
