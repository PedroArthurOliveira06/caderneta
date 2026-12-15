/* =========================================================================
   Desenho das três telas. Cada função recebe o estado e o mês em foco e
   redesenha o seu pedaço. Sem estado próprio — quem guarda "que mês estou
   vendo" é o app.js.
   ========================================================================= */

import * as fmt from './formato.js';
import * as calc from './calculos.js';
import { el, trocar, hexDaConta, hexDaCategoria, vazio } from './ui.js';

/* ========================= painel de saldos ============================ */

export function pintarSaldos(estado, contexto) {
  const alvo = document.getElementById('painel-saldos');
  const { ano, mes, filtroContaId, aoTocarConta } = contexto;
  const { inicio, fim } = fmt.limitesDoMes(ano, mes);

  // O dia anterior ao primeiro do mês: é o saldo com que cada banco começou,
  // e ver de onde veio explica o número de hoje melhor que o número sozinho.
  const vespera = fmt.somarDias(inicio, -1);
  const antes = new Map(calc.saldos(estado, vespera).linhas.map((l) => [l.conta.id, l.saldo]));

  // Bancos e cartões são lidos separados de propósito: um diz quanto existe,
  // o outro quanto se deve. Misturar num número só esconde as duas respostas.
  const { linhas, total } = calc.saldos(estado, fim, 'conta');
  const reservas = calc.saldos(estado, fim, 'reserva');
  const cartoes = {
    linhas: calc.saldos(estado, fim, 'cartao').linhas.map((l) => ({
      ...l,
      saldo: -calc.gastoDoCartaoNoMes(estado, l.conta.id, ano, mes),
    })),
  };
  const totais = calc.totaisDoMes(estado, ano, mes, filtroContaId);

  // Só saldos positivos entram na proporção da faixa: um saldo negativo não
  // tem "largura" de dinheiro guardado, e somá-lo distorceria as fatias.
  const somaPositiva = linhas.reduce((s, l) => s + Math.max(l.saldo, 0), 0);

  // O aviso de 'não confere' mora na própria linha do saldo, e não numa
  // faixa no topo: a tela tem de começar mostrando extrato, e um alerta
  // longe do número que ele acusa faz procurar.
  const conferidas = calc.conferencias(estado, fmt.hojeISO());

  const naoConfere = new Map(conferidas
    .filter((c) => c.ultima && c.diferenca !== 0)
    .map((c) => [c.conta.id, c.diferenca]));

  /* Há quanto tempo ninguém olha esta conta.
   *
   * `calculos` já respondia isso desde 22/09/2026 e NINGUÉM perguntava — o
   * app sabia e calava. Os quatro casos de dinheiro contado duas vezes
   * ficaram meses invisíveis porque conferir dependia de ele lembrar, e
   * lembrar é o que ninguém faz. Aqui o app lembra por ele. */
  const cobrando = new Map(conferidas
    .filter((c) => c.pedindo)
    .map((c) => [c.conta.id, c.ultima ? c.diasSemConferir : 'nunca']));

  const hoje = fmt.hojeISO();
  const ehMesCorrente = fmt.chaveMes(hoje) === `${ano}-${String(mes).padStart(2, '0')}`;

  trocar(alvo,
    /* Disponível e guardado lado a lado, do mesmo tamanho.

       Continuam SEPARADOS, que é a regra da caixinha: o que está guardado
       para um objetivo não entra no número do que dá para gastar hoje. O que
       mudou é o peso — ele pediu os dois com o mesmo destaque, e é justo:
       guardar é resultado tanto quanto sobrar, e um número de apoio dizia o
       contrário.

       Sem caixinha nenhuma, o saldo volta a ocupar a largura toda: uma coluna
       sozinha com metade da tela vazia ao lado não é layout, é sobra. */
    el('div', {
      class: `painel-saldos__topo${reservas.total ? ' painel-saldos__topo--duplo' : ''}`,
    }, [
      el('div', { class: 'painel-saldos__parte' }, [
        el('p', {
          class: 'painel-saldos__rotulo',
          texto: ehMesCorrente ? 'Disponível hoje' : `No fim de ${fmt.mesPorExtenso(ano, mes)}`,
        }),
        numeroGrande(total, total < 0),
      ]),

      reservas.total
        ? el('div', { class: 'painel-saldos__parte' }, [
            el('p', { class: 'painel-saldos__rotulo', texto: 'Guardado' }),
            numeroGrande(reservas.total),
          ])
        : null,
    ]),

    somaPositiva > 0
      ? el('div', { class: 'faixa', 'aria-hidden': 'true' },
          linhas
            .filter((l) => l.saldo > 0)
            .map((l) => el('span', {
              class: 'faixa__parte',
              estilo: { background: hexDaConta(l.conta), flexGrow: String(l.saldo) },
            })))
      : el('div', { class: 'faixa', 'aria-hidden': 'true' }),

    // Uma lista só. Antes a mesma pergunta — onde está o meu dinheiro —
    // era respondida em dois lugares: uma lista de bancos e dois ladrilhos
    // separados para a caixinha e a fatura. Quem lê tinha de juntar as duas
    // metades de cabeça, e a tela inicial acabava antes do primeiro
    // lançamento aparecer.
    el('div', { class: 'saldos-contas' }, [
      ...linhas.map((l) => linhaDeSaldo({
        l,
        aoTocarConta,
        saldoAntes: antes.get(l.conta.id),
        diferenca: naoConfere.get(l.conta.id),
        cobrandoConferencia: cobrando.get(l.conta.id),
        fatia: somaPositiva > 0 ? Math.max(l.saldo, 0) / somaPositiva : 0,
      })),

      // Uma frase explica os dois grupos de uma vez, no lugar de um rótulo
      // repetido em cada linha: o que vem abaixo dela existe, mas não entra
      // no número grande.
      reservas.linhas.length || cartoes.linhas.length
        // "Fora do saldo acima" apontava para um número que agora se chama
        // "Disponível hoje". O rótulo passa a dizer a mesma coisa com a
        // palavra que está ali em cima.
        ? el('p', { class: 'saldos-contas__corte', texto: 'Fora do disponível' })
        : null,

      // "De onde veio" só nos bancos, que foi o que ele pediu. Na caixinha o
      // saldo quase não muda, e no cartão o número já É o do mês — em nenhum
      // dos dois a comparação com o mês passado responde alguma coisa.
      ...reservas.linhas.map((l) => linhaDeSaldo({
        l,
        aoTocarConta,
        diferenca: naoConfere.get(l.conta.id),
        cobrandoConferencia: cobrando.get(l.conta.id),
      })),
      ...cartoes.linhas.map((l) => linhaDeSaldo({
        l,
        marca: 'fatura',
        aoTocarConta,
        legenda: calc.quandoVence(l, ano, mes, ehMesCorrente),
      })),
    ]),

    // Entrou e saiu viram uma linha, não duas caixas: o mês inteiro tem uma
    // tela só para ele, e repeti-lo aqui em tamanho de destaque fazia dois
    // números de apoio pesarem o mesmo que os saldos.
    el('p', { class: 'mes-linha' }, [
      el('span', { class: 'mes-linha__rotulo', texto: 'No mês' }),
      el('span', { class: 'mes-linha__entrada', texto: `+ ${fmt.moeda(totais.entrou)}` }),
      el('span', { class: 'mes-linha__saida', texto: `− ${fmt.moeda(totais.saiu)}` }),
      // O que sobrou fecha a linha: é a conta que as duas de antes pedem, e
      // sem ela quem lê faz a subtração de cabeça.
      el('span', { class: 'mes-linha__sobra' }, [
        'sobrou ',
        el('b', { texto: fmt.moeda(totais.sobrou) }),
      ]),
    ]),
  );
}

