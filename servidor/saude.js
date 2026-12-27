'use strict';
/* O que a Duda sabe sobre saude. Decidido aqui, sem a IA: os termos do Gemini proibem usar o servico para orientacao medica e pedem para nao mandar dado sensivel no plano gratis.
   Texto geral e fixo, sem diagnostico. Cada item: re (como a pessoa fala, sem acento), t (primeira resposta), m (se ela perguntar mais), a (Cross e HYROX), p (Pilates).
   lib: precisa de liberacao do medico. r: regiao que o montador de treinos sabe poupar. passa: chama a equipe na hora. */
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9?]+/g, ' ').trim();
const DOR = '(?:dor(?:es)?|doi|doem|doendo|doid[oa]|dolorid[oa]s?|machu\\w+|les(?:ao|oes)|lesion\\w+|problemas?|inflam\\w+|incomod\\w+|estal\\w+|inchad[oa]s?|operei|operad[oa]|cirurgia|torci|torcao|rompi|ruptura|fisgada|travad[oa]|travou|desloquei|ruim)';
const em = (l, D = DOR) => new RegExp(`\\b${D}\\b(?: \\w+){0,4} (?:${l})\\b|\\b(?:${l})\\b(?: \\w+){0,3} ${D}\\b`);
/* pe, mao e braco aparecem em conversa comum ("em pe", "mao de obra"): ali so vale palavra de dor */
const DOI = DOR.replace('problemas?|', '').replace('|ruim', '');
const re = s => new RegExp(`\\b(?:${s})\\b`);

const URGENTE = [
  { id: 'peito', re: /\b(?:dor(?:es)?|doi|doendo|aperto|apertando|pontadas?|queimacao)\b(?: \w+){0,3} (?:peito|coracao)\b|\bpressao no peito\b|\bpeito\b(?: \w+){0,2} (?:doi|doendo|apertad[oa]|apertando)\b|\b(?:infartando|to tendo um infarto|estou tendo um infarto)\b/, passa: true,
    t: 'Dor ou aperto no peito é coisa pra levar a sério. Se está sentindo agora, ou se vem com falta de ar, suor frio, enjoo ou dor que vai pro braço ou pro queixo, pare tudo e ligue 192 (SAMU) já. Se já passou, não treine antes de um médico avaliar. Também estou avisando a equipe aqui.' },
  { id: 'avc-agora', re: /\b(?:rosto|boca) tort[oa]\b|\bfala enrolada\b|\b(?:dormencia|fraqueza|dormente|sem forca|perdi a forca)\b(?: \w+){0,3} um lado\b/, passa: true,
    t: 'Isso pode ser sinal de AVC, e nessa hora cada minuto conta. Ligue 192 (SAMU) agora, mesmo que melhore sozinho, e não fique sem companhia. Também estou avisando a equipe.' },
  { id: 'vida', re: /\bsuicid\w+\b|\b(?:tirar|acabar com) (?:a )?minha (?:propria )?vida\b|\bnao (?:quero|aguento) mais viver\b|\b(?:quero|vontade de|pensando em|penso em) (?:morrer(?! de)|me matar(?! (?:de|no|na|nos|treinando)\b))/, passa: true,
    t: 'Sinto muito que você esteja passando por isso, e que bom que você falou. Você não precisa segurar isso sem ajuda: o CVV atende de graça, 24 horas, pelo telefone 188. Se houver risco agora, ligue 192 ou vá a um pronto-socorro, e chame alguém de confiança para ficar com você. Já estou chamando uma pessoa da equipe também.' }
];
const ADAPTA = 'Cross e HYROX têm corrida, salto e carga, mas os movimentos podem ser trocados. Fale com o professor antes da aula, e se a dor aumentar, pare.';
const SOLIB = 'Cross e HYROX são de intensidade alta, então só com o ok do médico para esforço forte. Com a liberação em mãos, o professor ajusta o ritmo.';
const PIL = 'O Pilates costuma ser uma boa opção, por ser de baixo impacto e bem controlado. Avise a professora antes da primeira aula, pra ela adaptar.';
const PILLIB = 'O Pilates é de baixo impacto, mas nesse caso também vale ter o ok do médico antes. Com isso certo, a professora adapta os exercícios.';

