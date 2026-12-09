# Ebrashot

FPS tático 3D low poly para navegador, com 6 mapas e 6 modos (do Competitivo com C4 e economia ao Mata-mata). Roda em PC e celular. Tem modo offline contra bots e multiplayer em squad com servidor autoritativo. Todos os modelos (mapa, armas, personagens) e todos os sons são gerados por código, sem nenhum asset externo.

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
- `npm run sim -- all` roda todos os modos em todos os mapas (partidas curtas) e aponta o que falhar.
- `npm run check:maps` verifica se cada mapa tem navegação ligando os dois spawns aos dois bombsites.
- `npm run test:mp` testa o multiplayer contra um servidor já rodando (`npm start`, ou outro endereço com `WS_URL=ws://host:porta/ws`): criação e entrada em squad por código, troca de time, chat, permissões do líder, entrada no meio da partida, ack de comandos, replicação de movimento, migração de líder, squad com modo e mapa escolhidos, bloqueio de speedhack, ping medido pelo servidor, compressão e reconexão na mesma vaga.
- `npm run typecheck` roda só a verificação de tipos.

O GitHub Actions (`.github/workflows/ci.yml`) roda typecheck, build, `check:maps`, `sim -- all` e `test:mp` a cada push e pull request.

## Colocar no ar

O jogo e o servidor multiplayer rodam num único serviço Node (WebSocket em `/ws`, verificação de saúde em `/health`).

**Render (grátis, mais fácil).** O `render.yaml` já está configurado. Crie uma conta em render.com, clique em **New → Blueprint**, escolha este repositório e clique em **Apply**. Cada push no `main` faz um novo deploy. Limitações do plano grátis:

- O serviço dorme após 15 minutos sem ninguém jogando, e o primeiro acesso depois disso leva cerca de 1 minuto.
- O Render pode reiniciar o serviço a qualquer hora, o que encerra as partidas em andamento.
- Não há região no Brasil. O serviço fica em Virginia (EUA), com ping estimado de 110–150 ms a partir do Nordeste.

**VPS (Oracle Cloud Always Free em São Paulo, ou qualquer servidor Linux).** Ping bem menor e sem hibernação. Com Docker instalado:

```bash
docker build -t ebrashot .
docker run -d --restart unless-stopped -p 80:3000 --name ebrashot ebrashot
```

Para HTTPS (necessário para o giroscópio no celular), coloque um proxy reverso como o Caddy na frente da porta 3000.

## Mapas e modos

Escolha na tela **Jogar**. Um squad novo começa com o modo e o mapa escolhidos ali, e o líder pode trocá-los no lobby antes de iniciar. Quem entra num squad existente herda o modo e o mapa dele. No Wingman e na Retomada o squad aceita no máximo 4 e 7 humanos, respectivamente.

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
| Casual | Colete, capacete e kit grátis, 45 s de compra, abates pagam metade, 15 rounds |
| Wingman | 2v2, só o bombsite A, vence quem fizer 9; em 8–8, prorrogação em blocos de 2 rounds |
| Mata-mata | Todos contra todos, 10 min. Você escolhe as armas na loja (B) e elas voltam a cada renascimento; a troca vale na hora até o 1º tiro (10 s). "Armas aleatórias" é opcional e vem desligada. Placar por pontos (armas mais fracas e headshot valem mais); a cada 90 s uma arma bônus vale +50% por 30 s |
| Corrida Armamentista | 2 abates por nível (16 níveis); facada rebaixa a vítima um nível; vence quem matar com a faca no último nível |
| Retomada | A C4 já começa plantada; 4 CT contra 3 TR. No congelamento cada jogador escolhe 1 de 3 cartas (B): pistolas no 1º round, armas leves no 2º e 3º, rifles a partir do 4º; no máximo uma AWP por time |

Cada mapa tem decoração própria ao redor (dunas e palmeiras, mar e guindastes, telhados de telha, torres de resfriamento, picos nevados, selva e pirâmide). Ela é só visual e não entra na colisão.

### Skins

Ao fim de cada partida você ganha pontos: 20 por jogar, +3 por abate, +1 por assistência, +50 na vitória (+20 no empate) e bônus de pódio no Mata-mata e na Corrida (exige pelo menos 1 abate). Contra bots rende 70%. Com os pontos, compre acabamentos na tela **Skins** e equipe por arma. Skins são só visuais e os outros jogadores veem a skin da arma que você está segurando.

