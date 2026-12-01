// ================================================================
//  LIGHTS OUT — PewPlay
//  @bg #14161c
//  @accent #ffcf4a
//  @files art.js
//  Pannello di pulsanti luminosi: premerne uno inverte lui e i vicini.
//  Spegni tutto con meno mosse possibile. 100 livelli, 5×5 e 7×7.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store } = PP;
  const A = PP.art;

  const GAME_ID = 'lights-out';
  const SIZES = [{ label: '5 × 5', desc: 'The classic panel', n: 5 }, { label: '7 × 7', desc: 'A bigger, trickier panel', n: 7 }];

  let sizeIdx = 0;
  let N, on, level, moves, par, solvedT, hintCell, glow, history, time;
  let geo = {}, btns = {};

  function press(b, i) {
    const x = i % N, y = (i / N) | 0;
    b[i] ^= 1;
    if (x > 0) b[i - 1] ^= 1; if (x < N - 1) b[i + 1] ^= 1;
    if (y > 0) b[i - N] ^= 1; if (y < N - 1) b[i + N] ^= 1;
  }
  // risolve su GF(2): restituisce l'elenco minimo di pulsanti (o null)
  function solve(b) {
    const M = N * N, rows = [];
    for (let i = 0; i < M; i++) { const r = new Uint8Array(M + 1); const t = new Uint8Array(M); press(t, i); for (let j = 0; j < M; j++) r[j] = t[j]; rows.push(r); }
    // trasposta: la riga j dice quali pulsanti influenzano la cella j
    const eq = [];
    for (let j = 0; j < M; j++) { const r = new Uint8Array(M + 1); for (let i = 0; i < M; i++) r[i] = rows[i][j]; r[M] = b[j]; eq.push(r); }
    const where = new Array(M).fill(-1);
    let row = 0;
    for (let col = 0; col < M && row < M; col++) {
      let sel = -1; for (let r = row; r < M; r++) if (eq[r][col]) { sel = r; break; }
      if (sel < 0) continue;
      [eq[row], eq[sel]] = [eq[sel], eq[row]];
      where[col] = row;
      for (let r = 0; r < M; r++) if (r !== row && eq[r][col]) for (let k = col; k <= M; k++) eq[r][k] ^= eq[row][k];
      row++;
    }
    for (let r = row; r < M; r++) if (eq[r][M]) return null;
    const x = new Uint8Array(M);
    for (let c = 0; c < M; c++) if (where[c] >= 0) x[c] = eq[where[c]][M];
    return [...x.keys()].filter(i => x[i]);
  }

  function load(lv) {
    level = lv; N = SIZES[sizeIdx].n;
    const r = A.rng(lv * 7919 + sizeIdx * 131);
    on = new Uint8Array(N * N);
    const presses = Math.min(N * N - 2, 3 + Math.floor(lv * 0.6));
    const picked = new Set();
    while (picked.size < presses) picked.add(Math.floor(r() * N * N));
    for (const i of picked) press(on, i);
    if (!on.some(Boolean)) press(on, (N * N) >> 1);
    par = Math.min(picked.size, solve(on).length);
    moves = 0; solvedT = 0; hintCell = -1; history = []; time = 0;
    glow = Array.from(on, v => v);
  }
  function start() {
    N = SIZES[sizeIdx].n;
    load(store.get(`lv-${sizeIdx}`, 1));
    store.set('played', store.get('played', 0) + 1);
  }
  function tap(i) {
    if (solvedT) return;
    history.push(on.slice());
    press(on, i); moves++; hintCell = -1;
    sfx.tone(on[i] ? 520 : 330, 0.05, 'square', 0.05); sfx.noise(0.02, 0.05, 4000);
    if (!on.some(Boolean)) win();
  }
  function win() {
    solvedT = 0.001;
    const stars = moves <= par ? 3 : moves <= par + 3 ? 2 : 1;
    const key = `stars-${sizeIdx}`, all = store.get(key, {});
    all[level] = Math.max(all[level] || 0, stars); store.set(key, all);
    store.set(`lv-${sizeIdx}`, Math.max(store.get(`lv-${sizeIdx}`, 1), level + 1));
    sfx.win();
    PP.game.overDelay = 1200;
    PP.result({ title: `Level ${level} cleared`, score: '★'.repeat(stars) + '☆'.repeat(3 - stars), label: stars === 3 ? 'perfect!' : `par is ${par} moves`, record: false,
      stats: [{ label: 'Moves', value: moves }, { label: 'Par', value: par }],
      buttons: [{ label: 'Next level', onClick: () => { PP.hideMenu(); PP.state = 'playing'; load(level + 1); } }] });
  }

  // ── DISEGNO ─────────────────────────────────────
  function layout() {
    const W = PP.W, H = PP.H, top = 60, side = W / H > 1.3;
    const k = 1 + 0.7 / N;
    const size = Math.min((side ? W - 280 : W - 30) / k, (H - top - (side ? 24 : 100)) / k, 620);
    geo = { W, H, size, x0: (W - size) / 2, y0: top + (H - top - (side ? 24 : 100) - size) / 2, side };
    geo.c = size / N;
  }
  function draw(ctx, W, H) {
    if (!N) N = SIZES[sizeIdx].n;
    layout();
    ctx.fillStyle = '#121418'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = A.pat(ctx, 'leather', { color: '#1d2027', seed: 3 }); ctx.fillRect(0, 0, W, H);
    A.vignette(ctx, W, H, 0.7);
    const { x0, y0, size, c } = geo;
    // pannello in metallo spazzolato con viti
    const m = c * 0.35;
    A.drop(ctx, 30, 14, 0.7, () => { ctx.fillStyle = '#7d858f'; ctx.beginPath(); ctx.roundRect(x0 - m, y0 - m, size + 2 * m, size + 2 * m, 18); ctx.fill(); });
    ctx.save(); ctx.beginPath(); ctx.roundRect(x0 - m, y0 - m, size + 2 * m, size + 2 * m, 18); ctx.clip();
    A.fillTex(ctx, 'metal', { color: '#8b939c' }, x0 - m, y0 - m, size + 2 * m, size + 2 * m);
    const sh = ctx.createLinearGradient(x0, y0 - m, x0 + size, y0 + size + m); sh.addColorStop(0, 'rgba(255,255,255,.25)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.25)');
    ctx.fillStyle = sh; ctx.fillRect(x0 - m, y0 - m, size + 2 * m, size + 2 * m);
    ctx.restore();
    for (const [sx, sy] of [[x0 - m * 0.5, y0 - m * 0.5], [x0 + size + m * 0.5, y0 - m * 0.5], [x0 - m * 0.5, y0 + size + m * 0.5], [x0 + size + m * 0.5, y0 + size + m * 0.5]]) {
      A.ball(ctx, sx, sy, Math.max(3, m * 0.22), '#9aa2ab', { spec: true }); ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(sx - m * 0.15, sy); ctx.lineTo(sx + m * 0.15, sy); ctx.stroke();
    }
    if (!on) return;
    for (let i = 0; i < N * N; i++) {
      const x = i % N, y = (i / N) | 0, bx = x0 + x * c + c * 0.08, by = y0 + y * c + c * 0.08, bw = c * 0.84;
      const g = glow[i];
      // incavo
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.roundRect(bx - 2, by - 1, bw + 4, bw + 4, bw * 0.2); ctx.fill();
      // vetro del pulsante
      const lit = A.mix('#3a2b12', '#ffcf4a', g);
      const gr = ctx.createRadialGradient(bx + bw * 0.5, by + bw * 0.45, bw * 0.05, bx + bw / 2, by + bw / 2, bw * 0.75);
      gr.addColorStop(0, A.mix('#4a3a22', '#fff6c8', g)); gr.addColorStop(0.6, lit); gr.addColorStop(1, A.shade(lit, -0.45));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.roundRect(bx, by, bw, bw, bw * 0.18); ctx.fill();
      if (g > 0.05) A.glow(ctx, bx + bw / 2, by + bw / 2, bw * 1.1, '#ffb43a', g * 0.35);
      // riflesso del vetro
      ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.beginPath(); ctx.roundRect(bx + bw * 0.1, by + bw * 0.08, bw * 0.8, bw * 0.28, bw * 0.12); ctx.fill();
      if (i === hintCell && Math.sin(PP.time * 8) > 0) { ctx.strokeStyle = '#6fe0ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(bx - 3, by - 3, bw + 6, bw + 6, bw * 0.22); ctx.stroke(); }
    }
    PP.drawFx();
    PP.text(`Level ${level}`, 14, 24, 17, '#fff', 'left', 850);
    PP.text(`${moves} moves · par ${par} · ${SIZES[sizeIdx].label.replace(/ /g, '')}`, 14, 44, 11.5, 'rgba(255,255,255,.7)', 'left', 650);
    const bx = geo.side ? x0 + size + m + 30 : W / 2 - 160, by = geo.side ? H / 2 - 70 : y0 + size + m + 18;
    const st = geo.side ? [0, 54] : [110, 0];
    btns.undo = A.button(ctx, bx, by, 100, 42, 'Undo', { disabled: !history.length || !!solvedT });
    btns.hint = A.button(ctx, bx + st[0], by + st[1], 100, 42, 'Hint', { disabled: !!solvedT });
    btns.reset = A.button(ctx, bx + st[0] * 2, by + st[1] * 2, 100, 42, 'Restart', { disabled: !!solvedT || !moves });
    A.grain(ctx, W, H, 0.04);
  }

  function pointerDown(p) {
    if (!on) return;
    if (A.hit(p, btns.undo)) { const h = history.pop(); if (h) { on = h; moves++; } return; }
    if (A.hit(p, btns.hint)) { const s = solve(on); if (s && s.length) { hintCell = s[0]; moves += 1; } return; }
    if (A.hit(p, btns.reset)) { const lv = level; load(lv); return; }
    const x = Math.floor((p.x - geo.x0) / geo.c), y = Math.floor((p.y - geo.y0) / geo.c);
    if (x >= 0 && y >= 0 && x < N && y < N) tap(y * N + x);
  }
  let cursor = 0;
  function keyDown(code) {
    if (!on) return;
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -N, ArrowDown: N }[code];
    if (d) { const n = cursor + d; if (n >= 0 && n < N * N && !(Math.abs(d) === 1 && ((n / N) | 0) !== ((cursor / N) | 0))) cursor = n; hintCell = cursor; return; }
    if (code === 'Space' || code === 'Enter') tap(cursor);
    if (code === 'KeyZ') { const h = history.pop(); if (h) on = h; }
  }
  function update(dt) {
    if (!on) return;
    time += dt;
    for (let i = 0; i < on.length; i++) glow[i] += (on[i] - glow[i]) * Math.min(1, dt * 14);
    if (solvedT) solvedT += dt;
  }

  function demo(n) {
    sizeIdx = n === 2 ? 1 : 0; N = SIZES[sizeIdx].n;
    load([1, 7, 23, 3][n]);
    if (n === 3) hintCell = solve(on)[0];
    moves = [0, 4, 9, 1][n];
    glow = Array.from(on, v => v);
  }

  function icon(c, S) {
    c.fillStyle = '#7d858f'; c.fillRect(0, 0, S, S);
    A.fillTex(c, 'metal', { color: '#8b939c' }, 0, 0, S, S);
    const n = 3, cs = S / 3.4, o = (S - cs * 3) / 2;
    const pat = [1, 0, 1, 0, 1, 0, 1, 1, 0];
    pat.forEach((v, i) => {
      const x = o + (i % n) * cs + cs * 0.08, y = o + Math.floor(i / n) * cs + cs * 0.08, w = cs * 0.84;
      const lit = v ? '#ffcf4a' : '#3a2b12';
      const g = c.createRadialGradient(x + w / 2, y + w * 0.45, 2, x + w / 2, y + w / 2, w * 0.75); g.addColorStop(0, v ? '#fff6c8' : '#4a3a22'); g.addColorStop(1, A.shade(lit, -0.4));
      c.fillStyle = g; c.beginPath(); c.roundRect(x, y, w, w, w * 0.18); c.fill();
      if (v) A.glow(c, x + w / 2, y + w / 2, w, '#ffb43a', 0.4);
    });
  }

  PP.run({
    id: GAME_ID,
    title: 'Lights Out',
    intro: 'Pressing a button switches it and its four neighbours on or off.\nTurn every light off — in as few moves as you can.',
    stats: () => { const all = store.get(`stars-${sizeIdx}`, {}); return [{ label: 'Level', value: store.get(`lv-${sizeIdx}`, 1), hi: true }, { label: 'Stars', value: Object.values(all).reduce((a, b) => a + b, 0) }]; },
    choices: () => [{ label: 'Panel', style: 'cards', value: sizeIdx, options: SIZES, onChange: i => { sizeIdx = i; store.set('size', i); N = SIZES[i].n; on = null; PP.showMain(); } }],
    menuButtons: () => (store.get(`lv-${sizeIdx}`, 1) > 1 ? [{ label: 'Restart from level 1', onClick: () => { store.set(`lv-${sizeIdx}`, 1); PP.showMain(); } }] : []),
    pauseText: () => `Level ${level} · ${moves} moves`,
    init() { sizeIdx = store.get('size', 0); N = SIZES[sizeIdx].n; },
    start, update, draw, pointerDown, keyDown, demo, icon,
  });
})();
