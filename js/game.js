/* =====================================================================
   FUGA DO Z-4 — o jogo do Edson (design, regras e visual originais).
   Mudanças em relação ao original (só correções e a ligação com a live real):
   - física por tempo real (dt): no A17 (tela de 90/120 Hz) os clubes caíam mais rápido que no PC
   - clubes andam por transform (GPU) em vez de top/left
   - sigla/nome do time reconhecido como PALAVRA ("corre" não conta mais como COR), sem acento
   - texto do chat escapado (nomes/comentários reais com < > não quebram a tela)
   - presente para time já rebaixado (ou fora de rodada) não se perde: vai para um time vivo / próxima rodada
   - cronômetro mostra 00:45 assim que a rodada começa; contagem "Auto em Ns" no pódio
   - Chat Bot e simulador só no modo "Só testar"; na live ficam desligados
   - faixas de moedas dos presentes vêm dos Ajustes (padrão: <10 impulso, 10–49 escudo, 50+ Leão)
   - o jogo só começa depois da tela de entrada (FZ4.start, chamado pelo live.js)
   ===================================================================== */
'use strict';
const CLUBS_DATA = [
  { id: 'FLA', name: 'Flamengo', bg: 'linear-gradient(135deg, #dc2626 50%, #111827 50%)', color: '#fff' },
  { id: 'COR', name: 'Corinthians', bg: '#111827', color: '#fff' },
  { id: 'PAL', name: 'Palmeiras', bg: '#15803d', color: '#fff' },
  { id: 'SAO', name: 'São Paulo', bg: 'linear-gradient(135deg, #fff 33%, #dc2626 33%, #dc2626 66%, #111827 66%)', color: '#111827' },
  { id: 'VAS', name: 'Vasco', bg: 'linear-gradient(135deg, #111827 45%, #fff 45%, #fff 55%, #111827 55%)', color: '#ef4444' },
  { id: 'GRE', name: 'Grêmio', bg: 'linear-gradient(135deg, #0284c7 50%, #111827 50%)', color: '#fff' },
  { id: 'INT', name: 'Internacional', bg: '#dc2626', color: '#fff' },
  { id: 'CRU', name: 'Cruzeiro', bg: '#1d4ed8', color: '#fff' },
  { id: 'CAM', name: 'Atlético-MG', bg: 'repeating-linear-gradient(90deg, #111827 0 8px, #fff 8px 16px)', color: '#ef4444' },
  { id: 'SAN', name: 'Santos', bg: '#f8fafc', color: '#0f172a' },
  { id: 'BOT', name: 'Botafogo', bg: 'repeating-linear-gradient(90deg, #090d16 0 9px, #f8fafc 9px 18px)', color: '#f59e0b' },
  { id: 'FLU', name: 'Fluminense', bg: 'linear-gradient(135deg, #7f1d1d 50%, #14532d 50%)', color: '#fff' }
];

const SAMPLE_USERS = [
  '@lucas_mengao', '@gabriela_sccp', '@rafael_verdao', '@diego_tricolor',
  '@marcos_vascao', '@ana_gremista', '@pedro_colorado', '@julia_cabuloso',
  '@thiago_galo', '@bruno_peixe', '@carol_fogao', '@felipe_flu'
];

// ---- opções salvas (fz4-set) ----
const SET_KEY = 'fz4-set';
const SET = { sound: false, bot: true, tierShield: 10, tierLion: 50 };
try { Object.assign(SET, JSON.parse(localStorage.getItem(SET_KEY) || '{}') || {}); } catch (e) {}
function saveSet() { try { localStorage.setItem(SET_KEY, JSON.stringify(SET)); } catch (e) {} }

let clubs = [];
let roundTime = 45;
let roundActive = false;
let started = false;
let soundEnabled = !!SET.sound;
let autoBotActive = !!SET.bot;
let audioCtx = null;
let mvpStats = {};
let userTeamAffinity = {};
let totalLiveLikes = 0;
let pendingGifts = [];      // presentes que chegaram no intervalo entre rodadas
let roundToken = 0;
let arenaW = 1, arenaH = 1;

