'use strict';
/* Montador de treinos e troca de treino pela conversa. Grava no sistema igual ao questionario do app, com a mesma espera e a mesma liberacao do professor.
   O bloco entre as marcas e copia exata do que esta em index.html, aluno/index.html e pro/index.html: mude nos quatro. O teste compara. */
const { agoraBR } = require('./nucleo'), { soma } = require('./pagamento');
/* igual ao das paginas */
const exKey=n=>String(n||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,150)||'x';
/*<montador>*/
/* nível: a iniciante, b intermediário, c avançado · evita: j joelho, l coluna, o ombro */
const TG={
quad:[['Leg Press 45º - Máquina Articulada','abc',''],['Extensora - Cadeira Articulada','abc','j'],['Leg Press Horizontal - Máquina Articulada','ab',''],['Agachamento Guiado - Smith','bc','jl'],['Agachamento Goblet','ab','jl'],['Agachamento Guiado - Hack','bc','j'],['Agachamento - Barra - Livre','c','jl'],['Avanço - Duplo Halter','bc','j'],['Afundo - Halter','bc','j'],['Leg Press Horizontal - Unilateral - Máquina Articulada','bc',''],['Agachamento Bulgaro - Duplo Halter - Banco Pé Anterior','bc','j'],['Passada - Duplo Halter','bc','j'],['Leg Press 45º - Máquina Articulada - Unilateral','c',''],['Extensora - Cadeira Articulada - Unilateral','bc','j']],
post:[['Flexora - Mesa/Cama Articulada','abc',''],['Cadeira Flexora - Máquina Articulada','abc',''],['Stiff - Duplo Halter','bc','l'],['Stiff - Barra','c','l'],['Flexora Em Pé - Unilateral - Máquina Articulada','bc',''],['Levantamento Terra - Barra - Estilo Sumô','c','jl'],['Flexora - Mesa/Cama - Unilateral','bc','']],
glut:[['Abdutor - Cadeira Articulada','abc',''],['Elevação Pélvica - Máquina Articulada','abc',''],['Máquina Glúteo','abc',''],['Elevação Pélvica - Barra - Banco','bc','l'],['Extensão de Quadril - Crossover - Polia baixa','bc',''],['Adutor - Cadeira Articulada','abc',''],['Cadeira Abdutora - Tronco A Frente','bc',''],['Agachamento Sumo - Halter','bc','jl'],['Búlgaro Inclinado para Frente','c','jl']],
pant:[['Flexão Plantar - Máquina','abc',''],['Flexão Plantar - Leg Press 45','abc',''],['Panturrilha no Smith com Step','bc','']],
peito:[['Crucifixo - Peck Deck','abc',''],['Supino Reto - Halter - Banco','abc','o'],['Supino Reto - Barra','bc','o'],['Supino - Halter - Banco Inclinado','bc','o'],['Supino - Barra - Banco Inclinado','c','o'],['Flexão De Braço - Apoio De Joelho - Solo','a','o'],['Crucifixo - Halter - Banco Inclinado','bc','o'],['Crucifixo - Halter - Banco Reto','bc','o']],
costas:[['Puxada - Triângulo - Neutra','abc',''],['Remada Baixa - Triangulo','abc',''],['Puxada Aberta - Pronada','abc','o'],['Remada Baixa - Máquina Articulada - Pegada Neutra','abc',''],['Remada Serrote - Halter','bc',''],['Pulldown - Corda - Polia Alta','bc',''],['Remada Cavalinho - Máquina - Neutra','bc','l'],['Remada Curvada - Barra - Pronada','c','l'],['Puxada Fechada - Supinada','bc',''],['Remada Unilateral na Polia Baixa','bc',''],['Pulldown - Polia Alta','bc','']],
ombro:[['Desenvolvimento - Máquina articulada','abc','o'],['Elevação lateral - Halter','abc','o'],['Crucifixo Inverso - Peck Deck','abc',''],['Desenvolvimento - Halter - Sentado no banco','bc','o'],['Elevação Frontal - Halter','bc','o'],['Pull Face - Corda - Polia Média','bc',''],['Desenvolvimento militar - Barra','c','ol'],['Desenvolvimento - Halter - Arnold','c','o'],['Elevação Lateral - Máquina Articulada','abc','o'],['Crucifixo Inverso - Duplo Halter - Sentado No Banco - Inclinado À Frente','bc','l']],
bi:[['Rosca Direta - CrossOver - Barra - Polia baixa - Em pé','abc',''],['Rosca Martelo - Halter - Em pé','abc',''],['Rosca Direta - Duplo Halter - Em pé','abc',''],['Rosca Alternada - Duplo Halter - Banco Inclinado','bc',''],['Rosca Direta - Barra Reta - Em pé','bc',''],['Rosca Concentrada - Halter - Base no Banco','bc',''],['Rosca Martelo - Duplo Halter - Banco Inclinado','bc',''],['Rosca Direta Unilateral na Polia','bc',''],['Rosca 21 - Barra W - Em Pé','c','']],
tri:[['Tríceps Pulley - Crossover - Barra - Polia Alta','abc',''],['Tríceps Pulley - Crossover - Corda - Polia Alta','abc',''],['Tríceps Francês - Halter - Em pé','bc','o'],['Tríceps Testa - Barra - Banco Reto','c','o'],['Tríceps Francês - Crossover - Corda - Polia Baixa','bc','o'],['Tríceps Coice - Unilateral - Polia Baixa','bc',''],['Tríceps Pulley Unilateral - Crossover - Corda - Polia Alta','bc','']],
abd:[['Abdominal Supra - Solo','ab','l'],['Prancha Baixa - Isométrica','abc',''],['Abdominal Remador - Solo','bc','l'],['Abdominal Infra - Solo','bc','l'],['Abdominal Supra - Peso','bc','l'],['Abdominal Oblíquo - Bicicleta','bc','l'],['Abdominal Infra - Banco Inclinado','c','l'],['Prancha Alta - Isométrica','ab','']]};
/* ordem de escolha do treinador: P = principais (pesados, no começo), S = complementares, I = isoladores (entram em bi-set) */
const TK=(()=>{const f=(g,x)=>x.split('|').map(s=>{const l=TG[g].filter(([n])=>n===s);return l[0]?.[0]||(()=>{throw Error('exercício '+s)})()});return{
P:{quad:f('quad','Agachamento - Barra - Livre|Agachamento Guiado - Hack|Agachamento Guiado - Smith|Leg Press 45º - Máquina Articulada|Leg Press Horizontal - Máquina Articulada'),post:f('post','Stiff - Barra|Levantamento Terra - Barra - Estilo Sumô|Stiff - Duplo Halter|Flexora - Mesa/Cama Articulada|Cadeira Flexora - Máquina Articulada'),glut:f('glut','Elevação Pélvica - Barra - Banco|Elevação Pélvica - Máquina Articulada|Máquina Glúteo'),peito:f('peito','Supino Reto - Barra|Supino - Barra - Banco Inclinado|Supino - Halter - Banco Inclinado|Supino Reto - Halter - Banco|Crucifixo - Peck Deck'),costas:f('costas','Remada Curvada - Barra - Pronada|Puxada Aberta - Pronada|Remada Cavalinho - Máquina - Neutra|Puxada - Triângulo - Neutra|Remada Baixa - Triangulo'),ombro:f('ombro','Desenvolvimento militar - Barra|Desenvolvimento - Halter - Sentado no banco|Desenvolvimento - Halter - Arnold|Desenvolvimento - Máquina articulada|Crucifixo Inverso - Peck Deck')},
S:{quad:f('quad','Agachamento Bulgaro - Duplo Halter - Banco Pé Anterior|Leg Press 45º - Máquina Articulada|Agachamento Guiado - Hack|Passada - Duplo Halter|Agachamento Goblet|Leg Press 45º - Máquina Articulada - Unilateral|Avanço - Duplo Halter|Afundo - Halter|Leg Press Horizontal - Unilateral - Máquina Articulada|Leg Press Horizontal - Máquina Articulada'),post:f('post','Stiff - Duplo Halter|Flexora - Mesa/Cama Articulada|Cadeira Flexora - Máquina Articulada|Flexora Em Pé - Unilateral - Máquina Articulada'),glut:f('glut','Elevação Pélvica - Máquina Articulada|Búlgaro Inclinado para Frente|Agachamento Sumo - Halter|Máquina Glúteo|Extensão de Quadril - Crossover - Polia baixa'),peito:f('peito','Supino - Halter - Banco Inclinado|Supino Reto - Halter - Banco|Crucifixo - Halter - Banco Inclinado|Crucifixo - Peck Deck|Flexão De Braço - Apoio De Joelho - Solo'),costas:f('costas','Puxada Aberta - Pronada|Remada Baixa - Triangulo|Remada Serrote - Halter|Puxada Fechada - Supinada|Remada Cavalinho - Máquina - Neutra|Remada Unilateral na Polia Baixa|Puxada - Triângulo - Neutra|Remada Baixa - Máquina Articulada - Pegada Neutra'),ombro:f('ombro','Desenvolvimento - Halter - Arnold|Desenvolvimento - Halter - Sentado no banco|Desenvolvimento - Máquina articulada|Elevação lateral - Halter|Crucifixo Inverso - Peck Deck')},
I:{quad:f('quad','Extensora - Cadeira Articulada|Extensora - Cadeira Articulada - Unilateral|Leg Press Horizontal - Unilateral - Máquina Articulada|Leg Press Horizontal - Máquina Articulada'),post:f('post','Flexora - Mesa/Cama Articulada|Cadeira Flexora - Máquina Articulada|Flexora Em Pé - Unilateral - Máquina Articulada|Flexora - Mesa/Cama - Unilateral'),glut:f('glut','Abdutor - Cadeira Articulada|Extensão de Quadril - Crossover - Polia baixa|Cadeira Abdutora - Tronco A Frente|Máquina Glúteo|Adutor - Cadeira Articulada'),pant:f('pant','Flexão Plantar - Máquina|Panturrilha no Smith com Step|Flexão Plantar - Leg Press 45'),peito:f('peito','Crucifixo - Peck Deck|Crucifixo - Halter - Banco Inclinado|Crucifixo - Halter - Banco Reto'),costas:f('costas','Pulldown - Corda - Polia Alta|Remada Unilateral na Polia Baixa|Pulldown - Polia Alta|Remada Baixa - Máquina Articulada - Pegada Neutra'),ombro:f('ombro','Elevação lateral - Halter|Crucifixo Inverso - Peck Deck|Elevação Lateral - Máquina Articulada|Pull Face - Corda - Polia Média|Crucifixo Inverso - Duplo Halter - Sentado No Banco - Inclinado À Frente|Elevação Frontal - Halter'),bi:f('bi','Rosca Direta - Barra Reta - Em pé|Rosca Direta - CrossOver - Barra - Polia baixa - Em pé|Rosca Alternada - Duplo Halter - Banco Inclinado|Rosca Martelo - Halter - Em pé|Rosca Concentrada - Halter - Base no Banco|Rosca 21 - Barra W - Em Pé|Rosca Martelo - Duplo Halter - Banco Inclinado|Rosca Direta Unilateral na Polia|Rosca Direta - Duplo Halter - Em pé'),tri:f('tri','Tríceps Pulley - Crossover - Corda - Polia Alta|Tríceps Testa - Barra - Banco Reto|Tríceps Francês - Crossover - Corda - Polia Baixa|Tríceps Pulley - Crossover - Barra - Polia Alta|Tríceps Francês - Halter - Em pé|Tríceps Coice - Unilateral - Polia Baixa|Tríceps Pulley Unilateral - Crossover - Corda - Polia Alta'),abd:f('abd','Abdominal Infra - Banco Inclinado|Abdominal Supra - Peso|Prancha Baixa - Isométrica|Abdominal Infra - Solo|Abdominal Oblíquo - Bicicleta|Abdominal Remador - Solo|Abdominal Supra - Solo|Prancha Alta - Isométrica')}}})();
/* modelos de sessão: P/S/I + grupo; B = bi-set de dois isoladores */
const TM={
full1:'P quad|P peito|S costas|S post|S ombro|B bi tri|I glut|I pant|I abd',full2:'P costas|S quad|S peito|P glut|I post|B ombro ombro|B bi tri|I pant|I abd',
push:'P peito|S peito|P ombro|B peito tri|B ombro tri|I abd',push2:'P ombro|S peito|S peito|B ombro peito|B tri abd|I tri',
pull:'P costas|S costas|B costas bi|B ombro bi|I abd|S costas',pull2:'S costas|P costas|B ombro bi|B costas bi|I ombro|I abd',
legs:'P quad|S quad|P post|B quad post|B glut pant|I abd',glu:'P glut|P post|S quad|B post glut|B glut pant|I abd',
up1:'P peito|P costas|P ombro|S costas|B bi tri|B ombro abd',up2:'S peito|S costas|B peito costas|B ombro ombro|B bi tri|I abd',
arm:'S ombro|B bi tri|B ombro ombro|B bi tri|B peito costas|I abd'};
/* séries × repetições × descanso por objetivo e nível */
const TX={
massa:{a:{P:[3,'12',60],S:[3,'12',60],I:[3,'12',45]},b:{P:[4,'10/10/8/8',90],S:[3,'10',75],I:[3,'12',60]},c:{P:[4,'10/8/8/6',120],S:[4,'10',75],I:[3,'12',60]}},
forca:{a:{P:[3,'10',75],S:[3,'12',60],I:[3,'12',45]},b:{P:[4,'6',120],S:[3,'8',90],I:[3,'10',60]},c:{P:[5,'5',120],S:[4,'6',90],I:[3,'10',60]}},
emag:{a:{P:[3,'15',45],S:[3,'15',45],I:[3,'15',45]},b:{P:[3,'12',60],S:[3,'12',60],I:[3,'15',45]},c:{P:[4,'12/10/10/8',75],S:[4,'12',60],I:[3,'15',45]}},
saude:{a:{P:[3,'12',60],S:[3,'12',60],I:[3,'12',45]},b:{P:[3,'10',75],S:[3,'12',60],I:[3,'12',60]},c:{P:[4,'8',90],S:[3,'10',75],I:[3,'12',60]}}};
/* avançado sem restrição: a cada troca muda a fase (volume, força, intensidade), para o corpo continuar respondendo */
const TF=[['Volume','mais repetições para construir base'],['Força','menos repetições e mais peso nos primeiros exercícios'],['Intensidade','pirâmide, tri-sets e técnicas na última série']].map(([n,t])=>({n,t}));
const TFX={massa:[{P:[4,'12/10/10/8',90],S:[4,'12',60]},{P:[5,'6',120],S:[4,'8',90]},{P:[4,'12/10/8/6',120],S:[4,'10',75]}],forca:[{P:[4,'6',120],S:[4,'8',90]},{P:[5,'5',120],S:[4,'6',90]},{P:[5,'5/4/3/3/3',150],S:[3,'6',90]}],emag:[{P:[4,'15/12/12/10',60],S:[4,'15',45]},{P:[4,'10/8/8/8',90],S:[4,'10',60]},{P:[4,'12/10/10/8',75],S:[4,'12',60]}]};
/* técnicas de intensidade: só em máquina, cabo ou halter leve, na última série */
const TEC={'Drop-set':'Na última série, quando não sair mais nenhuma repetição boa, tire cerca de 20% do peso e continue sem descansar. Faça isso 2 vezes.','Rest-pause':'Na última série, descanse só 15 segundos e faça mais 3 a 5 repetições. Repita 2 vezes.','Descida lenta':'Desça o peso contando 3 segundos em todas as repetições.','Pico de contração':'Segure 2 segundos na parte mais difícil de cada repetição.'};
const TPROG={
a:['Aprenda os movimentos. Use um peso leve: termine cada série sentindo que ainda faria umas 4 repetições.','Suba um pouco o peso. Termine sentindo que ainda faria umas 3.','Se completou todas as repetições com folga, aumente o peso.','Mantenha o peso e capriche na execução. Está quase na hora de um treino novo!'],
b:['Encontre o peso certo: termine cada série sentindo que ainda faria umas 3 repetições.','Aumente um pouco o peso ou faça 1 repetição a mais. Deixe 2 de reserva.','Semana forte: suba o peso nos primeiros exercícios. Deixe 1 ou 2 de reserva.','Mantenha o peso da semana 3 e tente passar das repetições, sem perder a postura.'],
c:['Ajuste as cargas: termine cada série com 3 repetições de reserva.','Suba de 2% a 5% nos exercícios principais. Deixe 2 de reserva.','Semana mais pesada: 1 repetição de reserva nos principais e força total nos bi-sets.','Semana de recuperação: mesmo peso, com uma série a menos em cada exercício e sem as técnicas da última série.']};
const TQ=[
['freq','Conseguiu seguir o treino neste mês?',[['bem','Quase todos os dias'],['meio','Mais ou menos'],['pouco','Vim pouco']]],
['sent','Como estava o treino?',[['leve','Fácil demais'],['certo','No ponto'],['pesado','Pesado demais']]],
['exp','Você já treinou musculação antes?',[['nunca','Nunca treinei'],['antes','Já treinei, mas parei faz tempo'],['atual','Já treino atualmente']]],
['niv','Qual é o seu nível?',[['a','Iniciante'],['b','Intermediário'],['c','Avançado']]],
['obj','Qual é o seu objetivo?',[['emag','Emagrecer'],['massa','Ganhar massa'],['forca','Ganhar força'],['saude','Saúde e disposição']]],
['dias','Quantos dias por semana você vem treinar?',[['1','1'],['2','2'],['3','3'],['4','4'],['5','5'],['6','6']]],
['foco','O que você quer priorizar?',[['tudo','Corpo todo'],['inf','Pernas e glúteos'],['sup','Peito, costas e braços']]],
['dor','Sente dor ou tem lesão em algum lugar?',[['nao','Não tenho'],['j','Joelho'],['l','Coluna'],['o','Ombro'],['x','Outro lugar']],1],
['sau','Você tem alguma destas condições?',[['nao','Nenhuma'],['cor','Problema no coração ou dor no peito'],['pres','Pressão alta'],['tont','Tontura ou desmaio'],['grav','Gravidez ou pós-parto'],['cir','Cirurgia recente'],['x','Outra condição ou remédio contínuo']],1]];
const TROCQ=['freq','sent'];
const tNivel=r=>r.exp==='nunca'?'a':r.exp==='antes'&&r.niv==='c'?'b':r.niv||'a';
/* evolução na troca: quem treinou e deu conta avança um mês; depois de 3 meses o iniciante sobe, depois de 6 o intermediário sobe */
function tEvolui(r,pf){const nv=tNivel(r);if(!pf||pf.niv!==nv)return{nv,k:1};let k=+pf.ciclo||1;
  if(r.freq==='bem'&&r.sent!=='pesado')k+=r.sent==='leve'?2:1;else if(r.freq==='meio'&&r.sent==='leve')k+=1;else if(r.sent==='pesado')k=Math.max(1,k-1);
  if(nv==='a'&&k>3)return{nv:'b',k:1,subiu:1};if(nv==='b'&&k>6)return{nv:'c',k:1,subiu:1};return{nv,k}}
