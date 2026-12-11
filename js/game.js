/* =====================================================================
   FUGA DO Z-4 — o jogo do Edson (regras e visual dele) — v2
   v1: física por tempo real (dt), clubes por transform (GPU), sigla como PALAVRA, chat escapado,
       presente nunca se perde, Chat Bot/simulador só no modo "Só testar", faixas de moedas nos Ajustes.
   v2 (pedidos do Edson):
   - escudos reais dos clubes (pasta escudos/), com o nome do time embaixo
   - queda ~2,5x mais lenta, com pressão que cresce durante a rodada (rodada de 90 s)
   - a rodada só acaba quando sobra UM clube (o campeão); se o tempo acabar antes, vence o mais alto
   - zona Z-4 com metade da altura e sem a faixa listrada; campo de futebol no fundo (canvas)
   - cartões de presente do Guerra de Cores (foto, @, nome e ícone reais do presente, xN, time ajudado)
     + faixa dos presentes; combos x5/x10/x15/x20 como no Luna vs Bolt
   - tela de campeão (escudo grande, confete, top 3 torcedores do clube), títulos salvos (fz4-titles)
   - som de estádio (torcida, apito), "SALVOU!" ao sair da zona de perigo, tremida ao rebaixar
   - número da rodada no HUD; efeitos com limite (liso no Galaxy A17)
   ===================================================================== */
'use strict';
const CLUBS_DATA = [
  { id: 'FLA', name: 'Flamengo' }, { id: 'COR', name: 'Corinthians' }, { id: 'PAL', name: 'Palmeiras' },
  { id: 'SAO', name: 'São Paulo' }, { id: 'VAS', name: 'Vasco' }, { id: 'GRE', name: 'Grêmio' },
  { id: 'INT', name: 'Internacional' }, { id: 'CRU', name: 'Cruzeiro' }, { id: 'CAM', name: 'Atlético-MG' },
  { id: 'SAN', name: 'Santos' }, { id: 'BOT', name: 'Botafogo' }, { id: 'FLU', name: 'Fluminense' }
];
const ASSET_V = '2';
function crestUrl(id) { return `escudos/${id}.png?v=${ASSET_V}`; }
CLUBS_DATA.forEach(c => { const im = new Image(); im.src = crestUrl(c.id); });   // pré-carrega

const SAMPLE_USERS = [
  '@lucas_mengao', '@gabriela_sccp', '@rafael_verdao', '@diego_tricolor',
  '@marcos_vascao', '@ana_gremista', '@pedro_colorado', '@julia_cabuloso',
  '@thiago_galo', '@bruno_peixe', '@carol_fogao', '@felipe_flu'
];

// ---- regras de tempo/queda (v2) ----
const ROUND_SECS = 90;          // rodada mais longa: com a queda mais lenta, sem ninguém interagir sobra 1 por volta de 55–65 s
const ZONE_H = 9.5;             // altura da zona vermelha em % da arena (era 19%)
const CREST_BOTTOM_PX = 15;     // do centro do clube até a base do escudo (escudo encosta na linha = rebaixado)
const GRAV_MIN = 0.0125, GRAV_MAX = 0.019;   // por quadro de 60 Hz (v1: 0,036–0,048)
const PRESSURE_MAX = 0.6;       // a queda cresce até +60% ao longo de 75 s (a tensão aumenta com a live animada)
const URGENT_SECS = 15;         // últimos 15 s: queda x1,35
const AUTO_NEXT = 8;            // segundos na tela de campeão
const FX_MAX = 40;              // limite de efeitos soltos na tela (A17)

// ---- opções salvas (fz4-set) ----
const SET_KEY = 'fz4-set';
const SET = { sound: false, bot: true, tierShield: 10, tierLion: 50 };
try { Object.assign(SET, JSON.parse(localStorage.getItem(SET_KEY) || '{}') || {}); } catch (e) {}
function saveSet() { try { localStorage.setItem(SET_KEY, JSON.stringify(SET)); } catch (e) {} }
// ---- títulos por clube (fz4-titles) ----
const TIT_KEY = 'fz4-titles';
let TITLES = {};
try { TITLES = JSON.parse(localStorage.getItem(TIT_KEY) || '{}') || {}; } catch (e) { TITLES = {}; }
function saveTitles() { try { localStorage.setItem(TIT_KEY, JSON.stringify(TITLES)); } catch (e) {} }

let clubs = [];
let roundTime = ROUND_SECS;
let roundElapsed = 0;
let roundNo = 0;
let roundActive = false;
let started = false;
let soundEnabled = !!SET.sound;
let autoBotActive = !!SET.bot;
let audioCtx = null;
let mvpStats = {};
let userTeamAffinity = {};
let userPhotos = {};
let totalLiveLikes = 0;
let pendingGifts = [];
let roundToken = 0;
let arenaW = 1, arenaH = 1, LINE = 88, DANGER = 76;
let elimOrder = [];
let lastChampion = null;
let timeScale = 1;              // só o teste automático muda (FZ4.setSpeed)
let fxLive = 0;

const arena = document.getElementById('arena');
const timerVal = document.getElementById('timer-val');
const timerBox = document.getElementById('timer-box');
const roundNum = document.getElementById('round-num');
const chatFeed = document.getElementById('chat-feed');
const eventBanner = document.getElementById('event-banner');
const roundModal = document.getElementById('round-modal');
const podiumList = document.getElementById('podium-list');
const simTargetSelect = document.getElementById('sim-target-team');
const quickTeamsBar = document.getElementById('quick-teams-bar');
const nextBtn = document.getElementById('btn-next-round');
const lanesEl = document.getElementById('gift-lanes');
const stripEl = document.getElementById('gift-strip');
const pitch = document.getElementById('pitch');

