import test from 'node:test';
import assert from 'node:assert/strict';
import * as calc from '../js/calculos.js';
import * as fmt from '../js/formato.js';

/* Cenário usado em quase todos os testes: três bancos, um mês de movimento.
   Valores em centavos. */
function cenario() {
  return {
    contas: [
      { id: 'a', nome: 'Banco A', cor: 'azul', saldoInicial: 100000, ordem: 0 },
      { id: 'b', nome: 'Banco B', cor: 'verde', saldoInicial: 50000, ordem: 1 },
      { id: 'c', nome: 'Banco C', cor: 'roxo', saldoInicial: 0, ordem: 2 },
    ],
    categorias: [
      { id: 'mercado', nome: 'Mercado', tipo: 'saida' },
      { id: 'casa', nome: 'Casa', tipo: 'saida' },
      { id: 'salario', nome: 'Salário', tipo: 'entrada' },
    ],
    lancamentos: [
      { id: '1', data: '2026-09-05', tipo: 'entrada', valor: 320000, contaId: 'a', categoriaId: 'salario' },
      { id: '2', data: '2026-09-07', tipo: 'saida', valor: 14290, contaId: 'a', categoriaId: 'mercado' },
      { id: '3', data: '2026-09-10', tipo: 'saida', valor: 21000, contaId: 'b', categoriaId: 'casa' },
      { id: '4', data: '2026-09-12', tipo: 'transferencia', valor: 100000, contaId: 'a', contaDestinoId: 'c' },
      { id: '5', data: '2026-09-15', tipo: 'saida', valor: 8710, contaId: 'c', categoriaId: 'mercado' },
      { id: '6', data: '2026-10-02', tipo: 'saida', valor: 50000, contaId: 'a', categoriaId: 'casa' },
    ],
  };
}

test('saldo de cada conta soma o saldo inicial e os movimentos', () => {
  const e = cenario();
  // A: 1000 + 3200 (salário) − 142,90 (mercado) − 1000 (transferiu) = 3057,10
  assert.equal(calc.saldoDaConta(e, 'a', '2026-09-30'), 305710);
  // B: 500 − 210 = 290
  assert.equal(calc.saldoDaConta(e, 'b', '2026-09-30'), 29000);
  // C: 0 + 1000 (recebeu) − 87,10 = 912,90
  assert.equal(calc.saldoDaConta(e, 'c', '2026-09-30'), 91290);
});

test('o saldo respeita a data de corte e ignora o futuro', () => {
  const e = cenario();
  // Em 30/09 a compra de 500,00 de outubro ainda não pode ter descontado.
  assert.equal(calc.saldoDaConta(e, 'a', '2026-09-30'), 305710);
  assert.equal(calc.saldoDaConta(e, 'a', '2026-10-31'), 255710);
});

test('transferência entre bancos não conta como gasto do mês', () => {
  const e = cenario();
  const t = calc.totaisDoMes(e, 2026, 9);
  assert.equal(t.entrou, 320000);
  // 142,90 + 210 + 87,10 = 440. Os 1000 transferidos NÃO entram aqui.
  assert.equal(t.saiu, 44000);
  assert.equal(t.sobrou, 276000);
});

test('transferência aparece no extrato das duas contas envolvidas', () => {
  const e = cenario();
  const daA = calc.lancamentosDoMes(e, 2026, 9, 'a').map((l) => l.id);
  const daC = calc.lancamentosDoMes(e, 2026, 9, 'c').map((l) => l.id);
  assert.ok(daA.includes('4'), 'sai da conta A');
  assert.ok(daC.includes('4'), 'entra na conta C');
});

test('o total geral não muda quando o dinheiro só troca de banco', () => {
  const e = cenario();
  const antes = calc.saldos(e, '2026-09-11').total;
  const depois = calc.saldos(e, '2026-09-12').total;
  assert.equal(antes, depois);
});

test('o extrato vem do mais recente para o mais antigo e só do mês pedido', () => {
  const e = cenario();
  const ids = calc.lancamentosDoMes(e, 2026, 9).map((l) => l.id);
  assert.deepEqual(ids, ['5', '4', '3', '2', '1']);
});

test('gasto por categoria ordena pelo maior e calcula a fatia', () => {
  const e = cenario();
  const linhas = calc.porCategoria(e, 2026, 9);
  assert.equal(linhas[0].categoria.nome, 'Mercado'); // 142,90 + 87,10 = 230
  assert.equal(linhas[0].valor, 23000);
  assert.equal(linhas[1].valor, 21000);
  assert.equal(Math.round(linhas[0].fatia * 100), 52);
});

/* ------------------------- cartão de crédito ---------------------------- */

/* O mesmo cenário, mais um cartão de crédito: uma compra de 500 no crédito e
   um pagamento parcial de 300 da fatura, saindo do Banco do Brasil. */
function cenarioComCartao() {
  const e = cenario();
  e.contas.push({ id: 'cc', nome: 'Cartão BB', cor: 'ardosia', tipo: 'cartao', saldoInicial: 0, ordem: 3 });
  e.lancamentos.push(
    { id: '7', data: '2026-09-09', tipo: 'saida', valor: 50000, contaId: 'cc', categoriaId: 'casa' },
    { id: '8', data: '2026-09-20', tipo: 'transferencia', valor: 30000, contaId: 'a', contaDestinoId: 'cc' }
  );
  return e;
}

test('comprar no crédito não mexe no saldo do banco', () => {
  const semCartao = calc.saldoDaConta(cenario(), 'a', '2026-09-19');
  const comCartao = calc.saldoDaConta(cenarioComCartao(), 'a', '2026-09-19');
  // Dia 19: a compra de 500 no crédito já aconteceu, o pagamento (dia 20)
  // ainda não. O saldo do BB tem de ser exatamente o mesmo dos dois lados.
  assert.equal(comCartao, semCartao);
});

test('a fatura em aberto é a soma do que foi comprado menos o que foi pago', () => {
  const e = cenarioComCartao();
  assert.equal(calc.faturaEmAberto(e, '2026-09-19'), 50000);
  assert.equal(calc.faturaEmAberto(e, '2026-09-30'), 20000); // 500 − 300 pagos
  assert.equal(calc.saldoDaConta(e, 'cc', '2026-09-30'), -20000);
});

test('pagar a fatura tira do banco e abate a dívida, sem virar gasto', () => {
  const e = cenarioComCartao();
  const antes = calc.saldoDaConta(e, 'a', '2026-09-19');
  const depois = calc.saldoDaConta(e, 'a', '2026-09-20');
  assert.equal(depois, antes - 30000);
  // A compra de 500 no crédito é gasto do mês; o pagamento da fatura não —
  // senão os mesmos 300 seriam contados duas vezes.
  assert.equal(calc.totaisDoMes(e, 2026, 9).saiu, 44000 + 50000);
});

test('o total dos bancos não inclui a dívida do cartão', () => {
  const e = cenarioComCartao();
  const bancos = calc.saldos(e, '2026-09-30', 'conta');
  const cartoes = calc.saldos(e, '2026-09-30', 'cartao');
  assert.equal(bancos.linhas.length, 3);
  assert.equal(cartoes.linhas.length, 1);
  // Bancos: 3057,10 − 300 pagos + 290 + 912,90 = 3960,00
  assert.equal(bancos.total, 396000);
  assert.equal(cartoes.total, -20000);
});

test('conta gravada antes dos cartões existirem continua sendo banco', () => {
  const e = cenario(); // nenhuma conta tem o campo `tipo`
  assert.equal(calc.tipoDaConta(e.contas[0]), 'conta');
  assert.equal(calc.saldos(e, '2026-09-30', 'conta').linhas.length, 3);
  assert.equal(calc.faturaEmAberto(e, '2026-09-30'), 0);
});

test('fatura paga a mais não vira dívida negativa', () => {
  const e = cenarioComCartao();
  e.lancamentos.push({ id: '9', data: '2026-09-25', tipo: 'transferencia', valor: 90000, contaId: 'a', contaDestinoId: 'cc' });
  assert.equal(calc.saldoDaConta(e, 'cc', '2026-09-30'), 70000); // crédito a favor
  assert.equal(calc.faturaEmAberto(e, '2026-09-30'), 0);
});

test('a fatura fica em aberto desde a compra até o dia do débito', () => {
  // O ciclo real do cartão: compra-se num mês, paga-se no seguinte. Lançar a
  // compra no mês do pagamento incha um mês e esvazia o outro — os dois
  // passam a mentir.
  const e = cenario();
  e.contas.push({ id: 'cc', nome: 'Cartão BB', tipo: 'cartao', saldoInicial: 0, ordem: 3 });
  e.lancamentos = [
    { id: 'c1', data: '2026-08-12', tipo: 'saida', valor: 40000, contaId: 'cc' },
    { id: 'c2', data: '2026-08-25', tipo: 'saida', valor: 25229, contaId: 'cc' },
    { id: 'p', data: '2026-09-10', tipo: 'transferencia', valor: 65229, contaId: 'a', contaDestinoId: 'cc' },
  ];

  assert.equal(calc.faturaEmAberto(e, '2026-08-31'), 65229, 'em agosto ele deve');
  assert.equal(calc.faturaEmAberto(e, '2026-09-09'), 65229, 'na véspera ainda deve');
  assert.equal(calc.faturaEmAberto(e, '2026-09-10'), 0, 'no dia do débito, quitada');

  // O gasto conta em AGOSTO, quando aconteceu. Setembro só vê a transferência,
  // que não é gasto.
  assert.equal(calc.totaisDoMes(e, 2026, 8).saiu, 65229);
  assert.equal(calc.totaisDoMes(e, 2026, 9).saiu, 0);
});

/* ------------------------ a fatura que vai vencer ----------------------- */