/* quem precisa do professor antes de o treino aparecer */
function tConferir(r,idd){const m=[];if((r.dor||[]).some(x=>x!=='nao'))m.push('dor ou lesão');if((r.sau||[]).some(x=>x!=='nao'))m.push('condição de saúde');if(idd===null||idd===undefined)m.push('idade não cadastrada');else if(idd<16)m.push('menor de 16 anos');else if(idd>=60)m.push('60 anos ou mais');return m}
const tTempo=ex=>Math.round((300+ex.reduce((s,e)=>s+(+e.s)*(40+(+e.i))+60,0))/60);
/* o que o nível, o objetivo e a saúde pedem: vale para o treino do zero e para o que parte do atual */
function tAlvo(r,ev,idd){const{nv,k,subiu}=ev||{nv:tNivel(r),k:1},d=Math.max(1,Math.min(6,+r.dias||3)),dor=(r.dor||[]).filter(x=>'jlo'.includes(x)&&x.length===1),f=r.foco||'tudo',ob=TX[r.obj]?r.obj:'saude';
  const saude=(r.sau||[]).some(x=>x!=='nao')||(idd!==undefined&&idd!==null&&(idd<16||idd>=60)),leve=saude||(r.dor||[]).some(x=>x!=='nao'),fs=nv==='c'&&!leve&&TFX[ob]?(k-1)%3:-1,X=fs<0?TX[ob][nv]:{...TX[ob][nv],...TFX[ob][fs]};
  /* quantos bi-sets e quantas técnicas por sessão */
  const nB=saude?0:nv==='a'?(k>=3&&!leve?1:0):nv==='b'?(ob==='forca'?1:k>=5&&!leve?3:ob==='emag'||k>=3?2:1):ob==='forca'?1:3,nT=leve||nv==='a'||ob==='forca'?0:nv==='b'?(k>=5?2:k>=2?1:0):2;
  const tec=(nv==='c'?[['Drop-set','Descida lenta'],['Rest-pause','Pico de contração'],['Drop-set','Rest-pause']]:[['Drop-set'],['Descida lenta'],['Drop-set']])[(k-1)%3];
  return{nv,k,subiu,d,dor,f,ob,saude,leve,fs,X,nB,nT,tec,mx:nv==='c'?56:53,mn:nv==='c'?50:48}}
