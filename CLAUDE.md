# Caderneta — contexto para sessões futuras

App de controle de gastos pessoais do Pedro, para substituir planilha. O
recorte que define o projeto: **o dinheiro está espalhado em vários lugares**
— três bancos, um cartão de crédito e uma caixinha — e saber quanto tem em
cada um é a pergunta principal, não um detalhe.

Página web estática (sem build, sem dependências), pensada primeiro para o
celular, publicada no GitHub Pages, com contas de usuário no Supabase.
Ver [README.md](README.md) para uso e publicação.

## Regras inegociáveis (valem para todo o código)

1. **Dinheiro é inteiro em centavos.** `R$ 1,99` é `199`. Nunca float, em
   lugar nenhum — nem em variável temporária.
2. **Data é a string `'AAAA-MM-DD'`.** Nunca um `Date` guardado. No fuso do
   Brasil, `new Date('2026-09-17')` é lido como UTC e volta como dia 16.
   Para virar `Date` local, use `fmt.paraData()`.
3. **Transferência não é gasto.** Muda o saldo dos dois lados, mas fica fora
   de "entrou" e "saiu" do mês. Coberto por teste — não "consertar".
4. **Cartão de crédito é conta de sinal invertido.** Comprar no crédito é
   saída no cartão (saldo fica negativo = fatura em aberto); pagar a fatura é
   transferência do banco para o cartão. Por isso nenhuma função de cálculo
   precisou mudar para os cartões existirem.
   - **A compra conta no mês em que ACONTECEU**, não no mês em que a fatura é
     paga. Ele corrigiu isso em 18/09/2026: a fatura paga em 10/09 era de
     compras de agosto, e lançá-las em setembro fazia os dois meses mentirem.
   - "Corrente x esporádico" existe **só no cartão** e mora no **lançamento**,
     não na categoria: o mesmo "Ifood" é assinatura num mês e pedido avulso
     no outro.
5. **Caixinha (`tipo: 'reserva'`) fica fora do número grande.** Dinheiro
   separado para um objetivo não é dinheiro disponível. Desde 04/11/2026 a
   SOMA das caixinhas fica **ao lado** do saldo dos bancos, do mesmo
   tamanho: ele pediu os dois divididos e com o mesmo destaque. A regra
   continua de pé — o que ela proíbe é SOMAR os dois num número só, não
   mostrar os dois. Eu tinha posto a soma como linha de apoio miúda e ele
   recusou: guardar é resultado tanto quanto sobrar.
6. **A caixa quer dizer "aqui tem gráfico".** O Resumo era seis blocos
   iguais empilhados, e com a mesma moldura em tudo o olho não sabia o que
   era resposta e o que era apoio. Desde 13/11/2026 só a área de plotagem
   tem borda: um gráfico precisa de um campo onde as barras se apoiem, uma
   lista não. Antes de pôr qualquer coisa dentro de `.bloco`, perguntar se
   ali tem desenho — se não tiver, é `.secao-resumo`.
7. **A cor do app pertence ao DINHEIRO, não à decoração.** Em 13/11/2026
   ele trouxe quatro templates do Lovable — escuros, com um acento
   saturado espalhado como enfeite — e pedimos a mesma cara. A adaptação
   honesta foi: pegar o palco escuro e os números grandes, e NÃO pegar o
   acento único, porque aqui já existem seis cores que significam banco e
   duas que significam direção. Cor sem emprego é o que não entra.
8. **Verde e vermelho significam entrou/saiu.** As cores de conta nunca usam
   esses dois, para um número vermelho não ter dois significados.
9. **Cor de conta é variável do CSS, não código fixo** (`--conta-amarelo`).
   Cada uma tem versão clara e escura: amarelo claro some no branco, roxo
   escuro some no preto. Desde 29/12/2026 a cor de uma categoria OU DE UM
   BANCO também pode ser escolhida a dedo, no seletor do aparelho — e aí
   não há nome nem variável. As duas fileiras de bolinhas são a mesma
   função, `pintarFileiraDeCores`: já eram iguais quando só tinham as
   oito, e cópia que se parece é cópia que um dia deixa de se parecer sem
   ninguém notar. Guardar o código cru desfaria a troca de tema: o roxo
   escolhido de dia viraria mancha preta à noite. Então `js/cores.js` o
   converte numa receita, `oklch(... var(--cor-subir) ... var(--cor-croma-fator))`,
   e cada tema empurra o mesmo tanto que separa as duas listas feitas à
   mão: +0,21 de clareza e ×0,8 de croma. **No tema claro sai exatamente a
   cor que ele escolheu**; é só o escuro que levanta. O `clamp` de 0,35 a
   0,88 é o guarda contra escolher branco no fundo branco.

   OKLCH e não HSL porque a conta é "quanta luz esta cor tem para o olho":
   em HSL um amarelo e um azul de mesma lightness se enxergam
   diferentíssimos, e empurrar os dois para cima daria errado num deles.