/* Compras em agosto (652,29) que vencem no dia 10 de setembro. */
function cenarioDeFatura() {
  const e = cenario();
  e.contas.push({ id: 'cc', nome: 'Cartão BB', tipo: 'cartao', saldoInicial: 0, ordem: 3, diaVencimento: 10 });
  e.lancamentos = [
    { id: 'c1', data: '2026-08-12', tipo: 'saida', valor: 40000, contaId: 'cc' },
    { id: 'c2', data: '2026-08-25', tipo: 'saida', valor: 25229, contaId: 'cc' },
  ];
  return e;
}

test('a fatura pendente é a que fechou no fim do mês passado', () => {
  const f = calc.faturaAVencer(cenarioDeFatura(), 'cc', '2026-09-03');
  assert.equal(f.fechamento, '2026-08-31');
  assert.equal(f.vencimento, '2026-09-10');
  assert.equal(f.devido, 65229);
  assert.equal(f.falta, 65229);
});

test('compra feita depois do fechamento é da PRÓXIMA fatura', () => {
  const e = cenarioDeFatura();
  e.lancamentos.push({ id: 'c3', data: '2026-09-02', tipo: 'saida', valor: 9900, contaId: 'cc' });

  // Os 99,00 de setembro não podem inflar a fatura que vence dia 10.
  assert.equal(calc.faturaAVencer(e, 'cc', '2026-09-03').falta, 65229);
});

test('pagar zera o aviso, e pagar a menos deixa o que falta', () => {
  const e = cenarioDeFatura();
  e.lancamentos.push({ id: 'p', data: '2026-09-10', tipo: 'transferencia', valor: 65229, contaId: 'a', contaDestinoId: 'cc' });

  assert.equal(calc.faturaAVencer(e, 'cc', '2026-09-09').falta, 65229, 'na véspera ainda falta');
  assert.equal(calc.faturaAVencer(e, 'cc', '2026-09-10').falta, 0, 'pago no dia');
  assert.deepEqual(calc.faturasAVencer(e, '2026-09-10'), [], 'e o aviso some');

  const parcial = cenarioDeFatura();
  parcial.lancamentos.push({ id: 'p', data: '2026-09-05', tipo: 'transferencia', valor: 20000, contaId: 'a', contaDestinoId: 'cc' });
  assert.equal(calc.faturaAVencer(parcial, 'cc', '2026-09-06').falta, 45229);
});

test('pagamento anterior ao fechamento não é contado duas vezes', () => {
  const e = cenarioDeFatura();
  // Pagou 200 ainda em agosto: isso já abateu o saldo daquela data.
  e.lancamentos.push({ id: 'p', data: '2026-08-28', tipo: 'transferencia', valor: 20000, contaId: 'a', contaDestinoId: 'cc' });

  const f = calc.faturaAVencer(e, 'cc', '2026-09-03');
  assert.equal(f.devido, 45229, 'o adiantamento já está no saldo do fechamento');
  assert.equal(f.pago, 0, 'e não conta de novo como pagamento da fatura');
  assert.equal(f.falta, 45229);
});

test('o vencimento acompanha o mês em que se está olhando', () => {
  const e = cenarioDeFatura();
  assert.equal(calc.faturaAVencer(e, 'cc', '2026-09-25').vencimento, '2026-09-10');
  // Em fevereiro o mês anterior é janeiro, com 31 dias.
  assert.equal(calc.faturaAVencer(e, 'cc', '2027-02-05').fechamento, '2027-01-31');
  // E em março, fevereiro — que tem 28 em ano normal.
  assert.equal(calc.faturaAVencer(e, 'cc', '2027-03-05').fechamento, '2027-02-28');
});

test('dia de vencimento fora do calendário é puxado para um que existe', () => {
  const e = cenarioDeFatura();
  e.contas.find((c) => c.id === 'cc').diaVencimento = 31;
  // Dia 31 não existe em todo mês. Uma data que some é pior que uma
  // aproximada, então ela é limitada a 28.
  assert.equal(calc.faturaAVencer(e, 'cc', '2026-09-03').vencimento, '2026-09-28');
});

test('conta que não é cartão não tem fatura', () => {
  assert.equal(calc.faturaAVencer(cenarioDeFatura(), 'a', '2026-09-03'), null);
});

/* --------------------- caixinha e natureza do gasto --------------------- */

test('caixinha é dinheiro seu, mas fora do que dá para gastar hoje', () => {
  const e = cenario();
  e.contas.push({ id: 'cx', nome: 'Caixinha do Nubank', tipo: 'reserva', saldoInicial: 0, ordem: 3 });
  // Guardar 800 do Nubank na caixinha é transferência: o total não muda,
  // mas o disponível cai e o guardado sobe.
  e.lancamentos.push({ id: 'g1', data: '2026-09-20', tipo: 'transferencia', valor: 80000, contaId: 'b', contaDestinoId: 'cx' });

  const bancos = calc.saldos(e, '2026-09-30', 'conta');
  const guardado = calc.saldos(e, '2026-09-30', 'reserva');

  assert.equal(bancos.linhas.length, 3, 'a caixinha não entra na lista dos bancos');
  assert.equal(guardado.total, 80000);
  // Banco B tinha 290,00 e guardou 800? Não cabe — fica negativo, e o app
  // mostra isso em vez de esconder.
  assert.equal(calc.saldoDaConta(e, 'b', '2026-09-30'), 29000 - 80000);
  // Guardar não é gasto.
  assert.equal(calc.totaisDoMes(e, 2026, 9).saiu, 44000);
});

test('a fatura se divide em corrente e esporádico — e só a do cartão', () => {
  const e = cenario();
  e.contas.push({ id: 'cc', nome: 'Cartão BB', tipo: 'cartao', saldoInicial: 0, ordem: 3 });
  e.lancamentos = [
    { id: '1', data: '2026-09-05', tipo: 'saida', valor: 4500, contaId: 'cc', natureza: 'corrente' },
    { id: '2', data: '2026-09-06', tipo: 'saida', valor: 1290, contaId: 'cc', natureza: 'corrente' },
    { id: '3', data: '2026-09-07', tipo: 'saida', valor: 20000, contaId: 'cc', natureza: 'esporadico' },
    // Gasto em conta corrente NÃO entra nessa divisão: a pergunta é da
    // fatura, não da vida inteira.
    { id: '4', data: '2026-09-08', tipo: 'saida', valor: 99900, contaId: 'a', natureza: 'corrente' },
  ];

  const r = calc.porNatureza(e, 2026, 9);
  assert.equal(r.corrente, 5790);
  assert.equal(r.esporadico, 20000);
  assert.equal(r.total, 25790, 'o gasto do banco ficou de fora');
  assert.equal(Math.round(r.fatiaCorrente * 100), 22);
});

test('gasto de cartão sem rótulo conta como esporádico', () => {
  // Dizer que algo se repete todo mês é uma afirmação; na dúvida, não se faz.
  assert.equal(calc.naturezaDoLancamento({ natureza: 'corrente' }), 'corrente');
  assert.equal(calc.naturezaDoLancamento({}), 'esporadico');
  assert.equal(calc.naturezaDoLancamento(null), 'esporadico');
});

/* ---------------------------- parcelamento ------------------------------ */

test('parcela quebrada não perde nem inventa centavo', () => {
  // 100,00 em 3x: 33,333... não existe em dinheiro. O resto vai na primeira.
  const p = fmt.dividirEmParcelas(10000, 3);
  assert.deepEqual(p, [3334, 3333, 3333]);
  assert.equal(p.reduce((a, b) => a + b, 0), 10000);

  // A soma tem de fechar exata para qualquer valor e qualquer número de vezes.
  for (const total of [10000, 48990, 1, 99999, 123457]) {
    for (const vezes of [2, 3, 6, 7, 10, 12, 24]) {
      const soma = fmt.dividirEmParcelas(total, vezes).reduce((a, b) => a + b, 0);
      assert.equal(soma, total, `${total} em ${vezes}x`);
    }
  }
});

test('parcela de 489,90 em 10x dá exatamente 48,99', () => {
  assert.deepEqual(new Set(fmt.dividirEmParcelas(48990, 10)), new Set([4899]));
});

test('parcela cai no último dia quando o mês de destino é mais curto', () => {
  assert.equal(fmt.somarMeses('2026-01-31', 1), '2026-02-28'); // não 03/03
  assert.equal(fmt.somarMeses('2028-01-31', 1), '2028-02-29'); // bissexto
  assert.equal(fmt.somarMeses('2026-03-31', 1), '2026-04-30');
  assert.equal(fmt.somarMeses('2026-09-15', 3), '2026-12-15');
  assert.equal(fmt.somarMeses('2026-11-20', 3), '2027-02-20'); // vira o ano
});

test('a fatura só mostra as parcelas que já venceram', () => {
  const e = cenario();
  e.contas.push({ id: 'cc', nome: 'Cartão BB', tipo: 'cartao', saldoInicial: 0, ordem: 3 });
  // Geladeira de 489,90 em 10x, a partir de setembro.
  fmt.dividirEmParcelas(48990, 10).forEach((valor, i) => {
    e.lancamentos.push({
      id: `p${i}`,
      data: fmt.somarMeses('2026-09-08', i),
      tipo: 'saida',
      valor,
      contaId: 'cc',
      categoriaId: 'casa',
      grupo: 'g1',
      parcela: i + 1,
      parcelasTotal: 10,
    });
  });

  // Em setembro, só a 1ª parcela pesou — não os 489,90 inteiros.
  assert.equal(calc.faturaEmAberto(e, '2026-09-30'), 4899);
  assert.equal(calc.faturaEmAberto(e, '2026-11-30'), 4899 * 3);
  assert.equal(calc.faturaEmAberto(e, '2027-06-30'), 48990); // todas as 10

  // E cada mês carrega só a SUA parcela no "saiu" — nunca a compra inteira.
  // Outubro já tinha uma saída de 500,00 no cenário base, então o total do
  // mês é ela mais uma única parcela de 48,99.
  assert.equal(calc.totaisDoMes(e, 2026, 10).saiu, 50000 + 4899);
  assert.equal(calc.totaisDoMes(e, 2026, 11).saiu, 4899);
});