/**
 * Uma linha da lista de saldos.
 *
 * `marca` nomeia o que o número é, e só o cartão precisa: sem ela,
 * "Cartão BB  R$ 275,62" leria como dinheiro que existe, e é o contrário —
 * é dívida. Por isso vem na cor de saída e com o valor em módulo: quem deve
 * 275 não pensa "tenho menos 275".
 *
 * A caixinha não leva marca. O saldo dela é saldo de verdade, o nome já diz
 * que é caixinha, e a frase acima do grupo já explicou por que ela está
 * separada. Um rótulo a mais ali só fazia o nome quebrar em duas linhas.
 */
/**
 * O número grande, com o "R$" separado do valor.
 *
 * `fmt.moeda` entrega "R$ 1.360,36" num pedaço só, e o espaço ali é fixo
 * (U+00A0) — é por ele que a frase se parte em dois. O símbolo vira menor e
 * mais claro: ele é a unidade do número, não o número, e do tamanho do resto
 * roubava a primeira olhada.
 */
function numeroGrande(centavos, negativo) {
  const [moeda, ...resto] = fmt.moeda(centavos).split(' ');
  return el('p', {
    class: `painel-saldos__total${negativo ? ' painel-saldos__total--negativo' : ''}`,
  }, [
    el('span', { class: 'painel-saldos__moeda', texto: moeda }),
    resto.join(' '),
  ]);
}

/**
 * A segunda linha de um saldo — e só UMA coisa cabe ali.
 *
 * A ordem abaixo é a da importância, e ela é a regra:
 *
 *   1. não confere  — o número está errado, e isso supera tudo
 *   2. faz tempo    — o número PODE estar errado e ninguém olhou
 *   3. legenda      — o que a conta é (o vencimento do cartão)
 *   4. começou com  — de onde o número de hoje veio
 *
 * Era uma cadeia de ternários de três níveis e eu ia acrescentar o quarto.
 * Como função, a prioridade se lê de cima para baixo em vez de se adivinhar
 * pela indentação.
 */
function subtituloDoSaldo({ marca, saldoAntes, diferenca, legenda, cobrandoConferencia, mexeu }) {
  if (diferenca) {
    return el('span', {
      class: 'saldo-conta__antes saldo-conta__antes--alerta',
      texto: `não confere: ${fmt.moeda(Math.abs(diferenca))} `
        + `${diferenca > 0 ? 'a mais' : 'a menos'} que o banco`,
    });
  }

  if (cobrandoConferencia) {
    return el('span', {
      class: 'saldo-conta__antes saldo-conta__antes--cobrando',
      texto: cobrandoConferencia === 'nunca'
        ? 'nunca conferido com o banco'
        : `faz ${cobrandoConferencia} dias que você não confere`,
    });
  }

  if (legenda) return el('span', { class: 'saldo-conta__antes', texto: legenda });

  // Só quando mudou. Repetir o mesmo número duas vezes na mesma linha não
  // conta nada, e num mês sem movimento seria só ruído.
  if (mexeu) {
    return el('span', {
      class: 'saldo-conta__antes',
      texto: `começou o mês com ${fmt.moeda(marca === 'fatura' ? -saldoAntes : saldoAntes)}`,
    });
  }

  return null;
}

function linhaDeSaldo({ l, marca, aoTocarConta, saldoAntes, diferenca, legenda, fatia, cobrandoConferencia }) {
  const deve = marca === 'fatura' && l.saldo < 0;
  const valor = deve ? -l.saldo : l.saldo;
  const mexeu = typeof saldoAntes === 'number' && saldoAntes !== l.saldo;

  return el('button', {
    class: 'saldo-conta',
    type: 'button',
    onclick: () => aoTocarConta(l.conta.id),
  }, [
    el('span', { class: 'saldo-conta__spine', estilo: { background: hexDaConta(l.conta) } }),
    el('span', { class: 'saldo-conta__corpo' }, [
      el('span', { class: 'saldo-conta__nome', texto: l.conta.nome }),
      subtituloDoSaldo({ marca, saldoAntes, diferenca, legenda, cobrandoConferencia, mexeu }),
    ]),
    marca
      ? el('span', { class: 'saldo-conta__marca', texto: deve ? 'fatura' : marca })
      : null,
    el('span', { class: 'saldo-conta__direita' }, [
      el('span', {
        class: `saldo-conta__valor${deve || valor < 0 ? ' saldo-conta__valor--negativo' : ''}`,
        texto: fmt.moeda(valor),
      }),
      // A fatia que este banco representa do total, na cor dele. É a mesma
      // informação da faixa lá em cima, dita de novo na linha de quem ela
      // fala — é o que liga uma coisa à outra sem precisar de legenda.
      fatia > 0
        ? el('span', { class: 'saldo-conta__fatia' }, [
            el('i', {
              estilo: { width: `${Math.max(2, Math.round(fatia * 100))}%`, background: hexDaConta(l.conta) },
            }),
          ])
        : null,
    ]),
  ]);
}

/**
 * O aviso da fatura que fechou e ainda não foi paga.
 *
 * Aparece só quando há o que pagar, e some sozinho quando o pagamento é
 * lançado. Um aviso que fica na tela mesmo resolvido vira paisagem, e aí
 * deixa de avisar qualquer coisa.
 *
 * O botão não abre uma tela para a pessoa preencher: ele já chega com banco,
 * valor e data prontos. Lembrar sem ajudar a resolver é só cobrança.
 */
export function pintarAvisoDeFatura(estado, contexto) {
  const alvo = document.getElementById('aviso-fatura');
  const { hoje, aoPagarFatura } = contexto;
  const pendentes = calc.faturasAVencer(estado, hoje);

  if (!pendentes.length) {
    trocar(alvo);
    return;
  }

  trocar(alvo, pendentes.map((f) => {
    const dias = fmt.diasEntre(hoje, f.vencimento);
    const atrasada = dias < 0;

    const quando = atrasada
      ? `Venceu dia ${fmt.dataCurta(f.vencimento)}`
      : dias === 0
        ? 'Vence hoje'
        : dias === 1
          ? 'Vence amanhã'
          : `Vence em ${dias} dias, no dia ${Number(f.vencimento.slice(-2))}`;

    return el('div', { class: `fatura${atrasada ? ' fatura--atrasada' : ''}` }, [
      el('div', { class: 'fatura__corpo' }, [
        el('p', { class: 'fatura__titulo', texto: `Fatura do ${f.conta.nome}` }),
        el('p', { class: 'fatura__valor', texto: fmt.moeda(f.falta) }),
        el('p', {
          class: 'fatura__quando',
          texto: f.pago > 0 ? `${quando} · já pagou ${fmt.moeda(f.pago)}` : quando,
        }),
      ]),
      el('button', {
        class: 'botao botao--principal',
        type: 'button',
        texto: 'Lançar pagamento',
        onclick: () => aoPagarFatura(f),
      }),
    ]);
  }));
}