10. **Só `js/dados.js` fala com localStorage e com o servidor.** Toda escrita
   passa por `mutar()`.
11. **O que é uma coisa só na vida dele cabe numa tela só.** Pagar a fatura
   são dois lançamentos — alguém deposita, o banco debita — e eram dois
   diálogos em fila. O primeiro vinha escrito "Para a fatura do cartão",
   que se lê como dinheiro SAINDO; o tipo foi trocado para saída e o débito
   veio atrás assim mesmo, tirando o mesmo dinheiro duas vezes. Enquanto
   houver um campo que pode ser trocado para o valor errado, ele será.
   Conserto não é avisar melhor: é não haver o que trocar.
12. **Duplicata se mede pelo EFEITO na conta, nunca pelo tipo.** Uma saída e
   uma transferência do mesmo valor, no mesmo dia e no mesmo banco, tiram o
   mesmo dinheiro — e passavam sem pergunta por serem tipos diferentes. É o
   mesmo erro do pareamento de extrato por valor absoluto: o que importa é
   o sinal do efeito, não o rótulo.
13. **Campo com uma resposta só não é escolha, é trabalho — e quem esconde
   um campo fica devendo o valor dele.** 28/12/2026: "preciso colocar uma
   categoria mas sempre será investimentos. Quero que retire a opção de
   categoria se eu clicar para alguma caixinha". Esconder sem preencher
   seria pior que perguntar: o lançamento cairia na fila dos sem categoria
   e o app passaria a cobrar por um campo que ele mesmo tirou da tela.
   Então quem preenche é `dados.salvarLancamento`, no caminho por onde
   passam os dois jeitos de lançar — o diálogo e o escrever rápido.
   Esconder na tela e preencher no diálogo teria deixado o buraco aberto
   no outro caminho.

   O par disso, no mesmo dia: "tire parcelas de tudo menos do cartão bb".
   Campo escondido NÃO está desligado — na hora de salvar quem vale é o
   valor dele, não a tela. Escolher 3x no cartão e trocar para o banco
   parcelava em três uma compra do banco, agora sem nada à vista. **Quem
   esconde um campo zera o campo.**

## Dependência em mão única

```
app.js  ->  telas.js  ->  calculos.js / formato.js
app.js  ->  dados.js  ->  servidor.js / mapear.js
```

Cálculo nunca conhece tela; tela nunca grava dado. É isso que deixa
`calculos.js`, `formato.js`, `interpretar.js`, `mapear.js` e `segredo.js`
testáveis sem navegador.

## Comandos

```bash
npm run dev      # http://localhost:4173 (servidor próprio, sem dependências)
npm test         # 203 testes, Node puro, sem instalar nada
npm run versao   # OBRIGATÓRIO antes de cada publicação (ver armadilhas)
npm run icones   # regera icons/
```

Não existe `npm install`: zero dependências, de propósito.

## Estrutura

```
index.html          uma página; todas as telas são seções dela
css/styles.css      visual inteiro, claro e escuro, sem framework
js/formato.js       dinheiro e datas (texto <-> número)
js/calculos.js      saldos, totais, fatura, natureza — funções puras
js/interpretar.js   "mercado 45" -> lançamento; atalhos frequentes
js/segredo.js       embaralha o PIN (PBKDF2)
js/mapear.js        formato do app <-> formato do banco
js/servidor.js      Supabase por fetch puro: entrar, ler, gravar
js/dados.js         estado, localStorage, fila de envio, importação
js/tema.js          claro / escuro / automático
js/tranca.js        tela do PIN
js/conta.js         entrar, criar conta, fila de aprovação
js/telas.js         desenha extrato, resumo, ajustes
js/ui.js            el(), recado(), download
js/app.js           navegação, formulários, backup, versão
db/                 esquema.sql + migrações
ferramentas/        servidor local, gerador de ícones, carimbo de versão
```

## Armadilhas já encontradas (não repetir)

**Publicação**