function isTest() { return document.body.classList.contains('is-testmode'); }
function isLive() { return !!(window.FZ4_LIVE && window.FZ4_LIVE.isLive()); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(); }
function clubName(id) { const c = CLUBS_DATA.find(k => k.id === id); return c ? c.name : id; }
function fmtTime(s) { s = Math.max(0, Math.ceil(s)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
function safeUrl(u) { u = String(u || ''); return /^https?:\/\//i.test(u) ? u : ''; }

/* ============================ ARENA: medidas e campo ============================ */
function measureArena() {
  arenaW = arena.clientWidth || 1; arenaH = arena.clientHeight || 1;
  LINE = 100 - ZONE_H - CREST_BOTTOM_PX / arenaH * 100;
  DANGER = LINE - 12;
  drawPitch();
  arena.style.setProperty('--aw', arenaW + 'px');
  clubs.forEach(placeNode);
}
window.addEventListener('resize', measureArena);

// campo de futebol desenhado uma vez (e a cada mudança de tamanho), não a cada quadro
function drawPitch() {
  if (!pitch) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = arenaW, H = arenaH;
  pitch.width = Math.round(W * dpr); pitch.height = Math.round(H * dpr);
  const c = pitch.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bands = 12, bh = H / bands;
  for (let i = 0; i < bands; i++) { c.fillStyle = i % 2 ? '#1d6a35' : '#237a3e'; c.fillRect(0, i * bh, W, bh + 1); }
  // linhas
  const m = 10, fw = W - 2 * m, fh = H - 2 * m;
  c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2;
  c.strokeRect(m, m, fw, fh);
  c.beginPath(); c.moveTo(m, H / 2); c.lineTo(W - m, H / 2); c.stroke();
  const r = Math.min(W, H) * 0.15;
  c.beginPath(); c.arc(W / 2, H / 2, r, 0, Math.PI * 2); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.6)'; c.beginPath(); c.arc(W / 2, H / 2, 3, 0, Math.PI * 2); c.fill();
  const pw = fw * 0.6, ph = fh * 0.14, gw = fw * 0.3, gh = fh * 0.055;
  [[m, 1], [H - m, -1]].forEach(([y0, s]) => {
    c.strokeRect(W / 2 - pw / 2, s > 0 ? y0 : y0 - ph, pw, ph);
    c.strokeRect(W / 2 - gw / 2, s > 0 ? y0 : y0 - gh, gw, gh);
    const sy = y0 + s * ph * 0.72;
    c.beginPath(); c.arc(W / 2, sy, 2.5, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(W / 2, sy, r * 0.75, s > 0 ? 0.2 * Math.PI : 1.2 * Math.PI, s > 0 ? 0.8 * Math.PI : 1.8 * Math.PI); c.stroke();
  });
  [[m, m, 0], [W - m, m, 0.5], [W - m, H - m, 1], [m, H - m, 1.5]].forEach(([x, y, a]) => { c.beginPath(); c.arc(x, y, 9, a * Math.PI, (a + 0.5) * Math.PI); c.stroke(); });
  // leve escurecida para os nomes e o chat ficarem legíveis
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(2,6,23,.38)'); g.addColorStop(0.5, 'rgba(2,6,23,.12)'); g.addColorStop(1, 'rgba(2,6,23,.3)');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
}

/* ============================ SOM (Web Audio; só com SOM ligado) ============================ */
function ac() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}
function playTone(freq, type = 'sine', duration = 0.12, vol = 0.08) {
  if (!soundEnabled) return;
  try {
    const a = ac(), osc = a.createOscillator(), gain = a.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, a.currentTime);
    gain.gain.setValueAtTime(vol, a.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, a.currentTime + duration);
    osc.connect(gain); gain.connect(a.destination);
    osc.start(); osc.stop(a.currentTime + duration);
  } catch (e) {}
}
window.audioUnlock = function () { try { ac(); } catch (e) {} };
let noiseBuf = null;
// torcida: ruído filtrado com envelope (cheer = vibração, ooh = lamento que desce, roar = festa do campeão)
function crowd(kind = 'cheer', vol = 0.16) {
  if (!soundEnabled) return;
  try {
    const a = ac();
    if (!noiseBuf) {
      noiseBuf = a.createBuffer(1, a.sampleRate * 3, a.sampleRate);
      const d = noiseBuf.getChannelData(0); let last = 0;
      for (let i = 0; i < d.length; i++) { last = last * 0.6 + (Math.random() * 2 - 1) * 0.4; d[i] = last; }
    }
    const dur = kind === 'roar' ? 2.8 : kind === 'ooh' ? 1.3 : 1.5, t = a.currentTime;
    const src = a.createBufferSource(); src.buffer = noiseBuf;
    const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8;
    const f0 = kind === 'ooh' ? 650 : 900;
    bp.frequency.setValueAtTime(f0, t);
    if (kind === 'ooh') bp.frequency.exponentialRampToValueAtTime(280, t + dur);
    else bp.frequency.linearRampToValueAtTime(1300, t + 0.35);
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + (kind === 'ooh' ? 0.15 : 0.3));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(bp); bp.connect(g); g.connect(a.destination);
    src.start(t); src.stop(t + dur + 0.05);
  } catch (e) {}
}
function playWhistle() {
  playTone(2800, 'triangle', 0.18, 0.09);
  setTimeout(() => playTone(2650, 'triangle', 0.28, 0.09), 190);
}
function playFinalWhistle() {
  playTone(2800, 'triangle', 0.16, 0.09);
  setTimeout(() => playTone(2750, 'triangle', 0.16, 0.09), 220);
  setTimeout(() => playTone(2650, 'triangle', 0.55, 0.1), 440);
}
function playLikePop() {
  playTone(720, 'sine', 0.08, 0.06);
  setTimeout(() => playTone(980, 'sine', 0.09, 0.06), 60);
}
function playGiftFanfare() {
  [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => playTone(f, 'sawtooth', 0.18, 0.07), i * 70));
}