test('dinheiro digitado em qualquer formato vira o mesmo inteiro', () => {
  assert.equal(fmt.paraCentavos('1.234,56'), 123456);
  assert.equal(fmt.paraCentavos('1234,56'), 123456);
  assert.equal(fmt.paraCentavos('1234.56'), 123456);
  assert.equal(fmt.paraCentavos('R$ 89'), 8900);
  assert.equal(fmt.paraCentavos(''), 0);
  assert.equal(fmt.paraCentavos('abc'), 0);
});

test('centavos somam sem o erro de ponto flutuante', () => {
  // Em float, 0.1 + 0.2 !== 0.3. Em centavos, 10 + 20 === 30, sempre.
  const soma = [10, 20, 30, 1, 1, 1].reduce((a, b) => a + b, 0);
  assert.equal(soma, 63);
  // O separador que o pt-BR põe depois do "R$" é espaço fixo (U+00A0), não
  // espaço comum. Some no visual, mas quebra comparação de texto e busca —
  // por isso o teste é explícito quanto a ele.
  assert.equal(fmt.moeda(soma), 'R$ 0,63');
});

test('a data não escorrega um dia por causa de fuso horário', () => {
  assert.equal(fmt.dataCurta('2026-09-17'), '17/09');
  assert.equal(fmt.paraData('2026-09-17').getDate(), 17);
  assert.equal(fmt.dataLonga('2026-01-01'), '1 de janeiro');
});

test('título de mês começa com maiúscula; data no meio da frase, não', () => {
  // A regra do português é mês em minúscula — mas só dentro de uma frase.
  // "Setembro de 2026" é o título da tela, e título começa com maiúscula.
  assert.equal(fmt.mesPorExtenso(2026, 9), 'Setembro de 2026');
  assert.equal(fmt.mesCurto(9), 'Set');
  assert.equal(fmt.diaDaSemana('2026-09-17'), 'Qui');
  assert.equal(fmt.dataLonga('2026-09-17'), '17 de setembro');
});

test('virada de ano ao navegar entre meses', () => {
  assert.deepEqual(fmt.deslocarMes(2026, 1, -1), { ano: 2025, mes: 12 });
  assert.deepEqual(fmt.deslocarMes(2026, 12, 1), { ano: 2027, mes: 1 });
});

test('fevereiro de ano bissexto termina no dia 29', () => {
  assert.equal(fmt.limitesDoMes(2028, 2).fim, '2028-02-29');
  assert.equal(fmt.limitesDoMes(2026, 2).fim, '2026-02-28');
});

/* =========================== busca no extrato =========================== */

/* Cenário próprio: a busca só prova o que promete se os achados estiverem
   espalhados por meses diferentes e escritos com acento. */
function paraBuscar() {
  return {
    contas: [
      { id: 'bb', nome: 'Banco do Brasil', tipo: 'conta', saldoInicial: 0, ordem: 0 },
      { id: 'nu', nome: 'Nubank', tipo: 'conta', saldoInicial: 0, ordem: 1 },
      { id: 'cbb', nome: 'Cartão BB', tipo: 'cartao', saldoInicial: 0, ordem: 2 },
    ],
    categorias: [
      { id: 'alim', nome: 'Alimentação', tipo: 'saida' },
      { id: 'saude', nome: 'Saúde', tipo: 'saida' },
    ],
    lancamentos: [
      { id: '1', data: '2026-03-14', tipo: 'saida', valor: 4590, contaId: 'nu', categoriaId: 'alim', descricao: 'iFood' },
      { id: '2', data: '2026-07-02', tipo: 'saida', valor: 18000, contaId: 'bb', categoriaId: 'saude', descricao: 'Veterinário' },
      { id: '3', data: '2026-09-08', tipo: 'saida', valor: 4590, contaId: 'cbb', categoriaId: 'alim', descricao: 'iFood' },
      { id: '4', data: '2026-09-10', tipo: 'transferencia', valor: 57050, contaId: 'bb', contaDestinoId: 'cbb', descricao: 'Fatura do Cartão BB' },
      { id: '5', data: '2026-09-11', tipo: 'entrada', valor: 200000, contaId: 'bb', descricao: 'Ajuda da família' },
    ],
  };
}

// O motivo de a busca existir: quem procura não lembra o mês.
test('a busca atravessa os meses, do mais recente para o mais antigo', () => {
  const achados = calc.buscar(paraBuscar(), 'ifood');
  assert.deepEqual(achados.map((l) => l.data), ['2026-09-08', '2026-03-14']);
});

test('acento e maiúscula não atrapalham quem digita com pressa', () => {
  const e = paraBuscar();
  assert.equal(calc.buscar(e, 'veterinario').length, 1);
  assert.equal(calc.buscar(e, 'VETERINÁRIO').length, 1);
  assert.equal(calc.buscar(e, 'alimentacao').length, 2); // acha pela categoria
  assert.equal(calc.buscar(e, 'família').length, 1);
});

// Duas palavras estreitam o resultado mesmo vindo de pedaços diferentes do
// lançamento: uma da descrição, outra do nome do banco.
test('cada palavra pode vir de um pedaço diferente do lançamento', () => {
  const e = paraBuscar();
  assert.deepEqual(calc.buscar(e, 'ifood nubank').map((l) => l.id), ['1']);
  assert.deepEqual(calc.buscar(e, 'ifood cartão').map((l) => l.id), ['3']);
  assert.equal(calc.buscar(e, 'ifood veterinário').length, 0);
});

test('o valor escrito e a data também são procuráveis', () => {
  const e = paraBuscar();
  assert.equal(calc.buscar(e, '45,90').length, 2);
  assert.deepEqual(calc.buscar(e, '10/09').map((l) => l.id), ['4']);
});

// Buscar com um banco filtrado tem de continuar respeitando o filtro, senão
// a tela mostraria lançamento de um banco que a pessoa acabou de excluir.
test('a busca respeita o banco filtrado, inclusive como destino', () => {
  const e = paraBuscar();
  assert.deepEqual(calc.buscar(e, 'ifood', 'nu').map((l) => l.id), ['1']);
  // A fatura sai do BB e entra no cartão: o cartão a vê como destino.
  assert.deepEqual(calc.buscar(e, 'fatura', 'cbb').map((l) => l.id), ['4']);
});

test('busca vazia ou só com espaços não devolve o histórico inteiro', () => {
  const e = paraBuscar();
  assert.deepEqual(calc.buscar(e, ''), []);
  assert.deepEqual(calc.buscar(e, '   '), []);
  assert.deepEqual(calc.buscar(e, undefined), []);
});

// O total do que foi achado obedece à mesma regra do mês: a transferência
// aparece na lista, porque é um lançamento de verdade, mas não entra nem em
// "entrou" nem em "saiu".
test('o total do que foi achado deixa a transferência de fora', () => {
  const e = paraBuscar();
  const achados = calc.buscar(e, 'cartão bb'); // pega a compra e a fatura
  assert.equal(achados.length, 2);
  assert.deepEqual(calc.totaisDe(achados), {
    entrou: 0, saiu: 4590, sobrou: -4590, quantidade: 2,
  });
});

// A linha do extrato e a busca leem o mesmo rótulo. Se cada uma tivesse o
// seu, procurar por "fatura" não acharia a linha escrita "Pagamento da
// fatura" — e ninguém teria como adivinhar o porquê.
test('o rótulo mostrado na tela é o mesmo que a busca procura', () => {
  const e = paraBuscar();
  const fatura = e.lancamentos.find((l) => l.id === '4');
  fatura.descricao = '';   // como o app grava quando ninguém escreve nada

  assert.equal(calc.rotuloDoLancamento(e, fatura), 'Pagamento da fatura');
  assert.deepEqual(calc.buscar(e, 'fatura').map((l) => l.id), ['4']);

  // Sem descrição e sem cartão no destino, o nome é o do mundo real também.
  const entreBancos = { id: '9', data: '2026-05-01', tipo: 'transferencia', valor: 100, contaId: 'bb', contaDestinoId: 'nu', descricao: '' };
  assert.equal(calc.rotuloDoLancamento(e, entreBancos), 'Transferência entre bancos');

  // Gasto sem descrição se chama pela categoria, e é por ela que se acha.
  const semDescricao = { id: '8', data: '2026-05-02', tipo: 'saida', valor: 900, contaId: 'bb', categoriaId: 'saude', descricao: '' };
  assert.equal(calc.rotuloDoLancamento(e, semDescricao), 'Saúde');
});

/* ====================== gastos que se repetem =========================== */

function comRecorrentes() {
  return {
    contas: [
      { id: 'cbb', nome: 'Cartão BB', tipo: 'cartao', saldoInicial: 0, ordem: 0 },
    ],
    categorias: [{ id: 'ass', nome: 'Assinaturas', tipo: 'saida' }],
    recorrentes: [
      { id: 'apple', descricao: 'Apple', valor: 1990, dia: 15, contaId: 'cbb', categoriaId: 'ass', tipo: 'saida', natureza: 'corrente', desde: '2026-09', ativo: true },
      { id: 'spotify', descricao: 'Spotify', valor: 1290, dia: 16, contaId: 'cbb', categoriaId: 'ass', tipo: 'saida', natureza: 'corrente', desde: '2026-09', ativo: true },
    ],
    lancamentos: [],
  };
}