- **`npm run versao` antes de cada commit que vai ao ar.** Quando dependia de
  memória, esqueci sete publicações seguidas e o app ficou permanentemente
  uma versão atrás.
- **Repositório privado derruba o site.** Pages gratuito só publica
  repositório público, e ao voltar para público o Pages fica DESLIGADO —
  religar à mão em Settings → Pages, logado.
- O endereço diferencia maiúscula: `/Caderneta/` dá 404.
- A página de Settings dá 404 para quem não está logado.
- Aparelho preso na versão velha: Ajustes → Versão → "Buscar versão nova".
  Em último caso, abrir o link com `?novo=1`.
- **O projeto gratuito do Supabase PAUSA com 7 dias sem atividade no banco**,
  e ele recebeu o aviso em 23/11/2026. A armadilha é que o app é offline
  primeiro: ele lê do próprio aparelho e só procura o servidor ao abrir
  **logado e com internet**. Dá para lançar a semana inteira sem o Supabase
  ver movimento nenhum — usar o app não é o mesmo que o banco ter atividade.
  Abrir o app logado, com rede, tira da fila. Pausado, despausa à mão no
  painel, e há 90 dias para isso. **Dado não se perde**: ele mora no
  aparelho e no backup; o que para é a sincronização entre os dois
  aparelhos. Não vale pagar o Pro só por causa disso.

**Código**

- `[hidden] { display: none !important; }` é essencial, senão o `display` das
  classes anula o atributo e as telas aparecem empilhadas.
- Grade de formulário precisa de `grid-template-columns: minmax(0, 1fr)`,
  senão o diálogo vaza para fora da tela do celular.
- O `R$` do `Intl` pt-BR usa **espaço fixo (U+00A0)**.
- CSV para Excel: separador `;`, decimal com vírgula e **BOM** no começo.
- Ordenar `sheetN.xml` de um xlsx por texto embaralha as abas (sheet10 vem
  antes de sheet2). Ordenar por número.

**Ao explicar algo a ele**

- Não conhece GitHub nem SQL. Cada passo em linguagem simples.
- "Apague o que estiver no editor" não basta: dizer **Ctrl+A e Delete**.
- Ele acha os bugs de uso que eu não acho: pediu botão Salvar no rodapé
  (o do cabeçalho passava despercebido) e botão de atualizar (a faixa
  automática não aparece quando o cache está travado). Levar a sério.

## Estado atual

No ar: **https://pedroarthuroliveira06.github.io/caderneta/**

- GitHub: `PedroArthurOliveira06`, repositório `caderneta`, público
- Supabase: projeto `sbelyvcsbilsgpzlecuw`; ele é dono e aprovado
- Usa nos dois aparelhos. Em 22/09/2026 o app passou a ter o histórico
  INTEIRO de março a setembro/2026 — planilha antiga, extrato do BB e as
  seis faturas do cartão — e as **cinco contas passaram a bater com o banco
  ao centavo**.

> **Os valores dele não entram aqui.** Este arquivo mora num repositório
> PÚBLICO, e até 23/11/2026 eu vinha anotando os saldos e os lançamentos
> reais dele — 44 valores. O que estas anotações precisam guardar é o
> PADRÃO do erro, não a quantia: "o saldo não batia por uns duzentos reais"
> ensina a mesma coisa que o número exato e não publica a vida dele. Vale
> para as mensagens de commit também.
- Bancos: Banco do Brasil (amarelo), Nubank (roxo), Itaú (laranja),
  Cartão BB (azul), Caixinha do Nubank (roxo claro)

**Pronto:** aviso de lançamento repetido, patrimônio
mês a mês, categoria comparada com o MÊS ANTERIOR, histórico de uma
categoria, de onde veio o dinheiro, cartão de crédito, parcelamento,
caixinha, lançar escrevendo,
login com aprovação manual, recuperação de senha, PIN, modo escuro,
importação de arquivo (adicionar, acertar contas, mover datas), aviso e
botão de atualização, lembrete da fatura com o pagamento já preenchido,
busca em todo o histórico, gastos que se repetem todo mês, classificador em
lote, categoria aprendida pelo nome, aviso de categoria que subiu em relação
ao mês passado, cor por categoria.

A cada envio o GitHub roda sozinho os 203 testes e confere se a versão foi
carimbada — inclusive se o commit mexeu no app sem carimbar, que é o erro
que os três arquivos de versão concordando entre si NÃO pegam.

