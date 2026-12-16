// ================================================================
//  LIGHTS OUT — PewPlay (originale PewPlay, revisionato 14/12/2026)
//  Mantenuti: pannelli 5x5 e 7x7, livelli infiniti generati con lo
//  stesso seed (stessi livelli di prima), stelle 3/2/1 con par e
//  par+3, hint che costa 1 mossa, undo, chiavi vecchie
//  lights-out:size/lv-<taglia>/stars-<taglia>/played/muted.
//  Nuovi: guscio pp-start/pp-panel, tavola DOM accessibile
//  (acceso = stella, spento = anello, mai solo colore), tema
//  chiaro/scuro, Continue con salvataggio automatico, selezione
//  livelli sbloccati, tastiera completa, pausa vera.
//  Fix: par ora esatto (minimo vero su GF(2) enumerando il nucleo;
//  prima la soluzione particolare poteva sovrastimarlo), hint
//  ripetuto sulla stessa posizione non costa di nuovo, undo con
//  pulsante e con Z si comportano uguale (prima il pulsante
//  aggiungeva una mossa, Z no).
// ================================================================
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var startEl = $('start'), overlayEl = $('overlay'), hudEl = $('hud-mode'),
      scoreEl = $('scoreboard'), pauseBtn = $('btn-pause'), barEl = $('bar'), msgEl = $('msg'),
      srEl = $('sr-status'), stageEl = $('stage'), boardEl = $('board'),
      levelGridEl = $('level-grid');
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var SIZES = [
    { label: '5 × 5', n: 5 },
    { label: '7 × 7', n: 7 }
  ];

  // ── salvataggi (prefisso gioco; vecchie chiavi intatte) ──
  var store = {
    get: function (k, fb) {
      try { var v = localStorage.getItem('lights-out:' + k); return v === null ? fb : JSON.parse(v); }
      catch (e) { return fb; }
    },
    set: function (k, v) { try { localStorage.setItem('lights-out:' + k, JSON.stringify(v)); } catch (e) { /* pieno */ } },
    del: function (k) { try { localStorage.removeItem('lights-out:' + k); } catch (e) { /* ok */ } }
  };
  var muted = !!store.get('muted', false);

  // ── audio da codice ──
  var ac = null;
  function tone(freq, dur, type, vol, slideTo) {
    if (muted) return;
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      var o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(vol || 0.08, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur);
    } catch (e) { /* niente audio */ }
  }
  function winSound() { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { tone(f, 0.22, 'triangle', 0.1); }, i * 120); }); }

  // ── stato ──
  var sizeIdx = 0, N = 5, level = 1, on = [], moves = 0, par = 0;
  var history = [], hintCell = -1, hintKey = '', time = 0, cursor = 0;
  var state = 'menu'; // menu | playing | paused | over
  var overlayKind = ''; // pause | win | levels
  var msgTimer = 0, suppressSave = false, resetArmed = false;
  var cells = [];

  var fmt = function (s) { return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
  var litCount = function () { return on.reduce(function (a, b) { return a + b; }, 0); };
  var coord = function (i) { return 'row ' + (Math.floor(i / N) + 1) + ', column ' + (i % N + 1); };

  // rng identico all'originale (art.js): stessi livelli con lo stesso seed
  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function press(b, i) {
    var x = i % N, y = Math.floor(i / N);
    b[i] ^= 1;
    if (x > 0) b[i - 1] ^= 1;
    if (x < N - 1) b[i + 1] ^= 1;
    if (y > 0) b[i - N] ^= 1;
    if (y < N - 1) b[i + N] ^= 1;
  }
  // Soluzione di peso minimo su GF(2): eliminazione di Gauss-Jordan
  // piu' enumerazione del nucleo (dimensione 2 sul 5x5, 0 sul 7x7).
  function solveExact(b) {
    var M = N * N, i, j, r, c;
    var rows = [];
    for (i = 0; i < M; i++) { var t = new Uint8Array(M); press(t, i); rows.push(t); }
    var eq = [];
    for (j = 0; j < M; j++) {
      var row = new Uint8Array(M + 1);
      for (i = 0; i < M; i++) row[i] = rows[i][j];
      row[M] = b[j];
      eq.push(row);
    }
    var where = new Array(M).fill(-1);
    r = 0;
    for (c = 0; c < M && r < M; c++) {
      var sel = -1;
      for (i = r; i < M; i++) if (eq[i][c]) { sel = i; break; }
      if (sel < 0) continue;
      var tmp = eq[r]; eq[r] = eq[sel]; eq[sel] = tmp;
      where[c] = r;
      for (i = 0; i < M; i++) {
        if (i !== r && eq[i][c]) for (j = c; j <= M; j++) eq[i][j] ^= eq[r][j];
      }
      r++;
    }
    for (i = r; i < M; i++) if (eq[i][M]) return null;
    var base = new Uint8Array(M);
    for (c = 0; c < M; c++) if (where[c] >= 0) base[c] = eq[where[c]][M];
    var basis = [];
    for (c = 0; c < M; c++) {
      if (where[c] >= 0) continue;
      var v = new Uint8Array(M);
      v[c] = 1;
      for (j = 0; j < M; j++) if (where[j] >= 0 && eq[where[j]][c]) v[j] = 1;
      basis.push(v);
    }
    var best = null, bestWeight = Infinity;
    var combos = 1 << Math.min(basis.length, 20);
    for (var mask = 0; mask < combos; mask++) {
      var x = base.slice(), w = 0;
      for (i = 0; i < basis.length; i++) {
        if (mask & (1 << i)) for (j = 0; j < M; j++) x[j] ^= basis[i][j];
      }
      for (j = 0; j < M; j++) w += x[j];
      if (w < bestWeight) { bestWeight = w; best = x; }
    }
    var presses = [];
    for (j = 0; j < M; j++) if (best[j]) presses.push(j);
    return { presses: presses, par: bestWeight };
  }

  function generate(lv) {
    N = SIZES[sizeIdx].n;
    var r = rng(lv * 7919 + sizeIdx * 131);
    on = new Array(N * N).fill(0);
    var presses = Math.min(N * N - 2, 3 + Math.floor(lv * 0.6));
    var picked = {};
    var count = 0;
    while (count < presses) {
      var i = Math.floor(r() * N * N);
      if (!picked[i]) { picked[i] = 1; count++; }
    }
    Object.keys(picked).forEach(function (k) { press(on, +k); });
    if (!on.some(Boolean)) press(on, Math.floor(N * N / 2));
    par = solveExact(on).par;
  }

  // ── tavola DOM ──
  function buildBoard() {
    boardEl.innerHTML = '';
    boardEl.style.gridTemplateColumns = 'repeat(' + N + ', 1fr)';
    boardEl.style.gridTemplateRows = 'repeat(' + N + ', 1fr)';
    cells = [];
    for (var i = 0; i < N * N; i++) {
      (function (i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'cell dark';
        b.dataset.i = i;
        b.tabIndex = i === cursor ? 0 : -1;
        b.addEventListener('click', function () { cursor = i; pressCell(i); });
        b.addEventListener('focus', function () { cursor = i; syncTab(); });
        boardEl.appendChild(b);
        cells.push(b);
      })(i);
    }
    render();
  }
  function syncTab() {
    cells.forEach(function (b, i) { b.tabIndex = i === cursor ? 0 : -1; });
  }
  function render() {
    cells.forEach(function (b, i) {
      var lit = !!on[i];
      b.className = 'cell ' + (lit ? 'lit' : 'dark') + (i === hintCell ? ' hint' : '');
      b.textContent = lit ? '★' : '○';
      b.setAttribute('aria-label', 'Button ' + coord(i) + ', ' + (lit ? 'lit' : 'dark') +
        (i === hintCell ? ', suggested by the hint' : '') + '. Press to flip it and its neighbours.');
      b.setAttribute('aria-pressed', lit ? 'true' : 'false');
    });
    updateHud();
  }
  function updateHud() {
    $('hud-level').textContent = 'Level ' + level + ' · ' + SIZES[sizeIdx].label.replace(/ /g, '');
    $('hud-moves').textContent = moves;
    $('hud-par').textContent = 'PAR ' + par;
    $('hud-lit').textContent = '★ ' + litCount() + ' lit';
    $('hud-time').textContent = fmt(time);
    $('btn-undo').disabled = !history.length || state !== 'playing';
    $('btn-hint').disabled = state !== 'playing';
    $('btn-restart').disabled = state !== 'playing' || (!moves && !history.length);
  }
  function announce(text) { srEl.textContent = text; }
  function showMsg(text) {
    msgEl.textContent = text;
    msgEl.classList.remove('hidden');
    clearTimeout(msgTimer);
    msgTimer = setTimeout(function () { msgEl.classList.add('hidden'); }, 3400);
  }

  // ── salvataggio automatico / Continue ──
  function save() {
    if (suppressSave || state === 'menu' || state === 'over') return;
    store.set('save', {
      sizeIdx: sizeIdx, level: level, on: on.slice(), moves: moves, par: par,
      time: Math.floor(time),
      history: history.slice(-80).map(function (h) { return { on: h.on.slice(), moves: h.moves }; })
    });
  }
  function loadSave() {
    var sv = store.get('save', null);
    if (!sv || (sv.sizeIdx !== 0 && sv.sizeIdx !== 1)) return null;
    var n = SIZES[sv.sizeIdx].n;
    if (!Array.isArray(sv.on) || sv.on.length !== n * n || !sv.on.some(Boolean)) return null;
    return sv;
  }

  function enterGame() {
    state = 'playing';
    overlayKind = '';
    startEl.classList.add('hidden');
    overlayEl.classList.add('hidden');
    hudEl.classList.remove('hidden');
    scoreEl.classList.remove('hidden');
    pauseBtn.classList.remove('hidden');
    barEl.classList.remove('hidden');
    stageEl.classList.remove('hidden');
    buildBoard();
  }
  function startLevel(lv, countPlayed) {
    level = Math.max(1, lv | 0);
    generate(level);
    moves = 0; history = []; hintCell = -1; hintKey = ''; time = 0; cursor = 0;
    store.set('size', sizeIdx);
    if (countPlayed) store.set('played', store.get('played', 0) + 1);
    enterGame();
    save();
    announce('Level ' + level + ' on the ' + SIZES[sizeIdx].label + ' panel. ' +
      litCount() + ' lights on, par ' + par + ' moves. Turn every light off.');
  }
  function continueGame() {
    var sv = loadSave();
    if (!sv) return;
    sizeIdx = sv.sizeIdx;
    level = sv.level;
    N = SIZES[sizeIdx].n;
    on = sv.on.slice();
    moves = sv.moves || 0;
    time = sv.time || 0;
    history = (sv.history || []).filter(function (h) { return h && Array.isArray(h.on) && h.on.length === N * N; });
    par = sv.par || solveExact(on).par; // par del livello salvato con la partita
    hintCell = -1; hintKey = ''; cursor = 0;
    store.set('played', store.get('played', 0) + 1);
    enterGame();
    announce('Continued level ' + level + '. ' + litCount() + ' lights on, ' + moves + ' moves so far.');
  }

  function pressCell(i) {
    if (state !== 'playing') return;
    history.push({ on: on.slice(), moves: moves });
    if (history.length > 200) history.shift();
    press(on, i);
    moves++;
    hintCell = -1;
    tone(on[i] ? 520 : 330, 0.06, 'square', 0.045);
    render();
    if (!on.some(Boolean)) { win(); return; }
    announce(litCount() + ' lights still on. ' + moves + ' moves, par ' + par + '.');
    save();
  }
  function undo() {
    if (state !== 'playing' || !history.length) return;
    var h = history.pop();
    on = h.on.slice();
    moves = h.moves;
    hintCell = -1;
    tone(262, 0.07, 'triangle', 0.06);
    render();
    showMsg('Press taken back. ' + litCount() + ' lights on, ' + moves + ' moves.');
    announce('Undone. ' + litCount() + ' lights on.');
    save();
  }
  function hint() {
    if (state !== 'playing') return;
    var sol = solveExact(on);
    if (!sol || !sol.presses.length) return;
    var key = on.join('');
    hintCell = sol.presses[0];
    if (key !== hintKey) {
      hintKey = key;
      moves += 1;
      showMsg('Hint: press ' + coord(hintCell) + ' (★ ringed). It cost 1 move; ' +
        sol.par + ' presses can finish from here.');
    } else {
      showMsg('Same hint: press ' + coord(hintCell) + '. No extra cost.');
    }
    tone(880, 0.09, 'sine', 0.06);
    render();
    announce('Hint: press the button at ' + coord(hintCell) + '.');
    save();
  }
  function restart() {
    if (state !== 'playing' && state !== 'paused') return;
    var lv = level;
    startLevel(lv, false);
    showMsg('Level ' + lv + ' restarted. Par ' + par + ' moves.');
  }

  function win() {
    state = 'over';
    var stars = moves <= par ? 3 : moves <= par + 3 ? 2 : 1;
    var key = 'stars-' + sizeIdx;
    var all = store.get(key, {});
    var prevBest = all[level] || 0;
    all[level] = Math.max(prevBest, stars);
    store.set(key, all);
    store.set('lv-' + sizeIdx, Math.max(store.get('lv-' + sizeIdx, 1), level + 1));
    store.del('save');
    winSound();
    confetti();
    announce('Level ' + level + ' cleared in ' + moves + ' moves. ' + stars + ' of 3 stars.');
    updateHud();
    setTimeout(function () { showWin(stars, prevBest); }, reduced ? 0 : 650);
  }
  function confetti() {
    if (reduced) return;
    var box = $('confetti');
    box.innerHTML = '';
    var colors = ['#ffcf4a', '#6fe0ff', '#ff8a5c', '#8bd450', '#f2e3c2'];
    for (var i = 0; i < 42; i++) {
      var s = document.createElement('span');
      s.style.left = Math.random() * 100 + 'vw';
      s.style.background = colors[i % colors.length];
      s.style.animationDuration = 1.6 + Math.random() * 1.4 + 's';
      s.style.animationDelay = Math.random() * 0.35 + 's';
      box.appendChild(s);
    }
    setTimeout(function () { box.innerHTML = ''; }, 3600);
  }

  // ── pannelli ──
  function showOverlay(kind, eyebrow, title, text, primary, secondary) {
    overlayKind = kind;
    $('ov-title').textContent = eyebrow;
    $('ov-name').textContent = title;
    $('ov-text').textContent = text;
    var p = $('ov-primary'), s = $('ov-secondary');
    p.textContent = primary.label;
    p.onclick = primary.onClick;
    if (secondary) {
      s.classList.remove('hidden');
      s.textContent = secondary.label;
      s.onclick = secondary.onClick;
    } else {
      s.classList.add('hidden');
      s.onclick = null;
    }
    levelGridEl.classList.toggle('hidden', kind !== 'levels');
    overlayEl.classList.remove('hidden');
    p.focus();
  }
  function hideOverlay() {
    overlayEl.classList.add('hidden');
    overlayKind = '';
  }
  function pause() {
    if (state !== 'playing') return;
    state = 'paused';
    save();
    showOverlay('pause', 'Paused', 'Lights Out',
      'Level ' + level + ' · ' + moves + ' moves · par ' + par + ' · ' + litCount() + ' lights on · ' + fmt(time) + '.',
      { label: 'Resume', onClick: resume },
      { label: 'Restart level', onClick: restart });
    updateHud();
  }
  function resume() {
    if (state !== 'paused') return;
    state = 'playing';
    hideOverlay();
    updateHud();
    if (cells[cursor]) cells[cursor].focus();
  }
  function showWin(stars, prevBest) {
    var starText = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    showOverlay('win', 'Level ' + level + ' cleared', starText,
      moves + (moves === 1 ? ' move' : ' moves') + ' · par ' + par + ' · ' + fmt(time) +
      (stars === 3 ? ' — perfect, par matched!' : stars === 2 ? ' — close to par.' : ' — cleared. Par is ' + par + ' moves.') +
      (prevBest && stars > prevBest ? ' New best for this level.' : ''),
      { label: 'Next level', onClick: function () { startLevel(level + 1, false); } },
      { label: 'Replay level', onClick: function () { startLevel(level, false); } });
  }
  function showLevels() {
    if (state === 'playing') state = 'paused';
    resetArmed = false;
    var unlocked = Math.max(store.get('lv-' + sizeIdx, 1), level);
    var all = store.get('stars-' + sizeIdx, {});
    levelGridEl.innerHTML = '';
    for (var lv = 1; lv <= unlocked; lv++) {
      (function (lv) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'level-btn' + (lv === level ? ' current' : '');
        var st = all[lv] || 0;
        b.innerHTML = lv + '<small>' + ('★'.repeat(st) + '☆'.repeat(3 - st)) + '</small>';
        b.setAttribute('aria-label', 'Play level ' + lv + (st ? ', ' + st + ' of 3 stars' : ', not cleared yet'));
        b.addEventListener('click', function () { startLevel(lv, false); });
        levelGridEl.appendChild(b);
      })(lv);
    }
    showOverlay('levels', SIZES[sizeIdx].label + ' panel', 'Levels',
      'Levels up to ' + unlocked + ' are unlocked. Stars are kept per level.',
      { label: 'Back to level ' + level, onClick: resume },
      {
        label: 'Restart progress…',
        onClick: function () {
          if (!resetArmed) {
            resetArmed = true;
            $('ov-secondary').textContent = 'Tap again to erase ' + SIZES[sizeIdx].label + ' progress';
            return;
          }
          store.set('lv-' + sizeIdx, 1);
          store.set('stars-' + sizeIdx, {});
          store.del('save');
          startLevel(1, false);
          showMsg(SIZES[sizeIdx].label + ' progress restarted from level 1.');
        }
      });
    var cur = levelGridEl.querySelector('.current');
    if (cur) cur.scrollIntoView({ block: 'center' });
  }
  function toMenu() {
    if (state === 'playing' || state === 'paused') save();
    state = 'menu';
    hideOverlay();
    hudEl.classList.add('hidden');
    scoreEl.classList.add('hidden');
    pauseBtn.classList.add('hidden');
    barEl.classList.add('hidden');
    stageEl.classList.add('hidden');
    msgEl.classList.add('hidden');
    startEl.classList.remove('hidden');
    refreshStart();
  }
  function refreshStart() {
    var sv = loadSave();
    var btn = $('btn-continue');
    if (sv) {
      btn.classList.remove('hidden');
      btn.textContent = 'Continue ' + SIZES[sv.sizeIdx].label + ' — level ' + sv.level +
        ', ' + (sv.moves || 0) + ' moves';
    } else {
      btn.classList.add('hidden');
    }
    var parts = SIZES.map(function (s, i) {
      var all = store.get('stars-' + i, {});
      var stars = Object.values(all).reduce(function (a, b) { return a + b; }, 0);
      return s.label + ': level ' + store.get('lv-' + i, 1) + ', ' + stars + ' ★';
    });
    $('record').textContent = parts.join('  ·  ');
    $('btn-size-0').textContent = 'Play 5 × 5 · level ' + store.get('lv-0', 1);
    $('btn-size-1').textContent = 'Play 7 × 7 · level ' + store.get('lv-1', 1);
  }

  // ── input ──
  $('btn-size-0').addEventListener('click', function () { sizeIdx = 0; startLevel(store.get('lv-0', 1), true); });
  $('btn-size-1').addEventListener('click', function () { sizeIdx = 1; startLevel(store.get('lv-1', 1), true); });
  $('btn-continue').addEventListener('click', continueGame);
  $('btn-undo').addEventListener('click', undo);
  $('btn-hint').addEventListener('click', hint);
  $('btn-restart').addEventListener('click', restart);
  $('btn-levels').addEventListener('click', showLevels);
  $('btn-pause').addEventListener('click', pause);
  $('ov-menu').addEventListener('click', toMenu);
  var soundBtn = $('btn-sound');
  function syncSound() {
    soundBtn.setAttribute('aria-pressed', muted ? 'false' : 'true');
    soundBtn.setAttribute('aria-label', muted ? 'Sound off' : 'Sound on');
  }
  soundBtn.addEventListener('click', function () {
    muted = !muted;
    store.set('muted', muted);
    syncSound();
    if (!muted) tone(660, 0.08, 'sine', 0.06);
  });
  syncSound();

  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Escape' && fsElement()) return; // Esc leaves fullscreen, no pause
    var code = e.code;
    if (code === 'KeyM') {
      muted = !muted; store.set('muted', muted); syncSound();
      return;
    }
    if (state === 'paused' || state === 'over') {
      if (code === 'Escape' || code === 'KeyP') {
        if (overlayKind === 'pause' || overlayKind === 'levels') resume();
      }
      return;
    }
    if (state !== 'playing') return;
    if (code === 'Escape' || code === 'KeyP') { e.preventDefault(); pause(); return; }
    if (code === 'KeyZ' || code === 'Backspace') { e.preventDefault(); undo(); return; }
    if (code === 'KeyH') { e.preventDefault(); hint(); return; }
    if (code === 'KeyR') { e.preventDefault(); restart(); return; }
    var d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -N, ArrowDown: N }[code];
    if (d !== undefined) {
      e.preventDefault();
      var n = cursor + d;
      if (n >= 0 && n < N * N && !(Math.abs(d) === 1 && Math.floor(n / N) !== Math.floor(cursor / N))) {
        cursor = n;
        syncTab();
        if (cells[cursor]) cells[cursor].focus();
      }
      return;
    }
    if ((code === 'Space' || code === 'Enter') && !(document.activeElement && document.activeElement.classList.contains('cell'))) {
      e.preventDefault();
      pressCell(cursor);
    }
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state === 'playing') pause();
  });
  window.addEventListener('blur', function () {
    if (state === 'playing') pause();
  });

  // tempo: avanza solo in partita (pausa davvero congelata)
  var lastTick = Date.now();
  setInterval(function () {
    var now = Date.now();
    if (state === 'playing') {
      time += (now - lastTick) / 1000;
      $('hud-time').textContent = fmt(time);
    }
    lastTick = now;
  }, 250);


  // ── fullscreen: red button in-game, also in the menu ──
  // iPhone Safari has no element fullscreen: button stays hidden.
  // If the request is refused (iframe without allowfullscreen) it hides.
  var btnFs = $('btn-fullscreen');
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    var el = document.documentElement;
    return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
              (el.requestFullscreen || el.webkitRequestFullscreen));
  }
  function syncFs() { btnFs.setAttribute('aria-label', fsElement() ? 'Exit fullscreen' : 'Enter fullscreen'); }
  if (!fsSupported()) btnFs.classList.add('hidden');
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  btnFs.addEventListener('click', function () {
    try {
      var pr;
      if (fsElement()) pr = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen();
      else {
        var el = document.documentElement;
        pr = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen();
      }
      if (pr && pr.catch) pr.catch(function () { btnFs.classList.add('hidden'); });
    } catch (err) { btnFs.classList.add('hidden'); }
    btnFs.blur();
  });

  // ── avvio ──
  sizeIdx = store.get('size', 0) === 1 ? 1 : 0;
  N = SIZES[sizeIdx].n;
  refreshStart();

  // gancio per screenshot e prove headless (non salva, non conta partite)
  function arrange(n) {
    suppressSave = true;
    if (n === 1) { sizeIdx = 0; level = 7; generate(7); moves = 3; }
    else if (n === 2) { sizeIdx = 1; level = 12; generate(12); moves = 9; }
    else { sizeIdx = 0; level = 23; generate(23); moves = 1; }
    history = []; hintCell = -1; hintKey = ''; time = 42; cursor = 0;
    enterGame();
    if (n === 3) { hintCell = solveExact(on).presses[0]; render(); }
    suppressSave = false;
  }
  window.__lights = {
    arrange: arrange,
    state: function () {
      return {
        state: state, sizeIdx: sizeIdx, N: N, level: level, moves: moves,
        par: par, lit: litCount(), on: on.slice(), hintCell: hintCell,
        history: history.length, time: Math.floor(time)
      };
    },
    solve: function () { return solveExact(on); }
  };
})();