/**
 * O aviso dos gastos que se repetem e ainda não entraram no mês.
 *
 * Um botão só para todos: quem tem Apple dia 15 e Spotify dia 16 não quer
 * dois toques por mês, quer zero. O toque existe porque lançar dinheiro
 * sozinho, sem ninguém mandar, é como um app passa a mentir quando uma
 * assinatura muda de preço ou é cancelada.
 */
export function pintarAvisoDeRecorrentes(estado, contexto) {
  const alvo = document.getElementById('aviso-recorrentes');
  const { ano, mes, hoje, aoLancarRecorrentes } = contexto;
  const pendentes = calc.recorrentesPendentes(estado, ano, mes, hoje);

  if (!pendentes.length) {
    trocar(alvo);
    return;
  }

  const total = pendentes.reduce((soma, p) => soma
    + (p.recorrente.tipo === 'entrada' ? 0 : p.recorrente.valor), 0);

  trocar(alvo, el('div', { class: 'repetem' }, [
    el('p', {
      class: 'repetem__titulo',
      texto: pendentes.length === 1
        ? 'Um gasto que se repete ainda não entrou'
        : `${pendentes.length} gastos que se repetem ainda não entraram`,
    }),

    el('ul', { class: 'repetem__lista' }, pendentes.map(({ recorrente: r, data }) => {
      const conta = estado.contas.find((c) => c.id === r.contaId);
      return el('li', { class: 'repetem__item' }, [
        el('span', { class: 'repetem__ponto', estilo: { background: hexDaConta(conta) } }),
        el('span', { class: 'repetem__nome', texto: r.descricao }),
        el('span', { class: 'repetem__dia', texto: `dia ${Number(data.slice(-2))}` }),
        el('span', {
          class: `repetem__valor${r.tipo === 'entrada' ? ' repetem__valor--entrada' : ''}`,
          texto: fmt.moeda(r.valor),
        }),
      ]);
    })),

    el('button', {
      class: 'botao botao--principal botao--largo',
      type: 'button',
      texto: pendentes.length === 1
        ? 'Lançar'
        : `Lançar os ${pendentes.length} (${fmt.moeda(total)})`,
      onclick: () => aoLancarRecorrentes(pendentes),
    }),
  ]));
}

/* ============================= filtro ================================== */

export function pintarFiltro(estado, contexto) {
  const alvo = document.getElementById('filtro-contas');
  const { filtroContaId, aoFiltrar } = contexto;

  const pilula = (rotulo, id, cor) => el('button', {
    class: `pilula${filtroContaId === id ? ' pilula--ativa' : ''}`,
    type: 'button',
    onclick: () => aoFiltrar(id),
  }, [
    cor ? el('span', { class: 'pilula__ponto', estilo: { background: cor } }) : null,
    rotulo,
  ]);

  // A busca mora aqui, junto dos filtros, porque faz o mesmo serviço deles:
  // estreitar o que está à vista. E porque na barra do mês ela era o terceiro
  // botão de um lado só — o que empurrava o nome do mês 24px para fora do
  // centro em todas as abas.
  trocar(alvo,
    el('button', {
      class: 'pilula pilula--busca',
      type: 'button',
      'aria-label': 'Procurar em todo o histórico',
      onclick: () => contexto.aoBuscar(),
    }, [
      el('svg', { viewBox: '0 0 24 24', class: 'pilula__lupa', 'aria-hidden': 'true' }, [
        el('circle', { cx: '11', cy: '11', r: '6' }),
        el('path', { d: 'M15.5 15.5L20 20' }),
      ]),
      'Buscar',
    ]),
    pilula('Todos os bancos', null, null),
    [...estado.contas]
      .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
      .map((c) => pilula(c.nome, c.id, hexDaConta(c))),
  );
}

/* ============================= extrato ================================= */

export function pintarExtrato(estado, contexto) {
  const alvo = document.getElementById('lista-extrato');
  const { ano, mes, filtroContaId, aoTocarLancamento } = contexto;
  const lista = calc.lancamentosDoMes(estado, ano, mes, filtroContaId);

  if (!lista.length) {
    trocar(alvo, vazio(
      'Nenhum lançamento neste mês',
      filtroContaId
        ? 'Nada foi movimentado neste banco no mês. Toque em "Todos os bancos" para ver o resto.'
        : 'Toque em Lançar para registrar o primeiro gasto ou entrada.'
    ));
    return;
  }

  // A lista inteira é tocável, mas nada dizia isso — e quem lança dois dias
  // depois precisa justamente disso para corrigir a data. A dica aparece só
  // enquanto o mês tem poucos lançamentos, que é quando ainda se aprende.
  const dica = lista.length <= 6
    ? el('p', { class: 'dica-extrato', texto: 'Toque em um lançamento para mudar valor, data ou banco.' })
    : null;

  const saldosDoDia = calc.saldosPorDia(estado, ano, mes, filtroContaId);

  trocar(alvo, [dica, ...calc.agruparPorDia(lista).map((grupo) => {
    // O total do dia é o efeito real no bolso: transferência entre bancos
    // não soma nem subtrai, porque o dinheiro continua sendo seu.
    const doDia = grupo.itens.reduce((s, l) => {
      if (l.tipo === 'entrada') return s + l.valor;
      if (l.tipo === 'saida') return s - l.valor;
      return s;
    }, 0);

    return el('section', { class: 'dia' }, [
      el('header', { class: 'dia__cabecalho' }, [
        el('span', { texto: `${fmt.dataLonga(grupo.data)}, ${fmt.diaDaSemana(grupo.data)}` }),
        el('span', { class: 'dia__direita' }, [
          doDia !== 0 ? el('span', { class: 'dia__total', texto: fmt.comSinal(doDia) }) : null,
          // Quanto sobrou no fim do dia. É a coluna que todo extrato de banco
          // tem, e é por ela que se acha ONDE o app e o banco se separaram —
          // rolando até os dois pararem de bater, em vez de caçar pelo valor
          // da diferença.
          saldosDoDia.has(grupo.data)
            ? el('span', { class: 'dia__saldo', texto: `saldo ${fmt.moeda(saldosDoDia.get(grupo.data))}` })
            : null,
        ]),
      ]),
      el('div', { class: 'dia__itens' }, grupo.itens.map((l) => linhaDoExtrato(estado, l, aoTocarLancamento))),
    ]);
  })]);
}

/**
 * O resultado da busca, no lugar do extrato do mês.
 *
 * Mostra o ano em cada dia, coisa que o extrato do mês não precisa: aqui os
 * achados vêm de meses diferentes, e "14 de março" sem o ano é ambíguo assim
 * que o app tiver mais de um ano de histórico.
 *
 * O total vem em cima porque é o que quase sempre se quer saber: a pergunta
 * costuma ser "quanto eu já gastei com isso?", não "quais foram".
 */