`js/dados.js` tem teste desde 18/09/2026, com um localStorage de mentira
montado antes de importar o módulo. `js/servidor.js` ganhou teste em
23/11/2026 — só de `ehFalhaTemporaria`, mas a parte dele que decide se um
dado é descartado. Continuam sem teste: `app.js`, `telas.js`, `conta.js`,
`tranca.js` e `ui.js` — todos pesados em tela.

**O caminho para testar o que fala com rede** é esse: tirar a DECISÃO de
dentro do `fetch` e deixá-la numa função pura, com nome. O que sobra para
testar com navegador de mentira é só o encanamento.

**A lista que ele pediu acabou.** Sobrava a previsão de quanto sobra no fim
do mês, e em 21/09/2026 ele disse que não quer.

**Pendências com ele:** (nenhuma aberta)

**CONFERIR COM O BANCO NÃO EXISTE MAIS. Não reconstruir, em nenhuma das
duas formas.** Ele recusou as duas, com duas semanas de diferença:

- **15/12/2026 — pelo extrato (OFX).** Ele perguntou sobre integração com
  banco, mandou fazer, e ao ver pronto disse: "vou fazer manual mesmo, não
  quero pelo extrato do banco". Código em `git show f6a9744`: `js/ofx.js`,
  `calc.conferirComOExtrato`, `telas.desenharConferenciaDeExtrato` e 28
  testes, tudo funcionando e verificado em tela.
- **22/12/2026 — à mão também.** "Preciso que retire da ferramenta as
  conferências com os extratos. Não farei isso." Saiu inteiro: a seção de
  Configurações, o diálogo, `estadoDaConferencia`, `conferencias`,
  `salvarConferencia`, `removerConferencia`, o par em `mapear.js`, a
  sincronização e a linha "nunca conferido com o banco" embaixo de cada
  saldo. Código em `git show` deste commit.

**Os dados dele continuam no Supabase, intactos.** A tabela `conferencias`
e as linhas que ele fez não foram tocadas: se o app não cuida mais delas,
ele também não as apaga — nem em restaurar backup, nem em apagar tudo. Se
um dia ele pedir para sumirem, é um `delete` e ele roda.

Eu o cutuquei DUAS vezes para registrar uma conferência depois que o saldo
fechou, nos dias 15 e 22. Na segunda ele mandou tirar a funcionalidade. Um
lembrete repetido sobre algo que ele não fez não é insistência útil — é a
mesma teimosia de explicar três vezes em vez de dar o número.

E a lição de método: nas duas vezes eu construí a coisa inteira antes de
ele ver qualquer parte. Para uma funcionalidade que MUDA O JEITO DE USAR —
e não só conserta o que já existe —, mostrar a tela antes de ligá-la por
baixo teria custado uma hora em vez de uma tarde.

**Integração com banco: a pesquisa de 15/12/2026 continua valendo.** Ele
perguntou se dá para o app falar com os bancos (BB, Nubank, Itaú). Dá, e
sai de graça para o caso dele, mas ele não quis esse caminho:

- Open Finance exige ser instituição autorizada pelo Banco Central. Um app
  pessoal nunca será. O caminho é um intermediário já autorizado.
- O **Meu Pluggy** é gratuito para uso pessoal: até 5 conexões, todas do
  MESMO titular, atualização diária. A API normal da Pluggy custa milhares
  por mês — o plano gratuito é outro produto, e é o que serve aqui.
- Os três bancos dele são participantes obrigatórios, e cartão de crédito
  entra junto com a conta na mesma conexão. Três bancos = 3 das 5 vagas.
- **Caixinha provavelmente não vem**: investimento é fase diferente do Open
  Finance e a mais irregular.
- O custo real não é dinheiro, é **dependência**: a chave não pode viver no
  navegador, então precisaria de uma função no Supabase buscando todo dia.
  A pausa do Supabase em 23/11 mostrou o que uma dependência externa cobra.

A escolha era o OFX primeiro, por não depender de serviço nenhum. Ele
recusou os dois — e depois recusou também conferir à mão. **Conferir com o
banco não é coisa que ele vá fazer, de jeito nenhum.** O app confia no que
ele lança, e o que protege o saldo agora é o aviso de lançamento repetido
(regra 12), que trabalha sozinho e não pede nada dele.

- `db/RODAR-NO-SUPABASE-gastos-que-se-repetem.sql` — rodado em 21/09/2026,
  e a Apple e o Spotify sobreviveram (conferido no backup dele). Resolvido.
