/* =========================================================================
   Converter uma cor escolhida a dedo no que o app sabe pintar.

   As oito cores da lista são duas listas: uma para o tema claro, outra para
   o escuro. A mesma "azul" é #1d4ed8 no claro e #6ba3f0 no escuro — mais
   clara e menos saturada —, senão ela sumiria no fundo preto. É por isso
   que a cor guardada sempre foi um NOME: o CSS troca o código sozinho.

   Uma cor escolhida a dedo não tem nome, e guardar o código cru desfaria
   essa troca: o roxo escolhido num meio-dia de sol viraria uma mancha preta
   à noite. Então o que sai daqui não é um código, é uma RECEITA: a cor dele
   no tema claro, mais duas variáveis que o tema escuro empurra.

   Nada aqui conhece tela nem dado — é conta pura, e tem bancada.
   ========================================================================= */

/** Clareza mínima e máxima. Fora disso a cor some no fundo, claro ou escuro. */
const PISO = 0.35;
const TETO = 0.88;

/** Um código de seis dígitos, com ou sem o `#`. */
export function ehCodigoDeCor(valor) {
  return typeof valor === 'string' && /^#?[0-9a-f]{6}$/i.test(valor.trim());
}

/** Sempre no mesmo feitio: minúsculo e com `#`, para comparar sem susto. */
export function normalizarCor(valor) {
  if (!ehCodigoDeCor(valor)) return null;
  return `#${valor.trim().replace('#', '').toLowerCase()}`;
}

/**
 * De #rrggbb para OKLCH.
 *
 * OKLCH e não HSL porque aqui a conta é "quanta luz esta cor tem para o
 * olho". Em HSL, um amarelo e um azul de mesma lightness enxergam-se
 * diferentíssimos — o amarelo berra e o azul some. Em OKLCH a clareza
 * corresponde ao que se vê, então empurrar todas para cima no tema escuro
 * funciona igual para todas.
 */
export function oklchDoHex(hex) {
  const limpo = normalizarCor(hex);
  if (!limpo) return null;

  const canais = [1, 3, 5].map((i) => parseInt(limpo.slice(i, i + 2), 16) / 255);
  const [r, g, b] = canais.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;

  return {
    L,
    C: Math.hypot(a, bb),
    H: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360,
  };
}

/**
 * A receita em CSS: a cor dele, e dois empurrões que cada tema define.
 *
 * `--cor-subir` e `--cor-croma-fator` valem 0 e 1 no tema claro — ou seja,
 * no claro sai exatamente a cor que ele escolheu. No escuro valem o mesmo
 * salto que separa as duas listas feitas à mão.
 *
 * O `clamp` é o guarda: um branco escolhido sem querer sumiria no fundo
 * branco, e um preto no fundo preto. A cor continua sendo a dele — só não
 * deixa de existir.
 */
export function corDoApp(hex) {
  const c = oklchDoHex(hex);
  if (!c) return null;
  const n = (x, casas = 3) => Number(x.toFixed(casas));
  return `oklch(clamp(${PISO}, calc(${n(c.L)} + var(--cor-subir, 0)), ${TETO})`
    + ` calc(${n(c.C)} * var(--cor-croma-fator, 1)) ${n(c.H, 1)}deg)`;
}