/* técnicas na última série, do fim para o começo */
function tTec(ex,nT,tec){let q=0;for(let i=ex.length-1;i>=0&&q<nT;i--){const e=ex[i],pr=ex[i-1],nx=ex[i+1];if(e.bs&&(!(pr&&pr.bs===e.bs)||nx&&nx.bs===e.bs))continue;if(e.o||!tGrupo(e.n)||/Abdominal|militar|Unilateral|Prancha|Plantar|Panturrilha|Barra Reta - Em|Smith|Livre|Testa - Barra|Supino|Stiff|Agachamento|Passada|Avanço|Afundo|Búlgaro|Remada C|Terra/.test(e.n))continue;e.tc=tec[q%tec.length];e.o=TEC[e.tc];q++}}
/* ---- treino novo a partir do atual: analisa o que o aluno faz, troca os exercícios por outros dos mesmos músculos e avança um passo ---- */
/* músculo pelo nome: também reconhece os nomes que vieram do Next Fit */
const TGR=[['tri',/triceps/],['bi',/rosca(?!-punho|-de-punho)|biceps/],['abd',/abdominal|prancha/],['pant',/plantar|panturrilha|gemeos/],['ombro',/remada-alta|encolhimento|desenvolvimento|elevacao-(lateral|frontal)|crucifixo-inverso|pull-face|rotacao-|manguito|ombro/],['peito',/supino|crucifixo|flexao-de-braco|svend|voador|peck-deck/],['costas',/puxada|remada|pulldown|pullover|barra-fixa|hiperextensao/],['post',/flexora|stiff|terra|bom-dia/],['glut',/gluteo|pelvica|abdu|adutor|quadril|sumo/],['quad',/leg-|hack|sissy|extensora|agachamento|afundo|avanco|passada|bulgaro/]];
const tGC={},tGrupo=n=>n in tGC?tGC[n]:tGC[n]=(()=>{const k=exKey(n);return Object.keys(TG).find(g=>TG[g].some(x=>exKey(x[0])===k))||(TGR.find(([,x])=>x.test(k))||[])[0]})();
/* exercício fora da nossa lista: o que cada dor pede para evitar */
const TDX={j:/agachamento|afundo|avanco|passada|bulgaro|extensora|sissy|hack|salto|step/,l:/agachamento(?!.*(?:guiado|smith))|terra|stiff|bom-dia|remada-(?:curvada|cavalinho)|hiperextensao|abdominal/,o:/supino|desenvolvimento|elevacao-(?:lateral|frontal)|crucifixo(?!-inverso)|paralela|mergulho|remada-alta|frances|testa|flexao-de-braco|pronada/};
const TCOMP=/supino|agachamento|leg-press|leg-\d|leg-horizontal|hack|desenvolvimento|puxada|remada(?!-alta)|terra|stiff|pelvica|barra-fixa|afundo|avanco|passada|bulgaro/;
const TBAIXO=['quad','post','glut','pant'],TPAR=[['bi','tri'],['quad','post'],['peito','costas'],['ombro','tri'],['ombro','bi'],['peito','tri'],['costas','bi'],['glut','pant'],['post','glut']];
/* mesmo exercício escrito de outro jeito ("Voador" e "Crucifixo - Peck Deck"), para não repetir nem trocar seis por meia dúzia */
const tPC={},tPal=n=>tPC[n]=tPC[n]||exKey(n).replace('voador','crucifixo-peck-deck').replace(/^extensora$/,'cadeira-extensora').replace('leg-horizontal','leg-press-horizontal').split('-').filter(x=>!/^(de|do|da|no|na|em|com|a|o|e|maquina|articulada|cama|pe|reta|cadeira)$/.test(x)).map(x=>x.replace(/o$/,'a'));
const tIgual=(a,b)=>{a=tPal(a);b=tPal(b);if(!a.length||!b.length)return false;if(a.length>b.length)[a,b]=[b,a];return(a.length>1||b.length<2)&&a.every(x=>b.includes(x))};
const tMed=ex=>tTempo(ex.map(e=>({s:parseInt(e.s)||1,i:parseInt(e.i)||0})));
/* do nível intermediário, mas simples: o iniciante que já treina pode receber na troca, para a série mudar de verdade */
const TSIM=['Extensora - Cadeira Articulada - Unilateral','Leg Press Horizontal - Unilateral - Máquina Articulada','Flexora Em Pé - Unilateral - Máquina Articulada','Flexora - Mesa/Cama - Unilateral','Extensão de Quadril - Crossover - Polia baixa','Cadeira Abdutora - Tronco A Frente','Panturrilha no Smith com Step','Supino - Halter - Banco Inclinado','Crucifixo - Halter - Banco Reto','Remada Unilateral na Polia Baixa','Remada Serrote - Halter','Pulldown - Corda - Polia Alta','Puxada Fechada - Supinada','Desenvolvimento - Halter - Sentado no banco','Elevação Frontal - Halter','Pull Face - Corda - Polia Média','Rosca Alternada - Duplo Halter - Banco Inclinado','Rosca Concentrada - Halter - Base no Banco','Tríceps Coice - Unilateral - Polia Baixa','Tríceps Pulley Unilateral - Crossover - Corda - Polia Alta','Abdominal Remador - Solo','Abdominal Infra - Solo','Abdominal Oblíquo - Bicicleta'];
/* dá para partir do atual? Não, se quase nada é reconhecido, se os dias por semana mudaram demais para a mesma divisão (iniciante repete 2 ou 3 séries na semana) ou se falta a parte do corpo que o aluno quer */
function tServe(at,d,foco,nv){const S=(at?.sessoes||[]).filter(s=>(s.ex||[]).length),n=S.length;if(!n||n>6||n-d>=2||(n===1&&d>=3)||(nv!=='a'&&(d-n>=3||(n===2&&d>=5))))return false;
  const t=S.flatMap(s=>s.ex),G=t.map(e=>tGrupo(e.n)).filter(Boolean),c=G.length,b=G.filter(g=>TBAIXO.includes(g)).length/c;return c>=4&&c>=t.length*.6&&(foco==='inf'?b>=.3:foco==='sup'?b<=.65:b>=.12&&b<=.8)}