const TEMAS = [
  { id: 'gravidez', nome: 'Gravidez', lib: 1, re: re('gravid[ao]s?|gravidez|gestantes?|gestacao|gestacional|semanas de gestacao|esperando (?:um )?bebe'),
    t: 'Treinar na gravidez costuma fazer bem pra mãe e pro bebê, desde que o obstetra libere. O treino muda: intensidade moderada, sem prender a respiração, sem risco de queda ou batida na barriga. Traga a liberação e avise de quantas semanas é, que o professor adapta.',
    m: 'Uma boa medida é conseguir conversar enquanto treina. Depois da metade da gestação, o costume é evitar ficar muito tempo deitada de barriga pra cima. Sangramento, perda de líquido, contração, tontura, dor no peito ou o bebê mexendo menos: pare e procure o obstetra na hora.',
    a: 'Na gravidez, Cross e HYROX do jeito normal não são o ideal: têm salto, corrida e carga alta. Só com o obstetra liberando e com tudo adaptado. Musculação leve costuma ser mais tranquila.' },
  { id: 'pos-parto', nome: 'Pós-parto', lib: 1, re: re('pos parto|puerperio|cesarea|cesariana|diastase|amament\\w+|(?:tive|ganhei) (?:um |uma |meu |minha )?(?:bebe|nenem)'),
    t: 'No pós-parto a volta é aos poucos e depois da liberação do obstetra. O tempo muda de pessoa pra pessoa e costuma ser maior depois da cesárea. O começo é com respiração, abdômen profundo e assoalho pélvico, com carga leve.',
    m: 'Com diástase, os abdominais comuns e as pranchas pesadas ficam pra depois: primeiro se fortalece o abdômen profundo. Se escapar urina, sentir peso embaixo ou dor na cicatriz, reduza e conte pro médico. Uma fisioterapeuta pélvica ajuda muito nessa fase.' },
  { id: 'coracao', nome: 'Problema no coração', lib: 1, re: re('cardiac[oa]s?|cardiopat\\w+|infart\\w+|arritmia|marca ?passo|stent|safena|angina|cateterismo|sopro|taquicardia|palpitac\\w+|(?:problemas?|doenca|cirurgia|operei|operad[oa]) (?:no |do |de )?coracao'),
    t: 'Com problema no coração, exercício costuma fazer parte do tratamento, mas o primeiro passo é o cardiologista. É ele quem diz se pode, com que intensidade e se precisa de algum exame antes. Traga essa orientação por escrito, que o professor monta em cima dela.',
    m: 'Depois de liberado, o treino costuma começar leve, com subida bem gradual, aquecimento longo e sem prender a respiração. Alguns remédios seguram os batimentos, então o relógio não serve sozinho de medida. Dor no peito, falta de ar fora do normal ou tontura: pare na hora.' },
  { id: 'avc', nome: 'AVC anterior', lib: 1, re: re('avc|isquemia|derrame cerebral|(?:tive|teve) um derrame'),
    t: 'Depois de um AVC, o exercício ajuda bastante a recuperar força, equilíbrio e confiança. Só que precisa da liberação do médico e, de preferência, conversar com o fisioterapeuta. Com isso, o professor escolhe exercícios seguros e estáveis.' },
  { id: 'pressao-alta', nome: 'Pressão alta', lib: 1, re: re('pressao alta|hipertens[ao]o?|hipertens[oa]s?|pressao (?:\\w+ )?(?:subindo|sobe|subiu|descontrolada)'),
    t: 'Pressão alta e treino combinam: o exercício regular ajuda a controlar. O importante é a pressão estar controlada, com acompanhamento médico e sem parar o remédio por conta própria. Peça a liberação do médico e avise o professor antes de começar.',
    m: 'Na prática: carga moderada, mais repetições, descanso completo e soltar o ar na hora da força, sem prender a respiração. Levante devagar entre os exercícios. Se a pressão estiver muito alta no dia, como 18 por 11, não treine e procure atendimento.' },
  { id: 'pressao-baixa', nome: 'Pressão baixa', re: re('pressao baixa|hipotens[ao]o?|pressao (?:\\w+ )?(?:cai|caindo|caiu)'),
    t: 'Quem tem pressão baixa em geral pode treinar. Ajuda chegar bem hidratado, não vir em jejum e trocar de posição devagar, principalmente ao levantar do banco ou do chão. Se você chega a desmaiar, aí é bom o médico avaliar antes.',
    a: 'No Cross e no HYROX tem muito sobe e desce do chão, que é justo o que dá tontura. Comece num ritmo mais leve e avise o professor.' },
  { id: 'diabetes', nome: 'Diabetes', lib: 1, re: re('diabet\\w+|pre diabet\\w+|insulina|glicose|glicemia|hipoglicemia'),
    t: 'Treino, principalmente musculação, ajuda muito no controle do açúcar no sangue. Com diabetes, combine antes com o médico, ainda mais quem usa insulina ou remédio que pode baixar a glicose. Não venha em jejum, traga algo doce de reserva e avise o professor.',
    m: 'Os sinais de glicose baixa são tremor, suor frio, fraqueza e confusão: pare, coma ou beba algo doce e peça ajuda. A queda pode vir horas depois do treino, então vale medir antes e depois. Tênis confortável e olhar os pés também fazem parte. Quem tem alteração na vista precisa perguntar ao médico sobre carga pesada.' },
  { id: 'colesterol', nome: 'Colesterol e triglicerídeos', re: re('colesterol|triglicer\\w+'),
    t: 'Com colesterol ou triglicerídeos altos, exercício é um ótimo aliado, junto com a alimentação e o que o médico passar. O melhor resultado vem de juntar musculação com aeróbico, toda semana. Se você tem outros riscos, como pressão alta ou parente com infarto cedo, faça um check-up antes.' },
  { id: 'tireoide', nome: 'Tireoide', re: re('tireoid\\w+|tiroid\\w+|hipotireoid\\w+|hipertireoid\\w+|hashimoto'),
    t: 'Problema de tireoide não impede treinar, desde que esteja controlado. No hipotireoidismo pode bater mais cansaço, então a gente sobe a carga aos poucos, e a musculação ajuda na disposição. No hipertireoidismo ainda sem controle, com coração acelerado, fale com o médico antes.' },
  { id: 'bariatrica', nome: 'Cirurgia bariátrica', lib: 1, re: re('bariatrica|(?:operei|reducao) (?:o |do |de )?estomago'),
    t: 'Depois da bariátrica, a musculação é muito importante, porque ajuda a não perder músculo junto com o peso. A data de começar quem dá é o cirurgião. Com a liberação, o começo é leve, e a proteína e as vitaminas ficam com o seu nutricionista.' },
  { id: 'obesidade', nome: 'Obesidade', re: re('obes[oa]s?|obesidade|sobrepeso|acima do peso'),
    t: 'Dá pra começar, sim, e no seu ritmo. Musculação é um ótimo ponto de partida, porque fortalece sem impacto nas articulações, e o aeróbico entra aos poucos. Se fizer tempo que não vai ao médico, ou se tiver pressão alta ou diabetes, vale um check-up antes.',
    a: 'Dá pra fazer Cross e HYROX com adaptação: caminhada no lugar da corrida e sem saltos no início. Muita gente começa pela musculação umas semanas antes, pra dar base.' },
  { id: 'asma', nome: 'Asma e bronquite', re: re('asma|asmatic[oa]s?|bronquite|dpoc|enfisema|bombinha'),
    t: 'Quem tem asma ou bronquite controlada pode treinar e costuma ganhar fôlego com o tempo. Traga a bombinha, se o médico receitou, e faça um aquecimento mais longo. Em dia de crise ou chiado, não treine. Avise o professor onde fica a bombinha.',
    a: 'Cross e HYROX puxam bastante o fôlego, então comece com a asma controlada, aquecimento longo e ritmo menor. Se chiar ou apertar o peito, pare e use o que o médico orientou.' },
  { id: 'hernia-abdominal', nome: 'Hérnia na barriga ou virilha', lib: 1, re: re('hernia (?:umbilical|inguinal|abdominal|incisional|epigastrica|na barriga|na virilha|no umbigo)'),
    t: 'Hérnia na barriga ou na virilha pede avaliação do médico antes, porque fazer força aumenta a pressão bem ali. Muita gente treina com carga leve até tratar, mas quem diz isso é ele. Se ela ficar dura, muito dolorida ou não voltar pro lugar, vá ao pronto-socorro.' },
  { id: 'refluxo', nome: 'Gastrite e refluxo', re: re('gastrite|refluxo|hernia de hiato|ulcera|azia'),
    t: 'Dá pra treinar. O que mais ajuda é não comer muito perto do treino, deixar umas 2 horas depois de refeição grande, e evitar exercício deitado ou de cabeça pra baixo quando estiver incomodando. Se a dor for forte ou frequente, procure o médico.' },
  { id: 'hernia-disco', nome: 'Hérnia de disco e ciático', r: 'l', re: re('hernia(?:s)?|protrus\\w+|abaulamento|ciatic[oa]|l[345] ?[ls]?[1-5]|compressao (?:de|do|no) nervo'),
    t: 'Ter hérnia de disco não quer dizer ficar parado: na maioria dos casos, fortalecer o abdômen, os glúteos e as costas ajuda. O ideal é o médico ou fisioterapeuta liberar, e o professor começar com máquina e carga leve, sem peso sobre a coluna no início. Em crise de dor, espere passar.',
    m: 'No começo costumam ficar de fora o agachamento com barra, o levantamento terra e dobrar o tronco com peso. Entram leg press com amplitude confortável, puxadas, remada com apoio e prancha. Se a dor descer pela perna, der dormência ou perda de força, pare e procure o médico. Se perder o controle da urina ou do intestino, é pronto-socorro.',
    a: 'Com hérnia, Cross e HYROX ficam pra depois de estar sem crise, liberado e com a base feita na musculação. Terra, saltos e corrida são os que mais costumam incomodar.' },
  { id: 'artrose', nome: 'Artrose', re: re('artrose|osteoartrite|desgaste (?:\\w+ ){0,2}(?:joelho|quadril|articula\\w+|cartilagem|osso|coluna)|condropatia'),
    t: 'Na artrose, fortalecer os músculos é das coisas que mais ajudam: tira carga da articulação e alivia a dor com o tempo. Começa leve, no movimento que não dói, e sobe devagar. Um incômodo pequeno que some logo é aceitável. Dor que dura até o dia seguinte é sinal de reduzir.',
    m: 'Funcionam bem as máquinas, a bicicleta e os exercícios com amplitude confortável. Impacto repetido, como salto e corrida, entra só se não piorar. Avise o professor qual é a articulação, pra ele adaptar.', a: ADAPTA },
  { id: 'reumatica', nome: 'Artrite e doenças reumáticas', lib: 1, re: re('artrite|reumat\\w+|lupus|espondilite|gota|psoriatica'),
    t: 'Dá pra treinar na maior parte do tempo, e a força protege as articulações. O segredo é respeitar as fases: em crise, com a articulação quente e inchada, descanse; fora dela, carga leve subindo aos poucos. Peça a liberação do reumatologista e avise o professor.' },
  { id: 'fibromialgia', nome: 'Fibromialgia', re: re('fibromialgia'),
    t: 'Na fibromialgia, exercício é um dos tratamentos que mais ajudam, só que o começo precisa ser bem leve. Melhor pouco e sempre do que muito num dia só. É normal sentir um pouco mais no início, e a carga sobe devagar. Avise o professor, pra ele dosar com você.',
    m: 'Comece com 2 dias por semana, poucos exercícios e peso leve. Nos dias ruins, faça metade em vez de faltar. Se a dor aumentar por mais de 2 dias, o treino foi demais e a gente reduz.', a: 'Pra começar, Cross e HYROX costumam ser puxados demais na fibromialgia. O caminho mais tranquilo é musculação leve, e depois, se estiver bem, experimentar num ritmo adaptado.' },
  { id: 'osteoporose', nome: 'Osteoporose', lib: 1, re: re('osteoporose|osteopenia'),
    t: 'Musculação é uma das melhores coisas pra osteoporose, porque a carga estimula o osso e o músculo evita quedas. Precisa da orientação do médico e de começar com técnica bem ensinada. No início ficam de fora dobrar ou torcer a coluna com peso e o risco de queda.' },
  { id: 'cancer', nome: 'Câncer', lib: 1, re: re('cancer|quimioterapia|quimio|radioterapia|tumor|oncolog\\w+|mastectomia'),
    t: 'Exercício costuma ajudar durante e depois do tratamento, principalmente no cansaço e na força. Tudo começa com a liberação do oncologista, que sabe a fase e os cuidados, como imunidade baixa ou um braço que não pode pegar peso. Com isso, o professor monta algo no seu ritmo.' },
  { id: 'epilepsia', nome: 'Epilepsia', lib: 1, re: re('epilep\\w+|convuls\\w+'),
    t: 'Com a epilepsia controlada e o médico de acordo, em geral dá pra treinar. O cuidado é não treinar sem ninguém por perto e preferir máquinas a barra livre sobre o corpo e à esteira rápida. Avise o professor como são as crises e o que fazer.' },
  { id: 'trombose', nome: 'Trombose', lib: 1, re: re('trombose|embolia|anticoagulante'),
    t: 'Quem tem ou teve trombose só treina com liberação do médico, que define quando e quanto. Usando anticoagulante, o cuidado maior é com pancada e queda. Uma perna que incha, esquenta e dói de repente, ou falta de ar súbita, é caso de pronto-socorro.' },
  { id: 'varizes', nome: 'Varizes', re: re('varizes|vasinhos?|ma circulacao'),
    t: 'Varizes não impedem treinar, e trabalhar a panturrilha até ajuda o sangue a voltar. Evite só ficar muito tempo parado em pé e prender a respiração com carga alta. Se houver dor forte, inchaço em uma perna só ou ferida, passe no médico antes.' },
  { id: 'renal', nome: 'Rins', lib: 1, re: re('renal|renais|rins|rim|hemodialise|creatinina'),
    t: 'Problema nos rins pede conversa com o nefrologista antes, porque muda a intensidade e a quantidade de água. Liberado, um treino leve a moderado costuma ajudar na força e na disposição. Não use suplemento por conta própria, nem creatina nem proteína, sem ele saber.' },
  { id: 'figado', nome: 'Fígado', re: re('gordura no figado|esteatose|hepat\\w+|cirrose|problemas? (?:no|de) figado'),
    t: 'Na gordura no fígado, treinar toda semana e cuidar da alimentação são a base do tratamento, e tanto musculação quanto aeróbico funcionam. Se for hepatite, cirrose ou se houver muito cansaço, peça antes a liberação do médico.' },
  { id: 'olhos', nome: 'Glaucoma e retina', lib: 1, re: re('glaucoma|retina|retinopatia'),
    t: 'Com glaucoma ou problema na retina, pergunte ao oftalmologista antes. Prender a respiração, carga muito alta e ficar de cabeça pra baixo aumentam a pressão no olho. Liberado, dá pra treinar com carga moderada, respirando sempre.' },
  { id: 'neuro', nome: 'Doenças neurológicas', lib: 1, re: re('parkinson|esclerose multipla|alzheimer|neuropatia|paralisia'),
    t: 'Exercício ajuda a manter força, equilíbrio e autonomia nesses casos. Precisa da liberação do médico, e o fisioterapeuta pode dizer o que priorizar. O treino usa exercícios estáveis, descanso maior e alguém por perto.' },
  { id: 'imunidade', nome: 'Transplante e HIV', lib: 1, re: re('transplant\\w+|hiv|soropositiv[oa]|imunossupress\\w+'),
    t: 'Em geral dá pra treinar e faz bem, com o acompanhamento em dia e a liberação do médico. Começa leve e sobe aos poucos. Isso fica entre você e o professor, só para ele cuidar melhor do seu treino.' },
  { id: 'labirintite', nome: 'Labirintite e tontura', re: re('labirint\\w+|vertigem|tonturas?|tont[oa]'),
    t: 'Em dia de tontura ou crise de labirintite, não treine. Fora da crise dá pra treinar, dando preferência a exercícios sentados e com apoio, sem girar ou abaixar a cabeça rápido. Se a tontura é nova, frequente ou aparece no esforço, veja com o médico antes.' },
  { id: 'desmaio', nome: 'Desmaio', lib: 1, re: re('desmai\\w+|apaguei'),
    t: 'Desmaio, principalmente durante o esforço, precisa de avaliação médica antes de treinar, mesmo que tenha sido uma vez só. Pode ser algo simples, como jejum ou calor, mas é bom ter certeza. Se acabou de acontecer, ou veio com dor no peito ou confusão, ligue 192.' },
  { id: 'falta-de-ar', nome: 'Falta de ar', lib: 1, re: re('falta de ar|sem ar'),
    t: 'Ficar ofegante no treino é normal. Falta de ar em repouso, num esforço pequeno ou que apareceu agora, não é: passe no médico antes de treinar. Se for forte neste momento, ou vier com dor no peito, ligue 192.' },
  { id: 'enxaqueca', nome: 'Dor de cabeça e enxaqueca', re: re('enxaqueca|dor(?:es)? (?:forte )?(?:de|na) cabeca|cefaleia'),
    t: 'Em dia de crise, descanse. Fora dela, treinar com regularidade costuma ajudar. Beba água, não venha em jejum, aqueça bem e não prenda a respiração na força. Se a dor de cabeça vier forte e de repente durante o esforço, pare e procure atendimento.' },
  { id: 'mental', nome: 'Ansiedade, depressão e insônia', re: re('ansiedade|crises? de panico|sindrome do panico|depressao|depressiv[oa]|burnout|insonia'),
    t: 'Que bom que você me contou. Mexer o corpo costuma ajudar no humor, no sono e na ansiedade, junto com o tratamento, sem substituir. Vale começar pequeno, com 2 dias por semana e um horário que você consiga manter. O professor pode te acompanhar nos primeiros treinos, se você preferir.',
    m: 'Se um dia for difícil, venha e faça só 15 minutos: já conta. Coração acelerado no treino é normal, e o ritmo pode baixar quando quiser. E se as coisas pesarem, o CVV atende de graça no 188, a qualquer hora.', a: 'Dá pra fazer, sim. A turma ajuda muita gente a se animar. Se o coração acelerado te assusta, comece num ritmo leve e avise o professor.' },
  { id: 'neurodiv', nome: 'TDAH e autismo', re: re('tdah|autis\\w+|tea'),
    t: 'Não impede em nada, e o exercício costuma ajudar no foco e no bem-estar. Conte pro professor o que facilita pra você: treino curto e direto, horário mais vazio, menos barulho. Assim ele adapta o jeito de orientar.' },
  { id: 'anemia', nome: 'Anemia', re: re('anemi\\w+|ferro baixo|ferritina'),
    t: 'Com anemia o fôlego acaba antes, então o treino fica leve até tratar a causa com o médico. Se estiver forte, com tontura, palpitação ou muito cansaço, espere ele liberar. Conforme os exames melhoram, a carga sobe.' },
  { id: 'hormonal', nome: 'Endometriose, ovário policístico e menopausa', re: re('endometriose|ovarios? policisticos?|sop|menopausa|climaterio'),
    t: 'Dá pra treinar, e faz diferença: musculação ajuda na força, no metabolismo e na disposição. Nos dias de mais dor ou cansaço, diminua a carga em vez de parar de vez. O tratamento segue com o ginecologista, e o professor ajusta o treino ao seu momento.' },
  { id: 'colica', nome: 'Cólica e menstruação', re: re('colicas?|menstrua\\w+|tpm'),
    t: 'Pode treinar menstruada, sem problema, e muita gente sente alívio da cólica. Se o dia estiver ruim, faça um treino mais leve. Só cólica que derruba todo mês merece uma conversa com o ginecologista.' },
  { id: 'infeccao', nome: 'Gripe, febre e infecção', re: re('gripe|gripad[oa]|resfriad[oa]|resfriado|febre|covid|dengue|virose|pneumonia|sinusite|infecc\\w+'),
    t: 'Com febre, dor no corpo ou infecção, o melhor treino é descansar: treinar assim atrasa a melhora e passa pra turma. Volte quando estiver sem febre e se sentindo bem, com uns dois treinos mais leves. Depois de dengue, covid forte ou pneumonia, espere o médico liberar.' },
  { id: 'fratura', nome: 'Fratura', lib: 1, re: re('fratur\\w+|quebrei (?:o|a|um|uma|meu|minha) (?:\\w+ )?(?:pe|perna|braco|mao|dedo|punho|clavicula|costela|tornozelo|osso)|de gesso|engessad[oa]'),
    t: 'Osso quebrado precisa do ok do ortopedista antes de pegar carga ali. Muitas vezes dá pra treinar o resto do corpo enquanto isso, se ele concordar. Na volta, começa leve pra recuperar força e movimento, de preferência junto com a fisioterapia.' },
  { id: 'cirurgia', nome: 'Cirurgia', lib: 1, re: re('cirurgia|cirurgias|operei|operad[oa]|pos operatorio|silicone|lipo|lipoaspiracao|abdominoplastia|protese'),
    t: 'Depois de cirurgia, quem dá a data pra voltar é o cirurgião, porque depende do que foi feito e da cicatrização. Peça por escrito o que pode e o que não pode. Com isso, o professor começa leve e, muitas vezes, já trabalha as outras partes do corpo.',
    m: 'Enquanto não libera, não vale adiantar, mesmo sem dor. Na volta, os primeiros treinos são curtos e com pouco peso. Dor forte, inchaço, vermelhidão ou secreção na cicatriz: pare e fale com o médico.' },
  { id: 'joelho', nome: 'Joelho', r: 'j', re: new RegExp(em('joelhos?').source + '|\\b(?:condromalacia|menisco|lca|ligamento cruzado|patela|patelar)\\b'),
    t: 'Dor no joelho não precisa parar tudo. Quase sempre dá pra adaptar, e fortalecer coxa e glúteo costuma aliviar. Por enquanto, evite salto, corrida e agachar fundo, e fique no movimento que não dói. Se está inchado, travando ou falseando, passe no ortopedista antes.',
    m: 'Costumam ir bem: leg press com amplitude curta, flexora, glúteo e bicicleta. Extensora pesada, afundo e agachamento fundo são os que mais incomodam. Dor leve que some no mesmo dia é aceitável, e se piorar no dia seguinte, diminua.', a: ADAPTA },
  { id: 'ombro', nome: 'Ombro', r: 'o', re: new RegExp(em('ombros?').source + '|\\b(?:manguito|labrum|capsulite)\\b'),
    t: 'Com dor no ombro, dá pra seguir treinando com ajuste. Deixe de lado por enquanto o que levanta o braço acima da cabeça e o supino pesado, e capriche nas costas, que dão apoio ao ombro. Se dói à noite, perdeu força ou veio de uma pancada, procure o ortopedista.',
    m: 'Costumam ir bem as remadas, a puxada com pegada neutra e o crucifixo inverso leve, com o cotovelo perto do corpo. Desenvolvimento, supino com barra e elevação lateral alta voltam aos poucos, quando não doer.', a: 'No Cross e no HYROX tem bastante coisa acima da cabeça, como wall ball. Avise o professor antes, que ele troca o movimento. Se doer, pare.' },
  { id: 'coluna', nome: 'Coluna, lombar e pescoço', r: 'l', re: new RegExp(em('coluna|costas|lombar|cervical|pescoco|nas cadeiras').source + '|\\b(?:lombalgia|cervicalgia|escoliose|lordose|hiperlordose|cifose|bico de papagaio|espondilo\\w+|torcicolo|(?:travei|travou|travada) (?:a |as )?(?:coluna|costas|lombar))\\b'),
    t: 'Dor nas costas é bem comum, e ficar totalmente parado costuma atrapalhar mais do que ajudar. Dá pra treinar no que não dói, com máquina e carga leve, fortalecendo abdômen, glúteo e costas. Se a dor é forte, veio de uma queda ou desce pela perna com dormência, veja o médico antes.',
    m: 'Por enquanto, evite agachamento com barra, terra e dobrar o tronco com peso. Entram bem leg press confortável, puxada, remada com apoio e prancha. Se perder força na perna ou o controle da urina ou do intestino, é pronto-socorro.', a: 'Cross e HYROX têm terra, saltos e corrida, que mexem bastante com a coluna. Melhor passar a crise e fazer uma base na musculação primeiro. Depois, dá pra entrar com o professor adaptando.' },
  { id: 'quadril', nome: 'Quadril e virilha', re: new RegExp(em('quadril|quadris|virilha|bacia|gluteos?|bunda').source + '|\\bpubalgia\\b'),
    t: 'Dor no quadril ou na virilha costuma pedir uns dias sem salto, corrida e abertura grande de perna. Dá pra treinar a parte de cima e fazer pernas na amplitude que não dói. Se você está mancando, ou se dura mais de duas semanas, passe no ortopedista ou fisioterapeuta.', a: ADAPTA },
  { id: 'tornozelo', nome: 'Pé, tornozelo e canela', re: new RegExp(em('tornozelos?|pes?|calcanhar|canelas?|panturrilhas?|dedao', DOI).source + '|\\b(?:fascite|esporao|canelite|entorse|tendao de aquiles)\\b'),
    t: 'Com dor no pé ou no tornozelo, segure corrida e salto por enquanto e treine o que não apoia tanto ali: parte de cima, máquinas sentado, bicicleta se não doer. Se inchou muito ou não consegue pisar, precisa de médico pra ver se não quebrou.', a: 'Cross e HYROX têm corrida e salto, que são o que mais incomoda pé e tornozelo. Avise o professor, que dá pra trocar por remo ou bike.' },
  { id: 'braco', nome: 'Cotovelo, punho e mão', re: new RegExp(em('cotovelos?|punhos?|pulsos?|maos?|antebraco|bracos?|dedos?', DOI).source + '|\\b(?:tunel do carpo|epicondilite)\\b'),
    t: 'Dor no cotovelo, punho ou mão geralmente melhora diminuindo por um tempo o que exige pegada forte. Dá pra manter pernas e abdômen e trocar a barra por máquina ou pegada neutra. Se tem formigamento, perda de força ou não melhora em duas semanas, procure o médico.' },
  { id: 'tendao', nome: 'Tendinite e bursite', re: re('tendinite|tendinopatia|tendao|bursite'),
    t: 'Na tendinite e na bursite, o caminho não é parar tudo, e sim tirar o que piora e fortalecer aos poucos. Movimento lento, carga leve e sem insistir na dor. Conte pro professor onde é. Se já dura semanas, uma fisioterapia resolve melhor do que só esperar.', a: ADAPTA },
  { id: 'musculo', nome: 'Distensão, contratura e câimbra', re: re('distens\\w+|estiramento|estirei|contratura|fisgada|caimbras?|rompi o musculo'),
    t: 'Se foi uma fisgada, pare de forçar esse músculo por uns dias e treine o resto. A volta é com carga leve, sem dor. Se ficou roxo, inchou ou você não consegue usar o músculo, passe no médico. Já câimbra solta costuma vir de cansaço: hidrate, aqueça e suba a carga aos poucos.' },
  { id: 'muscular', nome: 'Dor depois do treino', re: /\b(?:dor(?:es)? muscular(?:es)?|(?:dor(?:es)?|doi|doendo|dolorid[oa]|quebrad[oa])\b(?: \w+){0,4} (?:depois|apos|do|de ontem|dia seguinte)\b(?: \w+){0,2}\b(?:treino|treinar|academia|seguinte)|(?:tod[oa]|muito|bem) (?:dolorid[oa]|moid[oa]))\b/,
    t: 'Dor muscular de um a três dias depois do treino é normal, ainda mais no começo ou quando muda a série. Dá pra treinar outro grupo, ou o mesmo bem leve. Dor aguda, numa articulação, ou que só piora, já é outra coisa: pare e fale com o professor. Se a urina ficar escura, vá ao médico.' },
  { id: 'caneta', nome: 'Remédio para emagrecer', re: re('ozempic|mounjaro|monjaro|wegovy|semaglutida|tirzepatida|saxenda|liraglutida'),
    t: 'Usando esses remédios com receita, a musculação fica ainda mais importante, porque ajuda a não perder músculo junto com o peso. Venha alimentado e hidratado, já que a fome diminui, e comece com calma se tiver enjoo. Dose e uso são só com o seu médico.' },
  { id: 'anabolizante', nome: 'Anabolizantes', re: re('anaboliz\\w+|esteroides?|trembolona|oxandrolona|durateston|deca durabolin|stanozolol|testosterona|ciclar|ciclo de bomba'),
    t: 'A gente não indica nem orienta o uso de anabolizante. O risco pro coração, fígado e hormônios é real, e reposição só existe com diagnóstico e receita médica. Dá pra evoluir muito com treino bem montado, comida e sono. Se você já usa, faça exames e conte pro médico.' },
  { id: 'idade', nome: 'Pessoa idosa', re: /\b(?:idos[oa]s?|terceira idade|(?:6[5-9]|[789]\d) anos)\b/,
    t: 'Nunca é tarde pra começar, e a musculação é das melhores escolhas nessa fase: dá força, equilíbrio e ajuda a evitar quedas. O ideal é passar antes pelo médico, trazer a lista de remédios e começar leve, com o professor por perto.', a: 'Pra começar, a musculação é um caminho mais seguro. Cross e HYROX podem vir depois, adaptados, com o ok do médico e uma boa base de força.' },
  { id: 'remedio', nome: 'Uso de remédio', re: re('tomo (?:um )?(?:remedios?|medicamentos?|medicacao)|remedio controlado|remedio continuo|uso continuo|betabloqueador|losartana|atenolol|propranolol|metformina|corticoide'),
    t: 'Tomar remédio não costuma impedir o treino, mas alguns mexem com pressão, batimento ou açúcar no sangue. Pergunte ao médico se o seu muda alguma coisa no exercício, não pare por conta própria e conte pro professor o que toma.' }
];
const ONDE = { id: 'onde', re: re(DOI), t: 'Poxa! Me conta onde é a dor: joelho, ombro, coluna ou outro lugar? E faz quanto tempo?' };
const OUTRO = { id: 'outro', passa: true, re: re('doencas?|sindrome|diagnostic\\w+|laudo|(?:problema|condicao|questao) de saude|hemofilia|(?:meu|minha) (?:medic[oa]|cardiologista|ortopedista|fisioterapeuta|reumatologista) (?:me )?\\w+|deficiencia (?:fisica|visual|auditiva|motora)|cadeirante|amputad[oa]'),
  t: 'Valeu por me contar. Nesse caso eu prefiro não te orientar no chute: o certo é a liberação do seu médico e uma conversa com o professor, que adapta o treino. Já chamei alguém da equipe pra falar com você por aqui.' };