export function pintarBusca(estado, contexto) {
  const alvo = document.getElementById('lista-extrato');
  const { termo, filtroContaId, aoTocarLancamento } = contexto;

  if (!String(termo || '').trim()) {
    trocar(alvo, vazio(
      'Procure em todo o histórico',
      'Serve o nome do gasto, a categoria, o banco, o valor ou a data — "ifood", "45,90", "10/09".'
    ));
    return;
  }

  const achados = calc.buscar(estado, termo, filtroContaId);

  if (!achados.length) {
    trocar(alvo, vazio(
      `Nada encontrado para "${termo.trim()}"`,
      filtroContaId
        ? 'Talvez esteja em outro banco: toque em "Todos os bancos" logo acima.'
        : 'Tente uma palavra só, ou parte dela.'
    ));
    return;
  }

  const totais = calc.totaisDe(achados);

  trocar(alvo, [
    el('div', { class: 'busca-total' }, [
      el('p', {
        class: 'busca-total__conta',
        texto: achados.length === 1 ? '1 lançamento' : `${achados.length} lançamentos`,
      }),
      el('div', { class: 'busca-total__numeros' }, [
        totais.saiu
          ? el('span', { class: 'busca-total__saida', texto: `− ${fmt.moeda(totais.saiu)}` })
          : null,
        totais.entrou
          ? el('span', { class: 'busca-total__entrada', texto: `+ ${fmt.moeda(totais.entrou)}` })
          : null,
      ]),
    ]),

    ...calc.agruparPorDia(achados).map((grupo) => el('section', { class: 'dia' }, [
      el('header', { class: 'dia__cabecalho' }, [
        el('span', { texto: `${fmt.dataLonga(grupo.data)} de ${grupo.data.slice(0, 4)}` }),
      ]),
      el('div', { class: 'dia__itens' },
        grupo.itens.map((l) => linhaDoExtrato(estado, l, aoTocarLancamento))),
    ])),
  ]);
}

function linhaDoExtrato(estado, l, aoTocar) {
  const conta = estado.contas.find((c) => c.id === l.contaId);
  const destino = estado.contas.find((c) => c.id === l.contaDestinoId);
  const categoria = estado.categorias.find((c) => c.id === l.categoriaId);

  let detalhe;
  let valorTexto;
  let classeValor;

  // O rótulo vem do calculos.js para a busca poder procurar exatamente o
  // texto que aparece aqui. Transferir para um cartão tem um nome só no mundo
  // real — pagar a fatura — e "transferência" seria linguagem de sistema.
  const titulo = calc.rotuloDoLancamento(estado, l);

  if (l.tipo === 'transferencia') {
    detalhe = `${conta ? conta.nome : '—'} → ${destino ? destino.nome : '—'}`;
    valorTexto = fmt.moeda(l.valor);
    classeValor = 'item__valor--transferencia';
  } else {
    const partes = [conta ? conta.nome : 'Banco removido'];
    if (l.descricao && categoria) partes.unshift(categoria.nome);
    // "3/10" vem antes do resto: numa compra parcelada é a informação que a
    // pessoa procura primeiro ao passar o olho no extrato.
    if (l.parcelasTotal > 1) partes.unshift(`${l.parcela}/${l.parcelasTotal}`);
    detalhe = partes.join(' · ');
    valorTexto = l.tipo === 'entrada' ? fmt.comSinal(l.valor) : fmt.comSinal(-l.valor);
    classeValor = l.tipo === 'entrada' ? 'item__valor--entrada' : 'item__valor--saida';
  }

  return el('button', { class: 'item', type: 'button', onclick: () => aoTocar(l.id) }, [
    el('span', { class: 'item__spine', estilo: { background: hexDaConta(conta) } }),
    el('span', { class: 'item__corpo' }, [
      el('span', { class: 'item__titulo', texto: titulo }),
      el('span', { class: 'item__detalhe', texto: detalhe }),
    ]),
    el('span', { class: `item__valor ${classeValor}`, texto: valorTexto }),
  ]);
}

/* ============================== resumo ================================= */

/**
 * O aviso de que há lançamentos sem categoria esperando.
 *
 * Mora no Resumo porque é lá que a falta dói: "Para onde foi o dinheiro" com
 * metade do mês em "Sem categoria" não responde nada. O aviso conta o
 * histórico inteiro, não só o mês — o buraco veio da importação da planilha
 * antiga, e ele está espalhado por todos os meses.
 */
/**
 * As categorias que fugiram da média dos meses anteriores.
 *
 * O texto diz os três números que sustentam a conta — quanto foi, quanto
 * costuma ser, e de quantos meses saiu essa média — porque um aviso que só
 * grita "está alto!" pede confiança cega. Com os números à vista, ele pode
 * ser conferido e discordado.
 *
 * E nenhum juízo: "acima do seu normal", não "você gastou demais". O app não
 * sabe se o mês tinha um aniversário dentro.
 */
export function pintarQueSubiram(estado, contexto) {
  const alvo = document.getElementById('resumo-acima');
  const { ano, mes, hoje } = contexto;
  const achados = calc.categoriasQueSubiram(estado, ano, mes);

  if (!achados.length) {
    trocar(alvo);
    return;
  }

  const emCurso = fmt.chaveMes(hoje) === `${ano}-${String(mes).padStart(2, '0')}`;
  const passado = achados[0].mesAnterior;

  trocar(alvo, el('div', { class: 'bloco' }, [
    el('h2', { class: 'bloco__titulo', texto: `Subiu em relação a ${fmt.mesNome(passado.mes)}` }),

    ...achados.map((a) => el('div', { class: 'acima' }, [
      el('div', { class: 'acima__topo' }, [
        el('span', { class: 'acima__nome', texto: a.categoria.nome }),
        el('span', { class: 'acima__valor', texto: fmt.moeda(a.valor) }),
      ]),
      el('p', {
        class: 'acima__frase',
        // O mês em curso ainda vai crescer, e dizer 'foram' num mês que não
        // acabou daria a alta por fechada.
        texto: `${emCurso ? 'Já são' : 'Foram'} ${fmt.moeda(a.aumento)} a mais que em `
          + `${fmt.mesNome(passado.mes)}, quando foram ${fmt.moeda(a.anterior)}.`,
      }),
    ])),
  ]));
}

export function pintarAvisoDeClassificar(estado, contexto) {
  const alvo = document.getElementById('aviso-classificar');
  const quantos = calc.quantosSemCategoria(estado, contexto.avisarDesde);

  if (!quantos) {
    trocar(alvo);
    return;
  }

  const grupos = calc.paraClassificar(estado, contexto.avisarDesde).length;

  trocar(alvo, el('div', { class: 'bloco classificar-aviso' }, [
    el('p', { class: 'classificar-aviso__titulo', texto: quantos === 1
      ? 'Um lançamento ainda não tem categoria'
      : `${quantos} lançamentos ainda não têm categoria` }),
    // A segunda frase só quando ela conta alguma coisa: quando todo
    // lançamento tem nome próprio, "são 3 escolhas, não 3" é piada.
    el('p', { class: 'ajuda', texto: grupos < quantos
      ? `Sem categoria eles não aparecem em "Para onde foi o dinheiro". Como se repetem pelo nome, são ${grupos} escolhas, não ${quantos}.`
      : 'Sem categoria eles não aparecem em "Para onde foi o dinheiro".' }),
    // O que o app já sabe sai num toque. Vem antes do botão de classificar à
    // mão porque é o caminho mais curto, e porque depois dele a fila manual
    // fica menor — pedir trabalho primeiro e oferecer o atalho depois seria
    // ao contrário.
    contexto.palpites > 0
      ? el('button', {
          class: 'botao botao--principal botao--largo',
          type: 'button',
          texto: contexto.palpites === 1
            ? 'Aplicar 1 que o app já sabe'
            : `Aplicar ${contexto.palpites} que o app já sabe`,
          onclick: () => contexto.aoAplicarPalpites(),
        })
      : null,

    el('button', {
      class: `botao botao--largo ${contexto.palpites > 0 ? 'botao--secundario' : 'botao--principal'}`,
      type: 'button',
      texto: contexto.palpites > 0 ? 'Escolher o resto à mão' : 'Classificar agora',
      onclick: () => contexto.aoClassificar(),
    }),

    // A saída honesta: parar de cobrar sem apagar nem inventar categoria.
    // Só aparece quando não há mais palpite a aplicar — oferecer "deixar para
    // lá" antes do caminho fácil seria convidar a desistir à toa.
    contexto.palpites === 0 && !contexto.avisarDesde
      ? el('button', {
          class: 'botao botao--texto botao--largo',
          type: 'button',
          texto: 'Deixar estes para lá',
          onclick: () => contexto.aoDeixarParaLa(),
        })
      : null,
  ]));
}

