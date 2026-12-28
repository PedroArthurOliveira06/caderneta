/* =========================================================================
   Testes de js/dados.js — a fila de envio, a importação e o "mover".

   Este é o arquivo que mais pode causar prejuízo: ele decide o que é
   gravado, o que é somado e o que muda de data. Estava sem teste porque
   fala com o navegador; resolve-se com um localStorage de mentira, montado
   antes de o módulo ser carregado.

   Tudo aqui roda no modo local (sem conta), que é o mesmo caminho de
   gravação — o modo servidor só acrescenta a fila de envio por cima.
   ========================================================================= */

import test from 'node:test';
import assert from 'node:assert/strict';

/* Um localStorage de mentira, suficiente para o que dados.js usa. */
const guardado = new Map();
globalThis.localStorage = {
  getItem: (k) => (guardado.has(k) ? guardado.get(k) : null),
  setItem: (k, v) => guardado.set(k, String(v)),
  removeItem: (k) => guardado.delete(k),
  clear: () => guardado.clear(),
  // `key` faz parte da API de verdade e o app usa para varrer as chaves
  // guardadas. Sem ela aqui, o dublê seria mais pobre que o original e
  // deixaria passar código que só quebra no navegador.
  key: (i) => [...guardado.keys()][i] ?? null,
  get length() { return guardado.size; },
};
globalThis.alert = () => {};

const dados = await import('../js/dados.js');

/* Cada teste começa de um app vazio, com os três bancos dele. */
function comecarDoZero() {
  guardado.clear();
  dados.apagarTudo();
  dados.definirContasIniciais([
    { nome: 'Banco do Brasil', saldoInicial: 17065, cor: 'amarelo' },
    { nome: 'Nubank', saldoInicial: 0, cor: 'roxo' },
    { nome: 'Itaú', saldoInicial: 0, cor: 'laranja' },
  ]);
}

const acharConta = (nome) => dados.obter().contas.find((c) => c.nome === nome);

/* ------------------------- importar acrescentando ----------------------- */

test('importar soma ao que já existe, sem apagar nada', () => {
  comecarDoZero();
  dados.salvarLancamento({ data: '2026-09-01', tipo: 'saida', valor: 5000, contaId: acharConta('Nubank').id });

  const r = dados.adicionarLancamentos([
    { data: '2026-08-01', tipo: 'saida', valor: 1000, banco: 'Nubank', descricao: 'Pão' },
    { data: '2026-08-02', tipo: 'entrada', valor: 2000, banco: 'Nubank', descricao: 'Troco' },
  ]);

  assert.equal(r.lancamentos, 2);
  assert.equal(dados.obter().lancamentos.length, 3, 'o que já existia continua lá');
  assert.deepEqual(r.contasCriadas, [], 'Nubank já existia');
});

test('banco é achado pelo nome mesmo com acento e caixa diferentes', () => {
  comecarDoZero();
  dados.adicionarLancamentos([
    { data: '2026-08-01', tipo: 'saida', valor: 1000, banco: 'ITAU' },
    { data: '2026-08-02', tipo: 'saida', valor: 1000, banco: 'itaú' },
    { data: '2026-08-03', tipo: 'saida', valor: 1000, banco: '  Itau  ' },
  ]);

  // As três grafias são o MESMO banco. Criar três "Itaú" partiria o saldo
  // em pedaços sem ninguém perceber.
  assert.equal(dados.obter().contas.length, 3);
  const itau = acharConta('Itaú');
  assert.equal(dados.obter().lancamentos.filter((l) => l.contaId === itau.id).length, 3);
});

test('banco que não existe é criado, e o app diz quais criou', () => {
  comecarDoZero();
  const r = dados.adicionarLancamentos([
    { data: '2026-08-01', tipo: 'saida', valor: 1000, banco: 'Cartão BB' },
    { data: '2026-08-02', tipo: 'saida', valor: 1000, banco: 'Inter' },
  ]);

  assert.deepEqual(r.contasCriadas, ['Cartão BB', 'Inter']);
  // "Cartão" no nome vira cartão de crédito sozinho: é o que o nome diz.
  assert.equal(acharConta('Cartão BB').tipo, 'cartao');
  assert.equal(acharConta('Inter').tipo, 'conta');
});

