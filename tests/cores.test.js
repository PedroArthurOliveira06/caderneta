import test from 'node:test';
import assert from 'node:assert';
import * as cores from '../js/cores.js';

/* Os números esperados aqui saíram de medir as OITO cores da lista feita à
   mão. É isso que amarra a conta: se a conversão errar, uma cor escolhida a
   dedo deixa de combinar com as que já estão na tela. */

test('o azul da lista volta como o azul da lista', () => {
  const { L, C, H } = cores.oklchDoHex('#1d4ed8');
  assert.ok(Math.abs(L - 0.488) < 0.002, `clareza ${L}`);
  assert.ok(Math.abs(C - 0.217) < 0.002, `croma ${C}`);
  assert.ok(Math.abs(H - 264.4) < 0.2, `matiz ${H}`);
});

test('o amarelo tem muito mais luz que o roxo, como o olho vê', () => {
  // Em HSL os dois dariam quase a mesma lightness. É justamente por isso
  // que a conta é em OKLCH.
  const amarelo = cores.oklchDoHex('#d69a00');
  const roxo = cores.oklchDoHex('#5b21b6');
  assert.ok(amarelo.L > roxo.L + 0.25, `${amarelo.L} vs ${roxo.L}`);
});

test('branco e preto são clareza pura, sem cor nenhuma', () => {
  assert.ok(cores.oklchDoHex('#ffffff').L > 0.99);
  assert.ok(cores.oklchDoHex('#000000').L < 0.01);
  assert.ok(cores.oklchDoHex('#888888').C < 0.001, 'cinza não tem croma');
});

test('cinza escolhido continua cinza, não vira colorido', () => {
  // O croma dele é zero, e zero vezes o fator do tema é zero. Sem isto,
  // escolher cinza devolveria um amarelo fraco — o matiz de um cinza é
  // número sem sentido.
  assert.match(cores.corDoApp('#888888'), /calc\(0 \* var\(--cor-croma-fator/);
});

test('a receita deixa o tema escuro empurrar, e não deixa a cor sumir', () => {
  const receita = cores.corDoApp('#5b21b6');
  assert.match(receita, /var\(--cor-subir, 0\)/, 'o tema escuro precisa poder subir a clareza');
  assert.match(receita, /var\(--cor-croma-fator, 1\)/, 'e baixar o croma');
  assert.match(receita, /clamp\(0\.35,/, 'piso: não some no fundo preto');
  assert.match(receita, /, 0\.88\)/, 'teto: não some no fundo branco');
});

test('no tema claro a receita devolve exatamente a cor escolhida', () => {
  // --cor-subir vale 0 e --cor-croma-fator vale 1 no claro, então os
  // números crus da receita têm de ser os da cor dele.
  const c = cores.oklchDoHex('#8b5cf6');
  const receita = cores.corDoApp('#8b5cf6');
  assert.ok(receita.includes(String(Number(c.L.toFixed(3)))), receita);
  assert.ok(receita.includes(String(Number(c.H.toFixed(1)))), receita);
});

test('aceita com e sem cerquilha, maiúscula ou minúscula', () => {
  assert.equal(cores.normalizarCor('#AABBCC'), '#aabbcc');
  assert.equal(cores.normalizarCor('aabbcc'), '#aabbcc');
  assert.equal(cores.normalizarCor('  #AaBbCc  '), '#aabbcc');
});

test('o que não é código de cor é recusado, não chutado', () => {
  for (const lixo of ['azul', '#fff', '#12345', '#12345g', '', null, undefined, 42, {}]) {
    assert.equal(cores.ehCodigoDeCor(lixo), false, String(lixo));
    assert.equal(cores.normalizarCor(lixo), null, String(lixo));
    assert.equal(cores.corDoApp(lixo), null, String(lixo));
  }
});