- `db/RODAR-NO-SUPABASE-cor-da-categoria.sql` e
  `db/RODAR-NO-SUPABASE-categoria-dos-dois-lados.sql` — rodados em
  22/09/2026. **Todas as migrações do `db/` estão aplicadas.**
- `db/RODAR-NO-SUPABASE-conferir-com-o-banco.sql` — rodado em 23/11/2026.
  **Todas as migrações do `db/` estão aplicadas de novo.**

**Criar a tabela tarde cria um problema de mão dupla.** A regra vale para
a PRÓXIMA tabela; o código que a implementava saiu junto com a conferência
em 22/12/2026. Quando a tabela de conferências nasceu, as que ele já tinha
feito existiam só no aparelho — o servidor as havia recusado por não ter
onde guardá-las. Como `sincronizar` substitui o aparelho pelo servidor, a
primeira sincronização depois do SQL as apagaria: ele teria rodado a
migração para PERDER o que tinha. O conserto foi `sincronizar` olhar o que
só existe aqui e pôr na fila de envio em vez de descartar. **Ao criar
qualquer tabela nova para dado que já exista no aparelho, refazer isso.**

**Extrato do BB importado em 21/09/2026.** Sete meses de CSV viraram 159
lançamentos, e o saldo fechou igual ao do banco. Duas coisas que custaram
caro para descobrir:

- O BB tem um **varrimento automático ("BB Rende Fácil")** que joga a sobra
  do dia para a poupança e traz de volta quando falta. São 63 linhas do
  extrato que **não são movimentação nenhuma** — contá-las dobra tudo.
- Casar lançamento do app com linha do extrato **por valor absoluto está
  errado**: num mesmo dia ele recebeu e mandou a MESMA quantia, o par saiu
  trocado, e o saldo errou por mais de mil reais. Casar pelo **efeito com
  sinal**.

**Faturas do cartão importadas em 21/09/2026.** Seis PDFs (abril a setembro)
viraram 77 lançamentos, e o cartão fechou na fatura aberta de setembro.
Mais três armadilhas:

- **Fatura paga por Pix não se parece com fatura.** No extrato da conta ela
  vira "Pix - Enviado / BANCO DO BRASIL SA", não "Pagto cartão crédito", e
  eu a importei como gasto solto — o cartão ficou uma fatura inteira sem
  crédito. Procurar pelos dois nomes.
- **Dívida anterior ao corte vira `saldoInicial` negativo do cartão**, não
  lançamento. A fatura que venceu em 10/03 era de compras de fevereiro, e
  fevereiro está fora do app: o ponto de partida negativo diz a verdade sem
  ressuscitar o mês.
- **Parcela é cobrada no mês do período da fatura, não na data da compra.**
  A fatura mostra a data original ("03/02 PARC 05/12"); lançar nela empilha
  doze parcelas em fevereiro. Mês da fatura menos um.
- `pdftotext -raw` dá uma linha por lançamento; `-layout` separa a coluna
  de valores das descrições e embaralha tudo.

**O número do cartão num mês NÃO é o total da fatura, e ele estranhou isso
em 23/09/2026.** O valor de março e o da fatura correspondente não batiam, e
os dois estavam certos — medem coisas diferentes:

- o app conta a compra no dia em que ela aconteceu, então março vai até 31;
- a fatura fecha por volta do dia 27 (varia: 30/03, 27/04…) e carrega as
  compras do fim do mês anterior.

A diferença em março era UM Ifood comprado em 30/03, que o banco empurrou
para a fatura seguinte. Reproduzir os totais de fatura por mês exigiria
saber o dia de fechamento de cada mês, que muda — uma regra fixa de "fecha
dia 25" erraria abril por causa de um sorvete comprado dia 26.

**A decisão dele foi cortar o nó: "esquece o dia que fecha o cartão".** A
linha do cartão mostra `gastoDoCartaoNoMes` — a soma do que se gastou nele
naquele mês — e não o saldo acumulado, com a legenda "a pagar em 10/04/26".
Funciona porque **ele quita a fatura inteira — mas nem sempre de uma vez.**
Nas seis faturas de março a setembro, "Pagamentos/Créditos" zerou o saldo
anterior num pagamento só. Em novembro/2026 não: o banco debitou **parte** da
fatura no dia 10 e a conta ficou negativa; o pai depositou o valor cheio, e o
resto da fatura saiu depois. Dois pagamentos, uma fatura.

