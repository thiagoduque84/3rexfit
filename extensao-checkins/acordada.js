'use strict';
/* As páginas ficam em abas que ninguém está olhando, e nelas o Chrome para de desenhar (requestAnimationFrame não roda).
   Página que espera o desenho para montar a lista ficaria vazia. Aqui o desenho segue com o relógio comum enquanto a aba está escondida. */
(() => {
  const pede = window.requestAnimationFrame.bind(window), para = window.cancelAnimationFrame.bind(window), P = 1e9;
  window.requestAnimationFrame = f => document.hidden ? P + setTimeout(() => f(performance.now()), 16) : pede(f);
  window.cancelAnimationFrame = i => i >= P ? clearTimeout(i - P) : para(i);
})();
