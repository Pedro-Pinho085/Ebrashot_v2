# Ebrashot

FPS tático 3D low poly para navegador, com 6 mapas e 21 modos em três grupos: principais (Competitivo, Premier com escolha e banimento de mapas, Mata-mata e mais), jogos de guerra (Corrida Armamentista, Demolição, Atiradores Voadores, Retomada, Cooperativo contra ondas, Último de Pé) e minimodos (incluindo o Curso de Armas). Roda em PC e celular. Tem modo offline contra bots, multiplayer em squad com servidor autoritativo, contas com ranking Elo, demos e modo espectador. Todos os modelos (mapa, armas, personagens) e todos os sons são gerados por código, sem nenhum asset externo.

## Como rodar

```bash
npm install
npm run dev
```

Abra `http://localhost:5173`, clique em **JOGAR**, escolha o modo e o mapa, deixe a aba **Offline · Bots** selecionada e clique em **JOGAR** de novo. O link `http://localhost:5173/?play=offline` pula o menu e começa direto com as últimas configurações usadas. O `npm run dev` também sobe o servidor multiplayer na mesma porta (WebSocket em `/ws`). Pelo celular na mesma rede Wi-Fi, use o endereço "Network" que o Vite mostra no terminal.

Produção (build estático + servidor de jogo numa porta só):

```bash
npm run build
npm start
```

O servidor sobe em `http://localhost:3000` (a porta muda com `PORT=8080 npm start`).

### Jogar em Squad (máquinas diferentes)

