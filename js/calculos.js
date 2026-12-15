/* =========================================================================
   Cálculos. Funções puras: recebem o estado, devolvem números. Não leem
   localStorage, não tocam na tela — é o que torna possível testar tudo isso
   com `npm test`, sem navegador.

   A regra que guia o arquivo inteiro: TRANSFERÊNCIA NÃO É GASTO. Passar
   dinheiro do Banco A para o Banco B muda o saldo dos dois, mas o total do
   mês em "saiu" continua igual. Errar isso é o jeito mais fácil de um app
   de gastos mentir para o dono.
   ========================================================================= */

import { simplificar, valor as textoDoValor, dataCurta, deslocarMes, limitesDoMes, somarDias, diasEntre } from './formato.js';

/** Quanto o lançamento mexe no saldo DESTA conta. Positivo entra, negativo sai. */
export function efeitoNaConta(lancamento, contaId) {
  if (lancamento.tipo === 'entrada' && lancamento.contaId === contaId) {
    return lancamento.valor;
  }
  if (lancamento.tipo === 'saida' && lancamento.contaId === contaId) {
    return -lancamento.valor;
  }
  if (lancamento.tipo === 'transferencia') {
    if (lancamento.contaId === contaId) return -lancamento.valor;
    if (lancamento.contaDestinoId === contaId) return lancamento.valor;
  }
  return 0;
}

/**
 * Saldo da conta somando tudo até `ateISO` (inclusive), partindo do saldo
 * inicial informado no cadastro. Sem `ateISO`, soma o histórico inteiro.
 */
export function saldoDaConta(estado, contaId, ateISO) {
  const conta = estado.contas.find((c) => c.id === contaId);
  if (!conta) return 0;
  return estado.lancamentos.reduce(
    (soma, l) => (ateISO && l.data > ateISO ? soma : soma + efeitoNaConta(l, contaId)),
    conta.saldoInicial || 0
  );
}

/**
 * Três lugares onde o dinheiro pode estar, e eles respondem perguntas
 * diferentes:
 *
 *   'conta'   -> banco: o que dá para gastar hoje
 *   'cartao'  -> cartão de crédito: o que se deve (saldo negativo)
 *   'reserva' -> caixinha: o que existe mas está separado de propósito
 *
 * Registro antigo, gravado antes de os outros dois existirem, conta como
 * banco.
 */
export function tipoDaConta(conta) {
  const tipo = conta && conta.tipo;
  return tipo === 'cartao' || tipo === 'reserva' ? tipo : 'conta';
}

/**
 * [{conta, saldo}] na ordem de cadastro, mais o total somado. Passando
 * `tipo`, devolve só os bancos ou só os cartões — que é o que separa
 * "quanto eu tenho" de "quanto eu devo". Somar os dois num número só diria
 * quanto sobraria se a fatura fosse paga hoje, que é outra pergunta.
 */
export function saldos(estado, ateISO, tipo) {
  const linhas = [...estado.contas]
    .filter((c) => !tipo || tipoDaConta(c) === tipo)
    .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
    .map((conta) => ({ conta, saldo: saldoDaConta(estado, conta.id, ateISO) }));
  return { linhas, total: linhas.reduce((s, l) => s + l.saldo, 0) };
}

/**
 * Quanto se deve nos cartões, como número positivo. O saldo de um cartão é
 * negativo (dívida); um cartão com saldo positivo é fatura paga a mais e não
 * vira "dívida negativa".
 */
export function faturaEmAberto(estado, ateISO) {
  return saldos(estado, ateISO, 'cartao').linhas
    .reduce((soma, l) => soma - Math.min(l.saldo, 0), 0);
}

/**
 * A fatura fechada que está esperando pagamento, e quanto falta dela.
 *
 * O ciclo do cartão: as compras de um mês fecham no último dia dele e são
 * cobradas no dia combinado do mês seguinte (no caso dele, dia 10). Então,
 * em qualquer data, a fatura pendente é sempre a que fechou no fim do mês
 * PASSADO — compras deste mês já pertencem à próxima.
 *
 * `pago` conta só as transferências feitas DEPOIS do fechamento: um
 * pagamento anterior a ele já está embutido no saldo daquela data, e contar
 * duas vezes faria a fatura parecer quitada antes da hora.
 *
 * Devolve null quando a conta não é cartão — quem pergunta não precisa
 * checar antes.
 */