function evoluiTreino(r,at,A){const{nv,k,dor,saude,leve,fs,X,nB,nT,tec,mx,mn,f}=A,pes=r.sent==='pesado',calmo=pes||r.freq==='pouco';
  const M={};Object.values(TG).forEach(l=>l.forEach(([n,l2,e2])=>M[exKey(n)]=[l2,e2]));
  const S0=at.sessoes.filter(s=>(s.ex||[]).length),usa=[],todos=S0.flatMap(s=>s.ex.map(e=>String(e.n))),evo={fica:0,troca:0,entra:0,sai:0};
  const ruim=n=>dor.some(x=>M[exKey(n)]?M[exKey(n)][1].includes(x):TDX[x].test(exKey(n)));
  /* séries por músculo na semana: mostra o que está faltando */
  const vol={};S0.forEach(s=>s.ex.forEach(e=>{const g=tGrupo(e.n);if(g)vol[g]=(vol[g]||0)+(parseInt(e.s)||3)}));
  /* outro do mesmo músculo: primeiro o que não está em nenhum dia do treino atual nem do novo; se acabar, o que só não estava neste dia. Exercício composto dá lugar a composto */
  const pode=n=>(M[exKey(n)][0].includes(nv)||nv==='a'&&TSIM.includes(n))&&!ruim(n);
  const pega=(g,t,ex,orig)=>{const C=[...new Set([...(t==='P'?['P','S','I']:t==='S'?['S','I','P']:['I','S']).flatMap(x=>TK[x][g]||[]),...(TG[g]||[]).map(x=>x[0])])].filter(pode);
    for(const cp of t==='I'?[0]:[1,0])for(const ja of orig?[todos,[...orig,...usa],[...orig,...ex.map(e=>e.n)]]:[todos]){const L=C.filter(n=>(!cp||TCOMP.test(exKey(n)))&&(t!=='I'||!['P','S'].some(x=>(TK[x][g]||[]).includes(n))||TK.I[g].includes(n))&&!ja.some(x=>tIgual(x,n))),H=L.filter(n=>!ex.some(e=>tPal(e.n).slice(0,2).join()===tPal(n).slice(0,2).join())),Z=H.length?H:L;if(Z.length)return Z[(k-1)%Math.min(3,Z.length)]}return null};
  const sess=S0.map((z,si)=>{
    let ex=z.ex.map(e=>{const y={...e,n:String(e.n||''),s:String(e.s??''),r:String(e.r??''),c:String(e.c??''),i:String(e.i??''),o:Object.values(TEC).includes(e.o)?'':String(e.o??'')};delete y.tc;if(saude)delete y.bs;return y});
    const gs=new Set(ex.map(e=>tGrupo(e.n)).filter(Boolean)),lim=Math.max(mx,tMed(z.ex)),novos=new Set(),orig=z.ex.map(e=>String(e.n||''));
    const papel=()=>{const v={};return new Map(ex.map(e=>{const g=tGrupo(e.n);if(!g)return[e,''];if(!TCOMP.test(exKey(e.n)))return[e,'I'];if(v[g])return[e,'S'];v[g]=1;return[e,'P']}))};
    const por=(e,n)=>{todos.push(n);usa.push(n);e.n=n;e.c='';e.o='';novos.add(e)};
    /* bi-set que perdeu o par vira exercício normal; dentro do bi-set, só o último descansa */
    const limpa=()=>ex.forEach((e,i)=>{if(!e.bs){if(e.i==='0'&&tGrupo(e.n))e.i='45';return}const a=ex[i-1]?.bs===e.bs,b=ex[i+1]?.bs===e.bs;if(!a&&!b){delete e.bs;if(!(+e.i>0))e.i='45'}else if(!b&&!(parseInt(e.i)>0))e.i='60'});
    /* 1. dor: sai o que machuca, entra algo do mesmo músculo */
    let P=papel();
    ex=ex.filter(e=>{if(!ruim(e.n))return true;const g=tGrupo(e.n),n=g&&pega(g,P.get(e),ex,orig);if(!n){evo.sai++;return false}por(e,n);evo.troca++;return true});
    /* 2. série nova: cada exercício dá lugar a outro do mesmo músculo e com o mesmo papel. Só fica o que não tem outro, e o principal do dia para quem treina força, que precisa repetir o movimento */
    P=papel();let pr=A.ob!=='forca';for(const e of ex){const g=tGrupo(e.n);if(!g)continue;if(!pr&&P.get(e)==='P'){pr=true;continue}if(novos.has(e))continue;const n=pega(g,P.get(e),ex,orig);if(n){por(e,n);evo.troca++}else usa.push(e.n)}
    /* 3. sobra tempo: completa o músculo que está com menos séries, sem mudar a divisão do dia */
    const cx=[...gs].some(g=>TBAIXO.includes(g)),cm=[...gs].some(g=>!TBAIXO.includes(g)&&g!=='abd'),pri=g=>f==='inf'?TBAIXO.includes(g):f==='sup'?!TBAIXO.includes(g)&&g!=='abd':false;
    const nx=ex.length<4?3:calmo?0:2;for(let j=0;j<nx&&tMed(ex)<mn;j++){const L=Object.keys(TG).filter(g=>gs.has(g)||g==='abd'||(!vol[g]&&(TBAIXO.includes(g)?cx:cm))).sort((a,b)=>(vol[a]||0)-(pri(a)?4:0)-(vol[b]||0)+(pri(b)?4:0));
      let e=null;for(const g of L){const n=pega(g,'I',ex);if(!n)continue;const[s,,i]=X.I;e={n:'',s:String(g==='abd'?3:s),r:/Prancha/.test(n)?(nv==='c'?'45 seg':'30 seg'):/Rosca 21/.test(n)?'21':g==='abd'||g==='pant'?'15':X.I[1],c:'',i:String(g==='abd'?45:i),o:''};if(tMed([...ex,e])>mx){e=null;continue}por(e,n);vol[g]=(vol[g]||0)+ +e.s;break}
      if(!e)break;let p=ex.length;if(tGrupo(e.n)!=='abd')while(p>0&&['abd','pant'].includes(tGrupo(ex[p-1].n))&&!ex[p-1].bs)p--;ex.splice(p,0,e);evo.entra++}
    limpa();P=papel();
    /* 4. dose: caminha uma série por vez até o alvo do nível e do objetivo, sem tirar o que ele já faz */
    for(const e of ex){const g=tGrupo(e.n),t=P.get(e);if(!g)continue;const[as,rp,ri]=X[t],s0=parseInt(e.s)||3,alvo=g==='abd'?3:as,v={s:e.s,r:e.r,i:e.i},nova=novos.has(e),solta=/[a-z]/i.test(e.r)||!e.r;
      let s=pes?(s0>3?s0-1:s0):r.freq==='pouco'?s0:saude?Math.min(s0,alvo):s0<alvo?s0+1:s0;s=Math.min(5,Math.max(s,Math.min(s0,2)));
      const cj=(x,n)=>{const p=String(x).split('/');return p.length<2?String(x):[...p,...Array(9).fill(p[p.length-1])].slice(0,n).join('/')};
      const poe=n=>{e.s=String(n);if(nova&&/Prancha/.test(e.n))e.r=nv==='c'?'45 seg':'30 seg';else if(nova&&/Rosca 21/.test(e.n))e.r='21';else if(g==='abd'||g==='pant'){if(nova)e.r='15'}else if(nova||(!calmo&&!solta&&s0<=alvo&&!/21/.test(e.n)))e.r=cj(rp,n);else e.r=cj(v.r,n);if(!(e.bs&&e.i==='0')&&!pes)e.i=String(g==='abd'?45:ri)};
      poe(s);if(s>s0&&tMed(ex)>lim)poe(s0);if(tMed(ex)>lim&&!nova)e.i=v.i}
    /* 5. nível: no máximo um bi-set a mais por troca, com músculos que não brigam */
    const gr=()=>{const o={};ex.forEach(e=>e.bs&&(o[e.bs]=o[e.bs]||[]).push(e));return Object.values(o)};
    if(!calmo&&!saude&&gr().length<nB){const L=ex.filter(e=>!e.bs&&P.get(e)==='I'),par=TPAR.map(([a,b])=>[L.find(e=>tGrupo(e.n)===a),L.find(e=>tGrupo(e.n)===b)]).find(([a,b])=>a&&b)||(L.length>1&&tGrupo(L[0].n)!==tGrupo(L[1].n)?[L[0],L[1]]:null);
      if(par){par.sort((a,b)=>ex.indexOf(a)-ex.indexOf(b));const[a,b]=par,id=Math.max(0,...ex.map(e=>+e.bs||0))+1;ex.splice(ex.indexOf(b),1);ex.splice(ex.indexOf(a)+1,0,b);a.s=b.s=String(Math.min(+a.s||3,+b.s||3));a.i='0';a.bs=b.bs=id}}
    if(fs===2&&!calmo){const g=gr();if(!g.some(x=>x.length>2)){const u=g.find(x=>x.length===2&&!x.some(e=>tGrupo(e.n)==='abd')),c=ex.find(e=>!e.bs&&tGrupo(e.n)==='abd');if(u&&c){const b=u[1];ex.splice(ex.indexOf(c),1);ex.splice(ex.indexOf(b)+1,0,c);c.s=b.s;c.i=b.i;b.i='0';c.bs=b.bs}}}
    /* 6. não passa do tempo: primeiro encurta o que entrou agora, do fim para o começo */
    const volta=[...ex].reverse();for(const [q,fn] of [[e=>novos.has(e)&&!e.bs&&+e.i>60,e=>e.i='60'],[e=>!e.bs&&+e.s>3&&P.get(e)!=='P',e=>{e.s='3';e.r=e.r.split('/').slice(0,3).join('/')}],[e=>!e.bs&&+e.i>60&&P.get(e)!=='P',e=>e.i='60'],[e=>!e.bs&&+e.i>90,e=>e.i='90'],[e=>novos.has(e)&&!e.bs&&ex.length>4,e=>{ex.splice(ex.indexOf(e),1);evo.entra?evo.entra--:(evo.troca--,evo.sai++)}]])for(const e of volta)if(tMed(ex)>lim&&ex.includes(e)&&q(e))fn(e);
    if(!calmo)tTec(ex,nT,tec);
    evo.fica+=ex.filter(e=>!novos.has(e)).length;return{...z,nome:String(z.nome||'ABCDEF'[si]),ex}}).filter(s=>s.ex.length);
  return{sess,evo,pes,calmo}}