const VARIOS = 'Como é mais de uma coisa junto, o caminho mais seguro é levar tudo isso ao médico e pedir uma liberação por escrito. Com ela, o professor monta o treino certo pra você.';
const TODOS = [...URGENTE, ...TEMAS, ONDE, OUTRO], POR = Object.fromEntries(TODOS.map(x => [x.id, x]));

/* "nao tenho pressao alta", "sem dor no joelho": nao e queixa */
const NEGA = /(?:\bnao (?:tenho|sinto|tem|sou|estou|to|tive|e|ha)|\bnunca (?:tive|senti|tivemos)|\bsem|\bnem|\bnenhum\w*)(?: (?:mais|nenhum\w*|problemas?|de|um|uma|muita|qualquer|historico|com|dor|no|na|o|a)){0,4} ?$/;
function casa(x, n) {
  const g = new RegExp(x.re.source, 'g'); let m;
  while ((m = g.exec(n))) { if (!NEGA.test(n.slice(0, m.index))) return true; if (!m[0]) break; }
  return false;
}
/* Pedacos da mensagem: so o pedaco que fala de saude e escondido, para a IA ainda responder o resto. */
const PARTE = /([.!?;,\n]+|\s+mas\s+|\s+e\s+(?=(?:quanto|qual|quais|queria|quero|gostaria|tem|voc[eê]s?|vcs?|aceita|como|onde|que)\b))/i;
const falaSaude = t => { const n = norm(t); return TODOS.some(x => casa(x, n)); };
const MASCARA = '[falou de uma questão de saúde]';
function semSaude(t) {
  if (!falaSaude(t)) return t;
  const p = String(t).split(PARTE).map((x, i) => i % 2 || !falaSaude(x) ? x : (/^\s/.test(x) ? ' ' : '') + MASCARA).join('');
  return falaSaude(p.split(MASCARA).join(' , ')) ? MASCARA : p; // a queixa atravessava a virgula
}
const NEGOCIO = /\b(?:quanto (?:custa|e|fica|sai|ta)|valor(?:es)?|precos?|planos?|horarios?|que horas|wellhub|hub|gympass|total ?pass|matricul\w*|endereco|onde fica|estaciona\w*|pix|cartao|experimental|agendar|marcar|abre|fecha|descontos?|mensalidade)\b/;
/* sobra pergunta sobre a academia depois de tirar a parte de saude */
const temResto = t => NEGOCIO.test(norm(semSaude(t).split(MASCARA).join(' ')));
const alto = n => /\b(?:cross|crossfit|hyrox)\b/.test(n), pil = n => /\bpilates\b/.test(n);