/**
 * Uma barra de categoria: nome, quanto, quanto isso é do total, e — quando
 * há com que comparar — o tanto que foge do normal dela.
 *
 * Ela é um BOTÃO porque o número de um mês não responde a pergunta que vem
 * logo depois: 'isso está subindo ou foi só este mês?'. Tocar abre os doze
 * meses daquela categoria.
 */
/** Quantos meses cabem entre o primeiro lançamento e o mês que está na tela. */

function barraDeCategoria(linha, maior, estado, contexto) {
  return el('button', {
    class: 'barra-categoria barra-categoria--tocavel',
    type: 'button',
    onclick: () => contexto.aoTocarCategoria && contexto.aoTocarCategoria(linha.categoriaId),
  }, [
    el('div', { class: 'barra-categoria__topo' }, [
      el('span', { class: 'barra-categoria__nome' }, [
        linha.categoria.nome,
        el('span', { class: 'barra-categoria__fatia', texto: `${Math.round(linha.fatia * 100)}%` }),
      ]),
      el('span', { class: 'barra-categoria__valor', texto: fmt.moeda(linha.valor) }),
    ]),
    el('div', { class: 'barra-categoria__trilho' }, [
      el('div', {
        class: 'barra-categoria__preenchimento',
        estilo: {
          width: `${maior ? (linha.valor / maior) * 100 : 0}%`,
          background: hexDaCategoria(linha.categoria, estado.categorias),
        },
      }),
    ]),
  ]);
}