A navegação dos bots é gerada automaticamente a partir da geometria de cada mapa (`src/shared/navgen.ts`), então um mapa novo precisa só da especificação em `src/shared/maps.ts`.

## Controles

**PC:** clique para travar o mouse. WASD move, Espaço pula, Ctrl ou C agacha, Shift anda em silêncio, 1 a 5 ou a roda do mouse trocam de arma (o 4 alterna entre as granadas), Q volta para a última arma, R recarrega, G dropa a arma, E planta, desarma ou pega arma, B abre a loja, F inspeciona, Tab mostra o placar e Esc abre o menu. Botão direito: luneta da AWP, ataque pesado da faca ou granada curta.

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
  world.ts      colisão AABB com broadphase, raycast e segmentos para penetração
src/client/   Three.js: render, viewmodel procedural, efeitos com pooling, HUD em DOM, entrada, áudio Web Audio
server/       WebSocket (ws): squads com código, salas públicas, loop de 64 ticks, snapshots a ~21 Hz, validação e limite de mensagens
```

- **Uma única fonte de verdade.** O modo offline roda a mesma classe `Match` do servidor dentro do navegador. Bots e humanos geram o mesmo `Cmd` (mover, olhar, atirar, recarregar, trocar de arma, usar).
- **Netcode.** O cliente faz predição local e, a cada snapshot, reconcilia com o estado do servidor e reaplica os comandos que ainda não foram confirmados. Os outros jogadores são interpolados com um atraso de cerca de 110 ms. O servidor compensa o lag do hitscan voltando as hitboxes até o tick que o atirador estava vendo, limitado ao ping que o próprio servidor mede (no máximo ~600 ms). O spread usa um RNG com seed, então cliente e servidor calculam o mesmo desvio.
- **Comandos por tick.** Cada jogador executa no máximo 1 comando por tick em média (com folga para rajadas de rede). Mandar comandos a mais não acelera movimento, tiro nem recarga.
- **Reconexão.** Se a conexão cair no meio da partida, um bot assume o personagem e a vaga fica reservada por 60 s, com dinheiro e placar guardados. O cliente tenta voltar sozinho, e recarregar a aba também devolve o jogador à mesma vaga.
- **Banda.** As mensagens do WebSocket são comprimidas (`permessage-deflate`). Numa partida de 10 jogadores, os snapshots caem de ~80 KB/s para ~4 KB/s por jogador (de 4,7 MB para 0,2 MB por minuto).
- **Performance.** Cada arma e cada parte de personagem é uma geometria mesclada com cores por vértice, e o mapa inteiro é um único draw call. Decals e partículas usam `InstancedMesh`, e traçantes, fumaça e fogo vêm de pools. O DPR se ajusta sozinho conforme o tempo de frame. Não há sombras em tempo real: a iluminação é hemisférica + direcional, com AO falso nos vértices. No build, o Three.js fica num arquivo separado (reaproveitado do cache entre versões) e o código da partida é baixado em segundo plano enquanto o menu está aberto.

## Limitações conhecidas

- O alvo de 60 FPS **não foi medido em celular real**. Os testes automatizados rodaram com renderização por software. O jogo baixa o DPR sozinho quando o frame passa de ~19 ms.
- O protocolo de rede usa JSON comprimido. A compressão custa cerca de 2% de um núcleo do servidor por sala cheia.
- O anti-cheat é básico: comandos sanitizados, limite de comandos por tick e de mensagens por segundo, e validação de compra e de dano no servidor. Não há detecção de aimbot ou wallhack. A lag compensation depende do ping medido, e um cliente modificado que atrase de propósito as respostas de ping ainda pode ganhar até ~600 ms de volta no tempo.
- Pontos e skins ficam no `localStorage` do navegador: não há conta, então trocar de navegador perde tudo e quem editar o armazenamento local consegue se dar pontos. O servidor só valida que a skin existe; ele não sabe se você a comprou.
- Fogo amigo continua desligado em todos os modos (os bots não checam se há aliado na linha de tiro).
- Enquanto o jogador está desconectado, o bot que assume o personagem também compra com o dinheiro dele.