/* O que responder. ult: { id, usou } do ultimo assunto de saude da conversa. Devolve null se a mensagem nao e sobre saude. */
function responde(t, ult = null) {
  let n = norm(t), ids = [];
  const u = URGENTE.find(x => casa(x, n)); if (u) return { id: u.id, texto: u.t, passa: true, urgente: true };
  let l = TEMAS.filter(x => casa(x, n));
  if (!l.length && ult?.id === 'onde') { l = TEMAS.filter(x => casa(x, 'dor no ' + n)); if (!l.length && n.split(' ').length <= 8 && !NEGOCIO.test(n)) return { id: 'outro', texto: OUTRO.t, passa: true }; }
  /* o mais especifico primeiro: "artrose no joelho" e artrose, "cirurgia no joelho" e cirurgia, mas a regiao vai para o montador */
  const r = l.map(x => x.r).filter(Boolean); if (l.length > 1) l = l.filter(x => !['remedio', 'idade'].includes(x.id));
  if (l.some(x => ['muscular', 'musculo', 'tendao', 'artrose', 'reumatica', 'cirurgia', 'fratura', 'hernia-disco', 'hernia-abdominal', 'cancer', 'bariatrica'].includes(x.id))) l = l.filter(x => !['joelho', 'ombro', 'coluna', 'quadril', 'tornozelo', 'braco'].includes(x.id));
  if (l.some(x => ['bariatrica', 'pos-parto', 'coracao', 'cancer'].includes(x.id))) l = l.filter(x => x.id !== 'cirurgia');
  if (l.some(x => x.id === 'coracao')) l = l.filter(x => x.id !== 'remedio');
  ids = l.map(x => x.id);
  if (ids.length > 2) return { id: ids[0], ids, texto: VARIOS, regiao: r };
  if (ids.length) {
    const x = l[0], esporte = alto(n) ? x.a || (x.lib ? SOLIB : ADAPTA) : pil(n) ? x.p || (x.lib ? PILLIB : PIL) : '';
    return { id: x.id, ids, texto: [...l.map(y => y.t), ...(l.length === 1 ? [esporte] : [])].filter(Boolean).join('\n\n'), regiao: r, usou: ['t', alto(n) && 'a', pil(n) && 'p'].filter(Boolean) };
  }
  if (casa(OUTRO, n)) return { id: 'outro', texto: OUTRO.t, passa: true };
  if (casa(ONDE, n)) return { id: 'onde', texto: ONDE.t, usou: ['t'] };
  /* continuacao: "e cross, posso?", "o que devo evitar?" */
  const x = ult && TEMAS.find(y => y.id === ult.id);
  if (x && !NEGOCIO.test(n) && n.split(' ').length <= 14 && /\b(?:posso|pode|podemos|da pra|da para|faz mal|piora|perigos\w+|risco|evitar|evito|melhor|indicad[oa]|recomend\w+|que exercicios?|quais exercicios?|qual exercicio|qual treino|cuidados?|liberad[oa]|liberacao|e (?:o |a |no |na )?(?:cross|crossfit|hyrox|pilates|musculacao|corrida|esteira))\b/.test(n)) {
    const usou = ult.usou || [], k = alto(n) ? 'a' : pil(n) ? 'p' : 'm', txt = { a: x.a || (x.lib ? SOLIB : ADAPTA), p: x.p || (x.lib ? PILLIB : PIL), m: x.m || (x.lib ? 'O que dá pra adiantar é isto: leve, sem dor e sem prender a respiração. O que pode e o que não pode no seu caso, quem define é o médico, e o professor monta em cima do que ele liberar.' : 'De modo geral: carga leve, movimento sem dor e subida aos poucos. O professor vê com você, na hora, o que trocar.') }[k];
    return usou.includes(k) ? { id: x.id, texto: 'Pra ir além disso, é melhor o professor te ver de perto. Já chamei alguém da equipe pra continuar com você por aqui.', passa: true } : { id: x.id, ids: [x.id], texto: txt, regiao: x.r ? [x.r] : [], usou: [...usou, k] };
  }
  return null;
}
module.exports = { responde, semSaude, falaSaude, temResto, URGENTE, TEMAS, ONDE, OUTRO, VARIOS, POR, MASCARA, ADAPTA, SOLIB, PIL, PILLIB };