export function faturaAVencer(estado, contaId, hoje) {
  const conta = estado.contas.find((c) => c.id === contaId);
  if (!conta || tipoDaConta(conta) !== 'cartao') return null;

  // Entre 1 e 28: dia 29, 30 ou 31 não existe em todo mês, e uma data que
  // some em fevereiro é pior que uma data aproximada.
  const dia = Math.min(Math.max(Number(conta.diaVencimento) || 10, 1), 28);

  const [ano, mes] = String(hoje).split('-').map(Number);
  const mm = String(mes).padStart(2, '0');
  const vencimento = `${ano}-${mm}-${String(dia).padStart(2, '0')}`;

  // Último dia do mês anterior: é quando a fatura que vence agora fechou.
  const anterior = new Date(ano, mes - 1, 0);
  const fechamento = [
    anterior.getFullYear(),
    String(anterior.getMonth() + 1).padStart(2, '0'),
    String(anterior.getDate()).padStart(2, '0'),
  ].join('-');

  const devido = Math.max(0, -saldoDaConta(estado, contaId, fechamento));

  const pago = estado.lancamentos
    .filter((l) => l.tipo === 'transferencia'
      && l.contaDestinoId === contaId
      && l.data > fechamento
      && l.data <= hoje)
    .reduce((soma, l) => soma + l.valor, 0);

  return {
    conta,
    fechamento,
    vencimento,
    devido,
    pago,
    falta: Math.max(0, devido - pago),
  };
}

/** Todas as faturas que ainda esperam pagamento, para a tela avisar. */
export function faturasAVencer(estado, hoje) {
  return estado.contas
    .filter((c) => tipoDaConta(c) === 'cartao')
    .map((c) => faturaAVencer(estado, c.id, hoje))
    .filter((f) => f && f.falta > 0);
}

/**
 * O nome que o lançamento tem na tela.
 *
 * Mora aqui, e não no desenho, porque a busca precisa procurar exatamente o
 * que a pessoa LÊ. Transferir para um cartão se chama "Pagamento da fatura"
 * no extrato; se esse nome só existisse na hora de desenhar, procurar por
 * "fatura" não acharia nada — e quem procura não tem como saber que aquela
 * linha na verdade não tem descrição nenhuma.
 */
export function rotuloDoLancamento(estado, l) {
  if (l.descricao) return l.descricao;

  if (l.tipo === 'transferencia') {
    const destino = estado.contas.find((c) => c.id === l.contaDestinoId);
    return tipoDaConta(destino) === 'cartao'
      ? 'Pagamento da fatura'
      : 'Transferência entre bancos';
  }

  const categoria = estado.categorias.find((c) => c.id === l.categoriaId);
  return categoria ? categoria.nome : 'Sem categoria';
}

/* ============== o que subiu em relação ao mês passado ================== */

/* Quanto de alta já é notícia. Os dois juntos, não um ou outro: sozinha, a
   porcentagem grita por causa de R$ 8 numa categoria pequena, e sozinho, o
   valor cala num mês em que tudo subiu um pouco. */
const SUBIU_EM_PORCENTO = 0.2;
const SUBIU_EM_CENTAVOS = 3000;

/**
 * As categorias em que se gastou claramente mais que NO MÊS PASSADO.
 *
 * Comparava com a média dos três meses anteriores até 22/09/2026, quando ele
 * pediu mês a mês. A troca não é só de gosto: a média é uma conta que só o
 * app sabe fazer, e que por isso ninguém tem como conferir; "gastei mais que
 * mês passado?" ele checa virando a tela para o mês anterior.
 *
 * O preço dessa troca é honesto e vale dizer: um mês fora da curva vira dois
 * avisos — um quando sobe, outro quando desce de volta. A média amortecia
 * isso, ao custo de ninguém entender de onde saía o número.
 *
 * Categoria que não existia no mês passado fica de fora. Gasto que estreia
 * não "subiu": não havia de onde subir, e alardear todo gasto novo como
 * alta transformaria o aviso em lista de compras.
 */
export function categoriasQueSubiram(estado, ano, mes) {
  const { ano: a, mes: m } = deslocarMes(ano, mes, -1);
  const passado = new Map(porCategoria(estado, a, m).map((c) => [c.categoriaId, c.valor]));

  return porCategoria(estado, ano, mes)
    .filter((linha) => linha.categoriaId !== 'sem-categoria')
    .map((linha) => {
      const anterior = passado.get(linha.categoriaId) || 0;
      if (!anterior) return null;

      const aumento = linha.valor - anterior;
      if (aumento < SUBIU_EM_CENTAVOS || aumento < anterior * SUBIU_EM_PORCENTO) return null;

      return { ...linha, anterior, aumento, mesAnterior: { ano: a, mes: m } };
    })
    .filter(Boolean)
    .sort((x, y) => y.aumento - x.aumento);
}

/* ===================== o que falta classificar ========================= */

/**
 * Tira o "(parcela 3/12)" do fim do nome.
 *
 * Doze parcelas do mesmo curso são a MESMA compra, e perguntar a categoria
 * doze vezes rende doze vezes a mesma resposta. O sufixo continua no
 * lançamento, que é onde ele informa alguma coisa; some só de onde serve
 * para agrupar.
 */
export function semParcela(descricao) {
  return String(descricao || '').replace(/\s*\(parcela \d+\/\d+\)\s*$/i, '').trim();
}