test('o gasto que se repete só aparece depois que o dia chega', () => {
  const e = comRecorrentes();
  // Dia 14: nenhum dos dois chegou ainda.
  assert.equal(calc.recorrentesPendentes(e, 2026, 9, '2026-09-14').length, 0);
  // Dia 15: só a Apple.
  assert.deepEqual(
    calc.recorrentesPendentes(e, 2026, 9, '2026-09-15').map((p) => p.recorrente.id),
    ['apple']
  );
  // Dia 19: os dois, na ordem em que caem.
  assert.deepEqual(
    calc.recorrentesPendentes(e, 2026, 9, '2026-09-19').map((p) => p.recorrente.id),
    ['apple', 'spotify']
  );
});

// O que marca "já lançado" é o recorrenteId, não o nome nem o valor: o dia em
// que o Spotify subir de preço, comparar por valor passaria a oferecer de novo
// um gasto que já está lá.
test('o que já foi lançado no mês some do aviso, mesmo com o valor corrigido', () => {
  const e = comRecorrentes();
  e.lancamentos.push({
    id: 'x', data: '2026-09-16', tipo: 'saida', valor: 1390,
    contaId: 'cbb', categoriaId: 'ass', descricao: 'Spotify', recorrenteId: 'spotify',
  });
  assert.deepEqual(
    calc.recorrentesPendentes(e, 2026, 9, '2026-09-19').map((p) => p.recorrente.id),
    ['apple']
  );
});

// Lançar em setembro não pode apagar o aviso de outubro: são meses diferentes.
test('lançar num mês não marca o mês seguinte como resolvido', () => {
  const e = comRecorrentes();
  e.lancamentos.push({
    id: 'x', data: '2026-09-15', tipo: 'saida', valor: 1990,
    contaId: 'cbb', descricao: 'Apple', recorrenteId: 'apple',
  });
  assert.equal(calc.recorrentesPendentes(e, 2026, 9, '2026-10-20').length, 1); // só o Spotify
  assert.equal(calc.recorrentesPendentes(e, 2026, 10, '2026-10-20').length, 2); // os dois de novo
});

// Cadastrar hoje não pode fazer o app oferecer os meses anteriores: aquele
// dinheiro, se saiu, já está lançado de outro jeito.
test('mês anterior ao cadastro não oferece nada', () => {
  const e = comRecorrentes();
  assert.equal(calc.recorrentesPendentes(e, 2026, 8, '2026-09-19').length, 0);
  assert.equal(calc.recorrentesPendentes(e, 2026, 3, '2026-09-19').length, 0);
});

test('desligar um gasto que se repete o tira do aviso sem apagar o histórico', () => {
  const e = comRecorrentes();
  e.recorrentes[0].ativo = false;
  assert.deepEqual(
    calc.recorrentesPendentes(e, 2026, 9, '2026-09-19').map((p) => p.recorrente.id),
    ['spotify']
  );
});

// Um cartão excluído deixaria o lançamento órfão, apontando para um id que
// não existe mais — e o saldo de ninguém mudaria.
test('gasto apontando para conta que não existe mais não é oferecido', () => {
  const e = comRecorrentes();
  e.contas = [];
  assert.equal(calc.recorrentesPendentes(e, 2026, 9, '2026-09-19').length, 0);
});

test('dia 31 cai no último dia dos meses que não têm 31', () => {
  const r = { dia: 31 };
  assert.equal(calc.dataDoRecorrente(r, 2026, 1), '2026-01-31');
  assert.equal(calc.dataDoRecorrente(r, 2026, 4), '2026-04-30');
  assert.equal(calc.dataDoRecorrente(r, 2026, 2), '2026-02-28');
  assert.equal(calc.dataDoRecorrente(r, 2028, 2), '2028-02-29'); // bissexto
});

test('o total por mês soma só os que estão ligados, e só os gastos', () => {
  const e = comRecorrentes();
  assert.equal(calc.totalDosRecorrentes(e), 3280); // 19,90 + 12,90
  e.recorrentes[1].ativo = false;
  assert.equal(calc.totalDosRecorrentes(e), 1990);
  e.recorrentes.push({ id: 's', descricao: 'Salário', valor: 500000, dia: 5, contaId: 'cbb', tipo: 'entrada', ativo: true });
  assert.equal(calc.totalDosRecorrentes(e), 1990); // entrada não é gasto
});

/* ==================== o que falta classificar =========================== */

function paraClassificarCenario() {
  return {
    contas: [
      { id: 'bb', nome: 'Banco do Brasil', tipo: 'conta', saldoInicial: 0, ordem: 0 },
      { id: 'cbb', nome: 'Cartão BB', tipo: 'cartao', saldoInicial: 0, ordem: 1 },
    ],
    categorias: [
      { id: 'alim', nome: 'Alimentação', tipo: 'saida' },
      { id: 'aj', nome: 'Ajuda da família', tipo: 'entrada' },
    ],
    lancamentos: [
      { id: '1', data: '2026-03-02', tipo: 'saida', valor: 5000, contaId: 'bb', categoriaId: null, descricao: 'Mercado' },
      { id: '2', data: '2026-04-02', tipo: 'saida', valor: 6000, contaId: 'bb', categoriaId: null, descricao: 'mercado' },
      { id: '3', data: '2026-05-02', tipo: 'saida', valor: 7000, contaId: 'cbb', categoriaId: null, descricao: 'MERCADO' },
      { id: '4', data: '2026-05-09', tipo: 'saida', valor: 4590, contaId: 'cbb', categoriaId: null, descricao: 'iFood' },
      { id: '5', data: '2026-06-01', tipo: 'entrada', valor: 200000, contaId: 'bb', categoriaId: null, descricao: 'Ajuda' },
      { id: '6', data: '2026-06-10', tipo: 'transferencia', valor: 30000, contaId: 'bb', contaDestinoId: 'cbb', categoriaId: null, descricao: '' },
      { id: '7', data: '2026-07-01', tipo: 'saida', valor: 1000, contaId: 'bb', categoriaId: 'alim', descricao: 'Padaria' },
      { id: '8', data: '2026-07-05', tipo: 'saida', valor: 2500, contaId: 'bb', categoriaId: null, descricao: '' },
    ],
  };
}

// O ganho inteiro está aqui: "Mercado", "mercado" e "MERCADO" são a mesma
// coisa para quem digitou, e classificar os três de uma vez é o que
// transforma 154 diálogos numa dúzia de toques.
test('lançamentos com o mesmo nome viram um grupo só, sem ligar para maiúscula', () => {
  const grupos = calc.paraClassificar(paraClassificarCenario());
  const mercado = grupos.find((g) => g.itens.length === 3);

  assert.deepEqual(mercado.itens.map((l) => l.id), ['1', '2', '3']);
  assert.equal(mercado.valor, 18000);
  assert.equal(mercado.tipo, 'saida');
});

test('o maior grupo vem primeiro, que é o que encolhe a fila mais rápido', () => {
  const grupos = calc.paraClassificar(paraClassificarCenario());
  assert.equal(grupos[0].itens.length, 3);
  assert.deepEqual(grupos.map((g) => g.itens.length), [3, 1, 1, 1]);
});

// Transferência não tem categoria por definição: passar dinheiro de um banco
// para outro não é gasto de nada. Oferecê-la para classificar seria pedir uma
// resposta que não existe.
test('transferência nunca entra na fila de classificar', () => {
  const grupos = calc.paraClassificar(paraClassificarCenario());
  const todos = grupos.flatMap((g) => g.itens.map((l) => l.id));
  assert.equal(todos.includes('6'), false);
  assert.equal(calc.quantosSemCategoria(paraClassificarCenario()), 6);
});

test('o que já tem categoria não volta para a fila', () => {
  const grupos = calc.paraClassificar(paraClassificarCenario());
  const todos = grupos.flatMap((g) => g.itens.map((l) => l.id));
  assert.equal(todos.includes('7'), false);
});

// Entrada e gasto não podem cair no mesmo grupo: as categorias são separadas,
// e um grupo misto não teria lista de categorias para oferecer.
test('entrada e gasto ficam em grupos separados', () => {
  const e = paraClassificarCenario();
  e.lancamentos.push({ id: '9', data: '2026-06-02', tipo: 'saida', valor: 100, contaId: 'bb', categoriaId: null, descricao: 'Ajuda' });
  const grupos = calc.paraClassificar(e);
  const ajudas = grupos.filter((g) => g.rotulo.toLowerCase() === 'ajuda');
  assert.equal(ajudas.length, 2);
  assert.deepEqual(ajudas.map((g) => g.tipo).sort(), ['entrada', 'saida']);
});

test('lançamento sem descrição tem o seu próprio grupo, com nome legível', () => {
  const grupos = calc.paraClassificar(paraClassificarCenario());
  const semNome = grupos.find((g) => g.itens.some((l) => l.id === '8'));
  assert.equal(semNome.rotulo, 'Sem descrição');
});

test('sem nada para classificar, a fila é vazia', () => {
  const e = paraClassificarCenario();
  for (const l of e.lancamentos) l.categoriaId = 'alim';
  assert.deepEqual(calc.paraClassificar(e), []);
  assert.equal(calc.quantosSemCategoria(e), 0);
});

/* ==================== o que fugiu da média ============================== */