test('o arquivo pode declarar contas, com tipo, saldo e cor', () => {
  comecarDoZero();
  const r = dados.adicionarLancamentos([], [
    { nome: 'Caixinha do Nubank', tipo: 'reserva', saldoInicial: 138463, cor: 'roxo-claro' },
    { nome: 'Banco do Brasil', saldoInicial: 99999, cor: 'azul' },
  ]);

  const caixinha = acharConta('Caixinha do Nubank');
  assert.equal(caixinha.tipo, 'reserva');
  assert.equal(caixinha.saldoInicial, 138463);
  assert.equal(caixinha.cor, 'roxo-claro');

  // Conta que já existia é AJUSTADA, não duplicada.
  assert.equal(dados.obter().contas.filter((c) => c.nome === 'Banco do Brasil').length, 1);
  assert.equal(acharConta('Banco do Brasil').saldoInicial, 99999);
  assert.deepEqual(r.contasAjustadas, ['Banco do Brasil']);
  assert.equal(r.lancamentos, 0, 'nenhum lançamento foi criado');
});

test('conta que não muda nada não entra na lista de ajustadas', () => {
  comecarDoZero();
  const r = dados.adicionarLancamentos([], [
    { nome: 'Banco do Brasil', saldoInicial: 17065, cor: 'amarelo' },
  ]);
  assert.deepEqual(r.contasAjustadas, [], 'já estava assim');
});

test('o arquivo pode trazer transferência, com os dois lados', () => {
  comecarDoZero();
  dados.adicionarLancamentos([
    {
      data: '2026-09-10', tipo: 'transferencia', valor: 65229,
      banco: 'Banco do Brasil', bancoDestino: 'Cartão BB', descricao: 'Pagamento da fatura',
    },
  ]);

  const l = dados.obter().lancamentos.at(-1);
  assert.equal(l.tipo, 'transferencia');
  assert.equal(l.contaId, acharConta('Banco do Brasil').id);
  assert.equal(l.contaDestinoId, acharConta('Cartão BB').id);
});

test('transferência sem destino vira saída comum, não transferência quebrada', () => {
  comecarDoZero();
  dados.adicionarLancamentos([
    { data: '2026-09-10', tipo: 'transferencia', valor: 100, banco: 'Nubank' },
  ]);
  const l = dados.obter().lancamentos.at(-1);
  assert.equal(l.tipo, 'saida');
  assert.equal(l.contaDestinoId, null);
});

/* ------------------------------- mover ---------------------------------- */

test('mover troca a data só de quem a regra descreve', () => {
  comecarDoZero();
  dados.adicionarLancamentos([
    { data: '2026-09-01', tipo: 'saida', valor: 100, banco: 'Cartão BB', descricao: 'Compra 1' },
    { data: '2026-09-01', tipo: 'saida', valor: 200, banco: 'Cartão BB', descricao: 'Compra 2' },
    { data: '2026-09-01', tipo: 'saida', valor: 300, banco: 'Nubank', descricao: 'Outro banco' },
    { data: '2026-09-02', tipo: 'saida', valor: 400, banco: 'Cartão BB', descricao: 'Outro dia' },
  ]);

  const regra = [{ banco: 'Cartão BB', tipo: 'saida', de: '2026-09-01', para: '2026-08-01' }];
  assert.equal(dados.contarParaMover(regra), 2, 'avisa antes quantos vai mexer');

  const r = dados.moverLancamentos(regra);
  assert.equal(r.movidos, 2);

  const porDescricao = (d) => dados.obter().lancamentos.find((l) => l.descricao === d);
  assert.equal(porDescricao('Compra 1').data, '2026-08-01');
  assert.equal(porDescricao('Compra 2').data, '2026-08-01');
  assert.equal(porDescricao('Outro banco').data, '2026-09-01', 'banco diferente não se move');
  assert.equal(porDescricao('Outro dia').data, '2026-09-02', 'dia diferente não se move');
});

test('mover com banco inexistente não faz nada, em vez de estourar', () => {
  comecarDoZero();
  const r = dados.moverLancamentos([{ banco: 'Banco Fantasma', de: '2026-09-01', para: '2026-08-01' }]);
  assert.equal(r.movidos, 0);
});

/* ----------------------------- parcelamento ----------------------------- */