/**
 * Os lançamentos sem categoria, juntados pelo nome.
 *
 * A importação da planilha antiga trouxe 154 lançamentos com a categoria
 * vazia, e classificar um por um é abrir 154 diálogos. Mas gasto de verdade
 * se repete pelo nome: "Mercado" aparece vinte vezes. Juntando pelo nome, o
 * mesmo trabalho vira uma dúzia de escolhas.
 *
 * Transferência fica de fora porque não tem categoria por definição — passar
 * dinheiro de um banco para o outro não é um gasto de nada.
 *
 * O tipo entra na chave porque as categorias são separadas em gasto e
 * entrada: um grupo misturado não teria uma lista de categorias para
 * oferecer.
 */
export function paraClassificar(estado, desde) {
  const grupos = new Map();

  for (const l of semCategoria(estado, desde)) {
    const nome = semParcela(l.descricao);
    const chave = `${l.tipo}|${simplificar(nome)}`;
    if (!grupos.has(chave)) {
      grupos.set(chave, {
        chave,
        tipo: l.tipo,
        rotulo: nome || 'Sem descrição',
        itens: [],
        valor: 0,
      });
    }
    const grupo = grupos.get(chave);
    grupo.itens.push(l);
    grupo.valor += l.valor;
  }

  // Maior grupo primeiro: é o que encolhe a fila mais rápido por toque.
  return [...grupos.values()]
    .sort((a, b) => b.itens.length - a.itens.length || b.valor - a.valor);
}

/**
 * Quantos lançamentos ainda esperam categoria, para o aviso dizer o número.
 *
 * `desde` é um carimbo ISO: com ele, só conta o que foi LANÇADO a partir
 * daquele instante. Serve para o aviso parar de cobrar os antigos sem que
 * eles sumam de lugar nenhum — ele decidiu em 23/11/2026 não classificar o
 * que ficou para trás, e cobrar todo mês uma coisa que não vai ser feita é
 * ruído, não lembrete.
 *
 * A comparação é por `criadoEm`, não pela data do lançamento: "a partir de
 * hoje" é sobre quando ele DIGITOU, e lançar hoje uma compra de semana
 * passada continua sendo trabalho de hoje. Registro sem `criadoEm` é antigo
 * por definição — o campo passou a existir depois dele.
 */
export function quantosSemCategoria(estado, desde) {
  return semCategoria(estado, desde).length;
}

function semCategoria(estado, desde) {
  return estado.lancamentos.filter((l) => {
    if (l.tipo === 'transferencia' || l.categoriaId) return false;
    if (!desde) return true;
    return Boolean(l.criadoEm) && String(l.criadoEm) >= String(desde);
  });
}

/* ====================== gastos que se repetem ========================= */

/**
 * Em que dia daquele mês o gasto repetido cai.
 *
 * Dia 31 num mês de 30 vira o último dia dele, que é o que a cobrança de
 * verdade faz — e não pula para o mês seguinte, como o `new Date` faria.
 */
export function dataDoRecorrente(recorrente, ano, mes) {
  const ultimo = new Date(ano, mes, 0).getDate();
  const dia = Math.min(Math.max(Number(recorrente.dia) || 1, 1), ultimo);
  return [
    ano,
    String(mes).padStart(2, '0'),
    String(dia).padStart(2, '0'),
  ].join('-');
}

/**
 * Os gastos que se repetem e ainda NÃO entraram no mês pedido.
 *
 * Três recusas, e cada uma existe por um motivo:
 *
 * - O que já foi lançado some. Quem marca isso é o `recorrenteId` gravado no
 *   lançamento; comparar por nome e valor erraria assim que o Spotify subisse
 *   de preço e ele corrigisse o valor na mão.
 * - O que ainda não chegou o dia espera. Lançar a Apple do dia 15 no dia 3
 *   faria o saldo mentir por doze dias, todo mês.
 * - O que é mais antigo que o cadastro nunca aparece. Sem isso, cadastrar o
 *   Spotify hoje e folhear para março ofereceria seis meses de Spotify que
 *   ele nunca pediu.
 */
export function recorrentesPendentes(estado, ano, mes, hoje) {
  const mm = String(mes).padStart(2, '0');
  const prefixo = `${ano}-${mm}`;

  const jaLancados = new Set(estado.lancamentos
    .filter((l) => l.recorrenteId && String(l.data).startsWith(prefixo))
    .map((l) => l.recorrenteId));

  return (estado.recorrentes || [])
    .filter((r) => r.ativo !== false)
    .filter((r) => !jaLancados.has(r.id))
    .filter((r) => !r.desde || prefixo >= r.desde)
    .filter((r) => estado.contas.some((c) => c.id === r.contaId))
    .map((r) => ({ recorrente: r, data: dataDoRecorrente(r, ano, mes) }))
    .filter((p) => p.data <= hoje)
    .sort((a, b) => a.data.localeCompare(b.data));
}

