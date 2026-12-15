/* ============================ ofx.js ==================================
 *
 * Lê o extrato que o banco exporta e devolve uma lista de transações.
 *
 * O formato se chama OFX e tem duas caras. A velha (OFX 1.x), que é o que o
 * Banco do Brasil e o Itaú mandam, parece HTML mal fechado: etiquetas sem
 * fechamento, cabeçalho de dois pontos, acentos em windows-1252. A nova
 * (OFX 2.x) é XML de verdade. As duas carregam as mesmas coisas, então este
 * arquivo não tenta entender a estrutura: procura os blocos <STMTTRN> e lê
 * os quatro campos que interessam.
 *
 * Ser burro aqui é proposital. Um leitor que exige o arquivo inteiro bem
 * formado quebra no dia em que um banco mudar uma etiqueta, e o arquivo é
 * dele, não meu — eu não posso testar o do banco dele antes de ele usar.
 *
 * Nada aqui mexe em lançamento, conta ou saldo. Isto só traduz texto.
 */

/** Uma transação do arquivo do banco. */
/** @typedef {{data: string, valor: number, descricao: string, id: string}} Transacao */

/**
 * Decide o texto de um arquivo que pode não ser UTF-8.
 *
 * O OFX do BB vem em windows-1252, e lido como UTF-8 vira "PADARIA S�O
 * JOSÉ". Tentar UTF-8 com `fatal` e cair para 1252 no erro acerta os dois
 * casos sem precisar acreditar no cabeçalho — que vários bancos preenchem
 * errado.
 */
export function texto(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/**
 * '20261112120000[-3:GMT]' -> '2026-11-12'
 *
 * A hora e o fuso são descartados de propósito. O app guarda data como
 * 'AAAA-MM-DD' no fuso de quem usa (regra 2), e uma compra feita às 23h no
 * Brasil não pode virar o dia seguinte por causa de GMT.
 */
export function data(bruta) {
  const digitos = String(bruta || '').replace(/[^0-9]/g, '');
  if (digitos.length < 8) return '';
  const ano = digitos.slice(0, 4);
  const mes = digitos.slice(4, 6);
  const dia = digitos.slice(6, 8);
  if (Number(mes) < 1 || Number(mes) > 12 || Number(dia) < 1 || Number(dia) > 31) return '';
  return `${ano}-${mes}-${dia}`;
}

/**
 * '-45.00' -> -4500 centavos. Também aceita '-45,00'.
 *
 * O padrão manda ponto, mas banco brasileiro manda vírgula com frequência
 * suficiente para não valer a pena ter razão sozinho.
 */
export function centavos(bruto) {
  const limpo = String(bruto || '').trim().replace(/\s/g, '');
  if (!limpo) return 0;

  const negativo = limpo.startsWith('-');
  // Último separador manda: '1.234,56' e '1,234.56' querem dizer a mesma
  // coisa em bancos diferentes.
  const so = limpo.replace(/[^0-9.,]/g, '');
  const ultimo = Math.max(so.lastIndexOf(','), so.lastIndexOf('.'));

  let inteiro = so;
  let decimais = '';
  if (ultimo >= 0 && so.length - ultimo - 1 <= 2) {
    inteiro = so.slice(0, ultimo);
    decimais = so.slice(ultimo + 1);
  }

  const n = Number(inteiro.replace(/[.,]/g, '') + decimais.padEnd(2, '0').slice(0, 2));
  if (!Number.isFinite(n)) return 0;
  return negativo ? -n : n;
}

/** O conteúdo de uma etiqueta OFX, com ou sem fechamento. */
function campo(bloco, nome) {
  // Em OFX 1.x a etiqueta não fecha: o valor vai até a próxima etiqueta ou
  // o fim da linha. Em 2.x ela fecha. Os dois casos num padrão só.
  const achado = bloco.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i'));
  return achado ? achado[1].trim() : '';
}

/**
 * As transações do arquivo, na ordem em que aparecem.
 *
 * Serve tanto para extrato de conta (<STMTTRN> dentro de BANKTRANLIST)
 * quanto para fatura de cartão: o bloco da transação tem o mesmo nome nos
 * dois, e a diferença está só no cabeçalho da conta, que aqui não importa —
 * quem diz de qual conta é o arquivo é ele, na tela.
 */
export function transacoes(conteudo) {
  const texto = String(conteudo || '');
  const blocos = texto.match(/<STMTTRN>[\s\S]*?<\/STMTTRN>/gi)
    // Alguns bancos não fecham <STMTTRN>. Então, se não houver fechamento,
    // cada transação vai de um <STMTTRN> até o próximo.
    || texto.split(/<STMTTRN>/i).slice(1);

  const lista = [];
  for (const bloco of blocos) {
    const quando = data(campo(bloco, 'DTPOSTED') || campo(bloco, 'DTUSER'));
    const valor = centavos(campo(bloco, 'TRNAMT'));
    if (!quando || !valor) continue;

    // MEMO costuma ser a descrição boa; NAME é o nome curto. Quando os dois
    // existem e são diferentes, o mais longo tem mais informação.
    const memo = campo(bloco, 'MEMO');
    const nome = campo(bloco, 'NAME');
    const descricao = (memo.length >= nome.length ? memo : nome) || 'Sem descrição';

    lista.push({
      data: quando,
      valor,
      descricao: descricao.replace(/\s+/g, ' ').trim().slice(0, 80),
      id: campo(bloco, 'FITID'),
    });
  }
  return lista;
}

/**
 * O que o arquivo é, para a tela poder dizer o que leu antes de fazer nada.
 *
 * `vazio` não é erro: um extrato de um mês sem movimento existe, e dizer
 * "não consegui ler" quando o arquivo está certo seria mentira.
 */
export function ler(conteudo) {
  const texto = String(conteudo || '');
  if (!/<OFX|OFXHEADER/i.test(texto)) {
    return { ok: false, erro: 'Este arquivo não parece um extrato OFX do banco.' };
  }

  const lista = transacoes(texto);
  const datas = lista.map((t) => t.data).sort();

  return {
    ok: true,
    transacoes: lista,
    de: datas[0] || '',
    ate: datas[datas.length - 1] || '',
  };
}