/* Constrói um histórico onde cada mês tem os gastos pedidos, por categoria. */
function comHistoricoDeCategorias(porMes) {
  let n = 0;
  const lancamentos = [];
  for (const [chaveMes, gastos] of Object.entries(porMes)) {
    for (const [categoriaId, valor] of Object.entries(gastos)) {
      if (!valor) continue;
      lancamentos.push({
        id: 'l' + (++n), data: `${chaveMes}-10`, tipo: 'saida',
        valor, contaId: 'bb', categoriaId, descricao: categoriaId,
      });
    }
  }
  return {
    contas: [{ id: 'bb', nome: 'Banco do Brasil', tipo: 'conta', saldoInicial: 0, ordem: 0 }],
    categorias: [
      { id: 'alim', nome: 'Alimentação', tipo: 'saida' },
      { id: 'saude', nome: 'Saúde', tipo: 'saida' },
      { id: 'ass', nome: 'Assinaturas', tipo: 'saida' },
    ],
    lancamentos,
  };
}

test('categoria bem acima do mês passado é apontada', () => {
  const e = comHistoricoDeCategorias({
    '2026-08': { alim: 31000 },
    '2026-09': { alim: 42000 },
  });

  const achados = calc.categoriasQueSubiram(e, 2026, 9);
  assert.equal(achados.length, 1);
  assert.equal(achados[0].categoriaId, 'alim');
  assert.equal(achados[0].anterior, 31000);
  assert.equal(achados[0].aumento, 11000);
  assert.deepEqual(achados[0].mesAnterior, { ano: 2026, mes: 8 });
});

test('alta pequena não vira aviso', () => {
  const e = comHistoricoDeCategorias({
    '2026-08': { alim: 31000 },
    '2026-09': { alim: 32500 },   // 5% acima: é só a vida
  });
  assert.deepEqual(calc.categoriasQueSubiram(e, 2026, 9), []);
});

// Gasto que estreia não subiu: não havia de onde subir. Alardear todo gasto
// novo como alta transformaria o aviso em lista de compras.
test('categoria que não existia no mês passado fica de fora', () => {
  const e = comHistoricoDeCategorias({
    '2026-08': {},
    '2026-09': { saude: 18000 },
  });
  assert.deepEqual(calc.categoriasQueSubiram(e, 2026, 9), []);
});

// Porcentagem sozinha grita por pouco dinheiro: 54% de R$ 12,90 é R$ 7.
test('categoria pequena não dispara aviso por causa de trocados', () => {
  const e = comHistoricoDeCategorias({
    '2026-08': { ass: 1290 },
    '2026-09': { ass: 1990 },
  });
  assert.deepEqual(calc.categoriasQueSubiram(e, 2026, 9), []);
});

// E o valor sozinho cala quando tudo sobe um pouco: R$ 40 em cima de R$ 3.000
// é ruído, não notícia.
test('valor grande sobre base grande não dispara sem a porcentagem', () => {
  const e = comHistoricoDeCategorias({
    '2026-08': { alim: 300000 },
    '2026-09': { alim: 304000 },
  });
  assert.deepEqual(calc.categoriasQueSubiram(e, 2026, 9), []);
});

test('quem subiu mais aparece primeiro', () => {
  const e = comHistoricoDeCategorias({
    '2026-08': { alim: 30000, saude: 10000 },
    '2026-09': { alim: 40000, saude: 30000 },
  });
  const achados = calc.categoriasQueSubiram(e, 2026, 9);
  assert.deepEqual(achados.map((a) => a.categoriaId), ['saude', 'alim']);
  assert.deepEqual(achados.map((a) => a.aumento), [20000, 10000]);
});

// Categoria que cai não vira aviso: o bloco é sobre o que subiu, e listar
// queda junto faria a pessoa procurar qual é qual.
test('categoria que gastou menos que no mês passado não aparece', () => {
  const e = comHistoricoDeCategorias({
    '2026-08': { alim: 50000 },
    '2026-09': { alim: 10000 },
  });
  assert.deepEqual(calc.categoriasQueSubiram(e, 2026, 9), []);
});

// "Sem categoria" não é uma categoria: é trabalho que falta fazer, e para
// isso existe o classificador.
test('sem categoria nunca vira aviso de alta', () => {
  const e = comHistoricoDeCategorias({ '2026-08': { alim: 10000 } });
  for (const mes of ['08', '09']) {
    e.lancamentos.push({
      id: 'x' + mes, data: `2026-${mes}-11`, tipo: 'saida',
      valor: mes === '09' ? 99000 : 10000, contaId: 'bb', categoriaId: null, descricao: '',
    });
  }
  const achados = calc.categoriasQueSubiram(e, 2026, 9);
  assert.equal(achados.some((a) => a.categoriaId === 'sem-categoria'), false);
});

/* ====================== a fronteira do histórico ======================== */

test('a fronteira é o mês do lançamento mais antigo', () => {
  const e = cenario();
  assert.deepEqual(calc.primeiroMes(e), { ano: 2026, mes: 9 });

  e.lancamentos.push({ id: 'x', data: '2026-03-14', tipo: 'saida', valor: 100, contaId: 'a' });
  assert.deepEqual(calc.primeiroMes(e), { ano: 2026, mes: 3 });
});

// Sai do dado, não de uma data escrita no código: no dia em que entrar
// histórico mais velho, a fronteira anda sozinha.
test('a fronteira anda sozinha quando entra histórico mais antigo', () => {
  const e = cenario();
  e.lancamentos.push({ id: 'y', data: '2025-11-02', tipo: 'saida', valor: 100, contaId: 'a' });
  assert.deepEqual(calc.primeiroMes(e), { ano: 2025, mes: 11 });
});

test('sem lançamento nenhum não existe fronteira', () => {
  assert.equal(calc.primeiroMes({ contas: [], categorias: [], lancamentos: [] }), null);
});

test('parcelas da mesma compra viram um grupo só no classificador', () => {
  const estado = {
    contas: [{ id: 'c1', nome: 'Cartão BB', tipo: 'cartao', saldoInicial: 0 }],
    categorias: [],
    lancamentos: [
      { id: '1', data: '2026-03-03', tipo: 'saida', valor: 714, contaId: 'c1', descricao: 'Curso (parcela 2/12)' },
      { id: '2', data: '2026-04-03', tipo: 'saida', valor: 714, contaId: 'c1', descricao: 'Curso (parcela 3/12)' },
      { id: '3', data: '2026-05-03', tipo: 'saida', valor: 714, contaId: 'c1', descricao: 'Curso (parcela 4/12)' },
      { id: '4', data: '2026-04-09', tipo: 'saida', valor: 2212, contaId: 'c1', descricao: 'Mercado Livre' },
      { id: '5', data: '2026-03-19', tipo: 'saida', valor: 3883, contaId: 'c1', descricao: 'Mercado Livre (parcela 2/6)' },
    ],
  };
  const fila = calc.paraClassificar(estado);

  // Duas escolhas em vez de cinco, e a compra à vista entra no mesmo balaio
  // da parcelada porque é a mesma loja.
  assert.equal(fila.length, 2);
  assert.equal(fila[0].rotulo, 'Curso');
  assert.equal(fila[0].itens.length, 3);
  assert.equal(fila[1].rotulo, 'Mercado Livre');
  assert.equal(fila[1].itens.length, 2);
});

test('nome sem parcela nenhuma continua inteiro', () => {
  assert.equal(calc.semParcela('Ifood — Ponto Livre Hamburg'), 'Ifood — Ponto Livre Hamburg');
  assert.equal(calc.semParcela('Exame (parcela 1/2)'), 'Exame');
  // Só no fim: "(parcela 1/2) do curso" é nome, não sufixo.
  assert.equal(calc.semParcela('(parcela 1/2) do curso'), '(parcela 1/2) do curso');
});

/* ---------------------- as análises do Resumo ------------------------- */

test('guardar na caixinha não parece prejuízo no patrimônio', () => {
  const e = {
    contas: [
      { id: 'banco', nome: 'Banco', tipo: 'conta', saldoInicial: 100000, ordem: 0 },
      { id: 'caixa', nome: 'Caixinha', tipo: 'reserva', saldoInicial: 0, ordem: 1 },
      { id: 'cartao', nome: 'Cartão', tipo: 'cartao', saldoInicial: 0, ordem: 2 },
    ],
    categorias: [],
    lancamentos: [
      { id: '1', data: '2026-09-10', tipo: 'transferencia', valor: 40000, contaId: 'banco', contaDestinoId: 'caixa' },
      { id: '2', data: '2026-09-11', tipo: 'saida', valor: 5000, contaId: 'cartao' },
    ],
  };
  const [setembro] = calc.patrimonioPorMes(e, 2026, 9, 1);

  // Mandar 400 para a caixinha derruba o disponível e não muda o total: é a
  // diferença entre guardar e torrar, e é o ponto do gráfico inteiro.
  assert.equal(setembro.disponivel, 60000);
  assert.equal(setembro.guardado, 40000);
  assert.equal(setembro.total, 100000);

  // A fatura de 50 não entra: dívida de cartão não é patrimônio a menos aqui.
  assert.equal(setembro.total, 100000);
});

test('histórico da categoria mostra zero no mês em que ela não apareceu', () => {
  const e = {
    contas: [{ id: 'a', nome: 'Banco', saldoInicial: 0, ordem: 0 }],
    categorias: [{ id: 'comida', nome: 'Comida', tipo: 'saida' }],
    lancamentos: [
      { id: '1', data: '2026-07-10', tipo: 'saida', valor: 10000, contaId: 'a', categoriaId: 'comida' },
      { id: '2', data: '2026-09-10', tipo: 'saida', valor: 30000, contaId: 'a', categoriaId: 'comida' },
    ],
  };
  const meses = calc.historicoDaCategoria(e, 'comida', 2026, 9, 3);
  assert.deepEqual(meses.map((m) => m.valor), [10000, 0, 30000]);
});