export function pintarResumo(estado, contexto) {
  const { ano, mes, filtroContaId } = contexto;
  const totais = calc.totaisDoMes(estado, ano, mes, filtroContaId);

  /* ---- o veredito do mês ----
   *
   * Era uma tabela 2×2 com borda interna, e os quatro números pesavam o
   * mesmo — "Lançamentos: 10" do tamanho do "Sobrou". Mas um deles é a
   * RESPOSTA e os outros três são como ela foi obtida, e agora a tela diz
   * isso: sobrou grande, entrou e saiu pequenos embaixo, e a contagem num
   * canto. A barra entre os dois reusa a linguagem da faixa do Extrato —
   * largura é proporção, aqui como lá. */
  const sobrouNegativo = totais.sobrou < 0;

  trocar(document.getElementById('resumo-topo'),
    el('div', { class: 'veredito' }, [
      el('p', {
        class: 'veredito__rotulo',
        texto: `${sobrouNegativo ? 'Faltou' : 'Sobrou'} em ${fmt.mesNome(mes)}`,
      }),
      numeroGrande(Math.abs(totais.sobrou), sobrouNegativo),

      totais.entrou + totais.saiu > 0
        ? el('div', { class: 'proporcao', 'aria-hidden': 'true' }, [
            el('span', { class: 'proporcao__parte', estilo: { flexGrow: String(totais.entrou || 0.001) , background: 'var(--entrada-viva)' } }),
            el('span', { class: 'proporcao__parte', estilo: { flexGrow: String(totais.saiu || 0.001), background: 'var(--saida-viva)' } }),
          ])
        : null,

      el('div', { class: 'pernas' }, [
        el('span', { class: 'pernas__item' }, [
          'entrou',
          el('b', { class: 'pernas__entrada', texto: fmt.moeda(totais.entrou) }),
        ]),
        el('span', { class: 'pernas__item' }, [
          'saiu',
          el('b', { class: 'pernas__saida', texto: fmt.moeda(totais.saiu) }),
        ]),
        el('span', { class: 'pernas__item pernas__item--canto' }, [
          'lançamentos',
          el('b', { texto: String(totais.quantidade) }),
        ]),
      ]),
    ]));

  /* ---- o que já estava comprometido antes do mês começar ---- */
  const natureza = calc.porNatureza(estado, ano, mes, filtroContaId);

  trocar(document.getElementById('resumo-natureza'), natureza.total
    ? el('div', { class: 'bloco' }, [
        el('h2', { class: 'bloco__titulo', texto: 'A fatura do cartão' }),

        el('div', { class: 'peso', 'aria-hidden': 'true' }, [
          el('span', {
            class: 'peso__parte peso__parte--frequente',
            estilo: { flexGrow: String(natureza.corrente || 0.0001) },
          }),
          el('span', {
            class: 'peso__parte peso__parte--esporadico',
            estilo: { flexGrow: String(natureza.esporadico || 0.0001) },
          }),
        ]),

        // Maior primeiro, como em toda lista do app. Com "Corrente" fixo em
        // cima, a linha de 5% abria um ranking onde a de 95% vinha depois.
        el('div', { class: 'peso-linhas' },
          [
            ['Corrente', natureza.corrente, 'frequente'],
            ['Esporádico', natureza.esporadico, 'esporadico'],
          ]
            .sort((a, b) => b[1] - a[1])
            .map(([nome, valor, marca]) => linhaDoPeso(nome, valor, natureza.total, marca))),

        el('p', { class: 'ajuda', texto: textoDoPeso(natureza) }),
      ])
    : null);

  /* ---- gasto por categoria ---- */
  const categorias = calc.porCategoria(estado, ano, mes, filtroContaId);
  const maior = categorias.length ? categorias[0].valor : 0;

  trocar(document.getElementById('resumo-categorias'),
    el('section', { class: 'secao-resumo' }, [
      el('h2', { class: 'secao-resumo__titulo', texto: 'Para onde foi o dinheiro' }),
      categorias.length
        ? el('div', {}, categorias.map((linha) =>
            barraDeCategoria(linha, maior, estado, contexto)))
        : vazio('Sem gastos neste mês', 'Quando houver gastos, eles aparecem aqui ranqueados por categoria.'),
    ]));

  /* ---- de onde veio o dinheiro ---- */
  // O contrário do bloco de cima. Some quando não houve entrada no mês, em
  // vez de mostrar uma lista vazia: mês sem entrada é comum e não é notícia.
  const entradas = calc.porCategoria(estado, ano, mes, filtroContaId, 'entrada');
  const maiorEntrada = entradas.length ? entradas[0].valor : 0;

  trocar(document.getElementById('resumo-entradas'), entradas.length
    ? el('section', { class: 'secao-resumo' }, [
        el('h2', { class: 'secao-resumo__titulo', texto: 'De onde veio o dinheiro' }),
        el('div', {}, entradas.map((linha) =>
          barraDeCategoria(linha, maiorEntrada, estado, contexto))),
      ])
    : null);

  /* ---- gasto por banco ---- */
  // Conta sem gasto nenhum no mês sai da lista. A caixinha é o caso que
  // sempre acontece: dela não se gasta, se transfere — e ela ficava ali todo
  // mês exibindo um R$ 0,00 que não é resposta para pergunta nenhuma.
  const contas = calc.porConta(estado, ano, mes).filter((c) => c.valor > 0);
  const maiorConta = Math.max(...contas.map((c) => c.valor), 0);

  trocar(document.getElementById('resumo-contas'),
    /* Sem caixa, como as duas listas acima. A borda agora quer dizer
       "aqui tem gráfico" — três rankings seguidos em três molduras iguais
       viravam três paredes, e não uma leitura. */
    el('section', { class: 'secao-resumo' }, [
      el('h2', { class: 'secao-resumo__titulo', texto: 'Quanto saiu de cada banco' }),
      el('div', {}, contas.map((linha) => el('div', { class: 'barra-categoria' }, [
        el('div', { class: 'barra-categoria__topo' }, [
          el('span', { class: 'barra-categoria__nome', texto: linha.conta.nome }),
          el('span', { class: 'barra-categoria__valor', texto: fmt.moeda(linha.valor) }),
        ]),
        el('div', { class: 'barra-categoria__trilho' }, [
          el('div', {
            class: 'barra-categoria__preenchimento',
            estilo: {
              width: `${maiorConta ? (linha.valor / maiorConta) * 100 : 0}%`,
              background: hexDaConta(linha.conta),
            },
          }),
        ]),
      ]))),
    ]));

  /* ---- estou juntando ou torrando? ---- */
  // Precisa de pelo menos dois meses: um ponto sozinho não é tendência, é
  // um número, e o Extrato já mostra esse número melhor do que um gráfico.
  const patrimonio = calc.patrimonioPorMes(estado, ano, mes,
    calc.mesesDeHistorico(estado, ano, mes, 12));
  const tetoPat = Math.max(...patrimonio.map((m) => m.total), 1);
  const primeiro = patrimonio[0];
  const ultimo = patrimonio[patrimonio.length - 1];
  const variacao = patrimonio.length > 1 ? ultimo.total - primeiro.total : null;

  trocar(document.getElementById('resumo-patrimonio'), patrimonio.length > 1
    ? el('div', { class: 'bloco' }, [
        el('h2', { class: 'bloco__titulo', texto: 'Quanto você tinha, mês a mês' }),

        el('div', { class: 'evolucao' }, patrimonio.map((m, i) => el('div', { class: 'evolucao__mes' }, [
          el('div', { class: 'evolucao__colunas evolucao__colunas--empilhada' }, [
            // Empilhado, e não lado a lado: guardado e disponível são partes
            // do MESMO dinheiro. Duas colunas separadas fariam parecer que
            // mandar para a caixinha some com o dinheiro de um lugar.
            el('span', {
              class: 'evolucao__coluna evolucao__coluna--guardado',
              estilo: { height: `${(Math.max(m.guardado, 0) / tetoPat) * 100}%` },
              title: `Guardado ${fmt.moeda(m.guardado)}`,
            }),
            el('span', {
              class: 'evolucao__coluna evolucao__coluna--disponivel',
              estilo: { height: `${(Math.max(m.disponivel, 0) / tetoPat) * 100}%` },
              title: `Disponível ${fmt.moeda(m.disponivel)}`,
            }),
          ]),
          el('span', {
            class: `evolucao__rotulo${i === patrimonio.length - 1 ? ' evolucao__rotulo--atual' : ''}`,
            texto: fmt.mesCurto(m.mes),
          }),
        ]))),

        el('div', { class: 'legenda' }, [
          el('span', { class: 'legenda__item' }, [
            el('span', { class: 'legenda__marca', estilo: { background: 'var(--disponivel)' } }), 'Disponível',
          ]),
          el('span', { class: 'legenda__item' }, [
            el('span', { class: 'legenda__marca', estilo: { background: 'var(--guardado)' } }), 'Guardado',
          ]),
        ]),

        el('p', { class: 'ajuda', texto: variacao === 0
          ? `Você tem hoje o mesmo que tinha em ${`${fmt.mesNome(primeiro.mes)} de ${primeiro.ano}`}.`
          : variacao > 0
            ? `De ${`${fmt.mesNome(primeiro.mes)} de ${primeiro.ano}`} para cá você juntou ${fmt.moeda(variacao)}.`
            : `De ${`${fmt.mesNome(primeiro.mes)} de ${primeiro.ano}`} para cá você tem ${fmt.moeda(-variacao)} a menos.` }),

        el('p', { class: 'ajuda', texto: 'A fatura do cartão não entra aqui:'
          + ' ela é dívida de um mês, e faria o mês do vencimento dar um tranco'
          + ' que não é do seu dinheiro.' }),
      ])
    : null);

  /* ---- evolução ---- */
  // O gráfico começa no primeiro lançamento: barras de meses em que o app
  // não existia não dizem que você gastou pouco, dizem que não havia app.
  const quantos = calc.mesesDeHistorico(estado, ano, mes, 6);
  const meses = calc.evolucao(estado, ano, mes, quantos);
  const teto = Math.max(...meses.flatMap((m) => [m.entrou, m.saiu]), 1);

  // Um mês sozinho não é evolução, é o número que o topo do Resumo já diz.
  trocar(document.getElementById('resumo-evolucao'), meses.length < 2 ? null
    : el('div', { class: 'bloco' }, [
      el('h2', { class: 'bloco__titulo', texto: `Últimos ${porExtenso(meses.length)} meses` }),
      el('div', { class: 'evolucao' }, meses.map((m, i) => el('div', { class: 'evolucao__mes' }, [
        el('div', { class: 'evolucao__colunas' }, [
          el('span', {
            class: 'evolucao__coluna evolucao__coluna--entrada',
            estilo: { height: `${(m.entrou / teto) * 100}%` },
            title: `Entrou ${fmt.moeda(m.entrou)}`,
          }),
          el('span', {
            class: 'evolucao__coluna evolucao__coluna--saida',
            estilo: { height: `${(m.saiu / teto) * 100}%` },
            title: `Saiu ${fmt.moeda(m.saiu)}`,
          }),
        ]),
        el('span', {
          class: `evolucao__rotulo${i === meses.length - 1 ? ' evolucao__rotulo--atual' : ''}`,
          texto: fmt.mesCurto(m.mes),
        }),
      ]))),
      el('div', { class: 'legenda' }, [
        el('span', { class: 'legenda__item' }, [
          el('span', { class: 'legenda__marca', estilo: { background: 'var(--entrada-viva)' } }), 'Entrou',
        ]),
        el('span', { class: 'legenda__item' }, [
          el('span', { class: 'legenda__marca', estilo: { background: 'var(--saida-viva)' } }), 'Saiu',
        ]),
      ]),
    ]));
}

/** "Últimos 3 meses" se lê como planilha; "três" se lê como frase. */
function porExtenso(n) {
  return ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis'][n] || String(n);
}

function linhaDoPeso(rotulo, valor, total, tipo) {
  return el('div', { class: 'peso-linha' }, [
    el('span', { class: `peso-linha__marca peso-linha__marca--${tipo}` }),
    el('span', { class: 'peso-linha__nome', texto: rotulo }),
    el('span', { class: 'peso-linha__fatia', texto: `${Math.round((valor / total) * 100)}%` }),
    el('span', { class: 'peso-linha__valor', texto: fmt.moeda(valor) }),
  ]);
}

