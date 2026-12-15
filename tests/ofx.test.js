import test from 'node:test';
import assert from 'node:assert/strict';
import * as ofx from '../js/ofx.js';

/* O formato velho, sem fechar etiqueta, que é o que banco brasileiro manda. */
const EXTRATO_BB = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252

<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<CURDEF>BRL
<BANKACCTFROM>
<BANKID>001
<ACCTID>1234-5
<ACCTTYPE>CHECKING
</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>20261201
<DTEND>20261215
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261203120000[-3:GMT]
<TRNAMT>-45.90
<FITID>202612030001
<MEMO>COMPRA CARTAO   MERCADO SAO JOSE
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261210000000[-3:GMT]
<TRNAMT>530.00
<FITID>202612100002
<NAME>PIX RECEBIDO
<MEMO>Pix - Recebido SANDRO ARTHUR
</STMTTRN>
</BANKTRANLIST>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

test('lê o extrato que o banco manda, sem etiqueta fechada', () => {
  const r = ofx.ler(EXTRATO_BB);

  assert.equal(r.ok, true);
  assert.equal(r.transacoes.length, 2);
  assert.equal(r.de, '2026-12-03');
  assert.equal(r.ate, '2026-12-10');

  assert.deepEqual(r.transacoes[0], {
    data: '2026-12-03',
    valor: -4590,
    descricao: 'COMPRA CARTAO MERCADO SAO JOSE',
    id: '202612030001',
  });
});

test('entre MEMO e NAME fica o que diz mais', () => {
  // "PIX RECEBIDO" não diz de quem. O MEMO diz.
  assert.equal(ofx.ler(EXTRATO_BB).transacoes[1].descricao,
    'Pix - Recebido SANDRO ARTHUR');
});

test('a hora e o fuso do arquivo são jogados fora', () => {
  // Uma compra às 23h no Brasil não pode virar o dia seguinte por causa de
  // GMT. A data do app é o dia que está escrito (regra 2).
  assert.equal(ofx.data('20261203230000[-3:GMT]'), '2026-12-03');
  assert.equal(ofx.data('20261203'), '2026-12-03');
  assert.equal(ofx.data('2026-12-03'), '2026-12-03');
});

test('data impossível ou curta não vira transação', () => {
  assert.equal(ofx.data('2026'), '');
  assert.equal(ofx.data('20261303'), '');
  assert.equal(ofx.data('20261200'), '');
  assert.equal(ofx.data(''), '');
  assert.equal(ofx.data(null), '');
});

test('valor vira centavos, com ponto ou com vírgula', () => {
  // O padrão manda ponto; banco brasileiro manda vírgula com frequência
  // suficiente para não valer a pena ter razão sozinho.
  assert.equal(ofx.centavos('-45.90'), -4590);
  assert.equal(ofx.centavos('-45,90'), -4590);
  assert.equal(ofx.centavos('530.00'), 53000);
  assert.equal(ofx.centavos('1.234,56'), 123456);
  assert.equal(ofx.centavos('1,234.56'), 123456);
  assert.equal(ofx.centavos('7'), 700);
  assert.equal(ofx.centavos('-0.48'), -48);
  assert.equal(ofx.centavos(''), 0);
});

test('o formato novo, em XML de verdade, lê igual', () => {
  const xml = `<?xml version="1.0"?>
<OFX>
 <CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS>
  <BANKTRANLIST>
   <STMTTRN>
    <TRNTYPE>DEBIT</TRNTYPE>
    <DTPOSTED>20261112</DTPOSTED>
    <TRNAMT>-323.64</TRNAMT>
    <FITID>abc</FITID>
    <MEMO>MERCADO</MEMO>
   </STMTTRN>
  </BANKTRANLIST>
 </CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1>
</OFX>`;

  const r = ofx.ler(xml);
  assert.equal(r.ok, true);
  assert.deepEqual(r.transacoes, [
    { data: '2026-11-12', valor: -32364, descricao: 'MERCADO', id: 'abc' },
  ]);
});

test('arquivo que não é extrato é recusado com nome', () => {
  const r = ofx.ler('{"lancamentos": []}');
  assert.equal(r.ok, false);
  assert.match(r.erro, /não parece um extrato/);
});

test('mês sem movimento não é erro — é um mês sem movimento', () => {
  const vazio = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKTRANLIST><DTSTART>20261201<DTEND>20261231</BANKTRANLIST>
</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

  const r = ofx.ler(vazio);
  assert.equal(r.ok, true);
  assert.deepEqual(r.transacoes, []);
  assert.equal(r.de, '');
});

test('transação sem valor ou sem data é pulada, e o resto entra', () => {
  // Um arquivo meio quebrado não pode custar as linhas boas que ele tem.
  const torto = `<OFX><STMTTRN>
<DTPOSTED>20261203<TRNAMT>-10.00<FITID>1<MEMO>vale
</STMTTRN><STMTTRN>
<DTPOSTED><TRNAMT>-20.00<FITID>2<MEMO>sem data
</STMTTRN><STMTTRN>
<DTPOSTED>20261205<TRNAMT>0.00<FITID>3<MEMO>zero
</STMTTRN></OFX>`;

  const r = ofx.ler(torto);
  assert.equal(r.transacoes.length, 1);
  assert.equal(r.transacoes[0].descricao, 'vale');
});

test('acento vem certo mesmo quando o arquivo não é UTF-8', () => {
  // O OFX do BB vem em windows-1252: lido como UTF-8, "SÃO JOSÉ" vira lixo.
  const em1252 = new Uint8Array([0x53, 0xc3, 0x4f, 0x20, 0x4a, 0x4f, 0x53, 0xc9]);
  assert.equal(ofx.texto(em1252), 'SÃO JOSÉ');

  // E um arquivo que É UTF-8 continua certo.
  assert.equal(ofx.texto(new TextEncoder().encode('SÃO JOSÉ')), 'SÃO JOSÉ');
});