/* ============================ SIMULADOR (só modo teste) ============================ */
function initUIControls() {
  quickTeamsBar.innerHTML = '';
  simTargetSelect.innerHTML = '';
  CLUBS_DATA.forEach(c => {
    const chip = document.createElement('button');
    chip.className = 'team-chip';
    chip.textContent = `+ ${c.id}`;
    chip.onclick = () => { simTargetSelect.value = c.id; handleComment(randomUser(), c.id); };
    quickTeamsBar.appendChild(chip);
    const opt = document.createElement('option');
    opt.value = c.id; opt.textContent = `${c.id} - ${c.name}`;
    simTargetSelect.appendChild(opt);
  });
}

/* ============================ RODADA ============================ */
function placeNode(c) {
  c.el.style.transform = `translate3d(${(c.x * arenaW / 100).toFixed(1)}px, ${(c.y * arenaH / 100).toFixed(1)}px, 0) translate(-50%, -50%)`;
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function startRound() {
  roundToken++;
  roundNo++;
  roundActive = true;
  roundTime = ROUND_SECS;
  roundElapsed = 0;
  elimOrder = [];
  lastBeep = ROUND_SECS;
  tensionMsg = 12;
  timerVal.textContent = fmtTime(ROUND_SECS);
  if (roundNum) roundNum.textContent = `Rodada ${roundNo}`;
  roundModal.classList.remove('show');
  timerBox.classList.remove('urgent');
  clearConfetti();
  measureArena();

  document.querySelectorAll('.club-node').forEach(el => el.remove());

  // todos começam juntos lá no topo (2 fileiras intercaladas, ordem sorteada)
  const slots = shuffle(CLUBS_DATA.map((_, i) => i));
  clubs = CLUBS_DATA.map((data, idx) => {
    const s = slots[idx], col = s % 6, row = Math.floor(s / 6);
    const xPct = (row ? 13 + col * 14.8 : 9 + col * 16.4) + (Math.random() * 1.6 - 0.8);
    const yPct = 17 + row * 6 + (Math.random() * 1.2 - 0.6);
    const node = document.createElement('div');
    node.className = 'club-node';
    node.innerHTML = `
      <div class="club-shield"><img class="crest" src="${crestUrl(data.id)}" alt="${data.id}" draggable="false"><span class="like-badge-mini">❤️ 0</span></div>
      <div class="club-tag">${esc(data.name)}</div>`;
    arena.appendChild(node);
    const c = {
      ...data, x: xPct, y: yPct,
      vx: (Math.random() - 0.5) * 0.12,
      gravity: GRAV_MIN + Math.random() * (GRAV_MAX - GRAV_MIN),
      shieldUntil: 0, likeFeverUntil: 0, likeStreak: 0, likeBuffer: 0,
      eliminated: false, points: 0, fans: {}, savedAt: 0,
      el: node, likeBadgeEl: node.querySelector('.like-badge-mini'), cls: {}
    };
    placeNode(c);
    return c;
  });

  playWhistle();
  crowd('cheer', 0.08);

  // presentes que chegaram durante a tela de campeão entram agora (nenhum se perde; o cartão já apareceu)
  const q = pendingGifts.splice(0);
  q.forEach((g, i) => setTimeout(() => applyGift(g.user, g.name, g.coins, g.reps, Object.assign({}, g.meta, { noCard: true })), 400 + i * 250));
}

/* ============================ EFEITOS (com limite) ============================ */
function fxAdd(el, ms, force) {
  if (!force && fxLive >= FX_MAX) return false;
  fxLive++; arena.appendChild(el);
  setTimeout(() => { el.remove(); fxLive--; }, ms);
  return true;
}
function spawnCallout(xPct, yPct, text, color = '#38bdf8', big) {
  const el = document.createElement('div');
  el.className = 'float-callout' + (big ? ' big' : '');
  el.style.left = `${xPct}%`; el.style.top = `${yPct}%`; el.style.color = color;
  el.textContent = text;
  fxAdd(el, 1100, big);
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
    if (!fxAdd(heart, 1000)) return;
  }
}
function spawnRing(xPct, yPct, color) {
  const el = document.createElement('div');
  el.className = 'fx-ring'; el.style.left = `${xPct}%`; el.style.top = `${yPct}%`; el.style.borderColor = color;
  fxAdd(el, 700);
}
function spawnSparks(xPct, yPct, color, n) {
  for (let i = 0; i < n; i++) {
    const el = document.createElement('div');
    el.className = 'fx-spark'; el.style.left = `${xPct}%`; el.style.top = `${yPct}%`; el.style.background = color;
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4, d = 34 + Math.random() * 26;
    el.style.setProperty('--sx', `${(Math.cos(a) * d).toFixed(0)}px`); el.style.setProperty('--sy', `${(Math.sin(a) * d).toFixed(0)}px`);
    if (!fxAdd(el, 650)) return;
  }
}
function shakeArena() {
  try { arena.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-5px,2px)' }, { transform: 'translate(5px,-2px)' }, { transform: 'translate(-3px,1px)' }, { transform: 'translate(0,0)' }], { duration: 360, easing: 'ease-out' }); } catch (e) {}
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
  msg.className = `chat-msg ${type === 'gift' ? 'gift' : type === 'relegated' ? 'relegated' : type === 'like' ? 'like' : type === 'saved' ? 'saved' : ''}`;
  msg.innerHTML = `<strong>${esc(user)}:</strong> ${esc(text)}`;
  chatFeed.appendChild(msg);
  while (chatFeed.children.length > 5) chatFeed.removeChild(chatFeed.firstChild);
}