Isso não derruba o desenho, porque no fim do caminho não sobra nada atrás.
Mas derruba a premissa de que existe UM pagamento por fatura: quem for
casar pagamento com fatura tem de aceitar duas linhas, e `faturaAVencer`
já faz isso certo, somando tudo o que entrou no cartão depois do
fechamento.

O saldo de verdade não sumiu: `faturaAVencer` continua cobrando a fatura
fechada no aviso do topo do Extrato, com o valor que se deve mesmo. Se um
dia ele parar de pagar tudo, é lá que a diferença aparece.

**Pagar a fatura são DUAS coisas na vida dele, e desde 13/11/2026 o botão
faz as duas em fila.** Todo mês alguém lhe manda o dinheiro — ENTRADA no
banco, sempre em valor REDONDO (alguns centavos acima da fatura), categoria
"Pagamento do Cartão" — e o banco debita o valor exato, que é a
TRANSFERÊNCIA para o cartão. As duas já estavam nos dados dele desde março,
lançadas à mão; o botão só preenchia a segunda.

A entrada vem primeiro porque é a que precisa de edição. O débito vem
depois, e é ele que faz o aviso sumir — `faturaAVencer` só conta
transferência, então trocar um pelo outro deixaria o aviso vermelho na tela
para sempre. `faturaPendente` guarda a segunda metade; `abrirLancamento`
zera essa fila ao abrir, senão quem desistisse da entrada veria o débito
aparecer ao salvar um café dias depois.

**O valor que eu preencho é PALPITE, e isso já custou caro.** No mesmo
13/11/2026 o app calculou a fatura pela soma das compras de outubro, o banco
debitou bem menos, e ele salvou o que veio preenchido — o BB ficou uma
fatura inteira abaixo da verdade. A diferença eram compras do fim de outubro
que o banco empurrou para a fatura seguinte. **É o mesmo problema do dia de
fechamento, agora mordendo pelo lado do pagamento.** Por isso o segundo
passo leva `conferirNoBanco: true`, que acende um aviso vermelho embaixo do
valor. O primeiro passo não leva: quanto ele recebeu, ele sabe de cor.

**E os dados foram acertados para bater com a fatura, em 23/09/2026.** Três
compras feitas depois do fechamento mudaram de mês (30/03→01/04, 29/04→01/05,
29/07→01/08) e as duas de 27 e 28/02, que a fatura de março cobrou, viraram
lançamentos em 01/03 com a data real escrita na descrição — o ponto de
partida do cartão desceu na mesma operação, senão aquelas duas compras
contariam duas vezes. Os seis meses passaram a bater exatamente com o total
de cada fatura.

**Isso vai sair do lugar de novo sozinho.** Toda compra que ele fizer no
cartão depois do dia ~27 cai na fatura seguinte, e o app vai contá-la no mês
em que ela aconteceu. Quando ele reclamar de novo, é isto — e o conserto é
uma regra de `mover` como a de 23/09, ou finalmente guardar o dia de
fechamento na conta do cartão.

**A lição de conversa, não de código:** ele disse três vezes qual era o
resultado que queria e eu respondi três vezes POR QUE a diferença existia.
A explicação estava certa e era inútil. Quando ele repete um número, ele
quer o número — explicar de novo é teimosia.

**Quando um saldo não bate, o app costuma ter dinheiro A MAIS, não a menos.**
Três casos no mesmo dia, todos de dinheiro contado duas vezes:

- **Itaú:** a mesma entrada lançada como transferência do Nubank *e* como
  entrada solta.
- **Caixinha:** criada com `saldoInicial` cheio *e* recebendo a
  transferência que era esse mesmo dinheiro. Conta nova cujo dinheiro veio
  de outra conta do app começa com saldo inicial ZERO.
- **Cartão:** o pagamento da fatura sem as compras do outro lado.

Primeira pergunta diante de uma diferença: "isso entrou duas vezes?" —
antes de "o que está faltando?".

**A caixinha repetiu o erro em 04/11/2026**, numa caixinha nova:
`saldoInicial` cheio E uma transferência do mesmo valor vinda do Nubank no
mesmo dia — a caixinha mostrava o DOBRO do que tinha. Terceira vez do MESMO
engano, e na terceira ele mandou travar.

