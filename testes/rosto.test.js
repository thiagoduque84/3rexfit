/* Check-in pelo rosto: roda o laço da câmera com códigos de mentira. node testes/rosto.test.js */
import fs from 'fs';import assert from 'assert';import path from 'path';const __dirname=import.meta.dirname;
const ARQ=['index.html','tv/index.html','aluno/index.html','pro/index.html'].map(f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8'));
const bloco=h=>h.slice(h.indexOf('const FLIM='),h.indexOf('/* ficha do aluno */',h.indexOf('const FLIM=')));
const B=ARQ.map(bloco);assert(B[0].length>5000);B.forEach(b=>assert.strictEqual(b,B[0],'as quatro telas precisam ter o mesmo código do rosto'));
const eixo=(...p)=>{const v=Array(128).fill(0);p.forEach(([i,x])=>v[i]=x);return v};
/* A e B ficam a 0,64 um do outro; "longe" afasta do cadastro numa direção neutra */
const A=eixo([0,.45]),Bb=eixo([1,.45]),longe=(v,x)=>{const w=[...v];w[5]=x;return w},cad=v=>({aut:true,d:Object.fromEntries([0,1,2,3,4].map(i=>{const w=[...v];w[10+i]=.02;return ['c'+i,w]}))});
function monta(){const g={avisos:[],entrou:[],grava:[]};const vid={isConnected:true};
  const f=new Function('g','window','location','localStorage','document','setTimeout','S','db','ckApp','pn','cStat','parc','today','agoraTs','errSnap','$','view','fila','HOST','TVQ','tvNext','console',
   B[0]+`;fMaior=async()=>{const x=fila.shift();if(x===undefined){FT_.on=false;return null}g.x=x;return x===null?null:{larg:.3,n:2,box:{}}};fCodigo=async()=>({d:g.x,giro:.5,olho:.3});const _st=fSt;let FT_;
   return {fAcha,fQuem,fAprende,ros:r=>{FROS=r},roda:async()=>{const T=FT_={on:true,cid:null,n:0,k:0,nao:0,cool:{},ate:0};await fLoop({},g.vid,T);return T}}`
   .replace('const _st=fSt;',''));
  g.vid=vid;const el={dataset:{},querySelector:()=>({set textContent(t){g.avisos.push(t)},get textContent(){return ''}})};
  const S={cli:{a:{nome:'Ana',foto:'x',st:'ativo'},b:{nome:'Bia',foto:'x',st:'ativo'}},chk:{}},fila=[];
  const db={doc:p=>({update:async d=>{g.grava.push([p,d])}})};
  const api=f(g,{addEventListener(){}, },{},{getItem:()=>null},{},fn=>setImmediate(fn),S,db,async cid=>{g.entrou.push(cid);return {ok:true,msg:'ok'}},n=>n,c=>c.st,()=>'',()=>'2026-12-30',()=>0,()=>{},()=>el,'checkin',fila,{mode:'tv'},[],()=>{},console);
  return {g,S,fila,api}}
const rep=(x,n)=>Array.from({length:n},()=>x);
(async()=>{let n=0;const caso=async(nome,q,ok)=>{const m=monta();m.api.ros({a:cad(A),b:cad(Bb)});q(m);await m.api.roda();ok(m);n++;console.log('ok',nome)};
  await caso('igual ao cadastro: entra em 3 quadros',m=>m.fila.push(...rep(longe(A,.2),3)),m=>assert.deepStrictEqual(m.g.entrou,['a']));
  await caso('luz diferente: antes não lia, agora entra em 8 quadros',m=>m.fila.push(...rep(longe(A,.46),8)),m=>{assert.deepStrictEqual(m.g.entrou,['a']);assert(m.g.avisos.some(t=>t.startsWith('É você, Ana?')));assert.strictEqual(m.g.grava.length,0,'não aprende com parecido fraco')});
  await caso('luz diferente: 7 quadros ainda não bastam',m=>m.fila.push(...rep(longe(A,.46),7)),m=>assert.deepStrictEqual(m.g.entrou,[]));
  await caso('quem não tem cadastro não entra',m=>m.fila.push(...rep(longe(A,.52),12)),m=>{assert.deepStrictEqual(m.g.entrou,[]);assert(m.g.avisos.some(t=>t.startsWith('Não reconheci')))});
  await caso('no meio de duas pessoas não entra',m=>m.fila.push(...rep(eixo([0,.24],[1,.21]),12)),m=>assert.deepStrictEqual(m.g.entrou,[]));
  await caso('alternando entre duas pessoas não entra',m=>m.fila.push(...rep(0,20).map((_,i)=>longe(i%2?A:Bb,.46))),m=>assert.deepStrictEqual(m.g.entrou,[]));
  await caso('parecido fraco com plano inativo não entra',m=>{m.S.cli.a.st='inat';m.fila.push(...rep(longe(A,.46),12))},m=>assert.deepStrictEqual(m.g.entrou,[]));
  await caso('trocou de pessoa: começa a contar de novo',m=>m.fila.push(...rep(longe(A,.46),6),null,...rep(longe(A,.46),6)),m=>assert.deepStrictEqual(m.g.entrou,[]));
  await caso('aprende a imagem da academia e depois lê com luz bem diferente',m=>m.fila.push(...rep(longe(A,.38),3)),m=>{assert.strictEqual(m.g.grava.length,1);const [p,d]=m.g.grava[0];assert.strictEqual(p,'rostos/a');assert.strictEqual(d.gn,1);
    const hoje=longe(A,.6);assert(!m.api.fAcha(hoje,{a:cad(A),b:cad(Bb)}).fraco);assert(m.api.fAcha(hoje,{a:{...cad(A),g:d.g},b:cad(Bb)}).forte)});
  await caso('não aprende de novo o que já sabe',m=>{m.api.ros({a:{...cad(A),g:{g0:longe(A,.36)},gn:1},b:cad(Bb)});m.fila.push(...rep(longe(A,.38),3))},m=>{assert.strictEqual(m.g.entrou.length,1);assert.strictEqual(m.g.grava.length,0)});
  await caso('não aprende o que ficou longe do cadastro',m=>{m.api.ros({a:{...cad(A),g:{g0:longe(A,.36)},gn:1},b:cad(Bb)});m.fila.push(...rep(longe(A,.7),3))},m=>{assert.strictEqual(m.g.entrou.length,1);assert.strictEqual(m.g.grava.length,0)});
  await caso('rosto apagado não entra',m=>{m.api.ros({a:{aut:false},b:cad(Bb)});m.fila.push(...rep(A,12))},m=>assert.deepStrictEqual(m.g.entrou,[]));
  console.log(n+' casos ok')})().catch(e=>{console.error(e);process.exit(1)});