test('parcelas nascem numeradas, no mesmo grupo, e somam o total', () => {
  comecarDoZero();
  const conta = acharConta('Nubank').id;
  const grupo = dados.salvarParcelas([
    { data: '2026-09-01', tipo: 'saida', valor: 3334, contaId: conta, descricao: 'Fone' },
    { data: '2026-10-01', tipo: 'saida', valor: 3333, contaId: conta, descricao: 'Fone' },
    { data: '2026-11-01', tipo: 'saida', valor: 3333, contaId: conta, descricao: 'Fone' },
  ]);

  const parcelas = dados.parcelasDoGrupo(grupo);
  assert.equal(parcelas.length, 3);
  assert.deepEqual(parcelas.map((p) => p.parcela), [1, 2, 3]);
  assert.ok(parcelas.every((p) => p.parcelasTotal === 3));
  assert.equal(parcelas.reduce((s, p) => s + p.valor, 0), 10000);
});

test('apagar a compra parcelada leva todas as parcelas, e só elas', () => {
  comecarDoZero();
  const conta = acharConta('Nubank').id;
  dados.salvarLancamento({ data: '2026-09-01', tipo: 'saida', valor: 500, contaId: conta, descricao: 'Avulso' });
  const grupo = dados.salvarParcelas([
    { data: '2026-09-01', tipo: 'saida', valor: 100, contaId: conta },
    { data: '2026-10-01', tipo: 'saida', valor: 100, contaId: conta },
  ]);

  dados.removerGrupo(grupo);
  assert.equal(dados.obter().lancamentos.length, 1);
  assert.equal(dados.obter().lancamentos[0].descricao, 'Avulso');
});

/* ------------------------ gravar e voltar a ler -------------------------- */

test('o que foi gravado volta igual depois de fechar e abrir', () => {
  comecarDoZero();
  dados.salvarLancamento({
    data: '2026-09-18', tipo: 'saida', valor: 4500,
    contaId: acharConta('Nubank').id, descricao: 'Mercado',
  });

  const antes = JSON.stringify(dados.obter());
  dados.carregar(); // é o que acontece ao abrir o app de novo
  assert.equal(JSON.stringify(dados.obter()), antes);
});

test('dado corrompido no navegador não derruba o app', () => {
  comecarDoZero();
  localStorage.setItem('caderneta.v1', '{isso não é json');
  // Não pode estourar: o app precisa abrir para a pessoa conseguir
  // restaurar um backup.
  assert.doesNotThrow(() => dados.carregar());
});

/* ------------------------------- backup --------------------------------- */

test('restaurar backup substitui tudo e renomeia os ids antigos', () => {
  comecarDoZero();
  const backup = JSON.stringify({
    contas: [{ id: 'antigo1', nome: 'Banco Velho', cor: 'azul', saldoInicial: 500, ordem: 0 }],
    categorias: [{ id: 'cat1', nome: 'Mercado', tipo: 'saida' }],
    lancamentos: [{ id: 'l1', data: '2026-01-01', tipo: 'saida', valor: 100, contaId: 'antigo1', categoriaId: 'cat1' }],
  });

  const r = dados.importarJSON(backup);
  assert.ok(r.ok);
  assert.equal(dados.obter().contas.length, 1, 'substituiu, não somou');
  assert.equal(dados.obter().contas[0].nome, 'Banco Velho');

  // Os ids viram uuid, e o lançamento continua apontando para a conta certa.
  const conta = dados.obter().contas[0];
  assert.match(conta.id, /^[0-9a-f-]{36}$/);
  assert.equal(dados.obter().lancamentos[0].contaId, conta.id);
});

test('arquivo que não é backup é recusado com explicação', () => {
  comecarDoZero();
  const quantos = dados.obter().contas.length;

  assert.equal(dados.importarJSON('nem json').ok, false);
  assert.match(dados.importarJSON('{"qualquer":1}').erro, /não parece um backup/);
  assert.equal(dados.obter().contas.length, quantos, 'nada foi tocado');
});

/* -------------------- gastos que se repetem ---------------------------- */

test('gasto que se repete nasce com o mês do cadastro e o dia preso em 1–31', () => {
  comecarDoZero();
  const bb = acharConta('Banco do Brasil');

  const salvo = dados.salvarRecorrente({
    descricao: '  Spotify  ', valor: -1290, dia: 99, contaId: bb.id,
  });

  assert.equal(salvo.descricao, 'Spotify');   // aparado
  assert.equal(salvo.valor, 1290);            // sempre positivo
  assert.equal(salvo.dia, 31);                // preso no teto
  assert.equal(salvo.ativo, true);
  assert.match(salvo.desde, /^\d{4}-\d{2}$/);
  assert.equal(dados.obter().recorrentes.length, 1);
});