test('lançamento repetido é achado; o par de uma transferência não é', () => {
  const e = {
    contas: [
      { id: 'a', nome: 'Banco A', saldoInicial: 0, ordem: 0 },
      { id: 'b', nome: 'Banco B', saldoInicial: 0, ordem: 1 },
    ],
    categorias: [],
    lancamentos: [
      { id: 'x', data: '2026-08-06', tipo: 'entrada', valor: 30834, contaId: 'a', descricao: 'Retroativo' },
      { id: 'y', data: '2026-08-06', tipo: 'saida', valor: 30834, contaId: 'a', descricao: 'Outra coisa' },
      { id: 'z', data: '2026-08-07', tipo: 'entrada', valor: 30834, contaId: 'a', descricao: 'Outro dia' },
      { id: 'w', data: '2026-08-06', tipo: 'entrada', valor: 30834, contaId: 'b', descricao: 'Outro banco' },
    ],
  };

  // O erro do Itaú: a mesma entrada, no mesmo dia, no mesmo banco.
  const achados = calc.possiveisRepetidos(e, {
    contaId: 'a', data: '2026-08-06', tipo: 'entrada', valor: 30834,
  });
  assert.deepEqual(achados.map((l) => l.id), ['x']);

  // Editar o próprio lançamento não faz dele um repetido de si mesmo.
  assert.deepEqual(calc.possiveisRepetidos(e, {
    id: 'x', contaId: 'a', data: '2026-08-06', tipo: 'entrada', valor: 30834,
  }), []);

  // Saída de 200 e entrada de 200 no mesmo dia são as duas pontas de uma
  // transferência lançada à mão, não uma duplicata.
  assert.deepEqual(calc.possiveisRepetidos(e, {
    contaId: 'a', data: '2026-08-06', tipo: 'saida', valor: 30834,
  }).map((l) => l.id), ['y']);
});

test('conferência compara com o saldo do DIA em que foi feita', () => {
  const e = {
    contas: [{ id: 'a', nome: 'Banco', tipo: 'conta', saldoInicial: 0, ordem: 0 }],
    categorias: [],
    lancamentos: [
      { id: '1', data: '2026-09-10', tipo: 'entrada', valor: 10000, contaId: 'a' },
      { id: '2', data: '2026-09-20', tipo: 'saida', valor: 3000, contaId: 'a' },
    ],
    conferencias: [{ id: 'c1', contaId: 'a', data: '2026-09-15', saldoInformado: 10000 }],
  };
  const r = calc.estadoDaConferencia(e, 'a', '2026-09-22');

  // Em 15/09 o app tinha 100 e o banco dizia 100: confere. A compra do dia 20
  // veio depois e não pode virar diferença.
  assert.equal(r.noApp, 10000);
  assert.equal(r.diferenca, 0);
  assert.equal(r.diasSemConferir, 7);
});

test('dinheiro contado duas vezes aparece como diferença positiva', () => {
  const e = {
    contas: [{ id: 'a', nome: 'Caixinha', tipo: 'reserva', saldoInicial: 138463, ordem: 0 }],
    categorias: [],
    lancamentos: [
      { id: '1', data: '2026-09-16', tipo: 'entrada', valor: 138300, contaId: 'a' },
    ],
    conferencias: [{ id: 'c1', contaId: 'a', data: '2026-09-22', saldoInformado: 138625 }],
  };
  const r = calc.estadoDaConferencia(e, 'a', '2026-09-22');

  // O caso real da caixinha: app 2.767,63 contra 1.386,25 do banco. App a
  // MAIS, que é a assinatura de dinheiro contado duas vezes.
  assert.equal(r.noApp, 276763);
  assert.equal(r.diferenca, 138138);
  assert.ok(r.diferenca > 0);
});

test('conta nunca conferida pede conferência, e cartão fica de fora', () => {
  const e = {
    contas: [
      { id: 'a', nome: 'Banco', tipo: 'conta', saldoInicial: 0, ordem: 0 },
      { id: 'cc', nome: 'Cartão', tipo: 'cartao', saldoInicial: 0, ordem: 1 },
    ],
    categorias: [], lancamentos: [], conferencias: [],
  };
  const lista = calc.conferencias(e, '2026-09-22');
  assert.deepEqual(lista.map((l) => l.conta.id), ['a']);
  assert.equal(lista[0].pedindo, true);
  assert.equal(lista[0].ultima, null);
});

test('a fatura do mês é a soma do que se gastou no cartão naquele mês', () => {
  const e = {
    contas: [
      { id: 'bb', nome: 'Banco', tipo: 'conta', saldoInicial: 0, ordem: 0 },
      { id: 'cc', nome: 'Cartão', tipo: 'cartao', saldoInicial: -50000, ordem: 1 },
    ],
    categorias: [],
    lancamentos: [
      // de fevereiro: fica de fora, mesmo ainda não tendo sido paga
      { id: '1', data: '2026-02-27', tipo: 'saida', valor: 30900, contaId: 'cc' },
      // pagamento da fatura antiga: transferência, não é compra
      { id: '2', data: '2026-03-10', tipo: 'transferencia', valor: 33295, contaId: 'bb', contaDestinoId: 'cc' },
      { id: '3', data: '2026-03-22', tipo: 'saida', valor: 27540, contaId: 'cc' },
      // comprada dia 30: o banco joga para a fatura seguinte, e aqui conta
      // em março mesmo — é o que ele pediu ao mandar esquecer o fechamento
      { id: '4', data: '2026-03-30', tipo: 'saida', valor: 2699, contaId: 'cc' },
      // estorno abate
      { id: '5', data: '2026-03-31', tipo: 'entrada', valor: 4095, contaId: 'cc' },
    ],
  };
  assert.equal(calc.gastoDoCartaoNoMes(e, 'cc', 2026, 3), 27540 + 2699 - 4095);

  // E continua diferente do saldo, que carrega fevereiro e desconta o pago.
  assert.equal(calc.saldoDaConta(e, 'cc', '2026-03-31'), -50000 - 30900 + 33295 - 27540 - 2699 + 4095);
});

test('o gasto por banco sai do maior para o menor, não na ordem de cadastro', () => {
  const e = {
    contas: [
      { id: 'bb', nome: 'Banco do Brasil', tipo: 'conta', saldoInicial: 0, ordem: 0 },
      { id: 'nu', nome: 'Nubank', tipo: 'conta', saldoInicial: 0, ordem: 1 },
      { id: 'cc', nome: 'Cartão', tipo: 'cartao', saldoInicial: 0, ordem: 2 },
    ],
    categorias: [],
    lancamentos: [
      { id: '1', data: '2026-11-05', tipo: 'saida', valor: 1313, contaId: 'bb' },
      { id: '2', data: '2026-11-06', tipo: 'saida', valor: 4500, contaId: 'nu' },
      { id: '3', data: '2026-11-07', tipo: 'saida', valor: 15390, contaId: 'cc' },
    ],
  };
  // O primeiro cadastrado gastou o MENOS: na ordem de cadastro ele viria na
  // frente, e a barra mais comprida apareceria por último.
  assert.deepEqual(calc.porConta(e, 2026, 11).map((c) => c.conta.id), ['cc', 'nu', 'bb']);
});

/* ---------- parar de cobrar os antigos sem apagar nada ----------------- */

test('o aviso passa a contar só o que foi lançado depois do corte', () => {
  const e = {
    contas: [{ id: 'a', nome: 'Banco', saldoInicial: 0, ordem: 0 }],
    categorias: [{ id: 'c', nome: 'Comida', tipo: 'saida' }],
    lancamentos: [
      { id: '1', criadoEm: '2026-10-01T10:00:00.000Z', data: '2026-10-01', tipo: 'saida', valor: 1000, contaId: 'a', categoriaId: null, descricao: 'Antigo' },
      { id: '2', criadoEm: '2026-11-30T10:00:00.000Z', data: '2026-11-30', tipo: 'saida', valor: 2000, contaId: 'a', categoriaId: null, descricao: 'Novo' },
      // Sem `criadoEm`: é de antes do campo existir, logo é antigo.
      { id: '3', data: '2026-09-01', tipo: 'saida', valor: 3000, contaId: 'a', categoriaId: null, descricao: 'Velho de guerra' },
    ],
  };
  const corte = '2026-11-23T00:00:00.000Z';

  assert.equal(calc.quantosSemCategoria(e), 3, 'sem corte, cobra todos');
  assert.equal(calc.quantosSemCategoria(e, corte), 1, 'com corte, só o lançado depois');
  assert.deepEqual(calc.paraClassificar(e, corte).map((g) => g.rotulo), ['Novo']);
});

// O corte é sobre QUANDO ELE DIGITOU, não sobre a data da compra: lançar hoje
// uma compra de semana passada continua sendo trabalho de hoje.
test('compra antiga lançada hoje continua sendo cobrada', () => {
  const e = {
    contas: [{ id: 'a', nome: 'Banco', saldoInicial: 0, ordem: 0 }],
    categorias: [],
    lancamentos: [
      { id: '1', criadoEm: '2026-11-30T10:00:00.000Z', data: '2026-11-02', tipo: 'saida', valor: 1000, contaId: 'a', categoriaId: null, descricao: 'Esquecido' },
    ],
  };
  assert.equal(calc.quantosSemCategoria(e, '2026-11-23T00:00:00.000Z'), 1);
});

/* ---------------- o saldo no fim de cada dia -------------------------- */

