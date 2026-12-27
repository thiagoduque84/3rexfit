'use strict';
/* So um aparelho atende por vez. Quem atende assina o estado com o proprio nome a cada minuto; o outro espera enquanto essa assinatura estiver fresca.
   As horas sao as do banco, para um relogio errado nao colocar os dois para atender juntos. */
const VIVO = 150e3, PC = 'computador';
function criarVez({ db, eu = PC, sair, espera = ms => new Promise(f => setTimeout(f, ms)), ao = () => {}, log = console.log }) {
  const est = db.doc('atendimento/estado');
  /* a versao antiga do computador nao assinava: sem nome, e o computador */
  const ocupada = s => {
    const d = s.exists ? s.data() : null; if (!d || (d.de || PC) === eu || s.readTime.toMillis() - s.updateTime.toMillis() >= VIVO) return false;
    /* O celular pode assumir quando o computador esta ligado, mas desconectado do WhatsApp: o computador ve a assinatura nova e fica de reserva. So vale para o computador que ja assina. */
    return !(d.de === PC && d.st === 'desconectado');
  };
  return {
    eu,
    async aguarda() { for (let n = 0; ocupada(await est.get()); n++) { if (!n) log('outro aparelho esta atendendo: esperando'); ao(); await espera(30e3); } },
    /* Ficou sem internet e outro assumiu: sai, e na volta espera a vez. */
    async confere() { if (!ocupada(await est.get())) return true; log('outro aparelho assumiu'); sair(); return false; }
  };
}
module.exports = { criarVez };