**A trava existe desde 04/11/2026.** Criando conta NOVA com saldo inicial
diferente de zero, e já havendo outra conta de onde o dinheiro pudesse vir, o
diálogo pergunta de onde ele veio e **não salva sem resposta**. Respondendo
"de outra conta daqui", a conta nasce com saldo inicial ZERO e o app lança a
transferência sozinho.

Não há resposta pré-escolhida, de propósito: um padrão meu seria o mesmo que
não perguntar, e foi assim que o dinheiro entrou em dobro três vezes. A
pergunta não aparece na primeira conta da vida (não há de onde vir), nem no
cartão (ali o número é dívida), nem ao editar (o saldo inicial já foi
decidido um dia).

Em 22/09/2026 isso virou funcionalidade — **e saiu em 22/12/2026, porque
ele não vai conferir** (ver acima). Fica a ideia, caso algo parecido volte:
comparar com o saldo do app **na data da anotação**, nunca com o de hoje,
senão toda compra feita depois viraria diferença e o aviso mentiria no dia
seguinte. E alerta mora na própria linha do número que ele acusa, não numa
faixa no topo: longe dele, faz procurar.

O que sobra depois disso costuma ser **rendimento**, que nenhum extrato
lança como linha: o saldo só cresce sozinho. Nas quatro contas a sobra era
de centavos a poucos reais — ordem de grandeza de rendimento, e foi assim
que dava para reconhecer.

**A barra de categoria mostra só o número.** Em 22/09/2026 ele pediu a
comparação mês a mês em vez da média e, ao ver as frases embaixo de cada
barra, mandou tirar: "deixa só os valores sem comentários". A lição não é
sobre média nem sobre mês a mês — é que **uma explicação por linha vira
ruído quando a lista é longa**. Seis categorias com seis frases embaixo
escondem o ranking, que era o que o bloco existia para mostrar.

A comparação não sumiu: mora no diálogo que abre ao TOCAR na barra, onde é
a resposta pedida em vez de um comentário não solicitado.
`comparadoComOMesAnterior` foi apagada junto — ninguém mais a chamava.

O aviso do topo do Resumo virou `categoriasQueSubiram`, também mês a mês.
O preço é honesto e vale lembrar: um mês fora da curva agora vira DOIS
avisos — um quando sobe, outro quando desce de volta. A média amortecia
isso, ao custo de ninguém conseguir conferir o número.

**Nenhum botão do app está solto.** Auditei os 79 do `index.html` em
23/09/2026: 14 são `submit` de formulário, 56 têm clique ligado por id, e
9 são ligados por classe (`.aba`, `.segmento`, `.botao-data`) lendo
`dataset`. Os 16 criados em `el('button', …)` trazem `onclick` no próprio
objeto. Os dois quebrados eram os que eu tinha acabado de criar.

## Lições de 20–21/09/2026 (o dia em que o app "resetou" no celular dele)

Três erros meus em fila. O padrão vale para o que vier:

- **Projeto pausado RESPONDE — e isso quase custou lançamentos.** Em
  23/11/2026 o Supabase pausou o projeto por inatividade. Um projeto
  pausado não some do ar: o endereço atende e devolve ERRO. Esse erro caía
  fora do `semRede` em dois lugares, e nos dois o app DESISTIA: `escoarFila`
  jogava fora o envio que esperava para subir, e `entrarNoModoServidor`
  deslogava e abria na chave comum, vazia — o mesmo susto de setembro. O
  dado ficava no aparelho, mas a primeira sincronização seguinte
  substituiria o aparelho pelo servidor. A regra virou uma função com nome
  e teste, `servidor.ehFalhaTemporaria`: sem rede, sem status e 5xx são
  passageiros e a gente insiste; 400, 401, 403 e 404 são recusa, e aí sim
  desiste. **Antes de desistir de um dado, perguntar se a falha é recusa
  ou soluço.**
- **Coisa nova não pode ter poder de veto sobre o que já funcionava.** Pus a
  busca dos recorrentes no mesmo `Promise.all` das contas, categorias e
  lançamentos; num banco sem aquela tabela, a promessa inteira falhava e o
  app ficava sem NADA. Tabela acessória agora é buscada à parte, com
  `.catch(() => [])`.
- **Deslogar é destrutivo, mesmo sem apagar nada.** Os dados de quem tem
  conta moram em `caderneta.v1.<usuarioId>`; sem sessão o app lê a chave
  comum, vazia, e convida a começar do zero ao lado de meses de lançamentos.
  Existe `dados.temDadosDeConta()` para a tela de entrada dizer a verdade, e
  `garantirTokenValido` só descarta a sessão numa recusa explícita do
  servidor — nunca num 500 nem numa falha sem status.