test('o saldo de cada dia acumula a partir do que havia antes do mês', () => {
  const e = {
    contas: [
      { id: 'bb', nome: 'Banco', tipo: 'conta', saldoInicial: 100000, ordem: 0 },
      { id: 'cx', nome: 'Caixinha', tipo: 'reserva', saldoInicial: 500000, ordem: 1 },
    ],
    categorias: [],
    lancamentos: [
      { id: '0', data: '2026-10-20', tipo: 'saida', valor: 10000, contaId: 'bb' },
      { id: '1', data: '2026-11-03', tipo: 'saida', valor: 5000, contaId: 'bb' },
      { id: '2', data: '2026-11-03', tipo: 'entrada', valor: 2000, contaId: 'bb' },
      { id: '3', data: '2026-11-10', tipo: 'saida', valor: 1000, contaId: 'bb' },
    ],
  };
  const dias = calc.saldosPorDia(e, 2026, 11);

  // Novembro começa com 900 (1000 − 100 de outubro).
  // 03/11: −50 +20 = 870. 10/11: −10 = 860.
  assert.deepEqual([...dias.entries()], [
    ['2026-11-03', 87000],
    ['2026-11-10', 86000],
  ]);

  // A caixinha não entra na soma sem filtro — é a regra do número grande.
  assert.equal([...dias.values()][0], 87000);
});

test('com filtro, o saldo é o daquele banco — é o que se compara com o extrato', () => {
  const e = {
    contas: [
      { id: 'bb', nome: 'Banco do Brasil', tipo: 'conta', saldoInicial: 10000, ordem: 0 },
      { id: 'nu', nome: 'Nubank', tipo: 'conta', saldoInicial: 90000, ordem: 1 },
    ],
    categorias: [],
    lancamentos: [
      { id: '1', data: '2026-11-05', tipo: 'saida', valor: 3000, contaId: 'nu' },
      { id: '2', data: '2026-11-06', tipo: 'transferencia', valor: 20000, contaId: 'nu', contaDestinoId: 'bb' },
    ],
  };

  // Olhando só o Nubank: 900 − 30 = 870, depois −200 da transferência = 670.
  assert.deepEqual([...calc.saldosPorDia(e, 2026, 11, 'nu').entries()], [
    ['2026-11-05', 87000],
    ['2026-11-06', 67000],
  ]);

  // Sem filtro, a transferência entre bancos não mexe no total: só o gasto.
  assert.deepEqual([...calc.saldosPorDia(e, 2026, 11).entries()], [
    ['2026-11-05', 97000],
    ['2026-11-06', 97000],
  ]);
});

/* ======================= quandoVence ======================= */

test('o cartão diz em que dia aquilo vence — não só "fatura"', () => {
  const cartao = { id: 'bb-cartao', nome: 'Cartão BB', tipo: 'cartao', diaVencimento: 10 };
  const devendo = { conta: cartao, saldo: -53586 };

  // Mês fechado: a frase promete a data.
  assert.equal(calc.quandoVence(devendo, 2026, 11, false), 'a pagar em 10/12/26');

  // Mês em curso: o número ainda vai crescer, então a frase não promete valor.
  assert.equal(
    calc.quandoVence(devendo, 2026, 11, true),
    'o que fechar este mês vence em 10/12');
});

test('dezembro vence em janeiro do ano seguinte', () => {
  const cartao = { id: 'c', nome: 'Cartão', tipo: 'cartao', diaVencimento: 10 };
  assert.equal(calc.quandoVence({ conta: cartao, saldo: -1000 }, 2026, 12, false),
    'a pagar em 10/01/27');
});

test('cartão sem dívida não ganha frase — data de vencimento sem conta só assusta', () => {
  const cartao = { id: 'c', nome: 'Cartão', tipo: 'cartao', diaVencimento: 10 };
  assert.equal(calc.quandoVence({ conta: cartao, saldo: 0 }, 2026, 11, false), null);
  assert.equal(calc.quandoVence({ conta: cartao, saldo: 5000 }, 2026, 11, false), null);
});

test('banco e caixinha não vencem', () => {
  const banco = { id: 'bb', nome: 'Banco do Brasil', tipo: 'conta' };
  const caixinha = { id: 'cx', nome: 'Caixinha', tipo: 'reserva' };
  assert.equal(calc.quandoVence({ conta: banco, saldo: -10000 }, 2026, 11, false), null);
  assert.equal(calc.quandoVence({ conta: caixinha, saldo: -10000 }, 2026, 11, false), null);
});

test('dia de vencimento fora do calendário vira um dia que existe em todo mês', () => {
  const faz = (dia) => calc.quandoVence(
    { conta: { id: 'c', tipo: 'cartao', diaVencimento: dia }, saldo: -1000 },
    2026, 1, false);

  // Dia 31 não existe em fevereiro: o app para no 28.
  assert.equal(faz(31), 'a pagar em 28/02/26');

  // Sem dia, ou com dia zero, vale o dia 10 — é o dele.
  assert.equal(faz(0), 'a pagar em 10/02/26');
  assert.equal(faz(undefined), 'a pagar em 10/02/26');
  assert.equal(faz(-5), 'a pagar em 01/02/26');
});

/* ==================== mesesDeHistorico ===================== */

test('o gráfico começa no primeiro lançamento, não doze meses atrás', () => {
  const e = {
    contas: [{ id: 'bb', nome: 'BB', tipo: 'conta', saldoInicial: 100000 }],
    categorias: [],
    lancamentos: [
      { id: '1', data: '2026-09-15', tipo: 'saida', valor: 1000, contaId: 'bb' },
    ],
  };

  // Setembro, outubro, novembro: três meses. Pedir doze devolveria nove meses
  // de linha reta, com o texto citando um mês em que o app não tinha nada.
  assert.equal(calc.mesesDeHistorico(e, 2026, 11, 12), 3);

  // No próprio mês do primeiro lançamento, um ponto.
  assert.equal(calc.mesesDeHistorico(e, 2026, 9, 12), 1);
});

test('com histórico longo, o teto manda', () => {
  const e = {
    contas: [], categorias: [],
    lancamentos: [{ id: '1', data: '2020-01-01', tipo: 'saida', valor: 1000, contaId: 'bb' }],
  };
  assert.equal(calc.mesesDeHistorico(e, 2026, 11, 12), 12);
  assert.equal(calc.mesesDeHistorico(e, 2026, 11, 6), 6);
});

test('app vazio, ou mês anterior ao primeiro lançamento, dá um mês', () => {
  assert.equal(calc.mesesDeHistorico({ contas: [], categorias: [], lancamentos: [] }, 2026, 11, 12), 1);

  const e = {
    contas: [], categorias: [],
    lancamentos: [{ id: '1', data: '2026-09-15', tipo: 'saida', valor: 1000, contaId: 'bb' }],
  };
  assert.equal(calc.mesesDeHistorico(e, 2026, 5, 12), 1);
});

/* ================= duplicata pelo efeito, não pelo tipo ================= */

const bancoECartao = {
  contas: [
    { id: 'bb', nome: 'Banco do Brasil', tipo: 'conta', saldoInicial: 0, ordem: 0 },
    { id: 'itau', nome: 'Itaú', tipo: 'conta', saldoInicial: 0, ordem: 1 },
    { id: 'cartao', nome: 'Cartão BB', tipo: 'cartao', saldoInicial: 0, ordem: 2 },
  ],
  categorias: [],
  lancamentos: [],
};

test('o pagamento da fatura lançado duas vezes é visto, mesmo em tipos diferentes', () => {
  // A saída já estava salva e a transferência vinha atrás. Os dois tiram o
  // mesmo tanto do mesmo banco no mesmo dia: é o mesmo pagamento, duas vezes.
  const e = { ...bancoECartao, lancamentos: [
    { id: 'ja', data: '2026-12-10', tipo: 'saida', valor: 41280, contaId: 'bb' },
  ] };

  const vindo = { data: '2026-12-10', tipo: 'transferencia', valor: 41280,
    contaId: 'bb', contaDestinoId: 'cartao' };

  assert.deepEqual(calc.possiveisRepetidos(e, vindo).map((l) => l.id), ['ja']);
});

test('entrada e saída do mesmo valor no mesmo banco não se confundem', () => {
  // Efeitos opostos: uma põe, a outra tira. Nunca foram duplicata.
  const e = { ...bancoECartao, lancamentos: [
    { id: 'entrou', data: '2026-12-10', tipo: 'entrada', valor: 20000, contaId: 'bb' },
  ] };

  assert.deepEqual(
    calc.possiveisRepetidos(e, { data: '2026-12-10', tipo: 'saida', valor: 20000, contaId: 'bb' }),
    []);
});

test('o dinheiro que já chegou por transferência não entra de novo à mão', () => {
  // O erro de 22/09/2026: saldo inicial da caixinha E transferência para ela.
  const e = { ...bancoECartao, lancamentos: [
    { id: 'veio', data: '2026-12-10', tipo: 'transferencia', valor: 30834,
      contaId: 'bb', contaDestinoId: 'itau' },
  ] };

  const aMao = { data: '2026-12-10', tipo: 'entrada', valor: 30834, contaId: 'itau' };
  assert.deepEqual(calc.possiveisRepetidos(e, aMao).map((l) => l.id), ['veio']);
});

test('as duas pernas de uma transferência lançadas à mão não são duplicata', () => {
  // Saiu de um banco, entrou no outro: contas diferentes, nada em comum.
  const e = { ...bancoECartao, lancamentos: [
    { id: 'saiu', data: '2026-12-10', tipo: 'saida', valor: 20000, contaId: 'bb' },
  ] };

  assert.deepEqual(
    calc.possiveisRepetidos(e, { data: '2026-12-10', tipo: 'entrada', valor: 20000, contaId: 'itau' }),
    []);
});

test('dois cafés de R$ 5,00 no mesmo dia ainda perguntam — e só perguntam', () => {
  const e = { ...bancoECartao, lancamentos: [
    { id: 'cafe1', data: '2026-12-10', tipo: 'saida', valor: 500, contaId: 'bb' },
  ] };

  assert.equal(calc.possiveisRepetidos(e,
    { data: '2026-12-10', tipo: 'saida', valor: 500, contaId: 'bb' }).length, 1);

  // Dia diferente, pergunta nenhuma.
  assert.deepEqual(calc.possiveisRepetidos(e,
    { data: '2026-12-11', tipo: 'saida', valor: 500, contaId: 'bb' }), []);
});