/** Quanto sai por mês, somado, entre os que estão ligados. */
export function totalDosRecorrentes(estado) {
  return (estado.recorrentes || [])
    .filter((r) => r.ativo !== false && r.tipo !== 'entrada')
    .reduce((soma, r) => soma + (r.valor || 0), 0);
}

/**
 * O mês do lançamento mais antigo — a fronteira do histórico.
 *
 * Sai do próprio dado, e não de uma data escrita no código: o dia em que
 * entrar histórico mais velho, a fronteira anda sozinha. Uma data fixa aqui
 * seria uma mentira esperando a hora de aparecer.
 *
 * Devolve null quando não há lançamento nenhum — aí não existe fronteira.
 */
export function primeiroMes(estado) {
  let menor = null;
  for (const l of estado.lancamentos) {
    const data = String(l.data || '');
    if (data && (!menor || data < menor)) menor = data;
  }
  if (!menor) return null;
  return { ano: Number(menor.slice(0, 4)), mes: Number(menor.slice(5, 7)) };
}

/** Lançamentos do mês, do mais recente para o mais antigo. */
export function lancamentosDoMes(estado, ano, mes, filtroContaId) {
  const prefixo = `${ano}-${String(mes).padStart(2, '0')}`;
  return estado.lancamentos
    .filter((l) => String(l.data).startsWith(prefixo))
    .filter((l) => !filtroContaId
      || l.contaId === filtroContaId
      || l.contaDestinoId === filtroContaId)
    .sort((a, b) => (a.data === b.data
      ? String(b.criadoEm || '').localeCompare(String(a.criadoEm || ''))
      : b.data.localeCompare(a.data)));
}

/**
 * Entrou / saiu / sobrou numa lista qualquer de lançamentos. Transferências
 * ficam de fora dos dois lados — é a regra do arquivo inteiro.
 */
export function totaisDe(lista) {
  let entrou = 0;
  let saiu = 0;
  for (const l of lista) {
    if (l.tipo === 'entrada') entrou += l.valor;
    else if (l.tipo === 'saida') saiu += l.valor;
  }
  return { entrou, saiu, sobrou: entrou - saiu, quantidade: lista.length };
}

/** Entrou / saiu / sobrou no mês. */
export function totaisDoMes(estado, ano, mes, filtroContaId) {
  return totaisDe(lancamentosDoMes(estado, ano, mes, filtroContaId));
}

/**
 * Busca em TODO o histórico, não só no mês aberto.
 *
 * É a razão de a busca existir: quem procura "veterinário" não lembra em que
 * mês foi — se lembrasse, folhearia. Uma busca presa ao mês devolveria vazio
 * justamente nas perguntas que valem a pena.
 *
 * Cada palavra digitada tem de aparecer em ALGUM pedaço do lançamento, não
 * todas no mesmo: "ifood nubank" acha o iFood pago no Nubank. O pedaço inclui
 * o valor escrito e a data em dia/mês, então "45,90" e "10/09" também acham.
 */
export function buscar(estado, termo, filtroContaId) {
  const palavras = simplificar(termo).split(/\s+/).filter(Boolean);
  if (!palavras.length) return [];

  const nomeDaConta = new Map(estado.contas.map((c) => [c.id, c.nome]));
  const nomeDaCategoria = new Map(estado.categorias.map((c) => [c.id, c.nome]));

  return estado.lancamentos
    .filter((l) => !filtroContaId
      || l.contaId === filtroContaId
      || l.contaDestinoId === filtroContaId)
    .filter((l) => {
      const palheiro = simplificar([
        rotuloDoLancamento(estado, l),
        nomeDaCategoria.get(l.categoriaId),
        nomeDaConta.get(l.contaId),
        nomeDaConta.get(l.contaDestinoId),
        textoDoValor(l.valor),
        dataCurta(l.data),
      ].filter(Boolean).join(' '));
      return palavras.every((palavra) => palheiro.includes(palavra));
    })
    .sort((a, b) => (a.data === b.data
      ? String(b.criadoEm || '').localeCompare(String(a.criadoEm || ''))
      : b.data.localeCompare(a.data)));
}

/** Gasto por categoria no mês, da maior para a menor, com o % do total. */
export function porCategoria(estado, ano, mes, filtroContaId, tipo = 'saida') {
  const lista = lancamentosDoMes(estado, ano, mes, filtroContaId)
    .filter((l) => l.tipo === tipo);
  const soma = new Map();
  for (const l of lista) {
    const chave = l.categoriaId || 'sem-categoria';
    soma.set(chave, (soma.get(chave) || 0) + l.valor);
  }
  const total = [...soma.values()].reduce((a, b) => a + b, 0);
  return [...soma.entries()]
    .map(([categoriaId, valor]) => ({
      categoriaId,
      categoria: estado.categorias.find((c) => c.id === categoriaId) || { nome: 'Sem categoria' },
      valor,
      fatia: total ? valor / total : 0,
    }))
    .sort((a, b) => b.valor - a.valor);
}

