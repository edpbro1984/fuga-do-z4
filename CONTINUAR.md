# CONTINUAR — Fuga do Z-4 (jogo de LIVE do TikTok)

Cole na nova conversa: **"Leia o CONTINUAR.md do Fuga do Z-4 e continue o projeto de onde parou."**

## 1. Onde está tudo
- Pasta de trabalho (Hark): `/workspace/work/fugaz4`. **Ainda NÃO publicado**: nada foi enviado ao GitHub.
- HTML original do Edson (referência, não é carregado pelo jogo): `original.html`.
- Quando o Edson pedir para publicar: repositório sugerido `edpbro1984/fuga-do-z4` (GitHub Pages pela raiz do `main`), endereço `https://edpbro1984.github.io/fuga-do-z4/`. O app Hark GitHub faz push, mas **não cria repositório novo** (criar pelo navegador, como nos outros jogos). Não suba `original.html`, `shots/` nem `tools/`, a menos que ele peça.

## 2. Arquivos (sem build: é só editar e subir)
| Arquivo | O que tem |
|---|---|
| `index.html` | CSS + HTML do Edson **sem mudar o visual** (cabeçalho AO VIVO, HUD curtidas/apito/MVP, legenda, arena, Z-4, pódio, Simulador de Live). Mais, no fim do `<style>`: ajustes de celular (tela cheia 9:16, sem moldura de 450px; no PC a moldura continua) e o CSS **copiado do Luna vs Bolt** (tela de entrada, painel ⚙ Ajustes, bolinha de conexão, 🤖, toast). Depois do jogo: botão ⚙ `#gear`, bolinha `#connDot`, 🤖 `#simBtn`, painel `#panel`, entrada `#entry` |
| `js/game.js` | o script do Edson (CLUBS_DATA, física, `handleComment/handleLike/handleGift`) + v2: campo (canvas `#pitch`), cartões de presente, faixa dos presentes, combos, tela de campeão, títulos, sons de estádio com as correções da seção 4. Expõe `window.onTikTokComment(user, texto)`, `window.onTikTokLike(user, qtd)`, `window.onTikTokGift(user, nomeDoPresente, moedas)` e a ponte `window.FZ4` (`onChat/onLike/onGift/onViewers/onLiveChange/start/syncPanel/state`) |
| `js/live.js` | **copiado de `/workspace/work/ddm/js/live.js`** (que é o live.js do Luna vs Bolt lvb-v31 adaptado): Euler Stream (texto + binário pelo SDK `esm.sh/@eulerstream/euler-websocket-sdk`), TikFinity, tela de entrada, painel, histórico de presentes, log, tela cheia, tela sempre acesa, **Sair do jogo**. Só mudou: chama `FZ4.*`, chaves `fz4-`, contagem de espectadores (`roomUser`), botão 🤖 liga/desliga o Chat Bot, sem "demo" |
| `escudos/*.png` | **v2**: os 12 escudos reais (128x128, fundo transparente), baixados da Wikipédia/Commons; fontes em `escudos/FONTES.txt` |
| `sw.js` | cache offline, prefixo **`fz4-`**, versão `fz4-v2` (pré-carrega também os escudos); só apaga caches `fz4-` antigos (todos os jogos dividem edpbro1984.github.io). **Suba a versão e o `?v=N` a cada publicação** |
| `manifest.json`, `icon-192.png`, `icon-512.png` | app instalável (ícone gerado: bola verde "Z-4" sobre a faixa vermelha) |
| `tools/teste.py` | teste automático no Chromium headless (v2: escudos, Z-4, queda, cartões/combo, rebaixamento, campeão pelo último/pelo tempo, títulos, live simulada, PC). Usa `FZ4.setSpeed(x)` (só teste) para acelerar o tempo do jogo |
| `shots/` | prints do último teste |

localStorage: `fz4-set` (som, Chat Bot, faixas de moedas), `fz4-titles` (títulos por clube; "Zerar títulos" nos Ajustes), `fz4-eu` (@ e chave; se vazio, lê `ddm-eu` ou `mvmEU` dos outros jogos, mesmo endereço), `fz4-gifts` (histórico de presentes reais).