// Editar não pode reescrever o mês de início: se reescrevesse, corrigir o
// valor do Spotify em dezembro faria o app oferecer dezembro inteiro de novo.
test('editar não mexe no mês a partir do qual ele vale', () => {
  comecarDoZero();
  const bb = acharConta('Banco do Brasil');
  const salvo = dados.salvarRecorrente({ descricao: 'Spotify', valor: 1290, dia: 16, contaId: bb.id });
  salvo.desde = '2026-01';   // como se tivesse sido cadastrado em janeiro

  dados.salvarRecorrente({ id: salvo.id, descricao: 'Spotify', valor: 1390, dia: 16, contaId: bb.id, desde: '2030-12' });

  const depois = dados.recorrente(salvo.id);
  assert.equal(depois.valor, 1390);
  assert.equal(depois.desde, '2026-01');
});

test('lançar os pendentes cria lançamentos marcados, na data de cada um', () => {
  comecarDoZero();
  const cartao = dados.salvarConta({ nome: 'Cartão BB', tipo: 'cartao', saldoInicial: 0 });
  const bb = acharConta('Banco do Brasil');
  const apple = dados.salvarRecorrente({ descricao: 'Apple', valor: 1990, dia: 15, contaId: bb.id, natureza: 'corrente' });
  const spotify = dados.salvarRecorrente({ descricao: 'Spotify', valor: 1290, dia: 16, contaId: bb.id });

  const quantos = dados.lancarRecorrentes([
    { recorrente: apple, data: '2026-09-15' },
    { recorrente: spotify, data: '2026-09-16' },
  ]);

  assert.equal(quantos, 2);
  const lista = dados.obter().lancamentos;
  assert.equal(lista.length, 2);
  assert.deepEqual(lista.map((l) => l.data), ['2026-09-15', '2026-09-16']);
  assert.deepEqual(lista.map((l) => l.recorrenteId), [apple.id, spotify.id]);
  assert.deepEqual(lista.map((l) => l.tipo), ['saida', 'saida']);
  assert.equal(lista[0].natureza, 'corrente');
});

// Apagar o cadastro não pode apagar o passado: aquele dinheiro saiu.
test('parar de repetir não mexe no que já foi lançado', () => {
  comecarDoZero();
  const bb = acharConta('Banco do Brasil');
  const r = dados.salvarRecorrente({ descricao: 'Apple', valor: 1990, dia: 15, contaId: bb.id });
  dados.lancarRecorrentes([{ recorrente: r, data: '2026-09-15' }]);

  const antes = dados.obter().lancamentos.length;
  dados.removerRecorrente(r.id);

  assert.equal(dados.obter().recorrentes.length, 0);
  assert.equal(dados.obter().lancamentos.length, antes);
  assert.equal(dados.obter().lancamentos[0].recorrenteId, r.id);
});

/* ------------- o aparelho lembra que já teve uma conta ----------------- */

// Quando a sessão cai, o app volta a olhar a chave comum, que está vazia. Sem
// saber que existe uma chave de conta guardada, a tela de entrada diria a
// alguém com meses de lançamentos que ele está começando do zero.
test('o aparelho sabe distinguir "nunca usei conta" de "minha sessão caiu"', () => {
  guardado.clear();
  dados.apagarTudo();
  assert.equal(dados.temDadosDeConta(), false);

  // Dado local, sem conta, não conta: a chave é a comum.
  dados.definirContasIniciais([{ nome: 'Banco do Brasil', saldoInicial: 100, cor: 'amarelo' }]);
  assert.equal(dados.temDadosDeConta(), false);

  // Agora sim: entrar com conta grava sob a chave do usuário.
  dados.entrarModoServidor({ id: '11111111-1111-1111-1111-111111111111' });
  dados.definirContasIniciais([{ nome: 'Nubank', saldoInicial: 100, cor: 'roxo' }]);
  dados.sairModoServidor();
  assert.equal(dados.temDadosDeConta(), true);
});