/** A frase que traduz o gráfico. Um número sozinho não diz se é bom ou ruim. */
function textoDoPeso(natureza) {
  const fatia = Math.round(natureza.fatiaCorrente * 100);
  if (fatia >= 80) {
    return 'Quase toda a fatura é gasto corrente: ela vem parecida no mês que vem, sem você fazer nada.';
  }
  if (fatia >= 50) {
    return 'Mais da metade da fatura se repete todo mês. A outra parte é onde houve escolha.';
  }
  if (fatia >= 25) {
    return 'A maior parte da fatura foi de ocasião — é ela que faz o valor variar de um mês para o outro.';
  }
  return 'Quase toda a fatura foi de ocasião. No mês que vem ela tende a vir bem menor.';
}

/* ============================= ajustes ================================= */

/** A linha de apoio nos Ajustes: um banco tem saldo, um cartão tem fatura. */
function descricaoDaConta(estado, conta) {
  const saldo = calc.saldoDaConta(estado, conta.id);
  const tipo = calc.tipoDaConta(conta);

  if (tipo === 'reserva') return `Caixinha · guardado ${fmt.moeda(saldo)}`;
  if (tipo !== 'cartao') return `Saldo hoje ${fmt.moeda(saldo)}`;

  return saldo > 0
    ? `Cartão · pago a mais ${fmt.moeda(saldo)}`
    : `Cartão · fatura em aberto ${fmt.moeda(-saldo)}`;
}

export function pintarAjustes(estado, contexto) {
  const { aoEditarConta, aoEditarCategoria } = contexto;

  trocar(document.getElementById('ajustes-contas'),
    [...estado.contas]
      .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
      .map((conta) => el('button', {
        class: 'linha-ajuste',
        type: 'button',
        onclick: () => aoEditarConta(conta.id),
      }, [
        el('span', { class: 'linha-ajuste__spine', estilo: { background: hexDaConta(conta) } }),
        el('span', { class: 'linha-ajuste__corpo' }, [
          el('span', { class: 'linha-ajuste__nome', texto: conta.nome }),
          el('span', {
            class: 'linha-ajuste__meta',
            texto: descricaoDaConta(estado, conta),
          }),
        ]),
        el('span', { class: 'linha-ajuste__acao', texto: 'Editar' }),
      ])));

  pintarConferenciasNosAjustes(estado, contexto);
  pintarRecorrentesNosAjustes(estado, contexto);

  // Alfabética, e só. Já esteve agrupada por tipo — gastos, depois as dos
  // dois lados, depois as entradas —, mas com treze categorias ele passou a
  // procurar pelo nome, e aí o agrupamento obriga a achar o grupo antes de
  // achar o nome. O tipo continua escrito em cada linha.
  const ordenadas = [...estado.categorias]
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  const COMO_CHAMAR = { saida: 'Gasto', entrada: 'Entrada', ambos: 'Gasto e entrada' };

  trocar(document.getElementById('ajustes-categorias'),
    ordenadas.map((cat) => el('button', {
      class: 'linha-ajuste',
      type: 'button',
      onclick: () => aoEditarCategoria(cat.id),
    }, [
      el('span', { class: 'linha-ajuste__spine', estilo: { background: hexDaCategoria(cat, estado.categorias) } }),
      el('span', { class: 'linha-ajuste__corpo' }, [
        el('span', { class: 'linha-ajuste__nome', texto: cat.nome }),
        el('span', { class: 'linha-ajuste__meta', texto: COMO_CHAMAR[cat.tipo] || 'Gasto' }),
      ]),
      el('span', { class: 'linha-ajuste__acao', texto: 'Editar' }),
    ])));
}

/** A lista de gastos que se repetem, dentro dos Ajustes. */
function pintarRecorrentesNosAjustes(estado, contexto) {
  const { aoEditarRecorrente } = contexto;
  const lista = [...(estado.recorrentes || [])].sort((a, b) => a.dia - b.dia);
  const total = calc.totalDosRecorrentes(estado);

  document.getElementById('resumo-recorrentes').textContent = lista.length
    ? `Sai ${fmt.moeda(total)} por mês em gastos que se repetem.`
    : 'Nada cadastrado ainda.';

  trocar(document.getElementById('ajustes-recorrentes'),
    lista.map((r) => {
      const conta = estado.contas.find((c) => c.id === r.contaId);
      const partes = [`Dia ${r.dia}`, conta ? conta.nome : 'Banco removido'];
      if (r.ativo === false) partes.push('desligado');

      return el('button', {
        class: `linha-ajuste${r.ativo === false ? ' linha-ajuste--apagada' : ''}`,
        type: 'button',
        onclick: () => aoEditarRecorrente(r.id),
      }, [
        el('span', { class: 'linha-ajuste__spine', estilo: { background: hexDaConta(conta) } }),
        el('span', { class: 'linha-ajuste__corpo' }, [
          el('span', { class: 'linha-ajuste__nome', texto: r.descricao }),
          el('span', { class: 'linha-ajuste__meta', texto: partes.join(' · ') }),
        ]),
        el('span', {
          class: `linha-ajuste__acao${r.tipo === 'entrada' ? ' linha-ajuste__acao--entrada' : ''}`,
          texto: (r.tipo === 'entrada' ? '+' : '−') + ' ' + fmt.moeda(r.valor),
        }),
      ]);
    }));
}

/**
 * A lista de 'conferir com o banco': uma linha por conta, dizendo se bate.
 *
 * O texto da linha é a resposta inteira, sem precisar abrir nada: ou 'confere',
 * ou quanto está sobrando ou faltando. Um app que só diz 'conferido em 22/09'
 * obriga a pessoa a fazer a subtração de cabeça, que é justamente o trabalho
 * que ele deveria poupar.
 */
function pintarConferenciasNosAjustes(estado, contexto) {
  const { hoje, aoConferir } = contexto;

  trocar(document.getElementById('ajustes-conferencias'),
    calc.conferencias(estado, hoje).map((c) => {
      const bate = c.ultima && c.diferenca === 0;
      const meta = !c.ultima
        ? 'nunca conferido'
        : bate
          ? `confere — conferido ${fmt.dataCurta(c.ultima.data)}`
          : `o app tem ${fmt.moeda(Math.abs(c.diferenca))} `
            + `${c.diferenca > 0 ? 'a mais' : 'a menos'} que o banco`;

      return el('button', {
        class: 'linha-ajuste',
        type: 'button',
        onclick: () => aoConferir(c.conta.id),
      }, [
        el('span', { class: 'linha-ajuste__spine', estilo: { background: hexDaConta(c.conta) } }),
        el('span', { class: 'linha-ajuste__corpo' }, [
          el('span', { class: 'linha-ajuste__nome', texto: c.conta.nome }),
          el('span', {
            class: `linha-ajuste__meta${!bate && c.ultima ? ' linha-ajuste__meta--alerta' : ''}`,
            texto: meta,
          }),
        ]),
        el('span', { class: 'linha-ajuste__acao', texto: c.ultima ? 'Conferir' : 'Conferir' }),
      ]);
    }));
}

/**
 * Os últimos meses de uma categoria, desenhados dentro do diálogo.
 *
 * Responde a pergunta que a barra do mês não responde: se aquilo está
 * subindo com o tempo ou se foi só um mês ruim. A média fica marcada por uma
 * linha, porque 'alto' só quer dizer alguma coisa comparado a alguma coisa.
 */