## 3. Regras do jogo (as do Edson, mantidas; v2 mudou o que está marcado)
- 12 clubes (com o **escudo real** e o nome embaixo) caem para o Z-4; posições iniciais sorteadas a cada rodada.
- **v2 — zona Z-4**: 9,5% da altura da arena (era 19%), sem a faixa listrada. Rebaixado quando a base do escudo encosta na linha vermelha (`LINE` = 100 − 9,5 − 15 px). Zona de perigo (escudo piscando vermelho) = 12% acima da linha.
- **v2 — queda**: gravidade 0,0125–0,019 por quadro de 60 Hz (~0,75–1,15 %/s; v1 era 0,036–0,048 ≈ 2,2–2,9 %/s), com pressão que cresce até +60% em 75 s, x1,35 nos últimos 15 s e x1,2 quando sobram 3. Rodada de **90 s**. Sem ninguém interagir, sobra 1 clube por volta de 55–65 s.
- **v2 — fim da rodada**: acaba quando sobra **UM** clube = **campeão da rodada**. Se o tempo acabar com vários vivos, **vence o mais alto da tabela** (escolha feita; aparece "Apito final: o mais alto da tabela fica com a taça"). Avisos "SÓ 3 NA DISPUTA" e "MANO A MANO".
- **v2 — tela do campeão**: escudo grande, confete (36 peças), "CAMPEÃO DA RODADA", nº de títulos, vice e 3º, top 3 torcedores que mais ajudaram aquele clube na rodada (foto da live quando houver), mini ranking de títulos (top 5). Próxima rodada sozinha em 8 s.
- Comentário com a sigla (FLA, COR, PAL, SAO, VAS, GRE, INT, CRU, CAM, SAN, BOT, FLU) **ou o nome do time** = sobe 4,5.
- Curtidas: vão para o time do torcedor (último que ele comentou/presenteou; se não tiver, um aleatório). A cada 10 = sobe 3; ao passar de 50 no time = "Febre de curtidas" (queda 35% por 4 s). Na live, o número real do lote do TikTok é passado (`likeCount`).
- **v2 — cartões de presente** (copiados do Guerra de Cores/ddm): foto + @ de quem mandou, nome e ícone **reais** do presente (`giftPictureUrl`, do TikFinity ou do Euler), xN do combo e o escudo do time ajudado; atravessam o alto da arena da esquerda p/ direita em 10 s, até 3 faixas, uma fila só (máx. 8, maiores primeiro), mesmo @ + mesmo presente só atualiza o xN. Presente no intervalo: cartão "⏭ próxima rodada". **Faixa dos presentes** acima do Z-4 (🌹 Rosa · Impulso / 🛡️ N+ moedas · Escudo / 🦁 N+ moedas · Empurra rivais): passa a cada 40 s e acende quando um presente daquela faixa está na tela (só informa, não pede presente).
- **v2 — combos x5/x10/x15/x20** (e de 10 em 10 depois), como no Luna vs Bolt: só visual — cartão brilha na cor do combo (x20 com arco-íris), anel + faíscas + "COMBO xN!" no escudo, torcida. No chat: 1 linha no início do combo e nos marcos, não uma por rosa.
- **v2 — estádio**: torcida (ruído filtrado no Web Audio), apito inicial e triplo apito final (tudo só com SOM ligado); "SALVOU!" + brilho verde quando o clube sai da zona de perigo; tremida da arena e lamento da torcida ao rebaixar; "Rodada N" no HUD; fundo de campo de futebol (canvas desenhado só quando muda o tamanho). Efeitos soltos limitados a 40.
- Presentes por moedas (faixas nos Ajustes, padrão do Edson): **< 10** impulso (+11, nível Rosa) · **10–49** impulso +18 e escudo 6 s · **50+** impulso +26, escudo e empurra os 4 rivais mais baixos (sem escudo) +8,5 pro Z-4. O nome real do presente do TikTok aparece no chat, no texto flutuante e nas faixas de escudo/Leão. Combo do TikTok (giftType 1): aplica pela diferença do `repeatCount` (máx. 10 por evento, 160 ms entre eles), final repetido ignorado.
- O Simulador de Live (painel de baixo), o botão 🎛️ PAINEL, o 🤖 e o Chat Bot **só existem no modo "Só testar (sem live)"** (`body.is-testmode`). Conectou na live (Euler ou TikFinity) = modo teste desliga e o bot para.
- Nenhum texto novo pedindo presente (a legenda curta do Edson ficou igual).