/* at: treino que o aluno faz hoje. Se der, o novo parte dele; senão, monta do zero, deixando por último os exercícios que ele já fazia · ev: {nv,k,subiu} · idd: idade */
function montaTreino(r,at,ev,idd){const A=tAlvo(r,ev,idd),{nv,k,subiu,d,dor,f,ob,fs,X,nB,nT,tec,mx,mn}=A;if(tServe(at,d,f,nv)){const z=evoluiTreino(r,at,A);if(z.sess.length)return tFecha(A,z.sess,z)}
  const ant=(at?.sessoes||[]).flatMap(s=>(s.ex||[]).map(e=>e.n));
  const D=nv==='a'?(d===1?['full1']:d<=3?(f==='inf'?['full1','glu']:f==='sup'?['full1','up2']:['full1','full2']):f==='inf'?['legs','up1','glu']:['up1','legs']):{
   1:['full1'],2:f==='inf'?['legs','full2']:f==='sup'?['up1','full2']:['full1','full2'],
   3:f==='inf'?['legs','up1','glu']:f==='sup'?['up1','legs','up2']:ob==='forca'?['up1','legs','full2']:['push','legs','pull'],
   4:f==='inf'?['legs','up1','glu','up2']:f==='sup'?['push','legs','pull','arm']:['up1','legs','up2','glu'],
   5:f==='inf'?['legs','push','glu','pull','legs']:f==='sup'?['push','legs','pull','up2','arm']:['push','legs','pull','glu','up2'],
   6:f==='inf'?['legs','push','glu','pull','legs','up2']:f==='sup'?['push','legs','pull','push2','arm','pull2']:['push','legs','pull','push2','glu','pull2']}[d];
  const M={};Object.values(TG).forEach(l=>l.forEach(([n,l2,e2])=>M[n]=[l2,e2]));const usado={},velho={};ant.forEach(n=>velho[exKey(n)]=1);
  const sess=D.map((nome,si)=>{const ex=[],ns=new Set();let nb=0,bid=0,np=0,tr=0;
    const acha=(t,g)=>{for(const tp of [t,t==='P'?'S':'I','I','S']){const L=(TK[tp][g]||[]).filter(n=>M[n][0].includes(nv)&&!ns.has(n)&&!dor.some(x=>M[n][1].includes(x)));if(!L.length)continue;
      return L.map((n,i)=>[n,(usado[n]||0)*6+(velho[exKey(n)]&&!(t==='P'&&ob==='forca')?4:0)+i*.9]).sort((a,b)=>a[1]-b[1])[0][0]}return null};
    const faz=(n,t,g)=>{const[s,rp,i]=X[t],iso=/Prancha/.test(n),r21=/Rosca 21/.test(n);return{n,s:String(g==='abd'?3:s),r:iso?(nv==='c'?'45 seg':'30 seg'):r21?'21':g==='abd'||g==='pant'?'15':rp,c:'',i:String(g==='abd'?45:i),o:r21?'7 repetições na metade de baixo, 7 na metade de cima e 7 completas.':''}};
    const cabe=l=>tTempo([...ex,...l])<=mx,poe=l=>{l.forEach(e=>{ex.push(e);ns.add(e.n);usado[e.n]=(usado[e.n]||0)+1})};
    const um=(t,g)=>{if(t==='P'&&++np>2&&ob==='forca')t='S';const n=acha(t,g);if(!n)return;const e=faz(n,t,g);if(cabe([e]))poe([e]);else if(+e.s>3){e.s='3';e.r=e.r.split('/').slice(0,3).join('/');if(cabe([e]))poe([e])}};
    for(const sl of TM[nome].split('|')){const[t,g,g2]=sl.split(' ');if(t!=='B'){um(t,g);continue}
      if(nb>=nB){um('I',g);um('I',g2);continue}
      const a=acha('I',g);if(!a)continue;ns.add(a);const b=acha('I',g2);ns.delete(a);if(!b){um('I',g);continue}
      const A=faz(a,'I',g),B=faz(b,'I',g2);A.i='0';A.s=B.s=String(Math.min(+A.s,+B.s));A.bs=B.bs=++bid;if(cabe([A,B])){poe([A,B]);nb++;
        /* tri-set: na fase de intensidade, um por sessão, com o abdômen no lugar do descanso */
        if(fs===2&&ob!=='forca'&&!tr&&g!=='abd'&&g2!=='abd'){const t3=acha('I','abd');if(t3){const C=faz(t3,'I','abd'),i0=B.i;C.s=B.s;C.i=i0;B.i='0';C.bs=bid;if(cabe([C])){poe([C]);tr=1}else B.i=i0}}}}
    const g0=[...new Set(TM[nome].split('|').flatMap(x=>x.split(' ').slice(1)))];for(const g of [...g0,...g0].reverse()){if(tTempo(ex)>=mn)break;um('I',g)}
    tTec(ex,nT,tec);
    return{nome:'ABCDEF'[si],ex}});
  return tFecha(A,sess,null)}