- **`el()` faz SVG agora**, com `createElementNS`, e `class` vai por
  `setAttribute`. Antes criava uma caixa vazia sem desenho, sem erro nenhum.
- **O botão `[data-fechar]` é ligado em `ligarDialogos()`, para todos os
  diálogos de uma vez.** Antes cada `ligarDialogoX()` ligava o seu, e em
  22/09/2026 criei dois diálogos novos e esqueci a linha nos dois: o botão
  ficou ali, bonito, sem fazer nada. Quem varre os diálogos já existe —
  ligar o botão lá tira o passo que dá para esquecer.
- **Ele perde o lugar na lista ao editar um lançamento — no celular dele, e
  só lá.** Em 23/09/2026 tentei reproduzir por todos os caminhos no
  navegador do computador (clique no item, Salvar de verdade, mudança de
  data, tela de 375px) e a rolagem SEMPRE voltou. Como não achei a causa,
  pus duas redes em vez de um conserto: `destravarFundo` devolve a rolagem
  outra vez dentro de um `requestAnimationFrame` (o suspeito é o teclado
  recolhendo depois do diálogo fechar e o navegador rolando por conta
  própria), e `pintar()` devolve a rolagem quando redesenha a MESMA tela e
  o redesenho a mexeu. Trocar de mês, de aba ou de filtro continua caindo
  no topo, que é outra leitura. **Falta ele confirmar se resolveu** — e, se
  não resolveu, a pergunta que separa as hipóteses é se acontece também
  quando ele só abre o lançamento e fecha sem salvar.
- **O evento `close` do `<dialog>` não dispara em todo navegador.** O
  atributo `open` vai e volta certinho, o evento nunca chega. Quem precisa
  saber que um diálogo fechou observa o atributo (`MutationObserver`), não o
  evento — é o que destrava a página em `ligarDialogos()`.
- **Categoria se ordena com `localeCompare(…, 'pt-BR')`, nunca com `<`.**
  Comparando string crua, "Água e luz" vai para o FIM da lista, depois de
  "Vale Transporte" — em português o acento não muda o lugar da letra no
  alfabeto. E ordenar é sempre em cópia: a cor de uma categoria sem cor
  escolhida vem da POSIÇÃO dela em `estado.categorias`, então mexer naquela
  ordem troca as cores de dono.
- **`<select>` guarda o último valor sozinho, e `undefined` não é `null`.**
  Em `preencherSeletorDeCategorias`, `selecionado || seletor.value` fazia
  um lançamento SEM categoria abrir mostrando a categoria do lançamento
  anterior — escolha que ninguém fez, e que bastava salvar para virar
  verdade. Os três casos são diferentes: `undefined` é "mantenha o
  escolhido" (trocar Gasto↔Entrada com o diálogo aberto), `null` é
  "nenhuma", e um id é aquele. O mesmo buraco já tinha sido tapado no
  lançamento novo em 21/09/2026, e ninguém olhou a edição.
- **Campo de formulário com `background` precisa de `color` junto.** Sem ela
  o navegador pinta o texto de preto por conta própria, e no modo escuro
  fica preto sobre fundo escuro. Aconteceu em `.linha-nova input`.
- **Atualizar o app é uma viagem de DUAS etapas, e tem de continuar sendo.**
  Enquanto o service worker comanda a página, todo `fetch` passa por ele —
  inclusive `cache: 'reload'`, que então nunca chega ao cache do navegador.
  Etapa 1 desliga o service worker e recarrega; etapa 2, já livre, renova os
  arquivos. Se falhar duas vezes, o app para e diz para fechar e voltar em
  dez minutos. Perdi meia hora "consertando" isso pela metade porque medi o
  cache errado — a versão chegou a ANDAR PARA TRÁS no teste.

E duas do pente-fino de design:

- A barra do mês tem **um botão de cada lado**. Um terceiro de um lado só
  empurra o nome do mês 24px para fora do centro, e não há folga para
  equilibrar: "Dezembro de 2026" mede 156px e sobrariam 112 num celular de
  320px. Por isso a busca mora na fila de pílulas do filtro.
- **O Extrato tem de mostrar extrato na primeira tela.** Já esteve com 716px
  de introdução antes do primeiro lançamento. Ao acrescentar qualquer coisa
  no topo, medir onde `.item` começa.