/** Gasto do mês por conta — para responder "qual banco puxou mais?". */
export function porConta(estado, ano, mes, tipo = 'saida') {
  return [...estado.contas]
    .map((conta) => ({
      conta,
      valor: lancamentosDoMes(estado, ano, mes)
        .filter((l) => l.tipo === tipo && l.contaId === conta.id)
        .reduce((s, l) => s + l.valor, 0),
    }))
    // Maior primeiro, como todo ranking do Resumo. Saía na ordem de cadastro
    // dos bancos, e aí a barra mais comprida podia aparecer por último — um
    // ranking que não ranqueia obriga a ler os números para saber a ordem,
    // que é justamente o trabalho que a barra deveria poupar.
    .sort((a, b) => b.valor - a.valor);
}

/**
 * A fatura do cartão, partida em duas: o que se repete todo mês (assinatura,
 * curso, cabelo) e o que foi de ocasião.
 *
 * Esta divisão existe SÓ no cartão de crédito, e isso não é limitação: é a
 * pergunta que o cartão cria. A fatura chega fechada, e o que interessa é
 * saber qual parte dela vem de novo no mês que vem. Gasto em conta corrente
 * é gasto, e ponto.
 *
 * O rótulo é do lançamento, não da categoria: no mesmo cartão, "Ifood"
 * pode ser a assinatura mensal num mês e um pedido avulso no outro.
 */
export function naturezaDoLancamento(lancamento) {
  return lancamento && lancamento.natureza === 'corrente' ? 'corrente' : 'esporadico';
}

export function porNatureza(estado, ano, mes, filtroContaId) {
  const cartoes = new Set(estado.contas
    .filter((c) => tipoDaConta(c) === 'cartao')
    .map((c) => c.id));

  const lista = lancamentosDoMes(estado, ano, mes, filtroContaId)
    .filter((l) => l.tipo === 'saida' && cartoes.has(l.contaId));

  let corrente = 0;
  let esporadico = 0;

  for (const l of lista) {
    if (naturezaDoLancamento(l) === 'corrente') corrente += l.valor;
    else esporadico += l.valor;
  }

  const total = corrente + esporadico;
  return {
    corrente,
    esporadico,
    total,
    fatiaCorrente: total ? corrente / total : 0,
  };
}

/** Agrupa a lista por dia, preservando a ordem já ordenada. */
export function agruparPorDia(lista) {
  const grupos = [];
  for (const l of lista) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.data === l.data) ultimo.itens.push(l);
    else grupos.push({ data: l.data, itens: [l] });
  }
  return grupos;
}

/** Os últimos N meses que têm algum lançamento, para o gráfico de evolução. */
export function evolucao(estado, ano, mes, quantidade = 6) {
  const meses = [];
  for (let i = quantidade - 1; i >= 0; i--) {
    const total = ano * 12 + (mes - 1) - i;
    const a = Math.floor(total / 12);
    const m = (total % 12) + 1;
    meses.push({ ano: a, mes: m, ...totaisDoMes(estado, a, m) });
  }
  return meses;
}

/* ======================= as análises do Resumo ========================= */

/**
 * Quanto dinheiro ele TINHA no fim de cada mês, separado em disponível e
 * guardado.
 *
 * A caixinha entra aqui, ao contrário do número grande do Extrato. Lá a
 * pergunta é "quanto posso gastar", e o que está separado para um objetivo
 * não conta. Aqui a pergunta é "estou juntando ou torrando", e guardar
 * dinheiro é o oposto de torrar: deixar a caixinha de fora faria uma
 * transferência para ela parecer prejuízo.
 *
 * O cartão fica de fora dos dois. Fatura em aberto é dívida de curtíssimo
 * prazo que já está descontada do banco no mês seguinte; misturá-la aqui
 * faria o mês do vencimento dar um tranco que não é do patrimônio.
 */
export function patrimonioPorMes(estado, ano, mes, quantidade = 12) {
  const meses = [];
  for (let i = quantidade - 1; i >= 0; i--) {
    const { ano: a, mes: m } = deslocarMes(ano, mes, -i);
    const { fim } = limitesDoMes(a, m);
    const disponivel = saldos(estado, fim, 'conta').total;
    const guardado = saldos(estado, fim, 'reserva').total;
    meses.push({ ano: a, mes: m, disponivel, guardado, total: disponivel + guardado });
  }
  return meses;
}

/**
 * Os últimos meses de UMA categoria, para responder se o gasto está
 * crescendo com o tempo ou se foi só um mês ruim.
 *
 * `sem-categoria` é o id que `porCategoria` usa para o que ainda não foi
 * classificado; funciona igual aqui, e é de propósito — ver o buraco
 * encolhendo mês a mês é o que mostra que classificar está adiantando.
 */