function tFecha({nv,k,subiu,d,ob,fs},sess,z){const L=sess.map((s,i)=>'ABCDEF'[i]).join('/'),NN={a:'Iniciante',b:'Intermediário',c:'Avançado'}[nv],OO={emag:'Emagrecimento',massa:'Hipertrofia',forca:'Força',saude:'Saúde'}[ob];
  const rod=d>sess.length?' Faça uma série por dia, na ordem, e depois recomece.':sess.length>1?' Faça uma série por dia, na ordem.':'';
  const temB=sess.some(s=>s.ex.some(e=>e.bs)),temT=sess.some(s=>s.ex.some((e,i)=>e.bs&&s.ex[i+1]?.bs===e.bs&&s.ex[i+2]?.bs===e.bs));
  return{nome:'Treino '+L+' · '+OO,tipo:'Musculação',nivel:NN,ciclo:k,prog:TPROG[nv],...(z?{evo:z.evo}:{}),obs:(z?'Série nova, pensada a partir do seu treino anterior: '+[z.evo.troca&&z.evo.troca+(z.evo.troca>1?' exercícios trocados por outros do mesmo músculo':' exercício trocado por outro do mesmo músculo'),z.evo.entra&&z.evo.entra+' a mais',z.evo.sai&&z.evo.sai+(z.evo.sai>1?' retirados':' retirado'),z.evo.fica&&z.evo.fica+(z.evo.fica>1?' continuam':' continua')].filter(Boolean).join(', ')+'. '+(z.pes?'Como estava pesado, ele vem mais leve. ':z.calmo?'Como o mês foi corrido, ele não aumenta a quantidade. ':''):'')+(z?'Meta do mês: '+(z.pes?'caprichar na execução e completar todas as séries':z.calmo?'voltar ao ritmo, sem faltar':{emag:'manter o ritmo e respeitar o descanso',massa:'as 2 últimas repetições devem ser difíceis; quando ficar fácil, suba a carga',forca:'subir a carga aos poucos, sempre com boa postura',saude:'não faltar e controlar cada movimento'}[ob])+'. ':'')+(subiu?'Parabéns, você subiu para o nível '+NN.toLowerCase()+'! ':'')+(nv==='a'?'Comece com carga leve e aumente aos poucos, sem perder a postura.':'Antes do primeiro exercício, faça 2 séries leves dele para aquecer.')+(fs>=0?' Fase de '+TF[fs].n.toLowerCase()+': '+TF[fs].t+'.':'')+(temB?' Bi-set: faça os dois exercícios em seguida e só depois descanse.':'')+(temT?' Tri-set: são três em seguida.':'')+rod+(ob==='emag'?' Se sobrar tempo, faça 10 minutos de esteira ou bicicleta.':'')+' Montado pelo sistema da 3REX. Sentiu dor ou ficou com dúvida? Fale com o professor.',sessoes:sess}}
/*</montador>*/
const TDIAS = 30, norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9?]+/g, ' ').trim(), br = d => String(d).split('-').reverse().join('/');
const espera = (x, iso) => !!x.auto && !x.lib && (!!x.conf || (x.liberaEm && iso < x.liberaEm));
const idade = (n, dia) => /^\d{4}-\d\d-\d\d$/.test(n || '') ? +dia.slice(0, 4) - +n.slice(0, 4) - (dia.slice(5) < n.slice(5) ? 1 : 0) : null;

/* Pedido de trocar o treino inteiro. "Quando troca?" e pergunta, e trocar so um exercicio e com o professor. */
function querTroca(t) {
  const n = norm(t); if (/\b(?:nao (?:quero|vou|precisa)|quando|quanto tempo|quantos dias|exercicios?|aparelho|horarios?|hora|aulas?|turma|plano|dia)\b/.test(n) && !/\b(?:quero|preciso|gostaria de|queria) (?:trocar|mudar|renovar)\b(?: \w+){0,2} treino\b/.test(n)) return false;
  return /\b(?:troc\w+|mud(?:ar|a|o)|renov\w+|atualiz\w+)\b(?: \w+){0,3} (?:treinos?|serie|ficha)\b(?! de (?:horario|dia))|\b(?:quero|preciso|queria|gostaria|solicitar|pedir|monta\w*|me passa)\b(?: \w+){0,4} (?:treino novo|novo treino|outro treino|serie nova|nova serie|ficha nova|troca d[eo] (?:meu )?treino)\b|\b(?:monta|montar|faz|fazer)\b(?: \w+){0,2} (?:meu|um) treino (?:pra|para) mim\b|\btreino (?:ja )?venceu\b/.test(n);
}

/* modalidades do plano, como acesso() das paginas. null: sem limite (Wellhub, TotalPass ou plano sem modalidades). */
function musculacao(c, planos, dia) {
  const m = { ...(c.contratos || {}) }; if (c.contrato?.venda && !m[c.contrato.venda]) m[c.contrato.venda] = c.contrato;
  const ks = Object.values(m).filter(k => k?.fim && !(k.cancelado && k.cancelado.data <= dia) && (k.diaria ? k.inicio <= dia && dia <= k.fim : dia <= soma(k.fim, 1))); if (!ks.length) return c.origem && c.origem !== 'Particular' ? { ok: true, cap: 0 } : { ok: false, semPlano: true }; // com plano da 3REX, vale o plano
  let cap = null; for (const k of ks) { const p = planos[k.planoId]; if (!p || !(p.mods || []).length) return { ok: true, cap: 0 }; if (p.mods.includes('musc')) { const l = +(p.lim?.musc) || 0; cap = cap === null ? l : cap === 0 || l === 0 ? 0 : Math.max(cap, l); } }
  return cap === null ? { ok: false } : { ok: true, cap };
}