1. Abra o jogo, clique em **JOGAR → Multiplayer · Squad**.
2. Clique em **Criar Squad** para gerar um **código de 6 caracteres** (ex.: `K7M9P2`) e um **link de convite** (`?squad=K7M9P2`).
3. No lobby do squad, cada jogador escolhe **TR / CT / Auto**, o líder configura **modo**, **mapa**, **bots por time (0 a 5)**, dificuldade, rounds e se a sala é **Privada** ou **Pública**, e clica em **INICIAR PARTIDA**. Amigos também podem entrar no meio da partida com o mesmo código (também exibido no menu `Esc`).
4. **Entre máquinas na internet:**
   - **Rápido para testar entre amigos:** rode `npm run build && npm start` na sua máquina e exponha a porta 3000 com um túnel HTTPS (ex.: `cloudflared tunnel --url http://localhost:3000`), enviando o link gerado + código do squad.
   - **Produção:** veja [Colocar no ar](#colocar-no-ar). O jogo conecta automaticamente em `wss://<seu-dominio>/ws`.

Outros scripts:

- `npm run sim -- 8 2 wingman vila` simula sem render uma partida só com bots (rounds, dificuldade, modo, mapa) e imprime placar, plantios, desarmes e kills.
- `npm run sim -- all` roda todos os modos em todos os mapas (partidas curtas) e aponta o que falhar. A simulação é determinística (semente fixa por modo e mapa): o mesmo código dá sempre o mesmo resultado, local e no CI. `SIM_SEED=7 npm run sim -- all` testa outras partidas e `SIM_SEED=random` volta ao aleatório.
- `npm run check:maps` verifica se cada mapa tem navegação ligando os dois spawns aos dois bombsites.
- `npm run lookdev` gera `dist-lookdev/preview.html`, uma prévia 3D única (abre em qualquer navegador) que compara o visual antigo com o estilizado nos 6 mapas, nos personagens e nas armas.
- `npm run test:mp` testa o multiplayer contra um servidor já rodando (`npm start`, ou outro endereço com `WS_URL=ws://host:porta/ws`): criação e entrada em squad por código, troca de time, chat, permissões do líder, entrada no meio da partida, ack de comandos, replicação de movimento, migração de líder, squad com modo e mapa escolhidos, bloqueio de speedhack, ping medido pelo servidor, compressão e reconexão na mesma vaga.
- `npm run test:accounts` testa as contas sem precisar de servidor rodando: cadastro, login, tokens, API HTTP, inventário (compra, equipar, vender, adesivos, contrato de troca, migração de contas antigas, contadores), teto de pontos offline, Elo, abandono, armazenamento em JSON e em Postgres (com `pg-mem`) e uma partida ranqueada pelo WebSocket.
- `npm run typecheck` roda só a verificação de tipos.

O GitHub Actions (`.github/workflows/ci.yml`) roda typecheck, build, `check:maps`, `sim -- all`, `test:accounts` e `test:mp` a cada push e pull request.

## Colocar no ar

O jogo e o servidor multiplayer rodam num único serviço Node (WebSocket em `/ws`, verificação de saúde em `/health`).

**Render (grátis, mais fácil).** O `render.yaml` já está configurado. Crie uma conta em render.com, clique em **New → Blueprint**, escolha este repositório e clique em **Apply**. Cada push no `main` faz um novo deploy. Limitações do plano grátis:

- O serviço dorme após 15 minutos sem ninguém jogando, e o primeiro acesso depois disso leva cerca de 1 minuto.
- O Render pode reiniciar o serviço a qualquer hora, o que encerra as partidas em andamento.
- Não há região no Brasil. O serviço fica em Virginia (EUA), com ping estimado de 110–150 ms a partir do Nordeste.

**VPS (Oracle Cloud Always Free em São Paulo, ou qualquer servidor Linux).** Ping bem menor e sem hibernação. Com Docker instalado:

```bash
docker build -t ebrashot .
docker run -d --restart unless-stopped -p 80:3000 -v ebrashot-data:/app/data --name ebrashot ebrashot
```

Para HTTPS (necessário para o giroscópio no celular), coloque um proxy reverso como o Caddy na frente da porta 3000.

**Onde as contas ficam salvas.** Com a variável `DATABASE_URL` definida, o servidor usa Postgres (cria a tabela `ebrashot_accounts` sozinho). Sem ela, grava em `data/accounts.json` (ou na pasta de `DATA_DIR`). No Render grátis o disco é apagado a cada deploy e reinício, então **sem `DATABASE_URL` as contas somem**. Crie um Postgres grátis no Neon ou no Supabase e cole a connection string em `DATABASE_URL` no painel do Render (o `render.yaml` já declara a variável). O Postgres grátis do próprio Render expira depois de 30 dias. Para bancos sem SSL (ex.: Postgres local), use `PGSSL=off`.

## Mapas e modos

Escolha na tela **Jogar**. Um squad novo começa com o modo e o mapa escolhidos ali, e o líder pode trocá-los no lobby antes de iniciar. Quem entra num squad existente herda o modo e o mapa dele. No Wingman e na Retomada o squad aceita no máximo 4 e 7 humanos, respectivamente.

Sahel, Porto e Vila têm **portas** que abrem e fecham com E (os bots também abrem), **vidro** que quebra com tiro e deixa ver através, e **escadas** (olhe para cima ou para baixo e ande para subir ou descer).

**Mapas** (todos originais e gerados por código):

| Mapa | Tema | Destaques |
|---|---|---|
| Sahel | Deserto | Meio com portas, túnel coberto e passarela |
| Porto | Docas | Contêineres, corredores longos, meio aberto |
| Vila | Vilarejo | Compacto, vielas e praça com fonte (bom para Wingman) |
| Usina | Industrial | Corredores cobertos e salão central com máquinas |
| Gelo | Neve | Campo aberto com cabanas, spawns em cantos opostos |
| Templo | Selva | Bombsite A elevado com escadaria, B entre colunas |

**Modos:**

| Modo | Regras |
|---|---|
| Competitivo | 5v5, economia, MR12 (vence quem fizer 13), C4. Em 12–12, prorrogação MR3 com $12.500 até alguém vencer |
| Premier | Competitivo com escolha e banimento de mapas antes da partida: um time bane 2, o outro bane 2, o primeiro bane o último dos 6 e o mapa que sobra é jogado; o time que não baniu por último escolhe o lado. 20 s por passo (estourou, sai aleatório). No squad decide o primeiro humano de cada time; time só de bots bane sozinho |
| Competitivo Curto | Igual ao Competitivo, 16 rounds (vence quem fizer 9) |
| Casual | Colete, capacete e kit grátis, 45 s de compra, abates pagam metade, 15 rounds. Libera o equipamento extra (veja abaixo) |
| Wingman | 2v2, só o bombsite A, vence quem fizer 9; em 8–8, prorrogação em blocos de 2 rounds |
| Mata-mata | Todos contra todos, 10 min. Você escolhe as armas na loja (B) e elas voltam a cada renascimento; a troca vale na hora até o 1º tiro (10 s). "Armas aleatórias" é opcional e vem desligada. Placar por pontos (armas mais fracas e headshot valem mais); a cada 90 s uma arma bônus vale +50% por 30 s |
| Corrida Armamentista | 2 abates por nível (16 níveis); facada rebaixa a vítima um nível; vence quem matar com a faca no último nível |
| Mata-mata: Time x Time | Mata-mata com renascimento, TR contra CT; cada abate soma 1 ponto para o time |
| Mata-mata Clássico em Equipe | Igual, mas o time soma os pontos do Mata-mata (armas fracas e headshot valem mais) |
| Demolição | Bomba só no bombsite A, sem loja. Todos começam de rifle e quem mata no round desce para uma arma mais difícil (10 degraus, do rifle à Five-SeveN). 20 rounds |
| Atiradores Voadores | Gravidade a 40%, só SSG 08 e faca, e a SSG 08 é precisa no ar. 16 rounds |
| Retomada | A C4 já começa plantada; 4 CT contra 3 TR. No congelamento cada jogador escolhe 1 de 3 cartas (B): pistolas no 1º round, armas leves no 2º e 3º, rifles a partir do 4º; no máximo uma AWP por time |
| Resgate | 5v5 sem C4. Os reféns ficam do lado TR; o CT segura E por 2,5 s (1 s com kit) para pegar um e anda 20% mais devagar carregando. Levar até a base CT vence o round e paga $1000; se o tempo acabar, vence o TR. MR8 (vence quem fizer 9) |
| Especialista em Armas | Competitivo em que cada arma só pode ser comprada uma vez por partida por jogador. 16 rounds |
| Só Headshot | Mata-mata todos contra todos em que bala só causa dano na cabeça (faca, granadas e Zeus valem). 8 min |
| Faca e Choque | Só faca, Zeus e uma HE por round, sem bomba; round que acaba no tempo vai para quem tem mais vivos (empate: CT). 16 rounds |
| Disciplina de Gatilho | Competitivo em que cada disparo que não acerta ninguém tira 5 de vida do atirador (na escopeta conta o disparo inteiro). 16 rounds |
| Cooperativo | Até 2 jogadores no CT (sozinho, um bot aliado entra) contra 8 ondas de bots TR que caçam o time: pistolas, pistolas pesadas, SMGs, escopetas, fuzis, fuzis com HE, atiradores e a onda final com armadura pesada. A onda cresce com o número de jogadores e a dificuldade sobe a cada uma. Compra entre ondas; quem morreu volta na próxima. Se o time inteiro cair, acabou; resistir até o fim do tempo também conta como onda contida. Não vale rating |
| Último de Pé | Battle royale reduzido: 18 jogadores (completa com bots), todos contra todos, sem loja e sem renascer. Todos nascem espalhados só com faca e colete; armas, granadas e injeções de cura ficam no chão com um feixe de luz (azul: SMG/escopeta, laranja: fuzil/sniper, cinza: pistola, verde: granada). Passa por cima para pegar; E troca a arma que você já tem. Os primeiros 25 s são de trégua (ninguém fere ninguém). A zona fecha em 5 estágios (radar: círculo azul atual, tracejado branco o próximo) e fora dela você perde de 1 a 12 de vida por segundo. Vence o último vivo; a colocação conta como pódio para pontos e XP |
| Curso de Armas | Tutorial cronometrado em 6 etapas (USP-S, Desert Eagle, MP9, M4A1-S, AWP, faca), cada uma com uma dica e alvos parados a uma distância própria da arma, sempre visíveis no radar. Estourar o tempo de uma etapa encerra o curso. O melhor tempo fica salvo e aparece na tela Carreira. Não dá pontos nem XP |
| Treino | Sem limite de tempo, $16.000 e compra liberada em qualquer lugar, munição e granadas infinitas, bots parados como alvos. V liga o voo livre (noclip) e, com granada na mão, aparece a trajetória prevista |

**Decoração de fim de ano** (Configurações → Vídeo avançado: automática de 1º de dezembro ao Dia de Reis, sempre ligada ou desligada; muda na hora): fios de luzes piscando no topo das paredes e cruzando as ruas a 4 m de altura, guirlandas nas paredes, uma árvore de Natal enfeitada (bolas, luzes em espiral, estrela e presentes) do lado de fora perto de cada base, árvores menores ao redor, faixas de "Boas Festas · Feliz <ano>" e fogos de artifício no céu, sem som para não confundir com tiro. Também aparece no fundo do menu. É só visual: nada fica no meio da área jogável e nada entra na colisão. Na qualidade de efeitos baixa usa menos lâmpadas e faíscas.

Cada mapa tem decoração própria ao redor (dunas e palmeiras, mar e guindastes, telhados de telha, torres de resfriamento, picos nevados, selva e pirâmide). Ela é só visual e não entra na colisão.

### Inventário (pinturas, facas, luvas, adesivos, grafites, música)

Ao fim de cada partida você ganha pontos: 20 por jogar, +3 por abate, +1 por assistência, +50 na vitória (+20 no empate) e bônus de pódio no Mata-mata e na Corrida (exige pelo menos 1 abate). Contra bots rende 70%. Os pontos compram itens na tela **Inventário** (abas Loja, Meus itens e Contrato de troca). Tudo é só visual; os outros jogadores online veem a pintura/faca da arma na sua mão, suas luvas e ouvem seu kit de música quando você é MVP.

- **Pinturas** (36, raridades Comum → Oculta): cada compra sorteia **desgaste** (0 a 1: Impecável, Pouco usada, Usada, Desgastada, Castigada) e uma **semente** (0–999) que muda o padrão. O desgaste descasca primeiro as quinas. Cada item vai em uma arma de fogo por vez.
- **Contador** (×1,6 no preço): conta os abates feitos com aquela arma/faca e aparece num visor na arma. Online o servidor conta; contra bots entra junto com os pontos do dia (até 60 por arma).
- **Facas** (19 formatos: baioneta, karambit, borboleta, bowie, tanto, etc.): o acabamento é sorteado (ou lisa).
- **Luvas** (8 modelos): aparecem nas mãos em primeira pessoa, com acabamento e desgaste sorteados.
- **Adesivos** (24, normais/holo/brilhantes/dourados): até 4 por pintura; raspar destrói.
- **Grafites** (12): equipe e aperte **T** para pichar a parede ou o chão à sua frente (até 3 m, um a cada 20 s).
- **Kits de música** (8): trocam a vinheta de início de round e tocam no MVP.
- **Contrato de troca**: 10 pinturas da mesma raridade (até Secreta) viram 1 da raridade seguinte; desgaste = média das 10; com Contador em todas, o resultado também tem.
- Vender devolve 40% do preço (desgaste baixo e acabamento valem mais).

Sem conta, pontos e itens ficam no navegador (a carteira antiga é convertida automaticamente). Com conta, ficam no servidor, que sorteia os itens, valida o que você equipa e conta os abates. Pontos de partidas contra bots (que rodam no navegador e o servidor não tem como conferir) entram na conta com teto de 300 por dia.

### Carreira: nível, medalhas e evento

Vale para convidado (salvo no navegador) e para conta (salvo no servidor). Tela **Carreira**.

- **Nível 1 a 40**: cada partida dá XP (participação, abates, assistências, MVPs, vitória e dano de granada; contra bots rende 70%, com teto de 3000 XP por dia). Cada nível custa 1000 XP e paga 100 pontos de inventário.
- **Bônus semanal**: os primeiros 2500 XP de cada semana valem em dobro (zera na segunda, 00:00 UTC).
- **Medalha do ano**: passando do 40 você volta ao nível 1 e ganha a medalha do ano (Bronze); outra no mesmo ano melhora a cor (Prata, Ouro, Esmeralda, Rubi, Diamante). Aparece no perfil.
- **Evento da temporada** (um por trimestre): 3 missões por semana, as mesmas para todos (abates com uma classe de arma, headshots, vitórias, MVPs, dano, flashes...). Cada missão dá XP, 1 estrela e fichas. As estrelas sobem a moeda do evento (Bronze → Prata 6 → Ouro 12 → Diamante 21) e as fichas trocam por itens que só saem no evento (adesivos, grafite, kit de música e a pintura Ipê Amarelo).

### Contas e ranking

Na tela **Conta** dá para criar conta (nome e senha) e ver rating, faixa, estatísticas (K/D, headshot, ADR, MVPs, vitórias), as últimas 10 partidas e o ranking dos 50 melhores. Clique num nome do ranking para ver o perfil.

- **Rating Elo**, começando em 1000. Valem rating Competitivo, Wingman e Resgate online, e só quando há jogadores com conta nos dois times: contra bots ou convidados a partida soma estatísticas e pontos, mas não mexe no rating. As 10 primeiras partidas mexem mais (calibração).
- **18 patentes** (fauna brasileira), pelo rating: Tatu I–III, Quati I–III, Tamanduá I–III (a conta nova começa aqui), Lobo-guará I–II, Jaguatirica I–II, Sucuri, Gavião-real, Harpia, Onça-pintada e Onça Lendária (1680+). A patente só aparece depois de **5 partidas ranqueadas** (colocação).
- **Abandono:** sair de uma ranqueada em andamento (sem voltar dentro dos 60 s de reconexão) custa 25 de rating, conta como derrota e bloqueia ranqueadas por 5 min. O bloqueio dobra a cada abandono em 24 h, até 2 h. Expulsão por votação não conta como abandono; expulsão por inatividade conta.
- Convidados continuam podendo jogar tudo. Um convidado não pode usar o nome de uma conta (ganha um `~` no fim).
- As senhas são guardadas com scrypt e os tokens de sessão só como hash. Login e cadastro têm limite de tentativas por IP.

### Recursos de partida

- **Comunicação:** chat geral (Y) e de time (U), rádio com comandos prontos (Z), marcação no mapa (botão do meio do mouse) com o nome do local, e o nome da região onde você está embaixo do radar (também aparece no rádio e nas marcações).
- **Votações do time** pelo menu Esc: pausa tática, rendição (a partir do 5º round, perdendo por 3 ou mais, todos precisam aceitar) e expulsão (exige 3 humanos no time). F1 vota sim e F2 vota não. Quem fica parado por 100 s numa partida online é removido sozinho.
- **Economia:** compra automática (F3) e recompra do último round (F4).
- **Fim de round e de partida:** relatório de dano dado e recebido, MVP do round, histórico dos rounds e tabela final com K/D/A, ADR, % de headshot, MVPs, dano de utilitários, inimigos cegados e primeiros abates.
- **Armas:** silenciador na M4A1-S e na USP-S e rajada na Glock e na FAMAS (botão direito), dano de queda, a granada HE dissipa a fumaça e a fumaça apaga o molotov.
- **Equipamento extra (Casual, Reféns e Treino):** categoria **Extras** no menu de compra. Nos modos competitivos esses itens não aparecem e o servidor recusa a compra.
  - **Armas brancas:** machado ($300), martelo ($300), chave inglesa ($200) e punhos ($0) substituem a faca no slot 3. Batem mais forte e são mais lentas que a faca, e pelas costas o golpe pesado mata (menos com os punhos).
  - **Escudo balístico** (CT, $1100): ocupa a arma principal. Na mão, bloqueia tiros e golpes de frente (as pernas ficam expostas) e o clique dá um golpe que empurra. Nas costas, protege tronco e barriga de quem atira por trás. Com ele na mão, a pistola fica no slot 2.
  - **Injeção de cura** ($400, até 2): +50 de vida ao longo de 2 s.
  - **Armadura pesada** ($6000): 200 de colete com capacete, 30% menos dano enquanto durar e 20% mais lenta. Some quando o colete chega a zero.
  - **Botas de salto** ($500): pulo mais alto e metade do dano de queda.
  - **Carga de demolição** ($500, 3 por compra): gruda onde cair e o botão direito detona todas de uma vez. Abre portas e quebra vidros por perto, e machuca você também.
  - **Mina de impulso** ($400, 3 por compra): gruda na superfície e lança quem encostar, inclusive você.
  - **Granada de rastreio** ($300): gruda e, depois de 1 s, revela inimigos num raio de 16 m através das paredes para o seu time (losango vermelho), por 6 s.
  - **Bola de neve** ($10, 3 por compra): empurra e não causa dano.
  - No modo Reféns o kit do CT aparece como **Kit de Resgate**.
- **Personalização:** todas as teclas são remapeáveis em Configurações. A mira tem editor próprio e pode ser exportada e importada por código (`EBX-...`).
- **Demos:** toda partida é gravada no navegador. No menu Esc, **Baixar demo** salva um arquivo `.ebdemo`. Em **Jogar → Assistir uma demo** você abre o arquivo e assiste com câmera livre ou seguindo um jogador, com P (pausar), [ e ] (velocidade) e R (recomeçar).
- **Espectador:** **ASSISTIR**, ao lado de ENTRAR, ou o botão na lista de salas acompanha uma partida online pelo código. A transmissão tem 10 s de atraso para não passar informação a quem está jogando. Cabem até 8 espectadores por sala.

A navegação dos bots é gerada automaticamente a partir da geometria de cada mapa (`src/shared/navgen.ts`), então um mapa novo precisa só da especificação em `src/shared/maps.ts`.

## Controles

**PC:** clique para travar o mouse. WASD move, Espaço pula, Ctrl ou C agacha, Shift anda em silêncio, 1 a 5 ou a roda do mouse trocam de arma (o 4 alterna entre as granadas), Q volta para a última arma, R recarrega, G dropa a arma, E planta, desarma, pega arma, abre porta ou pega refém, B abre a loja, F inspeciona, T picha o grafite equipado, Tab mostra o placar e Esc abre o menu. Botão direito: luneta da AWP, silenciador, rajada, ataque pesado da faca ou granada curta. Chat, rádio, votos, compra rápida e voo livre estão em [Recursos de partida](#recursos-de-partida). Todas as teclas podem ser trocadas em Configurações → Teclas.

No PC a partida abre em tela cheia (dá para desligar em Configurações → Jogo). No Chrome, Edge e Opera a tela cheia trava os atalhos do navegador, então Ctrl+W, Ctrl+R e Ctrl+número não fecham, recarregam nem trocam a aba quando você agacha andando. Segure Esc para sair da tela cheia. Em qualquer navegador, fechar ou recarregar a aba no meio da partida pede confirmação.

**Mobile (estilo Standoff 2):**

- O joystick esquerdo é dinâmico. A zona interna anda em silêncio e a borda corre.
- O botão de tiro também mira: segure e arraste o mesmo dedo. Segurando o botão, as pistolas disparam em sequência.
- Há botões para pular, agachar, luneta, recarregar, usar, granada, loja, placar, dropar, inspecionar e menu, além de uma barra de armas.
- O giroscópio (opcional) fica nas Configurações.
- O **Editor de HUD** permite arrastar, redimensionar e mudar a opacidade de cada botão. O layout fica salvo no `localStorage`.
- Em Configurações, a opção **"Simular Controles Mobile no PC"** testa o HUD touch usando o mouse.

## Arquitetura

```
src/shared/   simulação determinística compartilhada por cliente, servidor e bots
  player.ts     movimento estilo Source (aceleração, atrito, air-strafe, step-up, agachar), armas, spray, hitboxes
  match.ts      partida autoritativa: rounds, economia, C4, granadas, dano, wallbang, lag compensation, snapshots
  bot.ts        IA: compra por saldo, navegação A* em waypoints, plant/defuse, mira com reação/erro, controle de spray
  map.ts        tipos dos mapas (caixas, materiais, bombsites, spawns, tema) e resistência dos materiais a wallbang
  maps.ts       os 6 mapas descritos como dados
  navgen.ts     gera a malha de navegação dos bots a partir da geometria do mapa
  modes.ts      regras de cada modo (tamanho dos times, economia, rounds, renascimento, bombsites)
  world.ts      colisão AABB com broadphase, raycast e segmentos para penetração; portas abertas e vidro quebrado ficam num conjunto por partida
  ranks.ts      faixas de rating e modos ranqueados
src/client/   Three.js: render, viewmodel procedural, efeitos com pooling, HUD em DOM, entrada, áudio Web Audio
  demo.ts       gravação e reprodução de demos (snapshots comprimidos com gzip)
  account.ts    login, perfil, ranking e inventário pela API
server/       WebSocket (ws): squads com código, salas públicas, espectadores, loop de 64 ticks, snapshots a ~21 Hz, validação e limite de mensagens
  accounts.ts   contas, Elo, estatísticas e punição por abandono; API HTTP em /api; Postgres ou arquivo JSON
```

- **Uma única fonte de verdade.** O modo offline roda a mesma classe `Match` do servidor dentro do navegador. Bots e humanos geram o mesmo `Cmd` (mover, olhar, atirar, recarregar, trocar de arma, usar).
- **Netcode.** O cliente faz predição local e, a cada snapshot, reconcilia com o estado do servidor e reaplica os comandos que ainda não foram confirmados. Os outros jogadores são interpolados com um atraso de cerca de 110 ms. O servidor compensa o lag do hitscan voltando as hitboxes até o tick que o atirador estava vendo, limitado ao ping que o próprio servidor mede (no máximo ~600 ms). O spread usa um RNG com seed, então cliente e servidor calculam o mesmo desvio.
- **Comandos por tick.** Cada jogador executa no máximo 1 comando por tick em média (com folga para rajadas de rede). Mandar comandos a mais não acelera movimento, tiro nem recarga.
- **Reconexão.** Se a conexão cair no meio da partida, um bot assume o personagem e a vaga fica reservada por 60 s, com dinheiro e placar guardados. O cliente tenta voltar sozinho, e recarregar a aba também devolve o jogador à mesma vaga.
- **Banda.** As mensagens do WebSocket são comprimidas (`permessage-deflate`). Numa partida de 10 jogadores, os snapshots caem de ~80 KB/s para ~4 KB/s por jogador (de 4,7 MB para 0,2 MB por minuto).
- **Render.** WebGLRenderer (three 0.170), tone mapping ACES, preenchimento hemisférico e reflexo do céu gerado por PMREM a partir do próprio céu. O mapa é mesclado num balde por acabamento (fosco, acetinado, metal, emissivo, folhagem): 8 a 12 draw calls, de 70 mil a 140 mil triângulos.
- **Céu e névoa.** Dispersão atmosférica aproximada (fase de Rayleigh, lobo de Mie, massa de ar no horizonte) sobre a paleta de cada mapa, e névoa com a cor do horizonte na direção do olhar (`render/atmosphere.ts`). A névoa aérea extra é limitada a ~9% a 60 m, para não mudar quem enxerga quem.
- **Sombras.** Em dois níveis (`render/shadows.ts`): perto, a sombra dinâmica numa caixa que acompanha a câmera (com encaixe no texel, sem tremer); longe, a sombra do mapa estático desenhada uma vez por mapa. Na predefinição baixa, sem sombra em tempo real, a sombra estática cobre tudo. O mapa tem ~100 × 120 m: cascatas dinâmicas (CSM) custariam 3 passes de sombra por quadro sem ganho visível.
- **Fumaça.** Volumétrica por ray marching (`render/volSmoke.ts`) com exatamente a forma que o servidor usa para bloquear a visão (`shared/smokeShape.ts`): o núcleo é sempre denso, o ruído 3D só mexe na borda de fora, e o raio é cortado nas caixas do mapa (não vaza por paredes). Na predefinição baixa, sprites.
- **Partículas.** Calculadas na GPU (`render/gpuParticles.ts`): a CPU só escreve as novas num buffer circular, e a trajetória (gravidade e arrasto) sai de uma fórmula fechada no shader. Lascas, faíscas, sangue e poeira translúcida de impacto e explosão.
- **Reflexo.** Planar em uma superfície só, o mar do Porto (`render/water.ts`), em meia resolução e só quando o mar está à vista. Predefinições "Alta" e "Muito alta".
- **Cor.** ACES com gradação por mapa dentro do próprio tone mapping (`render/grade.ts`): saturação, contraste em curva S, tons divididos e lift. Funciona como uma LUT analítica, sem passe extra, e vale com e sem pós.
- **Pós-processamento.** Só existe quando algum efeito pede (`render/postfx.ts`): GTAO em meia resolução (predefinição "Muito alta") ou antialiasing em tela, FXAA ou SMAA (FXAA na "Média", que não tem MSAA). A arma em primeira pessoa entra na cadeia depois do GTAO e antes do antialiasing.
- **Download.** O build sai pré-comprimido em brotli e gzip (`scripts/compress-dist.mjs`) e o servidor entrega a versão que o navegador aceita: 1,1 MB viram 310 KB. Não há KTX2, Draco nem Meshopt porque o jogo não carrega nenhuma textura ou malha de arquivo: tudo é gerado por código no carregamento.
- **Superfícies.** Detalhe procedural triplanar (cor, rugosidade e relevo) a partir de uma textura de ruído 256² gerada uma vez (`render/noise.ts`), e oclusão ambiente por vértice calculada num Web Worker (`render/aoWorker.ts`, 0,2 a 0,4 s por mapa, fora da thread principal). Os dois ligam e desligam na hora (uniforms, sem recompilar shader).
- **Desempenho.** Painel opcional (Configurações → Vídeo) com FPS, tempo de quadro (média, p95, pior), CPU, GPU (`EXT_disjoint_timer_query_webgl2`, quando o navegador expõe), draw calls, triângulos, programas, texturas e memória. Teste de desempenho em Configurações → Vídeo avançado: percurso fixo de câmera com 10 personagens, nas 4 predefinições, antes/depois dos efeitos novos, exportado em JSON e CSV. A predefinição inicial sai da GPU (`gpuTier.ts`) e é recalibrada uma vez depois da 1ª partida. A qualidade dinâmica mira 60 FPS no PC e 30 no celular: quando o quadro passa do alvo, desliga primeiro os efeitos caros (oclusão em tela, reflexo, sombra em tempo real, céu atmosférico, detalhe das superfícies, antialiasing em tela e fumaça volumétrica, distância de visão) e só depois reduz a resolução, no mínimo 70% no PC e 60% no celular. Sem medição de GPU (Brave, Firefox, Safari), cada descida de resolução é conferida e desfeita se o quadro não melhorar pelo menos 6%. Com a detecção automática ligada, os cortes ficam salvos para a próxima partida. A malha do mapa é dividida em blocos de 20 m, para a câmera e a sombra de perto descartarem o que está fora de vista. Perda de contexto da GPU é tratada (o jogo pausa o desenho e reconstrói o reflexo do céu ao voltar), e sair da partida libera a GPU na hora.
- **Build.** Decals e partículas usam `InstancedMesh`; traçantes, fumaça e fogo vêm de pools. O Three.js fica num arquivo separado (reaproveitado do cache entre versões) e o código da partida é baixado em segundo plano enquanto o menu está aberto.

## Limitações conhecidas

- O alvo de 60 FPS **não foi medido em GPU real** (nem notebook com vídeo integrado, nem celular). Os testes automatizados rodaram com renderização por software. Use o teste de desempenho do menu para medir na sua máquina.
- O protocolo de rede usa JSON comprimido. A compressão custa cerca de 2% de um núcleo do servidor por sala cheia.
- O anti-cheat é básico: comandos sanitizados, limite de comandos por tick e de mensagens por segundo, e validação de compra e de dano no servidor. Não há detecção de aimbot ou wallhack. A lag compensation depende do ping medido, e um cliente modificado que atrase de propósito as respostas de ping ainda pode ganhar até ~600 ms de volta no tempo.
- Sem conta, pontos e itens ficam no `localStorage`: quem editar o armazenamento local consegue se dar itens, e o servidor não sabe se um convidado comprou o que está usando.
- O padrão das pinturas (camuflagem, mármore, pixel) é calculado por vértice; como os modelos são low-poly, padrões finos aparecem borrados. Cor sólida, degradê e metal ficam fiéis. Com conta isso é validado, mas os pontos de partidas contra bots são declarados pelo próprio navegador (por isso o teto diário).
- A punição por abandono só vale para quem está logado: dá para sair da conta e jogar ranqueada como convidado, só que aí a partida não vale rating.
- Não há recuperação de senha (não há e-mail na conta) nem troca de nome.
- Os reféns não levam dano, e com os bots atuais o Resgate favorece o lado TR.
- Portas, vidro e escadas só existem em Sahel, Porto e Vila. Granadas não quebram vidro.
- Firefox e Safari não deixam a página travar Ctrl+W, nem em tela cheia: lá a única proteção é o aviso antes de fechar a aba. Agachar com C em vez de Ctrl evita o problema.
- A demo grava o que o seu cliente recebeu: online, é o seu ponto de vista (o servidor só manda o que cada jogador pode saber), não a partida inteira.
- Fogo amigo continua desligado em todos os modos (os bots não checam se há aliado na linha de tiro).
- Enquanto o jogador está desconectado, o bot que assume o personagem também compra com o dinheiro dele.