## 4. Correções feitas no código dele (só bugs reais)
1. Física por tempo real (dt): no A17 (90 Hz) e telas 120 Hz os clubes caíam 1,5–2x mais rápido que no PC.
2. Clubes movidos por `transform` (GPU) em vez de `top/left` em %, e classes só trocadas quando mudam (mais liso no A17).
3. Sigla reconhecida como palavra, sem acento ("corre", "campeão", "palavra" não contam mais como COR/CAM/PAL; "gremio", "sao paulo" contam).
4. Texto do chat escapado (comentário real com `<` `>` quebrava a tela).
5. Presente para time já rebaixado ia para o lixo: agora vai para um time vivo; presente durante o pódio entra na próxima rodada.
6. Curtida de quem tinha time rebaixado se perdia: escolhe outro time vivo. Total de curtidas conta mesmo no intervalo.
7. Cronômetro mostrava "00:00" no 1º segundo da rodada nova; pódio agora conta "Auto em 5s, 4s…"; clique em "Próxima Rodada" não dispara reinício duplo.
8. Na live real: sem "1.4K" e "@torcedor_10" de mentira (mostra espectadores reais quando o Euler/TikFinity mandar; MVP "—"), e a 1ª conexão apaga MVP/curtidas que vieram do teste.
9. Badge "AO VIVO" não quebra linha; botões "Outros jogos" do painel com texto legível.

## 5. Comandos
```bash
cd /workspace/work/fugaz4
for f in js/game.js js/live.js; do node -e "new Function(require('fs').readFileSync('$f','utf8'))" && echo "$f ok"; done
# teste (~110 s; em segundo plano se o shell limitar 120 s):
nohup python3 tools/teste.py > /tmp/fz4test.log 2>&1 &  ; sleep 112; sed -n '/RESUMO/,$p' /tmp/fz4test.log
```
(instalar uma vez: `pip install --user playwright && python3 -m playwright install chromium && python3 -m playwright install-deps chromium`)
Teste manual: `python3 -m http.server 8000` e abrir `http://localhost:8000/?teste` (entra direto no modo teste). Tecla S abre/fecha os Ajustes. No console: `FZ4.setSpeed(6)` acelera o jogo (só para testar).

## 6. Estado
### v1 — feito (10/12/2026, local)
- [x] Jogo do Edson mantido (visual e regras) + correções acima
- [x] Entrada (@ + chave Euler), Ajustes, ⚙/bolinha, Sair do jogo, histórico de presentes + planilha, TikFinity, log — copiados do Luna vs Bolt via ddm
- [x] Simulador e Chat Bot só no modo teste
- [x] Faixas de moedas nos Ajustes; nome real do presente na tela
- [x] Tela cheia 9:16 no celular; moldura de 450px só no PC
- [x] sw.js `fz4-v1`, `?v=1`, chaves `fz4-`
- [x] Teste headless: 21/21 verificações, 0 erros de JS (prints em `shots/`)

### Pendências
- [ ] Testar no Galaxy A17 de verdade e numa live real (a conexão Euler real não pôde ser testada aqui: sem chave/live; o histórico de presentes só grava com live conectada)
- [ ] Confirmar se ele quer o "1.4K" fixo quando o TikTok não mandar espectadores (hoje some na live real até chegar o número real)
- [ ] Publicar quando ele pedir (criar repositório, Pages, subir; trocar `fz4-v2` e `?v=2` a cada atualização). Subir também a pasta `escudos/`.
- [ ] Ver no A17 se a queda/rodada de 90 s está boa numa live real (ajuste fácil: `GRAV_MIN/GRAV_MAX`, `ROUND_SECS`, `PRESSURE_MAX` no topo do game.js)

### v2 — feito (10/12/2026, local, NÃO publicado)
- [x] Escudos reais (escudos/*.png), Z-4 com metade da altura e sem listras, campo de futebol no fundo
- [x] Queda ~2,5x mais lenta + pressão crescente; rodada de 90 s; acaba com 1 clube (campeão) ou, no tempo, vence o mais alto
- [x] Tela de campeão (escudo, confete, top 3 torcedores, títulos `fz4-titles`, mini ranking, Zerar títulos nos Ajustes)
- [x] Cartões de presente + faixa dos presentes (Guerra de Cores), combos x5/x10/x15/x20, foto e ícone reais do presente (`giftPictureUrl` lido também do Euler em live.js)
- [x] Sons de estádio, SALVOU!, tremida ao rebaixar, Rodada N no HUD; simulador ganhou botão "🔁 Combo 10 Rosas"; Chat Bot do teste manda uma rosa de vez em quando
- [x] sw.js `fz4-v2`, `?v=2` em tudo; teste headless 40/40, 0 erros de JS (prints `shots/v2_*.png`)