/* ---- as perguntas, uma por vez ---- */
const Q = k => TQ.find(x => x[0] === k), CURTA = { freq: 'Conseguiu seguir o treino neste último mês?', sent: 'E como você achou o treino?', dor: 'Está com dor ou lesão em algum lugar?', sau: 'Tem alguma destas condições?' };
const conta = s => s.map(([, t], i) => `*${i + 1}* ${t}`).join('\n');
const nomeDe = (k, v) => (Q(k)[2].find(o => o[0] === v) || [])[1] || '';
function pergunta(f) {
  const k = f.passo, r = f.dados;
  if (k === 'antes') return `Seu treino vale até ${br(f.args.validade)}. Costuma valer a pena completar o prazo, porque é na repetição que a carga sobe. Se quiser trocar mesmo assim, eu preparo e um professor confere antes de liberar. Quer trocar agora? Responda *sim* ou *não*.`;
  if (k === 'igual') return `Da última vez você escolheu: ${nomeDe('obj', r.obj).toLowerCase()}, ${r.dias}x por semana, prioridade em ${nomeDe('foco', r.foco).toLowerCase()}. Continua assim? Responda *sim* ou *mudar*.`;
  if (k === 'dias') return `Quantos dias por semana você vem treinar musculação? Pode ser de 1 a ${f.args.cap || 6}.`;
  return `${CURTA[k] || Q(k)[1]}\n\n${conta(Q(k)[2])}\n\n${Q(k)[3] ? 'Pode mandar mais de um número.' : 'É só mandar o número.'}`;
}
const PISTA = {
  freq: [['pouco', /\b(?:pouco|quase nao|nao consegui|nao vim|faltei muito|quase nada|nao)\b/], ['meio', /\b(?:mais ou menos|metade|as vezes|medio|razoavel)\b/], ['bem', /\b(?:sim|consegui|quase todos|todos|certinho|direitinho|bem|segui)\b/]],
  sent: [['pesado', /\b(?:pesad\w+|dificil|puxad\w+|nao dei conta|forte demais)\b/], ['leve', /\b(?:facil|leve|tranquil\w+|fraco)\b/], ['certo', /\b(?:no ponto|certo|bom|otimo|na medida|normal|gostei|ok)\b/]],
  exp: [['nunca', /\b(?:nunca|nao|primeira vez)\b/], ['antes', /\b(?:parei|parad[oa]|faz tempo|ja treinei|antes|voltando)\b/], ['atual', /\b(?:treino|atualmente|sim|treinando)\b/]],
  niv: [['a', /\b(?:iniciante|comec\w+|basico)\b/], ['b', /\bintermediari[oa]\b/], ['c', /\bavancad[oa]\b/]],
  obj: [['emag', /\b(?:emagrec\w+|perder|secar|definir|queimar)\b/], ['massa', /\b(?:massa|hipertrofia|crescer|musculos?|ganhar corpo)\b/], ['forca', /\bforca\b/], ['saude', /\b(?:saude|disposicao|qualidade de vida|bem estar)\b/]],
  foco: [['inf', /\b(?:pernas?|gluteos?|inferior(?:es)?|bumbum|coxas?)\b/], ['sup', /\b(?:peito|costas|bracos?|superior(?:es)?|ombros?)\b/], ['tudo', /\b(?:tudo|todo|geral|completo|corpo)\b/]],
  dor: [['j', /\bjoelhos?\b/], ['l', /\b(?:coluna|costas|lombar|hernia|cervical|ciatico)\b/], ['o', /\bombros?\b/], ['x', /\b(?:outro|outra|tornozelos?|pe|punho|cotovelo|quadril|mao|braco|virilha|pescoco|panturrilha|coxa)\b/]],
  sau: [['cor', /\b(?:coracao|cardiac\w+|arritmia|infart\w+)\b/], ['pres', /\b(?:pressao alta|hipertens\w+|pressao)\b/], ['tont', /\b(?:tontura|desmai\w+)\b/], ['grav', /\b(?:gravid\w+|gestante|pos parto)\b/], ['cir', /\b(?:cirurgia|operei|operad[oa])\b/], ['x', /\b(?:outra|remedio\w*|diabet\w+|asma|colesterol|tireoid\w+|ansiedade|depressao|epilep\w+|cancer|artrite|osteopor\w+)\b/]]
};
const POREXT = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6 };
/* Le a resposta. undefined: nao entendi. */
function ler(k, t, cap = 0) {
  const n = norm(t).replace(/\b(um|uma|dois|duas|tres|quatro|cinco|seis)\b/g, x => k === 'dias' || n0(t) ? POREXT[x] : x);
  if (k === 'antes') return /^(?:nao|n|deixa|depois|melhor nao|vou esperar|esperar)\b/.test(n) ? 'nao' : /^(?:sim|s|ss|quero|pode|claro|isso|troca\w*|ok|bora|vamos)\b/.test(n) ? 'sim' : undefined;
  if (k === 'igual') return /\b(?:mudar|muda|mudou|nao|diferente|trocar)\b/.test(n) ? 'nao' : /^(?:sim|s|ss|continua|isso|igual|mesm[oa]|pode|ok|certo|claro|tudo igual)\b/.test(n) ? 'sim' : undefined;
  if (k === 'dias') { const m = /\b([1-6])\b|\b([1-6])x\b/.exec(n), d = m && +(m[1] || m[2]); return /todo(?:s os)? dias?/.test(n) ? String(cap || 6) : d && (!cap || d <= cap) ? String(d) : undefined; }
  const o = Q(k)[2], multi = !!Q(k)[3];
  if (/^[\d\se,]+$/.test(n.replace(/\be\b/g, ' '))) { // so numeros
    const v = [...new Set((n.match(/\d/g) || []).map(Number))]; if (!v.length || v.some(x => x < 1 || x > o.length) || (!multi && v.length > 1)) return undefined;
    const r = v.map(x => o[x - 1][0]); return !multi ? r[0] : r.length > 1 ? r.filter(x => x !== 'nao') : r;
  }
  const igual = o.find(([, tx]) => norm(tx) === n); if (igual) return multi ? [igual[0]] : igual[0];
  if (!multi) return PISTA[k].find(([, p]) => p.test(n))?.[0];
  if (/^(?:nao|n|nenhum\w*|nada|sem|zero|tudo (?:bem|certo|ok)|to bem|estou bem)\b/.test(n) && !/\b(?:mas|so|apenas|porem|exceto|menos)\b/.test(n)) return ['nao'];
  const r = PISTA[k].filter(([, p]) => p.test(n)).map(([v]) => v); return r.length ? r : undefined;
}
const n0 = t => /^(?:um|uma|dois|duas|tres|três|quatro|cinco|seis)(?: e (?:um|dois|tres|três|quatro|cinco|seis))*$/i.test(String(t).trim());

