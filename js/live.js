/* Fuga do Z-4 — conexão com a live + tela de entrada + painel de Ajustes.
   Copiado do Luna vs Bolt (lvb-v31), na versão já adaptada do Defesa da Muralha (ddm/js/live.js):
   Euler Stream (texto e binário), TikFinity, tela de entrada, painel ⚙, bolinha de conexão, histórico de presentes,
   log de eventos, tela cheia, tela sempre acesa, Sair do jogo.
   Adaptado: os eventos vão para FZ4.onChat / onLike / onGift / onViewers (js/game.js), que chamam
   window.onTikTokComment / onTikTokLike / onTikTokGift do jogo. Chaves de armazenamento com prefixo fz4-. */
'use strict';
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var D = function () { return window.FZ4 || {}; };
  var lastReal = 0;
  function handle(msg) {
    var d = msg.data || {};
    if (msg.event === "chat" || msg.event === "gift" || msg.event === "like" || msg.event === "share") lastReal = performance.now();
    if (msg.event === "chat") call("onChat", d);
    else if (msg.event === "gift") onGift(d);
    else if (msg.event === "like") call("onLike", d);
    else if (msg.event === "follow" || msg.event === "subscribe") call("onFollow", d);
    else if (msg.event === "share") call("onShare", d);
    else if (msg.event === "member") call("onJoin", d);
    else if (msg.event === "roomUser") call("onViewers", d);
  }
  function call(fn, d) { try { var f = D()[fn]; if (f) f(d); } catch (e) { console.error("[fz4] evento", e); } }
  // ---- histórico de presentes (só presentes reais da live; combo registra só o final) ----
  var GH_KEY = "fz4-gifts", gh = []; try { gh = JSON.parse(localStorage.getItem(GH_KEY) || "[]"); } catch (e) { gh = []; }
  function ghEsc(x) { return String(x == null ? "" : x).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function ghRender() {
    var sum = $("ghSum"), list = $("ghList"); if (!sum || !list) return;
    if (!gh.length) { sum.textContent = "Nenhum ainda."; list.innerHTML = ""; return; }
    var coins = 0, byGift = {}; gh.forEach(function (r) { coins += r.c * r.n; byGift[r.g] = (byGift[r.g] || 0) + r.n; });
    var top = Object.keys(byGift).sort(function (a, b) { return byGift[b] - byGift[a]; }).slice(0, 5).map(function (k) { return ghEsc(k) + " x" + byGift[k]; }).join(", ");
    sum.innerHTML = "<b>" + gh.length + "</b> envios · <b>" + coins + "</b> moedas<br>" + top;
    list.innerHTML = gh.slice(-200).reverse().map(function (r) { var dt = new Date(r.t); return dt.toLocaleDateString("pt-BR") + " " + dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) + " · " + ghEsc(r.u) + " · " + ghEsc(r.g) + " x" + r.n + " (" + (r.c * r.n) + " moedas)" + (r.l ? " · @" + ghEsc(r.l) : ""); }).join("<br>");
  }
  function ghLog(d) {
    if (!(eu.on || tfOn)) return;                                   // modo teste/demo não entra
    if (d._sim) return;                                             // presente simulado (bots/teste) nunca entra
    if (Number(d.giftType) === 1 && !d.repeatEnd) return;           // combo: registra só o final
    gh.push({ t: Date.now(), l: eu.user || "", u: d.nickname || d.uniqueId || "?", g: d.giftName || d.giftId || "?", n: Math.max(1, Number(d.repeatCount) || 1), c: Number(d.diamondCount) || 0 });
    if (gh.length > 5000) gh.splice(0, gh.length - 5000);
    try { localStorage.setItem(GH_KEY, JSON.stringify(gh)); } catch (e) {}
    if ($("panel").classList.contains("is-open")) ghRender();
  }
  function onGift(d) { lastReal = performance.now(); try { ghLog(d); } catch (e) {} call("onGift", d); }
  window.FZ4_LIVE = { onGift: onGift, handle: handle, logEvent: function (a, b, c) { logEvent(a, b, c); }, isLive: function () { return eu.on || tfOn; }, user: function () { return eu.user; } };

  // ---- websocket (TikFinity) ----
  var ws = null, wantConn = false, reTimer = null, tfOn = false;
  function updateDot() {
    var on = tfOn || eu.on;
    $("connDot").classList.toggle("is-on", on);
    $("connDot").title = eu.on ? "Conectado à live de @" + eu.user : tfOn ? "Conectado ao TikFinity" : "Desconectado";
    try { if (D().onLiveChange) D().onLiveChange(on); } catch (e) {}
  }
  function setStatus(on, txt) {
    tfOn = on;
    $("status").classList.toggle("is-on", on);
    $("statusText").textContent = txt;
    $("connectBtn").textContent = wantConn ? "Desconectar" : "Conectar ao TikFinity";
    updateDot();
  }
  function connect() {
    clearTimeout(reTimer);
    try { ws = new WebSocket($("wsUrl").value.trim() || "ws://localhost:21213/"); }
    catch (e) { setStatus(false, "Endereço inválido"); return; }
    setStatus(false, "Conectando…");
    ws.onopen = function () { setStatus(true, "Conectado ao TikFinity"); setTestMode(false); };
    ws.onmessage = function (ev) { try { var m = JSON.parse(ev.data); logEvent("TF", String(m.event || "?"), m.data && (m.data.uniqueId ? "@" + m.data.uniqueId : "")); handle(m); } catch (e) {} };
    ws.onclose = function () {
      ws = null;
      if (wantConn && $("autoRe").checked) { setStatus(false, "Desconectado · tentando de novo em 3 s"); reTimer = setTimeout(connect, 3000); }
      else { wantConn = false; setStatus(false, "Desconectado"); }
    };
  }
  $("connectBtn").addEventListener("click", function () {
    if (wantConn) { wantConn = false; clearTimeout(reTimer); if (ws) ws.close(); setStatus(false, "Desconectado"); }
    else { wantConn = true; connect(); }
  });
  (function () {
    var b1 = $("ghCsv"), b2 = $("ghClear");
    if (b1) b1.onclick = function () {
      var rows = [["data", "hora", "live", "quem", "presente", "qtd", "moedas"]].concat(gh.map(function (r) { var dt = new Date(r.t); return [dt.toLocaleDateString("pt-BR"), dt.toLocaleTimeString("pt-BR"), r.l, r.u, r.g, r.n, r.c * r.n]; }));
      var csv = rows.map(function (a) { return a.map(function (x) { return '"' + String(x).replace(/"/g, '""') + '"'; }).join(";"); }).join("\n");
      var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" })); a.download = "presentes-fuga-do-z4.csv"; document.body.appendChild(a); a.click(); a.remove();
    };
    if (b2) b2.onclick = function () { if (confirm("Apagar todo o histórico de presentes?")) { gh = []; try { localStorage.removeItem(GH_KEY); } catch (e) {} ghRender(); } };
    new MutationObserver(function () { if ($("panel").classList.contains("is-open")) ghRender(); }).observe($("panel"), { attributes: true, attributeFilter: ["class"] });
    ghRender();
  })();
  // ---- painel ----
  function togglePanel(open) {
    var p = $("panel"), on = open === undefined ? !p.classList.contains("is-open") : open;
    p.classList.toggle("is-open", on);
    if (on && D().syncPanel) D().syncPanel();
  }
  window.togglePanel = togglePanel;
  $("gear").addEventListener("click", function () { togglePanel(); });
  $("closePanel").addEventListener("click", function () { togglePanel(false); });
  document.addEventListener("keydown", function (e) {
    var t = e.target.tagName;
    if (t === "INPUT" || t === "TEXTAREA" || t === "SELECT" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!$("entry").hidden) return;
    var k = e.key.toLowerCase();
    if (k === "s") togglePanel();
    else if (k === "escape") togglePanel(false);
  });
  function setTestMode(on) { document.body.classList.toggle("is-testmode", !!on); setTimeout(function () { window.dispatchEvent(new Event("resize")); }, 0); }
  window.setTestMode = setTestMode;
  // ---- log de eventos ----
  var LOG = [];
  function logEvent(src, type, summary) {
    var d = new Date(), hh = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2) + ":" + ("0" + d.getSeconds()).slice(-2);
    LOG.push(hh + " · " + src + " · " + type + (summary ? " · " + summary : ""));
    if (LOG.length > 20) LOG.shift();
    if ($("logOn").checked && !logRaf) logRaf = requestAnimationFrame(function () { logRaf = 0; renderLog(); });
  }
  var logRaf = 0;
  function renderLog() {
    var box = $("log"); box.innerHTML = "";
    if (!LOG.length) { var e = document.createElement("p"); e.textContent = "Nenhum evento ainda."; box.appendChild(e); return; }
    LOG.forEach(function (l) { var p = document.createElement("p"); p.textContent = l; p.title = l; box.appendChild(p); });
    box.scrollTop = box.scrollHeight;
  }
  $("logOn").addEventListener("change", function () { $("log").hidden = !this.checked; if (this.checked) renderLog(); });
  // ---- Euler Stream ----
  var eu = { ws: null, on: false, want: false, user: "", key: "", timer: null };
  try { var sv = JSON.parse(localStorage.getItem("fz4-eu") || localStorage.getItem("ddm-eu") || localStorage.getItem("mvmEU") || "{}") || {}; eu.user = String(sv.user || ""); eu.key = String(sv.key || ""); } catch (e) {}
  if (eu.user) $("euUser").value = eu.user;
  if (eu.key) $("euKey").value = eu.key;
  var started = false;
  function get(o, path) { for (var i = 0; i < path.length; i++) { if (o == null) return undefined; o = o[path[i]]; } return o; }
  function entryStatus(txt, kind) {
    var el = $("entryStatus"); el.textContent = txt || "";
    el.classList.toggle("is-err", kind === "err"); el.classList.toggle("is-ok", kind === "ok");
  }
  function euPanel(on, txt) { $("euStatus").classList.toggle("is-on", on); $("euStatusText").textContent = txt; }
  function toast(txt) { var t = $("toast"); if (txt) { t.textContent = txt; t.hidden = false; } else t.hidden = true; }
  function closeKind(ev) {
    var code = ev.code, r = String(ev.reason || "").toLowerCase();
    if ((code >= 4404 && code <= 4406) || /live|offline|not.?found/.test(r)) return ["live", "Você não está ao vivo agora"];
    if (code === 4401 || code === 4403 || /key|auth|forbidden/.test(r)) return ["key", "Chave inválida"];
    return ["fail", "Falha na conexão"];
  }
  function euConnect() {
    clearTimeout(eu.timer);
    if (eu.ws) { eu.ws.onclose = null; try { eu.ws.close(); } catch (e) {} eu.ws = null; }
    var sock;
    try { sock = new WebSocket("wss://ws.eulerstream.com?uniqueId=" + encodeURIComponent(eu.user) + "&apiKey=" + encodeURIComponent(eu.key)); }
    catch (e) { entryStatus("Falha na conexão", "err"); $("euGo").disabled = false; return; }
    sock.binaryType = "arraybuffer";
    try { getDecoder(); } catch (e) {}
    eu.ws = sock;
    euPanel(false, "Conectando…");
    sock.onopen = function () {
      eu.on = true; $("euGo").disabled = false; setTestMode(false);
      try { localStorage.setItem("fz4-eu", JSON.stringify({ user: eu.user, key: eu.key })); } catch (e) {}
      var msg = "Conectado à live de @" + eu.user + " ✅";
      entryStatus(msg, "ok"); euPanel(true, msg); toast(""); updateDot();
      logEvent("EU", "open", "@" + eu.user);
      closeEntry();
    };
    sock.onmessage = euMessage;
    sock.onerror = function () { logEvent("EU", "erro", "WebSocket"); };
    sock.onclose = function (ev) {
      var wasOn = eu.on; eu.ws = null; eu.on = false; updateDot(); $("euGo").disabled = false;
      var k = closeKind(ev);
      logEvent("EU", "close", ev.code + (ev.reason ? " " + ev.reason : ""));
      entryStatus(k[1], "err");
      if (started && eu.want && k[0] !== "key") {
        euPanel(false, k[1] + " · tentando de novo em 5 s");
        toast((wasOn ? "Live desconectada" : k[1]) + " · tentando de novo…");
        eu.timer = setTimeout(euConnect, 5000);
      } else {
        euPanel(false, k[1]);
        if (started) toast(k[1] + " · abra ⚙ para reconectar");
        if (!started) eu.want = false;
      }
    };
  }
  function euMessage(ev) {
    if (typeof ev.data === "string") {
      var j; try { j = JSON.parse(ev.data); } catch (e) { logEvent("EU", "texto inválido", ev.data.slice(0, 40)); return; }
      euDispatch(j);
    } else decodeBinary(ev.data);
  }
  function euDispatch(j) {
    if (!j || typeof j !== "object") return;
    if (Array.isArray(j)) { j.forEach(euDispatch); return; }
    if (Array.isArray(j.messages)) { j.messages.forEach(euDispatch); return; }
    if (j.data && Array.isArray(j.data.messages)) { j.data.messages.forEach(euDispatch); return; }
    try { euEvent(j); } catch (e) { console.warn("Evento ignorado", e, j); }
  }
  window.FZ4_LIVE.dispatch = euDispatch;
  function euEvent(e) {
    var type = String(e.type || e.event || e.method || e.messageType || "").toLowerCase();
    var body = e.data && typeof e.data === "object" ? e.data : e;
    var u = body.user || body;
    var uid = u.uniqueId || u.unique_id || u.displayId;
    var base = {
      uniqueId: uid, userId: u.userId || u.id, nickname: u.nickname || uid,
      profilePictureUrl: u.profilePictureUrl || get(u, ["profilePicture", "url", 0]) || get(u, ["profilePicture", "urls", 0]) || get(u, ["avatarThumb", "urlList", 0]) || get(u, ["avatarThumb", "url_list", 0])
    };
    var who = uid ? "@" + uid : "";
    if (type.indexOf("roomuser") > -1 || type.indexOf("room_user") > -1) {
      var vc = body.viewerCount != null ? body.viewerCount : body.viewer_count != null ? body.viewer_count : body.totalUser;
      if (vc != null) call("onViewers", { viewerCount: Number(vc) });
      return;
    }
    if (type.indexOf("chat") > -1) {
      base.comment = body.comment || body.content || "";
      logEvent("EU", "chat", who + ": " + String(base.comment).slice(0, 40));
      call("onChat", base);
    } else if (type.indexOf("gift") > -1) {
      base.giftName = body.giftName || get(body, ["giftDetails", "giftName"]) || get(body, ["giftDetails", "name"]) || get(body, ["gift", "name"]) || get(body, ["gift", "giftName"]);
      base.giftId = body.giftId || body.gift_id || get(body, ["gift", "id"]) || get(body, ["giftDetails", "id"]);
      base.repeatCount = body.repeatCount || body.repeat_count || 1;
      base.repeatEnd = body.repeatEnd !== undefined && body.repeatEnd !== null ? body.repeatEnd : body.repeat_end;
      base.giftPictureUrl = body.giftPictureUrl || get(body, ["giftDetails", "giftImage", "giftPictureUrl"]) || get(body, ["giftDetails", "icon", "urlList", 0]) || get(body, ["giftDetails", "icon", "url_list", 0]) || get(body, ["giftDetails", "image", "urlList", 0]) || get(body, ["gift", "image", "url_list", 0]) || get(body, ["gift", "image", "urlList", 0]) || get(body, ["gift", "icon", "url_list", 0]) || get(body, ["gift", "icon", "urlList", 0]) || get(body, ["extendedGiftInfo", "image", "url_list", 0]) || get(body, ["extendedGiftInfo", "icon", "url_list", 0]);
      base.giftType = body.giftType || get(body, ["giftDetails", "giftType"]) || get(body, ["gift", "type"]);
      base.diamondCount = body.diamondCount || body.diamond_count || get(body, ["giftDetails", "diamondCount"]) || get(body, ["giftDetails", "diamond_count"]) || get(body, ["gift", "diamondCount"]) || get(body, ["gift", "diamond_count"]) || get(body, ["extendedGiftInfo", "diamond_count"]) || get(body, ["extendedGiftInfo", "diamondCount"]) || 0;
      logEvent("EU", "gift", who + " " + (base.giftName || base.giftId || "?") + " x" + base.repeatCount + (base.repeatEnd ? " (fim)" : ""));
      onGift(base);
    } else if (type.indexOf("like") > -1) {
      base.likeCount = body.likeCount || body.count || 1;
      logEvent("EU", "like", who + " x" + base.likeCount);
      call("onLike", base);
    } else if (type.indexOf("share") > -1) {
      logEvent("EU", "share", who); call("onShare", base);
    } else if (type.indexOf("member") > -1 || type.indexOf("join") > -1) {
      logEvent("EU", "entrou", who); call("onJoin", base);
    } else if (type.indexOf("subscribe") > -1) {
      logEvent("EU", "inscrito", who); call("onFollow", base);
    } else if (type.indexOf("follow") > -1 || type.indexOf("social") > -1) {
      var label = String(body.displayType || get(body, ["common", "displayText", "key"]) || "").toLowerCase();
      if (label.indexOf("share") > -1) { logEvent("EU", "share", who); call("onShare", base); return; }
      if (type.indexOf("follow") === -1 && label && label.indexOf("follow") === -1) { logEvent("EU", "social", who + " " + label); return; }
      logEvent("EU", "follow", who);
      call("onFollow", base);
    } else {
      logEvent("EU", type || "desconhecido", who);
    }
  }
  var decoder = null;
  function getDecoder() {
    if (decoder) return decoder;
    decoder = import("https://esm.sh/@eulerstream/euler-websocket-sdk").then(function (m) {
      var d = m.default || {};
      var fn = m.decode || m.decodeMessage || m.decodeWebSocketMessage || m.deserializeMessage || m.deserializeWebSocketMessage || d.decode || d.decodeMessage || d.deserializeMessage;
      if (typeof fn !== "function") { console.warn("Euler SDK sem função de decode; frames binários ignorados.", Object.keys(m)); logEvent("EU", "binário", "sem decoder, ignorado"); return null; }
      return fn;
    }).catch(function (err) { console.warn("Falha ao carregar decoder do Euler SDK; frames binários ignorados.", err); logEvent("EU", "binário", "decoder indisponível, ignorado"); return null; });
    return decoder;
  }
  function decodeBinary(buf) {
    getDecoder().then(function (fn) {
      if (!fn) return;
      try { Promise.resolve(fn(new Uint8Array(buf))).then(euDispatch, function (e) { console.warn("Decode falhou", e); }); }
      catch (e) { console.warn("Decode falhou", e); }
    });
  }
  // ---- tela de entrada ----
  function goFull() {
    try {
      var d = document, el = d.documentElement;
      if (d.fullscreenElement || d.webkitFullscreenElement) return;
      var r = el.requestFullscreen ? el.requestFullscreen({ navigationUI: "hide" }) : (el.webkitRequestFullscreen && el.webkitRequestFullscreen());
      if (r && r.catch) r.catch(function () {});
    } catch (e) {}
  }
  var idleT = 0;
  function wakeUI() {
    document.body.classList.remove("ui-idle");
    clearTimeout(idleT);
    idleT = setTimeout(function () { if (started) document.body.classList.add("ui-idle"); }, 4000);
  }
  document.addEventListener("pointerdown", function () { if (started) goFull(); wakeUI(); }, { passive: true });
  // ---- tela sempre acesa durante a live ----
  var wakeLock = null;
  function keepAwake() { try { if (navigator.wakeLock && !wakeLock && !document.hidden) navigator.wakeLock.request("screen").then(function (l) { wakeLock = l; l.addEventListener("release", function () { wakeLock = null; }); }).catch(function () {}); } catch (e) {} }
  document.addEventListener("visibilitychange", function () { if (!document.hidden && started) { keepAwake(); } });
  document.addEventListener("pointerdown", function () { if (started) keepAwake(); }, { passive: true });
  function closeEntry() {
    $("entry").hidden = true; document.body.classList.remove("is-entry"); started = true;
    goFull(); wakeUI(); keepAwake();
    if (D().start) D().start();
  }
  window.closeEntry = closeEntry;
  document.getElementById("quitGame").addEventListener("click", function () {
    if (!confirm("Sair do jogo?")) return;
    try { if (eu.ws) { eu.want = false; eu.ws.close(); } if (ws) { wantConn = false; ws.close(); } } catch (e) {}
    try { window.close(); } catch (e) {}
    setTimeout(function () { try { location.replace("about:blank"); } catch (e) {} }, 300);
  });
  function openEntry() {
    togglePanel(false);
    $("entry").hidden = false; document.body.classList.add("is-entry");
    $("euUser").value = eu.user; if (eu.key) $("euKey").value = eu.key;
    if (eu.user && eu.key) $("euGo").focus(); else $("euUser").focus();
  }
  $("euUser").addEventListener("input", function () { var v = this.value.replace(/^\s*@+/, ""); if (v !== this.value) this.value = v; });
  $("eye").addEventListener("click", function () {
    var k = $("euKey"), show = k.type === "password";
    k.type = show ? "text" : "password";
    this.setAttribute("aria-pressed", show); this.setAttribute("aria-label", show ? "Ocultar chave" : "Mostrar chave");
  });
  $("entryForm").addEventListener("submit", function (e) {
    e.preventDefault(); if (window.audioUnlock) audioUnlock();
    var user = $("euUser").value.trim().replace(/^@+/, ""), key = $("euKey").value.trim();
    if (!user || !key) { entryStatus("Preencha seu @ e a chave da API.", "err"); return; }
    eu.user = user; eu.key = key; eu.want = true;
    $("euGo").disabled = true; entryStatus("Conectando…");
    euConnect();
  });
  $("justTest").addEventListener("click", function () {
    if (window.audioUnlock) audioUnlock(); setTestMode(true); closeEntry();   // simulador + Chat Bot só neste modo
  });
  $("useTf").addEventListener("click", function () {
    if (window.audioUnlock) audioUnlock(); closeEntry(); togglePanel(true);
    setTimeout(function () { $("tfSec").scrollIntoView({ block: "start" }); $("connectBtn").focus({ preventScroll: true }); }, 320);
  });
  $("reopenEntry").addEventListener("click", openEntry);
  setStatus(false, "Desconectado");
  // botão discreto 🤖 (igual ao Luna vs Bolt): liga/desliga o Chat Bot do modo teste
  (function () {
    var b = $("simBtn"), s = $("auto-bot-status"); if (!b || !s) return;
    b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); s.click(); });
  })();
  if (new URLSearchParams(location.search).has("teste")) setTimeout(function () { $("justTest").click(); }, 50);
})();
