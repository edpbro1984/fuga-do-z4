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
| `js/game.js` | o script do Edson (CLUBS_DATA, física, `handleComment/handleLike/handleGift`, pódio, auto-reinício em 5 s) com as correções da seção 4. Expõe `window.onTikTokComment(user, texto)`, `window.onTikTokLike(user, qtd)`, `window.onTikTokGift(user, nomeDoPresente, moedas)` e a ponte `window.FZ4` (`onChat/onLike/onGift/onViewers/onLiveChange/start/syncPanel/state`) |
| `js/live.js` | **copiado de `/workspace/work/ddm/js/live.js`** (que é o live.js do Luna vs Bolt lvb-v31 adaptado): Euler Stream (texto + binário pelo SDK `esm.sh/@eulerstream/euler-websocket-sdk`), TikFinity, tela de entrada, painel, histórico de presentes, log, tela cheia, tela sempre acesa, **Sair do jogo**. Só mudou: chama `FZ4.*`, chaves `fz4-`, contagem de espectadores (`roomUser`), botão 🤖 liga/desliga o Chat Bot, sem "demo" |
| `sw.js` | cache offline, prefixo **`fz4-`**, versão `fz4-v1`; só apaga caches `fz4-` antigos (todos os jogos dividem edpbro1984.github.io). **Suba a versão e o `?v=N` a cada publicação** |
| `manifest.json`, `icon-192.png`, `icon-512.png` | app instalável (ícone gerado: bola verde "Z-4" sobre a faixa vermelha) |
| `tools/teste.py` | teste automático no Chromium headless (modo teste, rodada, rebaixamento, pódio, reinício, eventos simulados da live real, PC) |
| `shots/` | prints do último teste |

localStorage: `fz4-set` (som, Chat Bot, faixas de moedas), `fz4-eu` (@ e chave; se vazio, lê `ddm-eu` ou `mvmEU` dos outros jogos, mesmo endereço), `fz4-gifts` (histórico de presentes reais).

## 3. Regras do jogo (as do Edson, mantidas)
- 12 clubes caem para o Z-4; tocou a linha vermelha (y ≥ 81%) = rebaixado. Rodada de 45 s (últimos 15 s: queda 1,45x). Acaba no tempo ou quando sobram 4. Pódio com os 4 salvos e próxima rodada automática em 5 s.
- Comentário com a sigla (FLA, COR, PAL, SAO, VAS, GRE, INT, CRU, CAM, SAN, BOT, FLU) **ou o nome do time** = sobe 4,5.
- Curtidas: vão para o time do torcedor (último que ele comentou/presenteou; se não tiver, um aleatório). A cada 10 = sobe 3; ao passar de 50 no time = "Febre de curtidas" (queda 35% por 4 s). Na live, o número real do lote do TikTok é passado (`likeCount`).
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
# teste (~100 s; em segundo plano se o shell limitar 120 s):
nohup python3 tools/teste.py > /tmp/fz4test.log 2>&1 &  ; sleep 105; sed -n '/RESUMO/,$p' /tmp/fz4test.log
```
(instalar uma vez: `pip install --user playwright && python3 -m playwright install chromium && python3 -m playwright install-deps chromium`)
Teste manual: `python3 -m http.server 8000` e abrir `http://localhost:8000/?teste` (entra direto no modo teste). Tecla S abre/fecha os Ajustes.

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
- [ ] Publicar quando ele pedir (criar repositório, Pages, subir; trocar `fz4-v1` e `?v=1` a cada atualização)