export function historicoDaCategoria(estado, categoriaId, ano, mes, quantidade = 12, tipo = 'saida') {
  const meses = [];
  for (let i = quantidade - 1; i >= 0; i--) {
    const { ano: a, mes: m } = deslocarMes(ano, mes, -i);
    const linha = porCategoria(estado, a, m, null, tipo).find((c) => c.categoriaId === categoriaId);
    meses.push({ ano: a, mes: m, valor: linha ? linha.valor : 0 });
  }
  return meses;
}

/**
 * Lançamentos que parecem ser o mesmo que está sendo salvo agora.
 *
 * Existe por três erros encontrados no mesmo dia, 22/09/2026: a mesma
 * entrada de 308,34 lançada duas vezes no Itaú, dinheiro que era saldo
 * inicial da caixinha E transferência para ela, e o pagamento de uma fatura
 * contado sem as compras. Nenhum apareceu como erro — apareceram como saldo,
 * e ficaram meses assim.
 *
 * O critério é o EFEITO na conta, não o tipo: mesmo dia, mesma conta, mesmo
 * tanto entrando ou saindo. Dois cafés de R$ 5,00 no mesmo dia existem,
 * então isto PERGUNTA, nunca impede.
 *
 * Comparar tipo era o furo. Um pagamento de fatura foi lançado duas vezes no
 * mesmo banco — uma como saída, outra como transferência para o cartão — e,
 * por serem tipos diferentes, nenhum aviso apareceu: a conta ficou uma fatura
 * inteira abaixo da verdade. Pelo efeito, os dois tiram o mesmo dinheiro da
 * mesma conta no mesmo dia, e isso basta para perguntar.
 *
 * O efeito também é o que mantém de pé o motivo do critério antigo: uma
 * entrada de 200 e uma saída de 200 no mesmo banco têm efeitos OPOSTOS, e
 * seguem sem se confundir uma com a outra.
 */
export function possiveisRepetidos(estado, dados) {
  if (!dados || !dados.contaId || !dados.data || !dados.valor) return [];
  const tocadas = [dados.contaId, dados.contaDestinoId].filter(Boolean);
  return estado.lancamentos.filter((l) => l.id !== dados.id
    && l.data === dados.data
    && tocadas.some((conta) => {
      const efeito = efeitoNaConta(dados, conta);
      return efeito !== 0 && efeitoNaConta(l, conta) === efeito;
    }));
}

/* ====================== conferir com o banco =========================== */

/** Depois disto, a conta merece uma olhada. Um mês é o ritmo do extrato. */
const DIAS_ATE_COBRAR_CONFERENCIA = 30;

/**
 * Como está a conta em relação ao que o banco disse na última conferência.
 *
 * `diferenca` é sempre **app menos banco**, e o sinal importa: nos três erros
 * de 22/09/2026 ele era POSITIVO, porque o app tinha dinheiro a mais — o
 * mesmo dinheiro contado duas vezes. Diferença negativa é o contrário, algo
 * que saiu e não foi lançado.
 *
 * A comparação usa o saldo do app NA DATA da conferência, não o de hoje.
 * Comparar com hoje faria toda compra feita depois virar "diferença", e o
 * aviso passaria a mentir um dia depois de cada conferência.
 */
export function estadoDaConferencia(estado, contaId, hoje) {
  const conta = estado.contas.find((c) => c.id === contaId);
  if (!conta) return null;

  const minhas = (estado.conferencias || [])
    .filter((c) => c.contaId === contaId)
    .sort((a, b) => (a.data < b.data ? 1 : -1));
  const ultima = minhas[0] || null;

  if (!ultima) {
    return { conta, ultima: null, diferenca: null, diasSemConferir: null, pedindo: true };
  }

  const noApp = saldoDaConta(estado, contaId, ultima.data);
  const dias = Math.max(0, Math.round(
    (new Date(hoje) - new Date(ultima.data)) / 86400000));

  return {
    conta,
    ultima,
    noApp,
    diferenca: noApp - ultima.saldoInformado,
    diasSemConferir: dias,
    pedindo: dias >= DIAS_ATE_COBRAR_CONFERENCIA,
  };
}

/**
 * A conferência de todas as contas, com as que têm problema na frente.
 *
 * Cartão fica de fora: "quanto o banco diz que você tem" não é pergunta que
 * se faça a uma fatura, e o saldo de um cartão muda de significado conforme
 * o dia do ciclo.
 */
export function conferencias(estado, hoje) {
  return estado.contas
    .filter((c) => tipoDaConta(c) !== 'cartao')
    .map((c) => estadoDaConferencia(estado, c.id, hoje))
    .filter(Boolean)
    .sort((a, b) => Math.abs(b.diferenca || 0) - Math.abs(a.diferenca || 0));
}

/**
 * Quanto se gastou NUM cartão dentro do mês — a fatura, do jeito simples.
 *
 * Diferente do saldo do cartão, que carrega o que ficou de trás. Ele pediu
 * assim em 23/09/2026, com a regra na frase dele: "as compras do mês vão ser
 * pagas no dia 10 do mês seguinte". Some tudo o que foi comprado no mês,
 * ponto — sem dia de fechamento, que muda todo mês e que o app não tem como
 * saber.
 *
 * Estorno abate: a Uber que devolveu R$ 40,95 não foi gasto. Pagamento de
 * fatura não entra, porque é transferência — o dinheiro sai do banco e
 * quita o cartão, não é compra nenhuma.
 */