// A fila de envio também mora numa chave com o nome do usuário. Se ela
// contasse, um aparelho com a fila vazia guardada mentiria dizendo que tem
// lançamentos esperando.
test('a fila de envio não é confundida com dados guardados', () => {
  guardado.clear();
  dados.apagarTudo();
  guardado.set('caderneta.v1.fila.11111111-1111-1111-1111-111111111111', '[]');
  assert.equal(dados.temDadosDeConta(), false);
});

/* ------------------ classificar em lote -------------------------------- */

test('classificar um grupo põe a categoria em todos de uma vez', () => {
  comecarDoZero();
  const bb = acharConta('Banco do Brasil');
  const alimentacao = dados.obter().categorias.find((c) => c.nome === 'Alimentação');

  dados.adicionarLancamentos([
    { data: '2026-03-02', tipo: 'saida', valor: 5000, banco: 'Banco do Brasil', descricao: 'Mercado' },
    { data: '2026-04-02', tipo: 'saida', valor: 6000, banco: 'Banco do Brasil', descricao: 'Mercado' },
    { data: '2026-05-02', tipo: 'saida', valor: 7000, banco: 'Banco do Brasil', descricao: 'Padaria' },
  ]);

  const mercados = dados.obter().lancamentos.filter((l) => l.descricao === 'Mercado');
  assert.equal(mercados.length, 2);

  const quantos = dados.classificarLancamentos(mercados.map((l) => l.id), alimentacao.id);

  assert.equal(quantos, 2);
  for (const l of dados.obter().lancamentos) {
    assert.equal(l.categoriaId, l.descricao === 'Mercado' ? alimentacao.id : null);
  }
  assert.equal(bb.id, acharConta('Banco do Brasil').id); // nada mais se mexeu
});

// Um id que não existe não pode derrubar o resto do grupo.
test('id desconhecido é ignorado sem atrapalhar os outros', () => {
  comecarDoZero();
  const alimentacao = dados.obter().categorias.find((c) => c.nome === 'Alimentação');
  dados.adicionarLancamentos([
    { data: '2026-03-02', tipo: 'saida', valor: 5000, banco: 'Banco do Brasil', descricao: 'Mercado' },
  ]);
  const existente = dados.obter().lancamentos[0];

  const quantos = dados.classificarLancamentos([existente.id, 'nao-existe'], alimentacao.id);

  assert.equal(quantos, 1);
  assert.equal(dados.lancamento(existente.id).categoriaId, alimentacao.id);
});

/* ------------- o lançamento sempre nasce com nome próprio -------------- */

// O formulário manda `id: undefined` para dizer "este é novo". Espalhar isso
// por cima de um id recém-criado apagava o id, e o lançamento nascia sem
// nome: não dava para editar, não dava para apagar, e cada reenvio da fila
// criaria uma cópia no servidor em vez de atualizar a mesma linha.
test('lançamento novo tem id mesmo quando quem chama manda id vazio', () => {
  comecarDoZero();
  const bb = acharConta('Banco do Brasil');

  dados.salvarLancamento({
    id: undefined, tipo: 'saida', valor: 5000, data: '2026-09-20', contaId: bb.id,
  });

  const salvo = dados.obter().lancamentos.at(-1);
  assert.ok(salvo.id, 'sem id não dá para editar nem apagar');
  assert.equal(dados.lancamento(salvo.id).valor, 5000);
});

test('parcelas também nascem com id, mesmo recebendo id vazio', () => {
  comecarDoZero();
  const bb = acharConta('Banco do Brasil');

  dados.salvarParcelas([
    { id: undefined, data: '2026-09-01', tipo: 'saida', valor: 1000, contaId: bb.id },
    { id: undefined, data: '2026-10-01', tipo: 'saida', valor: 1000, contaId: bb.id },
  ]);

  const parcelas = dados.obter().lancamentos;
  assert.equal(parcelas.length, 2);
  assert.ok(parcelas.every((l) => l.id));
  assert.notEqual(parcelas[0].id, parcelas[1].id, 'duas parcelas, dois nomes');
});