/* Os treinos que valem hoje, como tVis() das paginas. Importado do Next Fit (campo nf): vale ate NFV e depois o aluno pode trocar (trc), a nao ser que o professor ja tenha feito outro. O novo entra no lugar dele. */
const NFV = '2027-01-10', ordem = ([i, x]) => (x.criado || '') + ' ' + i;
function vigentes(lista, iso) {
  const l = lista.filter(([, x]) => !espera(x, iso)), a = l.filter(([, x]) => x.auto).sort((p, q) => ordem(q).localeCompare(ordem(p)))[0], prof = l.some(([, x]) => !x.auto && !x.nf);
  return l.filter(z => z[1].auto ? z === a : !(z[1].nf && a)).map(([i, x]) => [i, x.nf && !x.auto && !prof ? { ...x, trc: true, validade: x.validade || NFV } : x]);
}
/* A lista do aluno: treino que vale (auto: o que ele mesmo pode trocar), treino em espera e o que da para fazer. */
function situacao(lista, dia, iso) {
  const v = vigentes(lista, iso), esp = lista.find(([, x]) => espera(x, iso)), auto = v.find(([, x]) => x.auto || x.trc), manual = v.filter(([, x]) => !x.auto && !x.trc);
  return { esp, auto, manual, cedo: !!auto && !!auto[1].validade && auto[1].validade >= dia };
}
/* Comeca a troca. dor: a pessoa ja contou uma dor, entao nao pergunta se vale esperar o prazo. */
function comecar({ c, lista, planos, dia, iso, dor = false }) {
  const m = musculacao(c, planos, dia); if (!m.ok) return { diz: m.semPlano ? 'Não achei um plano ativo no seu cadastro, por isso não consigo montar um treino agora. Quer que eu te passe as opções de plano?' : 'O seu plano atual não inclui musculação, então não tem treino para montar por aqui. Quer que eu te passe os planos com musculação?' };
  const s = situacao(lista, dia, iso), a = c.anam || null;
  if (s.esp) return { diz: s.esp[1].conf ? 'Já tem um treino novo seu preparado, só esperando o professor conferir com você. Fale com ele na sua próxima visita. Enquanto isso, siga com o atual.' : `Já tem um treino novo seu a caminho: ele aparece no app às ${agoraBR(new Date(s.esp[1].liberaEm)).hora}.` };
  if (!s.auto && s.manual.length) return { diz: 'O seu treino foi montado direto pelo professor, então é ele quem troca, pra não perder o que vocês combinaram. Já avisei a equipe, e alguém fala com você por aqui.', passar: true, motivo: 'Quer trocar o treino montado pelo professor' };
  const nf = !!s.auto?.[1].trc;
  if (nf && s.cedo) return dor ? { diz: 'Como você está com dor, quem ajusta o treino agora é o professor. Já avisei a equipe, e alguém fala com você por aqui. Até lá, não faça o que dói.', passar: true, motivo: 'Está com dor e quer trocar o treino' } : { diz: `Seu treino atual vale até ${br(s.auto[1].validade)}. A partir de ${br(soma(s.auto[1].validade, 1))}, você pede o novo aqui comigo ou no app, na aba Treinos. Até lá, siga firme com ele!` };
  const troca = !!s.auto, base = troca && a && ['obj', 'dias', 'foco'].every(k => a[k]) && (!m.cap || +a.dias <= m.cap), cedo = s.cedo;
  const passos = [...(cedo && !dor ? ['antes'] : []), ...(troca ? ['freq', 'sent', ...(nf && !a ? ['niv'] : [])] : ['exp', 'niv']), ...(base ? ['igual'] : ['obj', 'dias', 'foco']), 'dor', 'sau'];
  const dados = base ? { exp: 'atual', niv: tNivel(a), obj: a.obj, dias: String(a.dias), foco: a.foco } : troca ? { exp: 'atual', niv: s.auto[1].perf?.niv || (a ? tNivel(a) : { Iniciante: 'a', 'Intermediário': 'b', 'Avançado': 'c' }[s.auto[1].nivel] || 'a') } : {};
  const f = { para: 'treino', passo: passos[0], erros: 0, dados, args: { passos, cap: m.cap, cedo, validade: s.auto?.[1].validade || '' } };
  return { ficha: f, diz: (passos[0] === 'antes' ? '' : troca ? 'Bora trocar esse treino! São poucas perguntas.\n\n' : 'Bora montar o seu treino! São poucas perguntas.\n\n') + pergunta(f) };
}
/* Uma resposta do aluno. Devolve { ficha, diz }, { para } (desistiu), { pronto: respostas }, { equipe } ou null (nao entendi: pode ser duvida). */
function passo(f, t) {
  const v = ler(f.passo, t, f.args.cap); if (v === undefined) return null;
  const dados = { ...f.dados }; let passos = f.args.passos; if (!['antes', 'igual'].includes(f.passo)) dados[f.passo] = v;
  if (f.passo === 'antes' && v === 'nao') return { para: 'Fechado, segue firme no atual! Quando quiser trocar, é só me chamar.' };
  if (f.passo === 'exp' && v === 'nunca') { passos = passos.filter(x => x !== 'niv'); }
  if (f.passo === 'igual' && v === 'nao') passos = passos.flatMap(x => x === 'igual' ? ['igual', 'obj', 'dias', 'foco'] : [x]);
  const prox = passos[passos.indexOf(f.passo) + 1]; if (!prox) return { pronto: dados };
  const g = { ...f, dados, passo: prox, erros: 0, args: { ...f.args, passos } }; return { ficha: g, diz: pergunta(g) };
}
/* Monta e devolve o que gravar, com os mesmos campos do app. */
function montar({ r, c, lista, dia, hora, agora, min, cedo }) {
  const s = situacao(lista, dia, agora.toISOString()), at = s.auto?.[1], idd = idade(c.nascimento, dia), m = tConferir(r, idd); if (cedo) m.push('troca antes do prazo');
  const pf = at?.perf || null, ev = cedo ? { nv: pf?.niv || tNivel(r), k: +pf?.ciclo || 1 } : tEvolui(r, pf), x = montaTreino(r, at || null, ev, idd), lb = new Date(agora.getTime() + min * 60e3);
  const tem = new Set(lista.map(z => z[0])); let id = 'auto'; for (let i = 0; tem.has(id); i++) id = 'auto-' + soma(dia, i);
  const anam = { niv: '', ...r, niv: ev.nv, visto: false, data: dia, hora, conf: m };
  return { id, anam, conf: m, liberaEm: lb, x: { ...x, perf: { obj: r.obj, niv: ev.nv, ciclo: ev.k, dias: String(r.dias), foco: r.foco, dor: (r.dor || []).filter(z => 'jlo'.includes(z) && z.length === 1) }, auto: true, lib: false, conf: m.length > 0, liberaEm: lb.toISOString(), criado: dia, alterado: dia, validade: soma(agoraBR(lb).dia, TDIAS) }, subiu: !!ev.subiu };
}
/* O recado final: o que mudou, sem listar exercicio. */
function recado({ x, conf, liberaEm, subiu }, dia) {
  if (conf.length) return `Prontinho! Seu treino novo já está no sistema, e um professor vai conferir com você antes de liberar${conf.some(z => /dor|saúde/.test(z)) ? ', por causa do que você me contou de dor ou saúde' : conf.includes('troca antes do prazo') ? ', porque o atual ainda está no prazo' : ''}. Fale com ele na sua próxima visita. Até lá, ${conf.some(z => /dor/.test(z)) ? 'não faça o que dói' : 'siga com o que você já faz'}.`;
  const q = agoraBR(liberaEm), ex = x.sessoes.flatMap(s => s.ex), grupos = s => Object.values(s.ex.reduce((o, e) => (e.bs && (o[e.bs] = (o[e.bs] || 0) + 1), o), {})), bi = Math.max(...x.sessoes.map(s => grupos(s).filter(n => n === 2).length)), tri = x.sessoes.some(s => grupos(s).includes(3)), tec = [...new Set(ex.map(e => e.tc).filter(Boolean))];
  const vem = [bi && (bi > 1 ? `até ${bi} bi-sets por treino` : 'um bi-set por treino'), tri && 'tri-set', ...tec.map(t => t.toLowerCase())].filter(Boolean), nv = x.nivel.toLowerCase();
  return `Prontinho! ${subiu ? `E parabéns: você subiu para o nível ${nv}! ` : ''}Seu novo treino (${x.nome.split(' · ')[0].replace('Treino ', '')}, nível ${nv}) já está no sistema e aparece no app, na aba Treinos, ${q.dia === dia ? 'hoje' : 'no dia ' + br(q.dia)} às ${q.hora}.${x.evo?.troca ? ` Olhei o que você já fazia e troquei ${x.evo.troca} ${x.evo.troca > 1 ? 'exercícios' : 'exercício'} por ${x.evo.troca > 1 ? 'outros' : 'outro'} do mesmo músculo, pra você sentir estímulo novo e continuar evoluindo.` : ''}${vem.length ? ` Dessa vez ele vem com ${vem.join(', ').replace(/, ([^,]*)$/, ' e $1')}.` : ''}\n\nNa primeira semana: ${x.prog[0].charAt(0).toLowerCase() + x.prog[0].slice(1)}`;
}
const FALTA = f => ({ antes: '"sim" ou "não"', igual: '"sim" ou "mudar"', dias: 'quantos dias por semana você treina' }[f.passo] || 'o número da opção') + `. A pergunta era: ${(f.passo === 'antes' ? 'quer trocar agora?' : f.passo === 'igual' ? 'continua com os mesmos objetivo e dias?' : CURTA[f.passo] || Q(f.passo)[1])}`;
module.exports = { TG, TQ, montaTreino, tServe, tGrupo, exKey, tEvolui, tConferir, tNivel, tTempo, querTroca, musculacao, ler, comecar, passo, montar, recado, pergunta, situacao, vigentes, FALTA };