export function gastoDoCartaoNoMes(estado, contaId, ano, mes) {
  const { inicio, fim } = limitesDoMes(ano, mes);
  return estado.lancamentos.reduce((soma, l) => {
    if (l.contaId !== contaId || l.data < inicio || l.data > fim) return soma;
    if (l.tipo === 'saida') return soma + l.valor;
    if (l.tipo === 'entrada') return soma - l.valor;
    return soma;
  }, 0);
}

/**
 * O saldo no FIM de cada dia do mês — a coluna que todo extrato de banco tem
 * e que faltava aqui.
 *
 * Existe por um trabalho que foi feito três vezes à mão: achar onde o app e o
 * banco se separaram. Procurando pelo VALOR da diferença, é caçada; com o
 * saldo ao lado de cada dia, é rolar a tela até os dois números deixarem de
 * bater. A diferença deixa de ser um enigma e vira uma data.
 *
 * Com filtro de banco, é o saldo DAQUELE banco, que é o que se compara com o
 * extrato de verdade. Sem filtro, é a soma dos bancos — o mesmo "disponível"
 * do topo, dia a dia. Caixinha e cartão ficam de fora da soma pela regra de
 * sempre: um é dinheiro separado, o outro é dívida.
 *
 * Devolve um Map de 'AAAA-MM-DD' para centavos, só com os dias que têm
 * lançamento — que são os dias que o extrato desenha.
 */
export function saldosPorDia(estado, ano, mes, filtroContaId) {
  const { inicio } = limitesDoMes(ano, mes);
  const vespera = somarDias(inicio, -1);

  const contas = filtroContaId
    ? estado.contas.filter((c) => c.id === filtroContaId)
    : estado.contas.filter((c) => tipoDaConta(c) === 'conta');

  let saldo = contas.reduce((s, c) => s + saldoDaConta(estado, c.id, vespera), 0);

  const ids = new Set(contas.map((c) => c.id));
  const doMes = lancamentosDoMes(estado, ano, mes, filtroContaId);

  // Do mais antigo para o mais novo: saldo é acumulado, e o extrato mostra ao
  // contrário. Quem desenha inverte de novo na hora de ler o Map.
  const dias = [...new Set(doMes.map((l) => l.data))].sort();
  const porDia = new Map();

  for (const dia of dias) {
    for (const l of doMes) {
      if (l.data !== dia) continue;
      for (const id of ids) saldo += efeitoNaConta(l, id);
    }
    porDia.set(dia, saldo);
  }

  return porDia;
}

/* ============ decisões que o desenho fazia, e agora têm teste =========== */

/**
 * Quantos meses de gráfico cabem entre o primeiro lançamento e o mês na tela.
 *
 * O saldo inicial de uma conta vale desde sempre no cálculo, então pedir doze
 * meses a um histórico de seis devolve seis meses de linha reta — e o texto
 * dizia "você juntou X desde outubro de 2025", um mês em que o app não tinha
 * nada. O começo do gráfico é o começo do histórico.
 */
export function mesesDeHistorico(estado, ano, mes, teto) {
  const primeiro = primeiroMes(estado);
  if (!primeiro) return 1;
  const distancia = (ano * 12 + mes) - (primeiro.ano * 12 + primeiro.mes) + 1;
  return Math.max(1, Math.min(teto, distancia));
}

/**
 * A frase embaixo do nome do cartão: quando aquilo vence.
 *
 * A regra, na frase dele: as compras do mês são pagas no dia 10 do mês
 * seguinte. O app sempre fez assim e não dizia — escrevia "fatura" e quem
 * lia tinha de saber de cor.
 *
 * Cartão sem dívida não ganha frase: data de vencimento sem o que pagar só
 * assusta. E no mês em curso a frase não promete valor, porque o número
 * ainda vai crescer até o fim do mês.
 */
export function quandoVence(l, ano, mes, ehMesCorrente) {
  if (tipoDaConta(l.conta) !== 'cartao' || l.saldo >= 0) return null;

  // Entre 1 e 28: dia 29, 30 ou 31 não existe em todo mês.
  const dia = Math.min(Math.max(Number(l.conta.diaVencimento) || 10, 1), 28);
  const { ano: a, mes: m } = deslocarMes(ano, mes, 1);
  const data = `${String(dia).padStart(2, '0')}/${String(m).padStart(2, '0')}`;

  return ehMesCorrente
    ? `o que fechar este mês vence em ${data}`
    : `a pagar em ${data}/${String(a).slice(2)}`;
}