export function pintarHistoricoDaCategoria(estado, categoriaId, contexto) {
  const { ano, mes, tipo = 'saida' } = contexto;
  const meses = calc.historicoDaCategoria(estado, categoriaId, ano, mes,
    calc.mesesDeHistorico(estado, ano, mes, 12), tipo);
  const categoria = estado.categorias.find((c) => c.id === categoriaId);
  const nome = categoria ? categoria.nome : 'Sem categoria';

  const teto = Math.max(...meses.map((m) => m.valor), 1);
  const atual = meses[meses.length - 1];
  const passado = meses[meses.length - 2];

  document.getElementById('dialogo-historico-titulo').textContent = nome;

  trocar(document.getElementById('historico-corpo'),
    el('div', { class: 'evolucao evolucao--alta' }, meses.map((m, i) => el('div', { class: 'evolucao__mes' }, [
      el('div', { class: 'evolucao__colunas' }, [
        el('span', {
          class: 'evolucao__coluna evolucao__coluna--categoria',
          estilo: {
            height: `${(m.valor / teto) * 100}%`,
            background: categoria ? hexDaCategoria(categoria, estado.categorias) : 'var(--linha-forte)',
          },
          title: `${fmt.mesCurto(m.mes)}: ${fmt.moeda(m.valor)}`,
        }),
      ]),
      el('span', {
        class: `evolucao__rotulo${i === meses.length - 1 ? ' evolucao__rotulo--atual' : ''}`,
        texto: fmt.mesCurto(m.mes),
      }),
    ]))),

    el('p', { class: 'ajuda', texto: !passado
      ? 'Este é o primeiro mês do seu histórico.'
      : passado.valor === 0
        ? `Não teve em ${fmt.mesNome(passado.mes)}.`
        : atual.valor === passado.valor
          ? `Igual a ${fmt.mesNome(passado.mes)}.`
          : `De ${fmt.mesNome(passado.mes)} para ${fmt.mesNome(atual.mes)}: `
            + `${fmt.moeda(Math.abs(atual.valor - passado.valor))} `
            + `${atual.valor > passado.valor ? 'a mais' : 'a menos'}.` }),

    // As colunas contam o resto: se isto está subindo há meses ou se foi só
    // um mês fora da curva, o gráfico responde melhor que qualquer frase.
  );
}

/**
 * "a pagar em 10/10" embaixo do nome do cartão.
 *
 * A regra, na frase dele: as compras do mês são pagas no dia 10 do mês
 * seguinte. O app sempre fez assim, mas não dizia — a linha escrevia
 * "fatura" e quem lia tinha de saber de cor quando aquilo vence.
 *
 * Cartão com saldo zerado ou positivo não ganha frase: não há o que pagar,
 * e uma data de vencimento sem dívida só assusta.
 */


/* =============== conferência pelo extrato do banco ===================== */

/** Uma linha de transação: data, o que é, quanto. */
function linhaDaConferencia(quando, texto, valor) {
  return el('div', { class: 'extrato-linha' }, [
    el('span', { class: 'extrato-linha__dia', texto: fmt.dataCurta(quando) }),
    el('span', { class: 'extrato-linha__texto', texto }),
    el('span', {
      class: `extrato-linha__valor extrato-linha__valor--${valor >= 0 ? 'entrada' : 'saida'}`,
      texto: fmt.comSinal(valor),
    }),
  ]);
}

/**
 * O resultado da comparação, nas três listas que importam.
 *
 * A ordem não é por tamanho, é por quem precisa de ação: o que falta lançar
 * tem botão, a data trocada tem botão, e o que o banco não tem é só para
 * olhar — ali o app é que pode estar errado, e apagar lançamento no
 * automático é coisa que não se faz por ninguém.
 */
export function desenharConferenciaDeExtrato(resultado, estado, contexto) {
  const { aoLancarFaltantes, aoUsarDataDoBanco, contaId } = contexto;
  const { conferem, faltando, sobrando, datasDiferentes, de, ate } = resultado;
  const total = conferem + faltando.length + datasDiferentes.length;

  const partes = [
    el('p', { class: 'extrato-topo', texto: de === ate
      ? `${total} no extrato, em ${fmt.dataCurta(de)}.`
      : `${total} no extrato, de ${fmt.dataCurta(de)} a ${fmt.dataCurta(ate)}.` }),
  ];

  if (!faltando.length && !sobrando.length && !datasDiferentes.length) {
    partes.push(el('p', { class: 'extrato-veredito', texto: 'Tudo confere.' }));
    partes.push(el('p', { class: 'ajuda', texto:
      'Cada linha do extrato tem o seu lançamento aqui, com o mesmo valor no'
      + ' mesmo dia. Nada a fazer.' }));
    return partes;
  }

  // "5 de 5 conferem" logo acima de um problema lê como "está tudo certo".
  // O que confere são as linhas DO EXTRATO; o que está lançado aqui e não
  // está lá é outra pergunta, e ela vem logo abaixo.
  partes.push(el('p', { class: 'extrato-veredito', texto: conferem === total
    ? `Todas as ${total} linhas do extrato conferem.`
    : `${conferem} de ${total} linhas do extrato conferem.` }));

  if (faltando.length) {
    partes.push(el('h3', { class: 'extrato-titulo', texto:
      faltando.length === 1 ? 'Falta lançar — 1' : `Falta lançar — ${faltando.length}` }));
    partes.push(el('div', { class: 'extrato-lista' },
      faltando.map((t) => linhaDaConferencia(t.data, t.descricao, t.valor))));
    partes.push(el('button', {
      class: 'botao botao--principal botao--largo',
      type: 'button',
      texto: faltando.length === 1 ? 'Lançar este' : `Lançar os ${faltando.length}`,
      onclick: () => aoLancarFaltantes(faltando),
    }));
  }

  if (datasDiferentes.length) {
    partes.push(el('h3', { class: 'extrato-titulo', texto:
      `Mesma coisa, data diferente — ${datasDiferentes.length}` }));
    partes.push(el('div', { class: 'extrato-lista' }, datasDiferentes.map((par) =>
      el('div', { class: 'extrato-par' }, [
        linhaDaConferencia(par.noBanco.data, par.noBanco.descricao, par.noBanco.valor),
        el('p', { class: 'ajuda', texto:
          `Aqui está em ${fmt.dataCurta(par.noApp.data)}; no banco, em`
          + ` ${fmt.dataCurta(par.noBanco.data)}.` }),
        el('button', {
          class: 'botao botao--secundario',
          type: 'button',
          texto: 'Usar a data do banco',
          onclick: () => aoUsarDataDoBanco(par),
        }),
      ]))));
  }

  if (sobrando.length) {
    partes.push(el('h3', { class: 'extrato-titulo', texto:
      `O banco não tem — ${sobrando.length}` }));
    partes.push(el('div', { class: 'extrato-lista' }, sobrando.map((l) =>
      // O sinal é o efeito NESTA conta: a mesma transferência tira de um
      // lado e põe no outro, e o extrato que ele está olhando é de um lado só.
      linhaDaConferencia(l.data, calc.rotuloDoLancamento(estado, l),
        calc.efeitoNaConta(l, contaId)))));
    // A primeira pergunta diante de uma diferença, aprendida em 22/09/2026.
    partes.push(el('p', { class: 'ajuda', texto:
      'Isto está lançado aqui e não aparece no extrato. Quase sempre quer'
      + ' dizer que entrou duas vezes — vale olhar antes de procurar o que'
      + ' está faltando.' }));
  }

  return partes;
}