function mvpPlaceholder() { return isLive() ? '—' : '@torcedor_10'; }
function updateMVP(user, score) {
  mvpStats[user] = (mvpStats[user] || 0) + score;
  let topUser = mvpPlaceholder(), maxScore = 0;
  for (const [u, s] of Object.entries(mvpStats)) if (s > maxScore) { maxScore = s; topUser = u; }
  document.getElementById('mvp-name').textContent = topUser;
}

function savedFx(c) {
  const now = Date.now();
  if (now - c.savedAt < 1800) return;
  c.savedAt = now;
  c.el.classList.remove('saved'); void c.el.offsetWidth; c.el.classList.add('saved');
  setTimeout(() => c.el.classList.remove('saved'), 750);
  spawnCallout(c.x, c.y - 7, 'SALVOU!', '#4ade80', true);
  spawnRing(c.x, c.y - 2, '#4ade80');
  crowd('cheer', 0.12);
}

function boostClub(clubId, amount, user, source = 'chat') {
  const club = clubs.find(c => c.id === clubId && !c.eliminated);
  if (!club) return;
  const wasDanger = club.y >= DANGER;
  club.y = Math.max(13, club.y - amount);
  const pts = Math.round(amount * 10);
  club.points += pts;
  club.fans[user] = (club.fans[user] || 0) + pts;
  if (source === 'like') {
    club.el.classList.add('liked');
    setTimeout(() => club.el.classList.remove('liked'), 220);
  } else {
    club.el.classList.add('boosted');
    setTimeout(() => club.el.classList.remove('boosted'), 260);
  }
  if (wasDanger && club.y < DANGER) savedFx(club);
  updateMVP(user, pts);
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
    if (p >= 0 && p < bestPos) { bestPos = p; best = c; }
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
  if (targetId && !clubs.some(c => c.id === targetId && !c.eliminated)) targetId = null;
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

// efeito de UM presente (regras do Edson: 15 = impulso, 40 = +escudo, 100 = +empurra rivais)
function handleGift(user, clubId, giftName, power, quiet) {
  if (!roundActive) return;
  const club = clubs.find(c => c.id === clubId && !c.eliminated);
  if (!club) return;
  userTeamAffinity[user] = clubId;
  const lift = power === 15 ? 11 : power === 40 ? 18 : 26;
  boostClub(clubId, lift, user, 'gift');
  if (power >= 40) {
    club.shieldUntil = Date.now() + 6000;
    if (power < 100 && !quiet) showBanner(`🛡️ ${user} ATIVOU ESCUDO NO ${club.name.toUpperCase()}! (${giftName.toUpperCase()})`);
  }
  if (power >= 100) {
    const rivals = clubs
      .filter(c => c.id !== clubId && !c.eliminated && Date.now() > c.shieldUntil)
      .sort((a, b) => b.y - a.y)
      .slice(0, 4);
    rivals.forEach(r => {
      r.y = Math.min(LINE - 1.5, r.y + 8.5);
      spawnCallout(r.x, r.y - 3, '⬇️ EMPURRADO!', '#ef4444');
    });
    if (!quiet) { showBanner(`🦁 ${giftName.toUpperCase()}! ${club.name.toUpperCase()} EMPURROU OS RIVAIS PRO Z-4!`); crowd('cheer', 0.16); }
  }
  if (!quiet) {
    spawnCallout(club.x, club.y - 6, `🎁 ${giftName.toUpperCase()}!`, '#fbbf24');
    playGiftFanfare();
  }
}

/* ============================ PRESENTES: cartão de quem mandou + faixa (copiados do Guerra de Cores) ============================
   Cartão: atravessa a arena da ESQUERDA p/ DIREITA em 10 s, no alto (fora do centro do campo); até 3 faixas;
   uma fila só (máx. 8, os presentes maiores primeiro); o mesmo @ + mesmo presente só atualiza o xN do cartão. */
const GB_DUR = 10, GB_LANES = 3, GB_QMAX = 8;
const TIERS = [
  { k: 0, c: '#ff5c8a', e: '🌹', t: 'Impulso' },
  { k: 1, c: '#38bdf8', e: '🛡️', t: 'Impulso + escudo' },
  { k: 2, c: '#fbbf24', e: '🦁', t: 'Empurra os rivais' }
];
function tierOfCoins(coins) { const p = giftPower(coins); return TIERS[p === 100 ? 2 : p === 40 ? 1 : 0]; }
const gbActive = [], gbQueue = [];
function giftCard(user, name, coins, clubId, n, meta) {
  const tier = tierOfCoins(coins), key = user + '|' + name;
  const cur = gbActive.find(b => b.key === key) || gbQueue.find(b => b.key === key);
  if (cur) {
    cur.n = n; cur.clubId = clubId || cur.clubId; if (meta.gpic) cur.gpic = meta.gpic;
    if (cur.el) { renderCard(cur); bumpCard(cur, meta.combo); }
    else if (meta.combo) cur.combo = Math.max(cur.combo || 0, meta.combo);
    return;
  }
  gbQueue.push({ key, user, name, coins, tier, clubId, n, photo: meta.photo || userPhotos[user] || '', gpic: meta.gpic || '', combo: meta.combo || 0, next: !!meta.next });
  gbQueue.sort((a, b) => b.tier.k - a.tier.k);
  if (gbQueue.length > GB_QMAX) gbQueue.length = GB_QMAX;
  pumpCards();
}
function pumpCards() {
  while (gbQueue.length && gbActive.length < GB_LANES) {
    const used = gbActive.map(b => b.lane); let l = 0; while (used.includes(l)) l++;
    const b = gbQueue.shift(); b.lane = l; gbActive.push(b);
    const el = document.createElement('div');
    el.className = 'gcard';
    el.style.top = `${4 + l * 46}px`;
    el.style.setProperty('--tc', b.tier.c);
    el.innerHTML = '<div class="gc-in"><div class="gc-av"></div><div class="gc-txt"><b class="gc-nm"></b><span class="gc-gf"></span></div><div class="gc-n"></div></div>';
    b.el = el; renderCard(b); lanesEl.appendChild(el);
    el.style.animationDuration = GB_DUR + 's';
    playTone(b.tier.k === 2 ? 660 : 880, 'triangle', 0.12, 0.05);
    if (b.combo) bumpCard(b, b.combo);
    setTimeout(() => { el.remove(); const i = gbActive.indexOf(b); if (i >= 0) gbActive.splice(i, 1); b.el = null; pumpCards(); }, GB_DUR * 1000);
  }
}
function renderCard(b) {
  const el = b.el; if (!el) return;
  const av = el.querySelector('.gc-av');
  const ph = safeUrl(b.photo || userPhotos[b.user]);
  if (ph && av.dataset.src !== ph) { av.dataset.src = ph; av.innerHTML = `<img src="${esc(ph)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">`; }
  else if (!ph && !av.dataset.src) av.textContent = (b.user.replace(/^@/, '')[0] || '?').toUpperCase();
  el.querySelector('.gc-nm').textContent = b.user;
  const gp = safeUrl(b.gpic);
  const icon = gp ? `<img class="gc-gi" src="${esc(gp)}" alt="" referrerpolicy="no-referrer" onerror="this.replaceWith(document.createTextNode('${b.tier.e}'))">` : (/^rosa$/i.test(b.name) ? '🌹' : b.tier.e);
  const to = b.next ? '<i>⏭ próxima rodada</i>' : b.clubId ? `<i>→</i><img class="gc-crest" src="${crestUrl(b.clubId)}" alt=""><i>${b.clubId}</i>` : '';
  el.querySelector('.gc-gf').innerHTML = `${icon}<em>${esc(b.name)}</em>${to}`;
  const nEl = el.querySelector('.gc-n');
  nEl.textContent = b.n > 1 ? 'x' + b.n : '';
}
function bumpCard(b, combo) {
  const inEl = b.el && b.el.querySelector('.gc-in'); if (!inEl) return;
  try { inEl.animate([{ transform: 'scale(1)' }, { transform: `scale(${combo ? 1.14 : 1.07})` }, { transform: 'scale(1)' }], { duration: combo ? 420 : 260, easing: 'ease-out' }); } catch (e) {}
  if (combo) {
    b.el.classList.remove('c5', 'c10', 'c15', 'c20');
    b.el.classList.add('combo', combo >= 20 ? 'c20' : combo >= 15 ? 'c15' : combo >= 10 ? 'c10' : 'c5');
  }
}
// faixa dos PRESENTES (acima da zona Z-4): as 3 faixas de moedas passam da esquerda p/ direita, 30 s de pausa e recomeça;
// a caixinha acende quando um presente daquela faixa está na tela. Só informa o que cada faixa faz.
function buildStrip() {
  if (!stripEl) return;
  const s = Math.max(1, +SET.tierShield || 10), l = Math.max(s, +SET.tierLion || 50);
  const rows = [['🌹', 'Rosa', 'Impulso'], ['🛡️', `${s}+ moedas`, 'Escudo'], ['🦁', `${l}+ moedas`, 'Empurra rivais']];
  stripEl.innerHTML = rows.map((r, i) => `<div class="gs-box" data-k="${i}" style="--tc:${TIERS[i].c};animation-delay:${(i * 3.2).toFixed(1)}s"><span class="gs-e">${r[0]}</span><span class="gs-t"><b>${r[1]}</b>${r[2]}</span></div>`).join('');
}
function updStrip() {
  if (!stripEl) return;
  stripEl.querySelectorAll('.gs-box').forEach(bx => bx.classList.toggle('on', gbActive.some(b => b.tier.k === +bx.dataset.k)));
}
setInterval(updStrip, 500);

// um evento de presente (do TikTok ou do simulador): cartão + efeito no time
function applyGift(user, name, coins, reps, meta = {}) {
  coins = Math.max(1, +coins || 1); reps = Math.max(1, Math.min(10, reps | 0 || 1));
  if (meta.photo) userPhotos[user] = meta.photo;
  if (!roundActive) {
    pendingGifts.push({ user, name, coins, reps, meta }); if (pendingGifts.length > 40) pendingGifts.shift();
    if (!meta.noCard) giftCard(user, name, coins, null, meta.total || reps, Object.assign({}, meta, { next: true }));
    return;
  }
  const alive = aliveIds(); if (!alive.length) return;
  let clubId = meta.clubId && alive.includes(meta.clubId) ? meta.clubId : userTeamAffinity[user];
  if (!clubId || !alive.includes(clubId)) clubId = alive[Math.floor(Math.random() * alive.length)];
  userTeamAffinity[user] = clubId;
  if (!meta.noCard) {
    const prev = (gbActive.find(b => b.key === user + '|' + name) || gbQueue.find(b => b.key === user + '|' + name) || { n: 0 }).n || 0;
    giftCard(user, name, coins, clubId, meta.total || (prev + reps), meta);
  }
  const power = giftPower(coins);
  // combo do TikTok em andamento: uma linha no chat no começo (e nos marcos x5/x10…), não uma por rosa
  const cont = !!meta.cont && !meta.combo;
  if (!cont) addChatMessage(user, `enviou ${name}${meta.total > 1 ? ' x' + meta.total : reps > 1 ? ' x' + reps : ''} para o ${clubName(clubId)}!`, 'gift');
  for (let i = 0; i < reps; i++) setTimeout(() => {
    let id = clubId;
    if (!aliveIds().includes(id)) { const a = aliveIds(); if (!a.length) return; id = a[0]; }
    handleGift(user, id, name, power, i > 0 || cont);
  }, i * 160);
  if (meta.combo) comboFx(clubId, meta.combo);
}
function comboFx(clubId, n) {
  const c = clubs.find(k => k.id === clubId); if (!c) return;
  const col = n >= 20 ? '#e879f9' : n >= 15 ? '#fb7185' : n >= 10 ? '#fb923c' : '#fbbf24';
  spawnRing(c.x, c.y - 2, col);
  spawnSparks(c.x, c.y - 2, col, n >= 15 ? 10 : 7);
  spawnCallout(c.x, c.y - 9, `COMBO x${n}!`, col, true);
  crowd('cheer', n >= 15 ? 0.2 : 0.14);
}

/* ============================ FÍSICA ============================ */
let lastT = 0, lastBeep = ROUND_SECS, tensionMsg = 12;
function setCls(c, name, on) { if (c.cls[name] !== on) { c.cls[name] = on; c.el.classList.toggle(name, on); } }
function updatePhysics(k, dt) {
  if (!roundActive) return;
  roundElapsed += dt;
  roundTime -= dt;
  // cronômetro
  const shown = fmtTime(roundTime);
  if (timerVal.textContent !== shown) timerVal.textContent = shown;
  const sec = Math.ceil(roundTime);
  if (sec <= URGENT_SECS && sec < lastBeep) {
    lastBeep = sec; timerBox.classList.add('urgent');
    if (sec > 0) playTone(880, 'sine', 0.05, 0.03);
  }
  if (roundTime <= 0) { endRound('time'); return; }

  const now = Date.now();
  const alive0 = clubs.filter(c => !c.eliminated).length;
  const mult = (1 + PRESSURE_MAX * Math.min(1, roundElapsed / 75)) * (roundTime <= URGENT_SECS ? 1.35 : 1) * (alive0 <= 3 ? 1.2 : 1);
  const fallen = [];

  clubs.forEach(c => {
    if (c.eliminated) return;
    c.x += c.vx * k;
    if (c.x < 10) { c.x = 10; c.vx *= -1; }
    if (c.x > 90) { c.x = 90; c.vx *= -1; }
    const isShielded = now < c.shieldUntil;
    const isLikeFever = now < c.likeFeverUntil;
    setCls(c, 'shielded', isShielded);
    setCls(c, 'like-fever', isLikeFever);
    if (!isShielded) c.y += c.gravity * mult * (isLikeFever ? 0.35 : 1) * k;
    setCls(c, 'in-danger', c.y >= DANGER && c.y < LINE);
    if (c.y >= LINE) fallen.push(c);
    placeNode(c);
  });

  // rebaixa quem encostou na linha, do mais baixo para o mais alto; o último que sobrar é o campeão
  fallen.sort((a, b) => b.y - a.y);
  let alive = alive0;
  for (const c of fallen) {
    if (alive <= 1) { c.y = LINE - 0.5; placeNode(c); break; }
    relegate(c); alive--;
  }
  if (alive === 3 && tensionMsg > 3) { tensionMsg = 3; showBanner('🔥 SÓ 3 NA DISPUTA PELO TÍTULO!'); }
  if (alive === 2 && tensionMsg > 2) {
    tensionMsg = 2; const a = clubs.filter(c => !c.eliminated);
    showBanner(`⚔️ MANO A MANO: ${a[0].id} x ${a[1].id}!`); crowd('cheer', 0.1);
  }
  if (alive <= 1) endRound('last');
}
function relegate(c) {
  c.eliminated = true;
  elimOrder.push(c.id);
  // vai para dentro da zona vermelha, apagado
  c.y = (arenaH * (1 - ZONE_H / 200) + 9) / arenaH * 100;
  setCls(c, 'in-danger', false); setCls(c, 'shielded', false); setCls(c, 'like-fever', false);
  c.el.classList.add('eliminated');
  placeNode(c);
  addChatMessage('VAR / CBF', `${c.name.toUpperCase()} FOI REBAIXADO PARA A SÉRIE B!`, 'relegated');
  showBanner(`🚨 ${c.name.toUpperCase()} CAIU PARA O Z-4!`);
  playTone(140, 'sawtooth', 0.45, 0.12);
  crowd('ooh', 0.13);
  shakeArena();
}

/* ============================ FIM DA RODADA: CAMPEÃO ============================ */
function endRound(reason) {
  if (!roundActive) return;
  roundActive = false;
  playFinalWhistle();
  setTimeout(() => crowd('roar', 0.2), 450);

  const alive = clubs.filter(c => !c.eliminated).sort((a, b) => a.y - b.y);
  const champ = alive[0] || clubs.find(c => c.id === elimOrder[elimOrder.length - 1]);
  if (!champ) return;
  const order = alive.map(c => c.id).concat(elimOrder.slice().reverse()).filter(id => id !== champ.id);
  TITLES[champ.id] = (TITLES[champ.id] || 0) + 1; saveTitles();
  lastChampion = { id: champ.id, reason, round: roundNo, order };

  document.getElementById('champ-crest').src = crestUrl(champ.id);
  document.getElementById('champ-name').textContent = champ.name;
  document.getElementById('champ-round').textContent = `Rodada ${roundNo}`;
  const t = TITLES[champ.id];
  document.getElementById('champ-titles').textContent = `🏆 ${t} ${t === 1 ? 'título' : 'títulos'}`;
  document.getElementById('champ-why').textContent = reason === 'time'
    ? 'Apito final: o mais alto da tabela fica com a taça'
    : 'Último clube fora do Z-4';
  document.getElementById('champ-order').textContent = order.length
    ? `🥈 ${clubName(order[0])}${order[1] ? '   ·   🥉 ' + clubName(order[1]) : ''}` : '';

  // top 3 torcedores que ajudaram o campeão nesta rodada
  const fans = Object.entries(champ.fans).sort((a, b) => b[1] - a[1]).slice(0, 3);
  podiumList.innerHTML = '';
  if (!fans.length) {
    podiumList.innerHTML = '<div class="podium-item fan-empty">O time se segurou sozinho nesta rodada!</div>';
  } else fans.forEach(([u, pts], i) => {
    const row = document.createElement('div');
    row.className = 'podium-item fan-row';
    const ph = safeUrl(userPhotos[u]);
    row.innerHTML = `<span class="fan-pos">${['🥇', '🥈', '🥉'][i]}</span>
      <span class="fan-av">${ph ? `<img src="${esc(ph)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : esc((u.replace(/^@/, '')[0] || '?').toUpperCase())}</span>
      <span class="fan-nm">${esc(u)}</span><span class="fan-pts">${pts} pts</span>`;
    podiumList.appendChild(row);
  });
  // mini ranking de títulos
  const rank = Object.entries(TITLES).filter(e => e[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
  document.getElementById('champ-rank').innerHTML = rank.map(([id, n]) =>
    `<span class="rk${id === champ.id ? ' me' : ''}"><img src="${crestUrl(id)}" alt="${id}">${n}</span>`).join('');

  roundModal.classList.add('show');
  launchConfetti();
  const tok = roundToken;
  let left = AUTO_NEXT;
  nextBtn.textContent = `Próxima Rodada (Auto em ${left}s)`;
  const iv = setInterval(() => {
    if (tok !== roundToken || roundActive) { clearInterval(iv); return; }
    left--;
    if (left > 0) nextBtn.textContent = `Próxima Rodada (Auto em ${left}s)`;
    else { clearInterval(iv); startRound(); }
  }, 1000);
}
const confEl = document.getElementById('confetti');
function launchConfetti() {
  if (!confEl) return;
  confEl.innerHTML = '';
  const cols = ['#fbbf24', '#10b981', '#38bdf8', '#f43f5e', '#ffffff', '#a78bfa'];
  for (let i = 0; i < 36; i++) {
    const p = document.createElement('i');
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = cols[i % cols.length];
    p.style.animationDelay = `${(Math.random() * 1.2).toFixed(2)}s`;
    p.style.animationDuration = `${(2.2 + Math.random() * 1.4).toFixed(2)}s`;
    p.style.setProperty('--r', `${Math.round(Math.random() * 720 - 360)}deg`);
    p.style.setProperty('--dx', `${Math.round(Math.random() * 60 - 30)}px`);
    confEl.appendChild(p);
  }
}
function clearConfetti() { if (confEl) confEl.innerHTML = ''; }

// Chat Bot: SÓ no modo "Só testar (sem live)"
setInterval(() => {
  if (!roundActive || !autoBotActive || !isTest() || isLive()) return;
  const alive = clubs.filter(c => !c.eliminated);
  if (!alive.length) return;
  const pick = alive[Math.floor(Math.random() * alive.length)];
  const user = randomUser();
  const r = Math.random();
  if (r < 0.03) simGiftEvent(user, 'Rosa', 1, Math.random() < 0.4 ? 5 + Math.floor(Math.random() * 8) : 1, pick.id);
  else if (r < 0.42) handleLike(user, 10, pick.id);
  else {
    const phrases = [`Vamo ${pick.id}!`, `${pick.id} não cai!`, `Bora ${pick.name}`, `${pick.id}!!`];
    handleComment(user, phrases[Math.floor(Math.random() * phrases.length)]);
  }
}, 1250);

function gameLoop(t) {
  // física por tempo: k = 1 num quadro de 60 Hz, proporcional em 90/120 Hz ou se travar
  const raw = lastT ? Math.min(50, Math.max(0, t - lastT)) : 1000 / 60;
  lastT = t;
  const dt = raw / 1000 * timeScale;
  updatePhysics(dt * 60, dt);
  requestAnimationFrame(gameLoop);
}
document.addEventListener('visibilitychange', () => { lastT = 0; });

function randomUser() { return SAMPLE_USERS[Math.floor(Math.random() * SAMPLE_USERS.length)]; }

// simulador: presentes passam pelo mesmo caminho dos presentes reais (combo do TikTok incluído)
function simGiftEvent(user, name, coins, count, clubId) {
  const u = user.replace(/^@/, '');
  if (clubId) userTeamAffinity[user] = clubId;
  if (count <= 1) { onGiftRaw({ uniqueId: u, giftName: name, diamondCount: coins, repeatCount: 1, giftType: 2 }); return; }
  let i = 0;
  (function tick() { i++; onGiftRaw({ uniqueId: u, giftName: name, diamondCount: coins, repeatCount: i, repeatEnd: i === count, giftType: 1 }); if (i < count) setTimeout(tick, 110); })();
}
function triggerSimLike() { handleLike(randomUser(), 10, simTargetSelect.value); }
function triggerSimGift(giftName, power, count) {
  const coins = power >= 100 ? Math.max(50, +SET.tierLion || 50) : power >= 40 ? Math.max(10, +SET.tierShield || 10) : 1;
  simGiftEvent(randomUser(), giftName, coins, count || 1, simTargetSelect.value);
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
  if (soundEnabled) { playWhistle(); crowd('cheer', 0.08); }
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

/* ============================ INTEGRAÇÃO COM A LIVE REAL (Euler Stream / TikFinity, via js/live.js) ============================ */
function aliveIds() { return clubs.filter(c => !c.eliminated).map(c => c.id); }
function giftPower(coins) {
  const lion = Math.max(1, +SET.tierLion || 50), shield = Math.max(1, Math.min(lion, +SET.tierShield || 10));
  return coins >= lion ? 100 : coins >= shield ? 40 : 15;
}
window.onTikTokComment = (username, commentText) => handleComment(username, commentText);
window.onTikTokLike = (username, likeCount) => handleLike(username, likeCount);
window.onTikTokGift = (username, giftName, coins) => applyGift(username, String(giftName || 'Presente'), coins, 1, {});

function userLabel(d) {
  const id = String(d.uniqueId || d.nickname || d.userId || '').trim();
  return id ? '@' + id.replace(/^@+/, '') : '';
}
function notePhoto(u, d) { const p = safeUrl(d && d.profilePictureUrl); if (u && p) userPhotos[u] = p; }
function giftNameOf(d) {
  let n = String(d.giftName || '').trim();
  if (!n) n = 'Presente';
  if (/^rose$/i.test(n)) n = 'Rosa';
  return n.length > 18 ? n.slice(0, 17) + '…' : n;
}
const STK = {};   // combos do TikTok (presente em sequência): aplica pela diferença da contagem
function onGiftRaw(d) {
  const user = userLabel(d); if (!user) return;
  notePhoto(user, d);
  const coins = Math.max(1, +d.diamondCount || 1);
  const name = giftNameOf(d);
  const rc = Math.max(1, +d.repeatCount || 1);
  let delta, prev = 0, total = 0;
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
    prev = s.n; s.n = rc; total = rc;
  } else delta = rc;                                                // presente que não faz combo: cada evento vale
  // combo x5/x10/x15/x20 (e de 10 em 10 depois) — como no Luna vs Bolt: só visual
  let combo = 0;
  if (total) {
    for (const th of [5, 10, 15, 20]) if (prev < th && rc >= th) combo = th;
    if (rc > 20 && Math.floor(prev / 10) < Math.floor(rc / 10)) combo = Math.max(combo, Math.floor(rc / 10) * 10);
  }
  applyGift(user, name, coins, Math.min(delta, 10), { photo: userPhotos[user], gpic: safeUrl(d.giftPictureUrl), total: total || 0, combo, cont: prev > 0 });
}
function fmtCount(n) { n = +n || 0; return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1000 ? (n / 1000).toFixed(1) + 'K' : String(n); }
let realViewers = false, liveEverOn = false;
window.FZ4 = {
  onChat(d) { const u = userLabel(d); notePhoto(u, d); if (u && d.comment) window.onTikTokComment(u, String(d.comment)); },
  onLike(d) { const u = userLabel(d); notePhoto(u, d); if (u) window.onTikTokLike(u, Math.max(1, +d.likeCount || 1)); },
  onGift: onGiftRaw,
  onViewers(d) { const n = +d.viewerCount; if (n >= 0 && isFinite(n)) { realViewers = true; document.getElementById('viewer-count').textContent = fmtCount(n); document.getElementById('viewer-wrap').hidden = false; } },
  onLiveChange(on) {
    document.getElementById('viewer-wrap').hidden = on && !realViewers;
    if (on && !liveEverOn) {   // 1ª conexão real: apaga MVP/curtidas que vieram do modo teste
      liveEverOn = true; mvpStats = {}; totalLiveLikes = 0;
      document.getElementById('total-likes-hud').textContent = '0';
      document.getElementById('mvp-name').textContent = '—';
    }
  },
  start() {
    if (started) return; started = true;
    initUIControls(); buildStrip(); startRound(); requestAnimationFrame(gameLoop);
  },
  syncPanel() {
    const g = id => document.getElementById(id);
    g('tierShield').value = SET.tierShield; g('tierLion').value = SET.tierLion;
    g('botOn').checked = autoBotActive; g('soundOn').checked = soundEnabled; tierHint();
  },
  state() {
    return { roundActive, roundTime: Math.ceil(roundTime), round: roundNo, alive: aliveIds(), eliminated: clubs.filter(c => c.eliminated).map(c => c.id),
      likes: totalLiveLikes, pending: pendingGifts.length, champion: lastChampion, titles: Object.assign({}, TITLES),
      cards: gbActive.length, queued: gbQueue.length, fx: fxLive, line: LINE };
  },
  setSpeed(x) { timeScale = Math.max(0.1, Math.min(20, +x || 1)); },   // só para o teste automático
  get clubs() { return clubs; }
};
function tierHint() {
  const s = Math.max(1, +SET.tierShield || 10), l = Math.max(s, +SET.tierLion || 50);
  document.getElementById('tierHint').textContent = `Abaixo de ${s} moedas: impulso (nível Rosa). De ${s} a ${l - 1}: impulso + escudo. ${l} ou mais: impulso + escudo + empurra os rivais pro Z-4. O nome do presente que aparece na tela é o nome real do TikTok.`;
}
function titlesHint() {
  const el = document.getElementById('titlesList'); if (!el) return;
  const r = Object.entries(TITLES).filter(e => e[1] > 0).sort((a, b) => b[1] - a[1]);
  el.textContent = r.length ? r.map(([id, n]) => `${id} ${n}`).join(' · ') : 'Nenhum título ainda.';
}
(function panelWiring() {
  const g = id => document.getElementById(id);
  ['tierShield', 'tierLion'].forEach(id => g(id).addEventListener('input', () => {
    const v = Math.max(1, Math.round(+g(id).value || 0)); if (!isFinite(v)) return; SET[id] = v; saveSet(); tierHint(); buildStrip();
  }));
  g('botOn').addEventListener('change', function () { setBot(this.checked); });
  g('soundOn').addEventListener('change', function () { setSound(this.checked); if (soundEnabled) playWhistle(); });
  g('resetRound').addEventListener('click', () => { if (started) { roundActive = false; roundNo = Math.max(0, roundNo - 1); startRound(); } });
  g('resetMvp').addEventListener('click', () => {
    mvpStats = {}; totalLiveLikes = 0; g('total-likes-hud').textContent = '0'; g('mvp-name').textContent = mvpPlaceholder();
  });
  const rt = g('resetTitles');
  if (rt) rt.addEventListener('click', () => { if (!confirm('Zerar os títulos de todos os clubes?')) return; TITLES = {}; saveTitles(); titlesHint(); });
  g('gear') && g('gear').addEventListener('click', titlesHint);
  setSound(soundEnabled); setBot(autoBotActive); tierHint(); titlesHint();
})();