test('editar continua encontrando o lançamento pelo id, sem criar outro', () => {
  comecarDoZero();
  const bb = acharConta('Banco do Brasil');
  dados.salvarLancamento({ id: undefined, tipo: 'saida', valor: 5000, data: '2026-09-20', contaId: bb.id });
  const salvo = dados.obter().lancamentos.at(-1);

  dados.salvarLancamento({ id: salvo.id, tipo: 'saida', valor: 7000, data: '2026-09-20', contaId: bb.id });

  assert.equal(dados.obter().lancamentos.length, 1, 'editar não duplica');
  assert.equal(dados.lancamento(salvo.id).valor, 7000);
});

// Quem já tem lançamentos gravados sem id pelo defeito antigo recebe um ao
// abrir o app, senão eles ficariam para sempre impossíveis de editar.
test('lançamento antigo sem id ganha um ao carregar', () => {
  guardado.clear();
  guardado.set('caderneta.v1', JSON.stringify({
    versao: 1, configurado: true,
    contas: [{ id: 'bb', nome: 'Banco do Brasil', tipo: 'conta', saldoInicial: 0, ordem: 0 }],
    categorias: [{ id: 'c1', nome: 'Mercado', tipo: 'saida' }],
    lancamentos: [{ data: '2026-09-20', tipo: 'saida', valor: 5000, contaId: 'bb', descricao: 'Sem nome' }],
  }));

  dados.carregar();
  const recuperado = dados.obter().lancamentos[0];

  assert.ok(recuperado.id);
  assert.equal(recuperado.valor, 5000, 'o resto do lançamento fica intacto');
  assert.equal(dados.lancamento(recuperado.id).descricao, 'Sem nome');
});

/* ------------ categoria que serve a gasto e a entrada ------------------ */

test('categoria "ambos" aparece nas duas listas, sem precisar duplicar', () => {
  comecarDoZero();
  const salva = dados.salvarCategoria({ nome: 'Reembolso do trabalho', tipo: 'ambos' });

  const emGastos = dados.categoriasDe('saida').some((c) => c.nome === 'Reembolso do trabalho');
  const emEntradas = dados.categoriasDe('entrada').some((c) => c.nome === 'Reembolso do trabalho');

  assert.ok(emGastos, 'tem de servir para gasto');
  assert.ok(emEntradas, 'e para entrada, sem existir duas vezes');
  assert.equal(dados.obter().categorias.filter((c) => c.nome === 'Reembolso do trabalho').length, 1);
});

test('categoria de um lado só continua aparecendo só de um lado', () => {
  comecarDoZero();
  dados.salvarCategoria({ nome: 'Padaria', tipo: 'saida' });
  assert.ok(dados.categoriasDe('saida').some((c) => c.nome === 'Padaria'));
  assert.equal(dados.categoriasDe('entrada').some((c) => c.nome === 'Padaria'), false);
});

// Quem duplicou a categoria antes de "ambos" existir precisa de um caminho de
// volta: juntar as duas sem perder nenhum lançamento.
test('juntar categorias leva os lançamentos e apaga só a que esvaziou', () => {
  comecarDoZero();
  const bb = acharConta('Banco do Brasil');
  const gasto = dados.salvarCategoria({ nome: 'Reembolso', tipo: 'saida' });
  const entrada = dados.salvarCategoria({ nome: 'Reembolso ', tipo: 'entrada' });

  dados.salvarLancamento({ tipo: 'saida', valor: 1000, data: '2026-09-01', contaId: bb.id, categoriaId: gasto.id });
  dados.salvarLancamento({ tipo: 'saida', valor: 2000, data: '2026-09-02', contaId: bb.id, categoriaId: gasto.id });
  dados.salvarLancamento({ tipo: 'entrada', valor: 3000, data: '2026-09-03', contaId: bb.id, categoriaId: entrada.id });

  const movidos = dados.juntarCategorias(gasto.id, entrada.id);

  assert.equal(movidos, 2);
  assert.equal(dados.categoria(gasto.id), null, 'a que esvaziou sai');
  assert.ok(dados.categoria(entrada.id), 'a que recebeu fica');
  assert.equal(dados.obter().lancamentos.length, 3, 'nenhum lançamento se perdeu');
  assert.ok(dados.obter().lancamentos.every((l) => l.categoriaId === entrada.id));
});