/**
 * O nome de quem costuma depositar o dinheiro da fatura.
 *
 * Todo mês é a mesma pessoa — no caso dele, o pai — e digitar o nome de novo
 * é trabalho que o app já tem como poupar: a última entrada com a categoria
 * "Pagamento do Cartão" diz quem foi.
 *
 * Olha a última e não a mais frequente de propósito: se a pessoa mudar, o
 * app muda junto no mês seguinte, sem precisar de nada.
 */
export function quemCostumaDepositar(estado) {
  const categoria = (estado.categorias || [])
    .find((c) => c.tipo === 'entrada' && simplificar(c.nome).includes('pagamento do cartao'));
  if (!categoria) return '';

  const entradas = (estado.lancamentos || [])
    .filter((l) => l.tipo === 'entrada'
      && l.categoriaId === categoria.id
      && String(l.descricao || '').trim())
    .sort((a, b) => String(a.data).localeCompare(String(b.data)));

  return entradas.length ? entradas[entradas.length - 1].descricao.trim() : '';
}

/* ==================== conferir com o extrato do banco ==================== */

/**
 * Um lançamento pode estar no app com a data de um ou dois dias de diferença
 * da que o banco registrou: a compra é feita hoje e o banco processa amanhã.
 * Acima disso já são coisas distintas.
 */
const JANELA_DE_DATA = 4;

/**
 * Compara o extrato que o banco exportou com o que está no app.
 *
 * Esta é a função que o OFX existe para alimentar. Ela não lança nada e não
 * apaga nada: devolve as três listas que a tela mostra, e quem decide é ele.
 *
 * O casamento é pelo EFEITO na conta, nunca pelo tipo (regra 12). O extrato
 * do banco não sabe o que é transferência: o pagamento da fatura aparece lá
 * como um débito qualquer, e no app é transferência para o cartão. Os dois
 * tiram o mesmo tanto da mesma conta, e é só isso que precisa bater.
 *
 * A comparação vive DENTRO do período do arquivo. Fora dele o app sabe de
 * coisas que o arquivo nem tenta contar, e listá-las como "o banco não tem"
 * seria acusar o arquivo de um buraco que é só o começo dele.
 */
export function conferirComOExtrato(estado, contaId, transacoes) {
  const doBanco = (transacoes || []).filter((t) => t && t.data && t.valor);
  const vazio = { conferem: 0, faltando: [], sobrando: [], datasDiferentes: [], de: '', ate: '' };
  if (!doBanco.length) return vazio;

  const datas = doBanco.map((t) => t.data).sort();
  const de = datas[0];
  const ate = datas[datas.length - 1];

  // A janela de busca é mais larga que o arquivo nos dois lados. Sem isso,
  // uma compra lançada no dia 3 e processada pelo banco no dia 4 — logo na
  // primeira linha do arquivo — nunca acharia o seu par, porque o dia 3
  // ficaria de fora. O que é acusado de sobrar continua sendo só o que cai
  // DENTRO do arquivo; a folga serve para parear, não para cobrar.
  const doApp = (estado.lancamentos || [])
    .filter((l) => l.data >= somarDias(de, -JANELA_DE_DATA)
      && l.data <= somarDias(ate, JANELA_DE_DATA)
      && efeitoNaConta(l, contaId) !== 0)
    .map((l) => ({ lancamento: l, data: l.data, valor: efeitoNaConta(l, contaId) }));

  // Um a um, e cada lançamento do app só casa UMA vez: dois cafés de R$ 5,00
  // no mesmo dia são dois no banco e precisam ser dois aqui.
  const sobrando = [...doApp];
  const faltando = [];
  let conferem = 0;

  for (const t of doBanco) {
    const i = sobrando.findIndex((a) => a.data === t.data && a.valor === t.valor);
    if (i >= 0) {
      sobrando.splice(i, 1);
      conferem += 1;
    } else {
      faltando.push(t);
    }
  }

  // O que sobrou dos dois lados, com o mesmo valor e data perto, é a MESMA
  // coisa com a data trocada. Sem este passo ela apareceria duas vezes — uma
  // como "falta lançar", outra como "o banco não tem — e as duas estariam
  // erradas, porque o lançamento existe e o dinheiro saiu.
  const datasDiferentes = [];
  for (let i = faltando.length - 1; i >= 0; i -= 1) {
    const t = faltando[i];
    const j = sobrando.findIndex((a) => a.valor === t.valor
      && Math.abs(diasEntre(a.data, t.data)) <= JANELA_DE_DATA);
    if (j < 0) continue;

    datasDiferentes.unshift({ noBanco: t, noApp: sobrando[j].lancamento });
    sobrando.splice(j, 1);
    faltando.splice(i, 1);
  }

  return {
    conferem,
    faltando,
    // Só o que o arquivo cobre. O que ficou na folga das bordas não é buraco
    // do extrato: é o começo e o fim dele.
    sobrando: sobrando
      .filter((a) => a.data >= de && a.data <= ate)
      .map((a) => a.lancamento),
    datasDiferentes,
    de,
    ate,
  };
}