const arena = document.getElementById('arena');
const timerVal = document.getElementById('timer-val');
const timerBox = document.getElementById('timer-box');
const chatFeed = document.getElementById('chat-feed');
const eventBanner = document.getElementById('event-banner');
const roundModal = document.getElementById('round-modal');
const podiumList = document.getElementById('podium-list');
const simTargetSelect = document.getElementById('sim-target-team');
const quickTeamsBar = document.getElementById('quick-teams-bar');
const nextBtn = document.getElementById('btn-next-round');

function isTest() { return document.body.classList.contains('is-testmode'); }
function isLive() { return !!(window.FZ4_LIVE && window.FZ4_LIVE.isLive()); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(); }
function measureArena() { arenaW = arena.clientWidth || 1; arenaH = arena.clientHeight || 1; }
window.addEventListener('resize', measureArena);

function playTone(freq, type = 'sine', duration = 0.12, vol = 0.08) {
  if (!soundEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(vol, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch (e) {}
}
// destrava o áudio no 1º toque (Chrome do Android exige um gesto)
window.audioUnlock = function () {
  try { if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) {}
};

function playWhistle() {
  playTone(2800, 'triangle', 0.18, 0.09);
  setTimeout(() => playTone(2650, 'triangle', 0.28, 0.09), 190);
}

function playLikePop() {
  playTone(720, 'sine', 0.08, 0.06);
  setTimeout(() => playTone(980, 'sine', 0.09, 0.06), 60);
}

function playGiftFanfare() {
  [523, 659, 784, 1046].forEach((f, i) => {
    setTimeout(() => playTone(f, 'sawtooth', 0.18, 0.07), i * 70);
  });
}

function initUIControls() {
  quickTeamsBar.innerHTML = '';
  simTargetSelect.innerHTML = '';
  CLUBS_DATA.forEach(c => {
    const chip = document.createElement('button');
    chip.className = 'team-chip';
    chip.textContent = `+ ${c.id}`;
    chip.onclick = () => {
      simTargetSelect.value = c.id;
      handleComment(randomUser(), c.id);
    };
    quickTeamsBar.appendChild(chip);

    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = `${c.id} - ${c.name}`;
    simTargetSelect.appendChild(opt);
  });
}

function placeNode(c) {
  c.el.style.transform = `translate3d(${(c.x * arenaW / 100).toFixed(1)}px, ${(c.y * arenaH / 100).toFixed(1)}px, 0) translate(-50%, -50%)`;
}

function startRound() {
  roundToken++;
  roundActive = true;
  roundTime = 45;
  timerVal.textContent = '00:45';
  roundModal.classList.remove('show');
  timerBox.classList.remove('urgent');
  measureArena();

  document.querySelectorAll('.club-node').forEach(el => el.remove());

  const cols = 4;
  clubs = CLUBS_DATA.map((data, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const xPct = 14 + col * 24 + (Math.random() * 4 - 2);
    const yPct = 22 + row * 12 + (Math.random() * 3 - 1.5);

    const node = document.createElement('div');
    node.className = 'club-node';
    node.innerHTML = `
      <div class="club-shield" style="background: ${data.bg}; color: ${data.color};">
        ${data.id}
        <span class="like-badge-mini">❤️ 0</span>
      </div>
      <div class="club-tag">${data.name}</div>
    `;
    arena.appendChild(node);

    const c = {
      ...data,
      x: xPct,
      y: yPct,
      vx: (Math.random() - 0.5) * 0.16,
      gravity: 0.036 + Math.random() * 0.012,
      shieldUntil: 0,
      likeFeverUntil: 0,
      likeStreak: 0,
      likeBuffer: 0,
      eliminated: false,
      points: 0,
      el: node,
      likeBadgeEl: node.querySelector('.like-badge-mini'),
      cls: {}
    };
    placeNode(c);
    return c;
  });

  playWhistle();

  // presentes que chegaram durante o pódio entram agora (nenhum se perde)
  const q = pendingGifts.splice(0);
  q.forEach((g, i) => setTimeout(() => window.onTikTokGift(g.user, g.giftName, g.coins), 400 + i * 250));
}

function spawnCallout(xPct, yPct, text, color = '#38bdf8') {
  const el = document.createElement('div');
  el.className = 'float-callout';
  el.style.left = `${xPct}%`;
  el.style.top = `${yPct}%`;
  el.style.color = color;
  el.textContent = text;
  arena.appendChild(el);
  setTimeout(() => el.remove(), 1100);
}

function spawnHeartParticles(xPct, yPct, count = 3) {
  for (let i = 0; i < count; i++) {
    const heart = document.createElement('div');
    heart.className = 'heart-particle';
    heart.textContent = i % 2 === 0 ? '❤️' : '💖';
    heart.style.left = `${xPct + (Math.random() * 8 - 4)}%`;
    heart.style.top = `${yPct - 2}%`;
    heart.style.setProperty('--dx', `${(Math.random() * 26 - 13).toFixed(0)}px`);
    heart.style.setProperty('--dx2', `${(Math.random() * 40 - 20).toFixed(0)}px`);
    arena.appendChild(heart);
    setTimeout(() => heart.remove(), 1000);
  }
}

let bannerTimeout = null;
function showBanner(text) {
  eventBanner.textContent = text;
  eventBanner.classList.add('show');
  clearTimeout(bannerTimeout);
  bannerTimeout = setTimeout(() => eventBanner.classList.remove('show'), 2400);
}

function addChatMessage(user, text, type = 'normal') {
  const msg = document.createElement('div');
  msg.className = `chat-msg ${type === 'gift' ? 'gift' : type === 'relegated' ? 'relegated' : type === 'like' ? 'like' : ''}`;
  msg.innerHTML = `<strong>${esc(user)}:</strong> ${esc(text)}`;
  chatFeed.appendChild(msg);
  while (chatFeed.children.length > 5) {
    chatFeed.removeChild(chatFeed.firstChild);
  }
}

function mvpPlaceholder() { return isLive() ? '—' : '@torcedor_10'; }
function updateMVP(user, score) {
  mvpStats[user] = (mvpStats[user] || 0) + score;
  let topUser = mvpPlaceholder();
  let maxScore = 0;
  for (const [u, s] of Object.entries(mvpStats)) {
    if (s > maxScore) {
      maxScore = s;
      topUser = u;
    }
  }
  document.getElementById('mvp-name').textContent = topUser;
}

function boostClub(clubId, amount, user, source = 'chat') {
  const club = clubs.find(c => c.id === clubId && !c.eliminated);
  if (!club) return;

  club.y = Math.max(12, club.y - amount);
  club.points += Math.round(amount * 10);

  if (source === 'like') {
    club.el.classList.add('liked');
    setTimeout(() => club.el.classList.remove('liked'), 220);
  } else {
    club.el.classList.add('boosted');
    setTimeout(() => club.el.classList.remove('boosted'), 260);
  }

  updateMVP(user, Math.round(amount * 10));
}

// sigla (FLA) ou nome do time (flamengo, sao paulo, gremio, atletico-mg) como palavra, sem acento
const CLUB_MATCH = CLUBS_DATA.map(c => ({ id: c.id, name: ' ' + norm(c.name).replace(/[^A-Z0-9]+/g, ' ').trim() + ' ' }));
function findClubInText(text) {
  const t = ' ' + norm(text).replace(/[^A-Z0-9]+/g, ' ').trim() + ' ';
  let best = null, bestPos = Infinity;
  for (const m of CLUB_MATCH) {
    const c = clubs.find(k => k.id === m.id && !k.eliminated);
    if (!c) continue;
    let p = t.indexOf(' ' + m.id + ' ');
    const p2 = t.indexOf(m.name);
    if (p < 0 || (p2 >= 0 && p2 < p)) p = p2;
    if (p >= 0 && p < bestPos) { bestPos = p; best = c; }   // o primeiro time citado no comentário
  }
  return best;
}

function handleComment(user, text) {
  if (!roundActive) return;
  const matched = findClubInText(text);

  if (matched) {
    userTeamAffinity[user] = matched.id;
    boostClub(matched.id, 4.5, user, 'chat');
    spawnCallout(matched.x, matched.y - 4, `+${matched.id} 🚀`, '#38bdf8');
    addChatMessage(user, text, 'normal');
    playTone(540, 'sine', 0.09, 0.05);
  }
}

function handleLike(user, likeCount = 1, explicitClubId = null) {
  likeCount = Math.max(1, Math.round(+likeCount || 1));
  totalLiveLikes += likeCount;
  document.getElementById('total-likes-hud').textContent =
    totalLiveLikes >= 1000 ? `${(totalLiveLikes / 1000).toFixed(1)}K` : totalLiveLikes;
  if (!roundActive) return;

  let targetId = explicitClubId || userTeamAffinity[user];
  if (targetId && !clubs.some(c => c.id === targetId && !c.eliminated)) targetId = null;   // time dele caiu: escolhe outro
  if (!targetId) {
    const alive = clubs.filter(c => !c.eliminated);
    if (!alive.length) return;
    targetId = alive[Math.floor(Math.random() * alive.length)].id;
    userTeamAffinity[user] = targetId;
  }

  const club = clubs.find(c => c.id === targetId && !c.eliminated);
  if (!club) return;

  club.likeBuffer += likeCount;
  club.likeStreak += likeCount;
  club.el.classList.add('has-likes');
  club.likeBadgeEl.textContent = `❤️ ${club.likeStreak}`;

  if (club.likeBuffer >= 10) {
    const batches = Math.floor(club.likeBuffer / 10);
    club.likeBuffer %= 10;

    boostClub(club.id, 3.0 * batches, user, 'like');
    spawnHeartParticles(club.x, club.y, Math.min(5, batches + 2));
    spawnCallout(club.x, club.y - 5, `❤️ x${club.likeStreak} (+${(3 * batches).toFixed(0)})`, '#fb7185');
    playLikePop();

    if (club.likeStreak >= 50 && club.likeStreak - likeCount < 50) {
      club.likeFeverUntil = Date.now() + 4000;
      showBanner(`🔥 FEBRE DE CURTIDAS NO ${club.name.toUpperCase()}!`);
      addChatMessage(user, `ativou TURBO DE CURTIDAS (50x) no ${club.id}!`, 'like');
    } else if (Math.random() < 0.35) {
      addChatMessage(user, `enviou ${likeCount} curtidas para o ${club.id} ❤️`, 'like');
    }
  }
}

function handleGift(user, clubId, giftName, power) {
  if (!roundActive) return;
  const club = clubs.find(c => c.id === clubId && !c.eliminated);
  if (!club) return;

  userTeamAffinity[user] = clubId;
  const lift = power === 15 ? 11 : power === 40 ? 18 : 26;
  boostClub(clubId, lift, user, 'gift');

  if (power >= 40) {
    club.shieldUntil = Date.now() + 6000;
    if (power < 100) showBanner(`🛡️ ${user} ATIVOU ESCUDO NO ${club.name.toUpperCase()}! (${giftName.toUpperCase()})`);
  }

  if (power >= 100) {
    const rivals = clubs
      .filter(c => c.id !== clubId && !c.eliminated && Date.now() > c.shieldUntil)
      .sort((a, b) => b.y - a.y)
      .slice(0, 4);

    rivals.forEach(r => {
      r.y = Math.min(79, r.y + 8.5);
      spawnCallout(r.x, r.y - 3, '⬇️ EMPURRADO!', '#ef4444');
    });
    showBanner(`🦁 ${giftName.toUpperCase()}! ${club.name.toUpperCase()} EMPURROU OS RIVAIS PRO Z-4!`);
  }

  spawnCallout(club.x, club.y - 6, `🎁 ${giftName.toUpperCase()}!`, '#fbbf24');
  addChatMessage(user, `enviou ${giftName} para o ${club.name}!`, 'gift');
  playGiftFanfare();
}

let lastT = 0;
function setCls(c, name, on) { if (c.cls[name] !== on) { c.cls[name] = on; c.el.classList.toggle(name, on); } }
function updatePhysics(k) {
  if (!roundActive) return;

  const now = Date.now();
  const urgencyMultiplier = roundTime <= 15 ? 1.45 : 1.0;

  clubs.forEach(c => {
    if (c.eliminated) return;

    c.x += c.vx * k;
    if (c.x < 10) { c.x = 10; c.vx *= -1; }
    if (c.x > 90) { c.x = 90; c.vx *= -1; }

    const isShielded = now < c.shieldUntil;
    const isLikeFever = now < c.likeFeverUntil;

    setCls(c, 'shielded', isShielded);
    setCls(c, 'like-fever', isLikeFever);

    if (!isShielded) {
      const feverFactor = isLikeFever ? 0.35 : 1.0;
      c.y += c.gravity * urgencyMultiplier * feverFactor * k;
    }

    setCls(c, 'in-danger', c.y >= 68 && c.y < 81);

    if (c.y >= 81) {
      c.y = 83;
      c.eliminated = true;
      setCls(c, 'in-danger', false); setCls(c, 'shielded', false); setCls(c, 'like-fever', false);
      c.el.classList.add('eliminated');
      addChatMessage('VAR / CBF', `${c.name.toUpperCase()} FOI REBAIXADO PARA A SÉRIE B!`, 'relegated');
      showBanner(`🚨 ${c.name.toUpperCase()} CAIU PARA O Z-4!`);
      playTone(140, 'sawtooth', 0.45, 0.12);
    }

    placeNode(c);
  });

  const alive = clubs.filter(c => !c.eliminated);
  if (alive.length <= 4) {
    endRound();
  }
}

function endRound() {
  if (!roundActive) return;
  roundActive = false;
  playWhistle();

  const survivors = clubs
    .filter(c => !c.eliminated)
    .sort((a, b) => a.y - b.y)
    .slice(0, 4);

  podiumList.innerHTML = '';
  survivors.forEach((c, idx) => {
    const row = document.createElement('div');
    row.className = 'podium-item';
    row.innerHTML = `
      <span>#${idx + 1} ${c.name} (${c.id})</span>
      <span style="color: #10b981;">SALVO • ${c.points} pts</span>
    `;
    podiumList.appendChild(row);
  });

  roundModal.classList.add('show');
  const tok = roundToken;
  let left = 5;
  nextBtn.textContent = `Próxima Rodada (Auto em ${left}s)`;
  const iv = setInterval(() => {
    if (tok !== roundToken || roundActive) { clearInterval(iv); return; }
    left--;
    if (left > 0) nextBtn.textContent = `Próxima Rodada (Auto em ${left}s)`;
    else { clearInterval(iv); startRound(); }
  }, 1000);
}

setInterval(() => {
  if (!roundActive) return;
  roundTime--;
  const secs = String(Math.max(0, roundTime)).padStart(2, '0');
  timerVal.textContent = `00:${secs}`;

  if (roundTime <= 15) {
    timerBox.classList.add('urgent');
    if (roundTime > 0) playTone(880, 'sine', 0.05, 0.03);
  }

  if (roundTime <= 0) {
    endRound();
  }
}, 1000);

// Chat Bot: SÓ no modo "Só testar (sem live)"
setInterval(() => {
  if (!roundActive || !autoBotActive || !isTest() || isLive()) return;
  const alive = clubs.filter(c => !c.eliminated);
  if (!alive.length) return;
  const pick = alive[Math.floor(Math.random() * alive.length)];
  const user = randomUser();

  if (Math.random() < 0.42) {
    handleLike(user, 10, pick.id);
  } else {
    const phrases = [`Vamo ${pick.id}!`, `${pick.id} não cai!`, `Bora ${pick.name}`, `${pick.id}!!`];
    handleComment(user, phrases[Math.floor(Math.random() * phrases.length)]);
  }
}, 1250);

function gameLoop(t) {
  // física por tempo: k = 1 num quadro de 60 Hz (como no original), proporcional em 90/120 Hz ou se travar
  const k = lastT ? Math.min(3, Math.max(0, (t - lastT) / (1000 / 60))) : 1;
  lastT = t;
  updatePhysics(k);
  requestAnimationFrame(gameLoop);
}
document.addEventListener('visibilitychange', () => { lastT = 0; });

function randomUser() {
  return SAMPLE_USERS[Math.floor(Math.random() * SAMPLE_USERS.length)];
}

function triggerSimLike() {
  const clubId = simTargetSelect.value;
  handleLike(randomUser(), 10, clubId);
}

function triggerSimGift(giftName, power) {
  const clubId = simTargetSelect.value;
  handleGift(randomUser(), clubId, giftName, power);
}
window.triggerSimLike = triggerSimLike;
window.triggerSimGift = triggerSimGift;

document.getElementById('btn-send-chat').onclick = () => {
  const input = document.getElementById('sim-chat-input');
  const val = input.value.trim();
  if (!val) return;
  handleComment('@voce_live', val);
  input.value = '';
};

document.getElementById('sim-chat-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('btn-send-chat').click();
});

function setSound(on) {
  soundEnabled = !!on; SET.sound = soundEnabled; saveSet();
  const b = document.getElementById('btn-sound');
  b.textContent = soundEnabled ? '🔊 SOM' : '🔇 SOM';
  b.classList.toggle('active', soundEnabled);
  const cb = document.getElementById('soundOn'); if (cb) cb.checked = soundEnabled;
}
document.getElementById('btn-sound').onclick = function () {
  setSound(!soundEnabled);
  if (soundEnabled) playWhistle();
};

document.getElementById('btn-toggle-sim').onclick = function () {
  const dock = document.getElementById('sim-dock');
  dock.classList.toggle('hidden');
  this.classList.toggle('active', !dock.classList.contains('hidden'));
  setTimeout(measureArena, 0);
};

function setBot(on) {
  autoBotActive = !!on; SET.bot = autoBotActive; saveSet();
  const s = document.getElementById('auto-bot-status');
  s.textContent = autoBotActive ? '● Chat Bot: ON' : '○ Chat Bot: OFF';
  s.style.color = autoBotActive ? '#10b981' : '#94a3b8';
  const cb = document.getElementById('botOn'); if (cb) cb.checked = autoBotActive;
  const sb = document.getElementById('simBtn'); if (sb) sb.classList.toggle('on', autoBotActive);
}
document.getElementById('auto-bot-status').onclick = function () { setBot(!autoBotActive); };

nextBtn.onclick = () => { if (!roundActive) startRound(); };

// =========================================================================
// INTEGRAÇÃO PARA LIVE REAL (Euler Stream / TikFinity, via js/live.js)
// =========================================================================
function aliveIds() { return clubs.filter(c => !c.eliminated).map(c => c.id); }
function giftPower(coins) {
  const lion = Math.max(1, +SET.tierLion || 50), shield = Math.max(1, Math.min(lion, +SET.tierShield || 10));
  return coins >= lion ? 100 : coins >= shield ? 40 : 15;
}
window.onTikTokComment = (username, commentText) => handleComment(username, commentText);
window.onTikTokLike = (username, likeCount) => handleLike(username, likeCount);
window.onTikTokGift = (username, giftName, coins) => {
  if (!roundActive) { pendingGifts.push({ user: username, giftName, coins }); if (pendingGifts.length > 40) pendingGifts.shift(); return; }
  const alive = aliveIds();
  if (!alive.length) return;
  let clubId = userTeamAffinity[username];
  if (!clubId || alive.indexOf(clubId) < 0) clubId = alive[Math.floor(Math.random() * alive.length)];
  handleGift(username, clubId, giftName, giftPower(+coins || 1));
};

// ---- ponte com o live.js (eventos crus do Euler/TikFinity) ----
function userLabel(d) {
  const id = String(d.uniqueId || d.nickname || d.userId || '').trim();
  return id ? '@' + id.replace(/^@+/, '') : '';
}
function giftNameOf(d) {
  let n = String(d.giftName || '').trim();
  if (!n) n = d.giftId ? 'Presente' : 'Presente';
  if (/^rose$/i.test(n)) n = 'Rosa';
  return n.length > 18 ? n.slice(0, 17) + '…' : n;
}
const STK = {};   // combos do TikTok (presente em sequência): aplica pela diferença da contagem
function onGiftRaw(d) {
  const user = userLabel(d); if (!user) return;
  const coins = Math.max(1, +d.diamondCount || 1);
  const name = giftNameOf(d);
  const rc = Math.max(1, +d.repeatCount || 1);
  let delta;
  if (Number(d.giftType) === 1) {
    const ended = d.repeatEnd === true || Number(d.repeatEnd) === 1;
    const key = user + '|' + (d.giftId || d.giftName || coins), now = Date.now();
    let s = STK[key];
    if (!s || s.done || rc < s.n) {
      if (s && s.done && rc <= s.n && now - s.t < 3000) return;      // evento final repetido do mesmo combo
      s = STK[key] = { n: 0, done: false, t: now };
      const ks = Object.keys(STK); if (ks.length > 300) delete STK[ks[0]];
    }
    delta = rc - s.n; if (ended) s.done = true; s.t = now;
    if (delta <= 0) return;
    s.n = rc;
  } else delta = rc;                                                // presente que não faz combo: cada evento vale
  const reps = Math.min(delta, 10);
  for (let i = 0; i < reps; i++) setTimeout(() => window.onTikTokGift(user, name, coins), i * 160);
}
function fmtCount(n) { n = +n || 0; return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1000 ? (n / 1000).toFixed(1) + 'K' : String(n); }
let realViewers = false, liveEverOn = false;
window.FZ4 = {
  onChat(d) { const u = userLabel(d); if (u && d.comment) window.onTikTokComment(u, String(d.comment)); },
  onLike(d) { const u = userLabel(d); if (u) window.onTikTokLike(u, Math.max(1, +d.likeCount || 1)); },   // número real do lote
  onGift: onGiftRaw,
  onViewers(d) { const n = +d.viewerCount; if (n >= 0 && isFinite(n)) { realViewers = true; document.getElementById('viewer-count').textContent = fmtCount(n); document.getElementById('viewer-wrap').hidden = false; } },
  onLiveChange(on) {   // live conectou/desconectou: sem números de mentira na live real
    document.getElementById('viewer-wrap').hidden = on && !realViewers;
    if (on && !liveEverOn) {   // 1ª conexão real: apaga MVP/curtidas que vieram do modo teste
      liveEverOn = true; mvpStats = {}; totalLiveLikes = 0;
      document.getElementById('total-likes-hud').textContent = '0';
      document.getElementById('mvp-name').textContent = '—';
    }
  },
  start() {
    if (started) return; started = true;
    initUIControls(); startRound(); requestAnimationFrame(gameLoop);
  },
  syncPanel() {
    const g = id => document.getElementById(id);
    g('tierShield').value = SET.tierShield; g('tierLion').value = SET.tierLion;
    g('botOn').checked = autoBotActive; g('soundOn').checked = soundEnabled; tierHint();
  },
  state() { return { roundActive, roundTime, alive: aliveIds(), eliminated: clubs.filter(c => c.eliminated).map(c => c.id), likes: totalLiveLikes, pending: pendingGifts.length }; },
  get clubs() { return clubs; }
};
function tierHint() {
  const s = Math.max(1, +SET.tierShield || 10), l = Math.max(s, +SET.tierLion || 50);
  document.getElementById('tierHint').textContent = `Abaixo de ${s} moedas: impulso (nível Rosa). De ${s} a ${l - 1}: impulso + escudo. ${l} ou mais: impulso + escudo + empurra os rivais pro Z-4. O nome do presente que aparece na tela é o nome real do TikTok.`;
}
(function panelWiring() {
  const g = id => document.getElementById(id);
  ['tierShield', 'tierLion'].forEach(id => g(id).addEventListener('input', () => {
    const v = Math.max(1, Math.round(+g(id).value || 0)); if (!isFinite(v)) return; SET[id] = v; saveSet(); tierHint();
  }));
  g('botOn').addEventListener('change', function () { setBot(this.checked); });
  g('soundOn').addEventListener('change', function () { setSound(this.checked); if (soundEnabled) playWhistle(); });
  g('resetRound').addEventListener('click', () => { if (started) { roundActive = false; startRound(); } });
  g('resetMvp').addEventListener('click', () => {
    mvpStats = {}; totalLiveLikes = 0; g('total-likes-hud').textContent = '0'; g('mvp-name').textContent = mvpPlaceholder();
  });
  setSound(soundEnabled); setBot(autoBotActive); tierHint();
})();