test('juntar leva junto os gastos que se repetem daquela categoria', () => {
  comecarDoZero();
  const bb = acharConta('Banco do Brasil');
  const velha = dados.salvarCategoria({ nome: 'Assinatura', tipo: 'saida' });
  const nova = dados.salvarCategoria({ nome: 'Assinaturas', tipo: 'saida' });
  dados.salvarRecorrente({ descricao: 'Spotify', valor: 1290, dia: 16, contaId: bb.id, categoriaId: velha.id });

  dados.juntarCategorias(velha.id, nova.id);

  assert.equal(dados.obter().recorrentes[0].categoriaId, nova.id);
});

test('juntar uma categoria com ela mesma não faz nada', () => {
  comecarDoZero();
  const c = dados.salvarCategoria({ nome: 'Lazer', tipo: 'saida' });
  const antes = dados.obter().categorias.length;
  assert.equal(dados.juntarCategorias(c.id, c.id), 0);
  assert.equal(dados.obter().categorias.length, antes, 'e não apaga ninguém');
});

test('a lista de categorias sai em ordem alfabética, com acento no lugar certo', () => {
  comecarDoZero();
  for (const nome of ['Zoo', 'Água', 'Banco', 'Éden', 'alface']) {
    dados.salvarCategoria({ nome, tipo: 'saida' });
  }
  const nomes = dados.categoriasDe('saida').map((c) => c.nome);
  const esperado = [...nomes].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  assert.deepEqual(nomes, esperado);

  // "Água" antes de "alface": em português o acento não joga a palavra para
  // o fim do alfabeto, e é isso que o localeCompare resolve.
  assert.ok(nomes.indexOf('Água') < nomes.indexOf('alface'));
});

// A cor de uma categoria sem cor escolhida vem da POSIÇÃO dela em
// `estado.categorias`. Ordenar para mostrar não pode mexer naquela ordem,
// senão as cores trocam de dono a cada categoria nova.
test('ordenar para mostrar não reordena o estado', () => {
  comecarDoZero();
  dados.salvarCategoria({ nome: 'Zoo', tipo: 'saida' });
  dados.salvarCategoria({ nome: 'Abacate', tipo: 'saida' });

  const antes = dados.obter().categorias.map((c) => c.nome);
  dados.categoriasDe('saida');
  assert.deepEqual(dados.obter().categorias.map((c) => c.nome), antes);
  assert.equal(antes[antes.length - 1], 'Abacate', 'a última criada continua por último');
});

/* Ele tirou a conferência com o banco em 22/12/2026, mas os backups dele —
   e as 6 linhas que ficaram no Supabase — ainda têm conferências dentro.
   Restaurar um desses não pode quebrar nem engolir os lançamentos. */
test('backup antigo, com conferências dentro, restaura sem tropeçar', () => {
  const antigo = JSON.stringify({
    versao: 1,
    contas: [{ id: 'bb', nome: 'Banco', tipo: 'conta', saldoInicial: 1000, ordem: 0 }],
    categorias: [{ id: 'ali', nome: 'Alimentação', tipo: 'saida' }],
    lancamentos: [
      { id: 'l1', data: '2026-12-03', tipo: 'saida', valor: 4500, contaId: 'bb', categoriaId: 'ali' },
    ],
    recorrentes: [],
    conferencias: [{ id: 'c1', contaId: 'bb', data: '2026-12-01', saldoInformado: 999 }],
  });

  const r = dados.importarJSON(antigo);

  assert.equal(r.ok, true);
  assert.equal(dados.obter().lancamentos.length, 1);
  assert.equal(dados.obter().contas.length, 1);

  // E não deixa o campo morto para trás no estado.
  assert.equal(dados.obter().conferencias, undefined);
});

/* ===================== a categoria da caixinha ========================== */

/* Ele pediu em 28/12/2026 que a caixinha não pergunte categoria: guardar
   dinheiro é sempre a mesma coisa. O campo sumiu do diálogo, então quem
   preenche é `salvarLancamento` — senão o lançamento cairia na fila dos sem
   categoria por causa de um campo que o próprio app escondeu. */

test('lançamento em caixinha ganha a categoria de investimentos sozinho', () => {
  comecarDoZero();
  const caixinha = dados.salvarConta({ nome: 'Caixinha', tipo: 'reserva', saldoInicial: 0 });

  const posto = dados.salvarLancamento({
    tipo: 'entrada', valor: 50000, data: '2026-12-20',
    contaId: caixinha.id, categoriaId: null, descricao: 'guardei',
  });

  const categoria = dados.obter().categorias.find((c) => c.id === posto.categoriaId);
  assert.ok(categoria, 'ficou sem categoria');
  assert.match(categoria.nome, /[Ii]nvestiment/);
});