test('editar um lançamento não o acusa de ser cópia de si mesmo', () => {
  const e = { ...bancoECartao, lancamentos: [
    { id: 'esse', data: '2026-12-10', tipo: 'saida', valor: 500, contaId: 'bb' },
  ] };

  assert.deepEqual(calc.possiveisRepetidos(e,
    { id: 'esse', data: '2026-12-10', tipo: 'saida', valor: 500, contaId: 'bb' }), []);
});

/* =================== quem costuma depositar ============================ */

const comPagamento = {
  contas: [{ id: 'bb', nome: 'Banco do Brasil', tipo: 'conta', saldoInicial: 0 }],
  categorias: [{ id: 'pag', nome: 'Pagamento do Cartão', tipo: 'entrada' }],
  lancamentos: [],
};

test('o app lembra de quem mandou o dinheiro da fatura no mês passado', () => {
  const e = { ...comPagamento, lancamentos: [
    { id: '1', data: '2026-10-10', tipo: 'entrada', valor: 50000, contaId: 'bb',
      categoriaId: 'pag', descricao: 'Sandro Arthur' },
    { id: '2', data: '2026-11-10', tipo: 'entrada', valor: 53000, contaId: 'bb',
      categoriaId: 'pag', descricao: 'Sandro Arthur' },
  ] };

  assert.equal(calc.quemCostumaDepositar(e), 'Sandro Arthur');
});

test('se mudar quem deposita, o app muda junto — vale a última', () => {
  const e = { ...comPagamento, lancamentos: [
    { id: '1', data: '2026-09-10', tipo: 'entrada', valor: 50000, contaId: 'bb',
      categoriaId: 'pag', descricao: 'Sandro Arthur' },
    { id: '2', data: '2026-10-10', tipo: 'entrada', valor: 50000, contaId: 'bb',
      categoriaId: 'pag', descricao: 'Sandro Arthur' },
    { id: '3', data: '2026-11-10', tipo: 'entrada', valor: 53000, contaId: 'bb',
      categoriaId: 'pag', descricao: 'Maria' },
  ] };

  assert.equal(calc.quemCostumaDepositar(e), 'Maria');
});

test('sem histórico, sem categoria ou sem nome escrito, o campo abre vazio', () => {
  assert.equal(calc.quemCostumaDepositar(comPagamento), '');

  assert.equal(calc.quemCostumaDepositar({
    contas: [], categorias: [], lancamentos: [],
  }), '');

  // Lançamento sem descrição não vira nome de ninguém.
  assert.equal(calc.quemCostumaDepositar({ ...comPagamento, lancamentos: [
    { id: '1', data: '2026-11-10', tipo: 'entrada', valor: 53000, contaId: 'bb',
      categoriaId: 'pag', descricao: '  ' },
  ] }), '');
});

/* ================ conferir com o extrato do banco ====================== */

const comBanco = {
  contas: [
    { id: 'bb', nome: 'Banco do Brasil', tipo: 'conta', saldoInicial: 0, ordem: 0 },
    { id: 'cartao', nome: 'Cartão BB', tipo: 'cartao', saldoInicial: 0, ordem: 1 },
  ],
  categorias: [],
  lancamentos: [],
};

test('o que bate some das listas, e sobra o que precisa de atenção', () => {
  const e = { ...comBanco, lancamentos: [
    { id: 'a', data: '2026-12-03', tipo: 'saida', valor: 4590, contaId: 'bb' },
    { id: 'b', data: '2026-12-08', tipo: 'saida', valor: 1200, contaId: 'bb' },
  ] };

  const doBanco = [
    { data: '2026-12-03', valor: -4590, descricao: 'MERCADO', id: '1' },
    { data: '2026-12-10', valor: 53000, descricao: 'PIX RECEBIDO', id: '2' },
  ];

  const r = calc.conferirComOExtrato(e, 'bb', doBanco);

  assert.equal(r.conferem, 1);
  assert.deepEqual(r.faltando.map((t) => t.descricao), ['PIX RECEBIDO']);
  assert.deepEqual(r.sobrando.map((l) => l.id), ['b']);
  assert.equal(r.de, '2026-12-03');
  assert.equal(r.ate, '2026-12-10');
});

test('transferência casa com o débito do extrato — o banco não sabe o que é transferência', () => {
  // O pagamento da fatura é transferência no app e débito qualquer no banco.
  // Pelo tipo nunca casariam; pelo efeito, são o mesmo dinheiro.
  const e = { ...comBanco, lancamentos: [
    { id: 'pag', data: '2026-12-10', tipo: 'transferencia', valor: 41280,
      contaId: 'bb', contaDestinoId: 'cartao' },
  ] };

  const r = calc.conferirComOExtrato(e, 'bb',
    [{ data: '2026-12-10', valor: -41280, descricao: 'PAGTO CARTAO', id: '1' }]);

  assert.equal(r.conferem, 1);
  assert.deepEqual(r.faltando, []);
  assert.deepEqual(r.sobrando, []);
});

test('do outro lado, a mesma transferência casa com o crédito na fatura', () => {
  const e = { ...comBanco, lancamentos: [
    { id: 'pag', data: '2026-12-10', tipo: 'transferencia', valor: 41280,
      contaId: 'bb', contaDestinoId: 'cartao' },
  ] };

  const r = calc.conferirComOExtrato(e, 'cartao',
    [{ data: '2026-12-10', valor: 41280, descricao: 'PAGAMENTO RECEBIDO', id: '1' }]);

  assert.equal(r.conferem, 1);
});

test('data trocada por um dia é UMA pendência, não duas', () => {
  // Compra feita no dia 3, processada pelo banco no dia 4. Sem este cuidado
  // ela apareceria como "falta lançar" E como "o banco não tem".
  const e = { ...comBanco, lancamentos: [
    { id: 'a', data: '2026-12-03', tipo: 'saida', valor: 4590, contaId: 'bb' },
  ] };

  const r = calc.conferirComOExtrato(e, 'bb',
    [{ data: '2026-12-04', valor: -4590, descricao: 'MERCADO', id: '1' }]);

  assert.deepEqual(r.faltando, []);
  assert.deepEqual(r.sobrando, []);
  assert.equal(r.datasDiferentes.length, 1);
  assert.equal(r.datasDiferentes[0].noApp.id, 'a');
  assert.equal(r.datasDiferentes[0].noBanco.data, '2026-12-04');
});

test('mesmo valor em semanas diferentes são duas coisas, não uma data trocada', () => {
  const e = { ...comBanco, lancamentos: [
    { id: 'a', data: '2026-12-03', tipo: 'saida', valor: 4590, contaId: 'bb' },
    { id: 'ancora', data: '2026-12-02', tipo: 'saida', valor: 100, contaId: 'bb' },
  ] };

  // O arquivo cobre de 02 a 20, então os dois lados estão dentro dele.
  const r = calc.conferirComOExtrato(e, 'bb', [
    { data: '2026-12-02', valor: -100, descricao: 'ANCORA', id: '0' },
    { data: '2026-12-20', valor: -4590, descricao: 'MERCADO', id: '1' },
  ]);

  assert.equal(r.datasDiferentes.length, 0);
  assert.equal(r.faltando.length, 1);
  assert.equal(r.sobrando.length, 1);
});

test('dois cafés iguais no mesmo dia precisam de dois lançamentos', () => {
  const e = { ...comBanco, lancamentos: [
    { id: 'a', data: '2026-12-03', tipo: 'saida', valor: 500, contaId: 'bb' },
  ] };

  const r = calc.conferirComOExtrato(e, 'bb', [
    { data: '2026-12-03', valor: -500, descricao: 'CAFE', id: '1' },
    { data: '2026-12-03', valor: -500, descricao: 'CAFE', id: '2' },
  ]);

  assert.equal(r.conferem, 1);
  assert.equal(r.faltando.length, 1);
  assert.deepEqual(r.sobrando, []);
});

test('o que está fora do período do arquivo não é acusado', () => {
  // O arquivo é de dezembro; novembro não é buraco do arquivo, é o começo
  // dele. Acusar seria culpar o extrato de não ser infinito.
  const e = { ...comBanco, lancamentos: [
    { id: 'velho', data: '2026-11-20', tipo: 'saida', valor: 9900, contaId: 'bb' },
    { id: 'a', data: '2026-12-03', tipo: 'saida', valor: 4590, contaId: 'bb' },
  ] };

  const r = calc.conferirComOExtrato(e, 'bb',
    [{ data: '2026-12-03', valor: -4590, descricao: 'MERCADO', id: '1' }]);

  assert.equal(r.conferem, 1);
  assert.deepEqual(r.sobrando, []);
});

test('lançamento de outro banco não entra na conferência deste', () => {
  const e = { ...comBanco, lancamentos: [
    { id: 'outro', data: '2026-12-03', tipo: 'saida', valor: 4590, contaId: 'cartao' },
  ] };

  const r = calc.conferirComOExtrato(e, 'bb',
    [{ data: '2026-12-03', valor: -4590, descricao: 'MERCADO', id: '1' }]);

  assert.equal(r.conferem, 0);
  assert.equal(r.faltando.length, 1);
  assert.deepEqual(r.sobrando, []);
});

test('arquivo sem transações não acusa nada', () => {
  const e = { ...comBanco, lancamentos: [
    { id: 'a', data: '2026-12-03', tipo: 'saida', valor: 4590, contaId: 'bb' },
  ] };

  const r = calc.conferirComOExtrato(e, 'bb', []);
  assert.deepEqual(r, { conferem: 0, faltando: [], sobrando: [], datasDiferentes: [], de: '', ate: '' });
});