test('se ele já tem a categoria, o app usa a dele — não cria outra', () => {
  comecarDoZero();
  const caixinha = dados.salvarConta({ nome: 'Caixinha', tipo: 'reserva', saldoInicial: 0 });
  const dele = dados.salvarCategoria({ nome: 'Investimentos', tipo: 'ambos' });

  const posto = dados.salvarLancamento({
    tipo: 'entrada', valor: 50000, data: '2026-12-20', contaId: caixinha.id,
  });

  assert.equal(posto.categoriaId, dele.id);
  assert.equal(dados.obter().categorias.filter((c) => /[Ii]nvestiment/.test(c.nome)).length, 1);
});

test('categoria só de gasto é alargada, não duplicada', () => {
  // Pôr dinheiro NA caixinha é entrada. Se a dele nasceu só como gasto,
  // criar uma segunda com o mesmo nome faria a mesma coisa aparecer duas
  // vezes no Resumo, uma de cada lado.
  comecarDoZero();
  const caixinha = dados.salvarConta({ nome: 'Caixinha', tipo: 'reserva', saldoInicial: 0 });
  const dele = dados.salvarCategoria({ nome: 'Investimentos', tipo: 'saida' });

  const posto = dados.salvarLancamento({
    tipo: 'entrada', valor: 50000, data: '2026-12-20', contaId: caixinha.id,
  });

  assert.equal(posto.categoriaId, dele.id);
  assert.equal(dados.obter().categorias.find((c) => c.id === dele.id).tipo, 'ambos');
  assert.equal(dados.obter().categorias.filter((c) => /[Ii]nvestiment/.test(c.nome)).length, 1);
});

test('banco e cartão seguem perguntando — a regra é só da caixinha', () => {
  comecarDoZero();
  const bb = acharConta('Banco do Brasil');

  const gasto = dados.salvarLancamento({
    tipo: 'saida', valor: 4500, data: '2026-12-20',
    contaId: bb.id, categoriaId: null, descricao: 'mercado',
  });

  assert.equal(gasto.categoriaId, null);
  assert.equal(dados.obter().categorias.filter((c) => /[Ii]nvestiment/.test(c.nome)).length, 0);
});

test('transferência para a caixinha continua sem categoria nenhuma', () => {
  // Transferência não é gasto (regra 3): o dinheiro só mudou de lugar.
  comecarDoZero();
  const caixinha = dados.salvarConta({ nome: 'Caixinha', tipo: 'reserva', saldoInicial: 0 });
  const bb = acharConta('Banco do Brasil');

  // A regra olha a conta de ORIGEM, então quem precisa ser testado é a
  // transferência que SAI da caixinha: é ela que passaria pelo guarda.
  const tirado = dados.salvarLancamento({
    tipo: 'transferencia', valor: 50000, data: '2026-12-20',
    contaId: caixinha.id, contaDestinoId: bb.id, categoriaId: null,
  });
  assert.equal(tirado.categoriaId, null);

  const posto = dados.salvarLancamento({
    tipo: 'transferencia', valor: 50000, data: '2026-12-21',
    contaId: bb.id, contaDestinoId: caixinha.id, categoriaId: null,
  });
  assert.equal(posto.categoriaId, null);

  // E nenhuma categoria foi inventada por causa delas.
  assert.equal(dados.obter().categorias.filter((c) => /[Ii]nvestiment/.test(c.nome)).length, 0);
});

test('editar um lançamento de caixinha não o deixa escapar da regra', () => {
  comecarDoZero();
  const caixinha = dados.salvarConta({ nome: 'Caixinha', tipo: 'reserva', saldoInicial: 0 });
  const outra = dados.salvarCategoria({ nome: 'Lazer', tipo: 'saida' });

  const posto = dados.salvarLancamento({
    tipo: 'entrada', valor: 50000, data: '2026-12-20', contaId: caixinha.id,
  });

  // Categoria que ele não vê e não pode trocar não deveria discordar da regra.
  const editado = dados.salvarLancamento({ ...posto, categoriaId: outra.id, valor: 60000 });

  assert.notEqual(editado.categoriaId, outra.id);
  assert.equal(editado.valor, 60000);
});
