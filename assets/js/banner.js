/*
 * GameBanner: the interactive hero banner.
 *
 * The banner is a lattice of cells playing a game inspired by the spatial prisoner's dilemma (Nowak & May,
 * 1992), read as attackers against defenders. Every cell is a defender or an attacker. Each round, every
 * cell plays its eight neighbours and itself: a defender earns 1 per defending neighbour, an attacker earns
 * b per defending neighbour. Then every cell copies the best scorer it can see. b ("temptation") is the
 * attacker's payoff: high on the ground an attack has opened, below 1 everywhere else.
 *
 * What the banner shows: collaboration stops attacks, and nothing else does.
 *
 *   Attacks break out at random places, a few seconds apart. An attack first bursts over
 *   an irregular patch of ground, then keeps creeping outwards, faster the larger it gets. Left alone it
 *   never ends and never gives ground back for long.
 *
 *   The pointer carries a ring. Defenders inside the ring work together over a wider neighbourhood: a
 *   defender earns 1 for every defender within two cells (up to 24 partners) instead of within one (up to
 *   8). No payoff is changed; more collaboration alone lets them out-score the attackers, whose best
 *   possible score is 8 x b. A defender with nobody around still loses: it takes numbers. Ground won back
 *   by collaborating defenders is patched, so the attack has to spread over it again. An attack is over
 *   when the ring has reached it and no attacker is left. The ring does nothing else: with the wider
 *   neighbourhood switched off (collaboration: 1) it stops no attack.
 *
 * Where the randomness comes from: every attack starts at a random cell and spreads over random ground; part
 * of the ground is hardened and cannot be exploited; and a cell only follows its best neighbour with a
 * certain probability each round, so fronts advance raggedly.
 *
 * While no pointer is on the banner, the ring moves by itself from attack to attack. With reduced motion
 * (the visitor's system setting) there is no such self-play: the game runs only while the pointer moves and
 * stands still, attacks included, while it rests.
 *
 * The banner does not start empty: when the page opens a few attacks are already under way and fade in.
 *
 * On narrow screens (up to 900 px, phones) the board lies behind the text. There it is drawn faintly and
 * only plays by itself: touches and clicks are ignored.
 *
 * Attacks keep clear of the text: on wide screens they start and spread on the right-hand side only, never
 * left of the right edge of the element marked data-banner-clear inside the banner's parent.
 *
 * The game stays in the background: on wide screens it is drawn at the strength given by the CSS variable
 * --banner-alpha (1 would be solid), and fainter still behind the headline.
 *
 * Usage:
 *   const banner = new GameBanner(canvasElement, { motion: 'system' });
 *   banner.start();
 *
 * Options (all optional):
 *   temptation   attacker's payoff b on opened ground (default 1.85; 1.8-2 gives the richest patterns)
 *   collaboration  how many cells away defenders inside the ring find partners (default 2, i.e. 24
 *                neighbours instead of 8; with 1 the ring stops nothing)
 *   hold         0-1 (default 0.85): how firmly attackers keep opened ground against defenders that do not
 *                collaborate. 0 is the plain game, where ground changes hands all the time and a large
 *                attack flickers all over; 1 means only collaboration ever wins ground back
 *   pace         0.1-1 (default 0.65): how quickly collaboration works: the share of the attackers facing
 *                collaborating defenders that gives way each round
 *   outbreaks    how many attacks can be open at the same time (default 9; never more than 4 on narrow
 *                screens)
 *   spacing      the time between outbreaks, as a factor (default 1: with a few attacks open, a new one
 *                starts every 3 to 8 seconds; 2 doubles the pauses)
 *   randomness   0-1 (default 0.6): 0 is the strict, symmetric game; higher gives more ragged shapes
 *   cell         size of a block in px (default 22)
 *   speed        rounds per second (default 5). The tempo of the game: how fast attacks appear, spread
 *                and are stopped, and how fast the ring moves by itself. Lower is calmer; do not go above 5
 *   fade         how slowly colours come and go, whatever the speed (default 1: a compromised cell takes
 *                2.8 s to come in, slowly at first and then faster; 2 doubles all fade times)
 *   radius       radius of the ring in px (default 130)
 *   motion       'system' follows the visitor's reduced-motion setting (nothing moves unless the pointer
 *                does); 'full' always runs the self-playing version
 *   switchSides  false (default): the visitor is always the defender. true: a click switches to the
 *                attacker's side for a few seconds (exploits then pay inside the ring only), and the
 *                self-playing banner shows that side now and then
 *   startAs      with switchSides: 'defend' (default) or 'attack', the side the visitor starts on
 *   onMode       with switchSides: function called with 'defend' or 'attack' whenever the side changes
 *   accent       colour of compromised cells; default: the CSS variable --accent
 *   seed         a number; the same seed replays the same game (for testing)
 *
 * Colours come from CSS variables (see the top of assets/css/site.css): --accent, --fresh, --patch,
 * --accent-text, --patch-text, --banner-ring, --banner-dot, --banner-dot-alpha, --banner-label-bg, and the
 * strength --banner-alpha. They are read again whenever the theme changes.
 */
class GameBanner {
  constructor(canvas, options) {
    const o = options || {};
    const num = (v, d, lo, hi) => { const n = Number(v ?? d); return Math.max(lo, Math.min(hi, isFinite(n) ? n : d)); };
    this.canvas = canvas;
    const reach = Math.round(num(o.collaboration, 2, 1, 4));
    this.cfg = {
      accent: o.accent || '',
      cell: Math.round(num(o.cell, 22, 6, 40)),
      speed: num(o.speed, 5, 0.5, 30),
      fade: num(o.fade, 1, 0.1, 4),
      b: num(o.temptation, 1.85, 1, 2.5),
      reach: reach,                                  // how far a defender inside the ring finds partners
      partners: (2 * reach + 1) * (2 * reach + 1) - 1,
      hold: num(o.hold, 0.85, 0, 1),
      pace: num(o.pace, 0.65, 0.1, 1),
      outbreaks: Math.round(num(o.outbreaks, 9, 1, 32)),
      spacing: num(o.spacing, 1, 0.2, 10),
      rnd: num(o.randomness, 0.6, 0, 1),
      radius: num(o.radius, 130, 30, 400),
      sides: o.switchSides === true,
      motion: o.motion || 'system',
      startAs: o.startAs === 'attack' ? 'attack' : 'defend',
      onMode: typeof o.onMode === 'function' ? o.onMode : null,
    };
    // With reduced motion nothing moves on its own: the game only runs while the pointer is moving.
    this.calm = this.cfg.motion !== 'full' && !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    // Small seeded generator (mulberry32), so a game can be replayed.
    let a = (o.seed == null ? Math.floor(Math.random() * 4294967296) : Number(o.seed)) >>> 0;
    this.rand = () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    this.running = false;
    // The game's own timings in milliseconds were tuned at 5 rounds a second and are stretched to the
    // chosen tempo. (The fades are not: they follow the option `fade`.)
    this.slow = 5 / this.cfg.speed;
  }

  // Only with switchSides:
  static get DEFEND_MS() { return 16000; }  // self-playing defence before the attacking side is shown
  static get ATTACK_MS() { return 9000; }   // an attacking turn always ends after this long

  start() {
    if (this.running || !this.canvas || !this.canvas.getContext) return;
    const canvas = this.canvas;
    this.host = canvas.parentElement;
    this.ctx = canvas.getContext('2d');
    this.running = true;
    this.visible = true;
    this.clock = performance.now();
    this.last = this.clock;
    this.lastLive = -1e9;
    this.acc = 0;
    this.ptr = { x: 0, y: 0, inside: false, until: 0, at: -1e9 };
    this.cur = null;
    this.readColours();
    this.buildGrid();
    this.setMode(this.cfg.startAs, this.clock);
    this.warmUp(this.clock);

    this.onMove = (e) => {
      if (!this.interactive) return;
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      this.ptr.x = (e.clientX - r.left) * this.w / r.width;
      this.ptr.y = (e.clientY - r.top) * this.h / r.height;
      this.ptr.at = this.clock;
      if (e.pointerType === 'touch') this.ptr.until = this.clock + 2500;
      else this.ptr.inside = true;
    };
    this.onLeave = () => { this.ptr.inside = false; this.ptr.at = -1e9; };
    this.onDown = (e) => {
      if (!this.interactive) return;
      if (e.target && e.target.closest && e.target.closest('a, button')) return;
      this.onMove(e);
      if (this.cfg.sides) this.setMode(this.mode === 'attack' ? 'defend' : 'attack', this.clock);
    };
    this.host.addEventListener('pointermove', this.onMove);
    this.host.addEventListener('pointerdown', this.onDown);
    this.host.addEventListener('pointerleave', this.onLeave);
    this.host.addEventListener('pointercancel', this.onLeave);

    if ('ResizeObserver' in window) {
      this.ro = new ResizeObserver(() => {
        clearTimeout(this.resizeTimer);
        this.resizeTimer = setTimeout(() => {
          if (canvas.clientWidth !== this.w || canvas.clientHeight !== this.h) { this.buildGrid(); this.setMode(this.mode, this.clock); this.warmUp(this.clock); }
        }, 150);
      });
      this.ro.observe(canvas);
    }
    if ('IntersectionObserver' in window) {
      this.io = new IntersectionObserver((entries) => { this.visible = entries[0].isIntersecting; });
      this.io.observe(canvas);
    }
    if ('MutationObserver' in window) {
      // The theme is an attribute on <html>; pick up the new colours when it changes.
      this.mo = new MutationObserver(() => { this.readColours(); this.idleFor = 0; });
      this.mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
    }
    this.frame = (t) => { this.raf = requestAnimationFrame(this.frame); this.tick(t); };
    this.raf = requestAnimationFrame(this.frame);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.resizeTimer);
    if (this.host) {
      this.host.removeEventListener('pointermove', this.onMove);
      this.host.removeEventListener('pointerdown', this.onDown);
      this.host.removeEventListener('pointerleave', this.onLeave);
      this.host.removeEventListener('pointercancel', this.onLeave);
    }
    if (this.ro) this.ro.disconnect();
    if (this.io) this.io.disconnect();
    if (this.mo) this.mo.disconnect();
  }

  readColours() {
    const css = getComputedStyle(document.documentElement);
    const v = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
    const attack = this.cfg.accent || v('--accent', '#ff5a36');
    const patch = v('--patch', '#4cc9f0');
    const alpha = parseFloat(v('--banner-dot-alpha', '0.1'));
    const strength = parseFloat(v('--banner-alpha', '0.28'));
    this.col = {
      attack: attack,
      fresh: v('--fresh', '#ffd166'),
      patch: patch,
      attackText: v('--accent-text', attack),
      patchText: v('--patch-text', patch),
      ring: v('--banner-ring', patch),
      dot: v('--banner-dot', '#ffffff'),
      dotAlpha: isFinite(alpha) ? alpha : 0.1,
      labelBg: v('--banner-label-bg', '#0a0d12'),
      alpha: isFinite(strength) ? Math.max(0.05, Math.min(1, strength)) : 0.28,
    };
    if (this.cols) this.buildMask();
  }

  // How strongly each column is drawn. Wide screens: faint behind the headline, rising to --banner-alpha on
  // the right. Narrow screens: the board is behind the text everywhere, so it stays faint.
  buildMask() {
    const cols = this.cols, p = this.cfg.cell, w = this.w, wide = w > 900;
    const hi = this.col.alpha, lo = Math.min(0.1, hi);
    this.mask = new Float32Array(cols);
    for (let x = 0; x < cols; x++) {
      let m = Math.min(0.22, hi);
      if (wide) {
        const u = ((x + 0.5) * p / w - 0.3) / 0.3;
        const t = Math.max(0, Math.min(1, u));
        m = lo + (hi - lo) * t * t * (3 - 2 * t);
      }
      this.mask[x] = m;
    }
  }

  buildGrid() {
    const c = this.canvas;
    const w = c.clientWidth, h = c.clientHeight;
    // Narrow screens: the visitor does not steer, the banner plays by itself.
    this.interactive = w > 900;
    if (!this.interactive && this.ptr) { this.ptr.inside = false; this.ptr.until = 0; this.ptr.at = -1e9; }
    if (!w || !h) { this.cols = 0; return; }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = w; this.h = h; this.dpr = dpr;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const p = this.cfg.cell;
    const cols = Math.ceil(w / p), rows = Math.ceil(h / p), n = cols * rows;
    this.cols = cols; this.rows = rows;
    this.s = new Uint8Array(n);        // 0 = defender (cooperates), 1 = attacker (defects)
    this.nx = new Uint8Array(n);
    this.sc = new Float32Array(n);     // payoff of the last round
    // The game's own notes for the picture:
    this.fresh = new Float32Array(n);  // 1 = a defender has just turned attacker
    this.patch = new Float32Array(n);  // 1 = collaboration has just won this cell back
    // The picture. It follows the game smoothly (see draw):
    this.shown = new Uint8Array(n);    // the state a cell is displayed in; follows `s` after a short delay
    this.lag = new Float32Array(n);    // that delay in ms, counting down (0 = none running)
    this.heat = new Float32Array(n);   // "compromised": how far a cell has come in, 0-1, in even steps
    this.lvl = new Float32Array(n);    // ... and the strength it is drawn at: slow at first, then faster
    this.glow = new Float32Array(n);   // "spreading" highlight, fading
    this.mend = new Float32Array(n);   // "patched" highlight, fading
    this.mendS = new Float32Array(n);  // ... as displayed: it eases in as well
    this.tint = new Float32Array(n);   // eased: ground of an open attack
    this.fadeOf = new Float32Array(256);  // per attack: how far it has faded in
    this.ringA = 0;                    // eased: how visible the ring is
    this.aim = null;
    this.hot = new Uint8Array(n);      // which open breach a cell belongs to (0 = none)
    this.vul = this.landscape(cols, rows);  // 1 = ground an exploit can work on, 0 = hardened
    this.buildMask();
    // Attacks keep clear of the text: no further left than the right edge of the element marked
    // data-banner-clear, and never over more than the right 55 % of a wide banner.
    this.xMin = 0;
    this.edge = Math.max(3, Math.round(72 / p));   // width of that ragged edge, in blocks
    if (w > 900) {
      let edge = 0;
      const box = c.getBoundingClientRect();
      const mark = this.host ? this.host.querySelector('[data-banner-clear]') : null;
      if (mark && box.width) edge = (mark.getBoundingClientRect().right - box.left) * w / box.width;
      this.xMin = Math.max(Math.floor(cols * 0.45), Math.min(Math.floor(cols * 0.62), Math.ceil(edge / p) + 1));
    }
    this.active = 0; this.zoneD = 0; this.still = 0; this.seedCell = -1;
    this.zones = [];
    this.nextBreachAt = 0;
    this.idleFor = 0;
  }

  // The vulnerable ground: smooth random noise, cut off so that a share of the cells is hardened.
  // It is fixed for a visit, so the same spot always produces the same outline.
  landscape(cols, rows) {
    const n = cols * rows, vul = new Uint8Array(n).fill(1);
    const share = 0.42 * this.cfg.rnd;
    if (share <= 0) return vul;
    const field = new Float32Array(n);
    const octave = (step, weight) => {
      const gw = Math.ceil(cols / step) + 2, gh = Math.ceil(rows / step) + 2;
      const g = new Float32Array(gw * gh);
      for (let i = 0; i < g.length; i++) g[i] = this.rand();
      for (let y = 0; y < rows; y++) {
        const fy = y / step, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
        for (let x = 0; x < cols; x++) {
          const fx = x / step, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
          const a = g[y0 * gw + x0], b = g[y0 * gw + x0 + 1], c = g[(y0 + 1) * gw + x0], d = g[(y0 + 1) * gw + x0 + 1];
          field[y * cols + x] += weight * (a + (b - a) * sx + (c + (d - c) * sx - (a + (b - a) * sx)) * sy);
        }
      }
    };
    octave(4.5, 1);
    octave(2.2, 0.5);
    const sorted = Float32Array.from(field).sort();
    const cut = sorted[Math.min(n - 1, Math.floor(share * n))];
    for (let i = 0; i < n; i++) if (field[i] < cut) vul[i] = 0;
    return vul;
  }

  setMode(mode, now) {
    const changed = mode !== this.mode;
    this.mode = mode;
    this.modeAt = now;
    this.still = 0;
    this.closeAll(now, false);
    this.nextBreachAt = now + 500 * this.slow;
    if (changed && this.cfg.onMode) this.cfg.onMode(mode);
  }

  // ---- attacks ----------------------------------------------------------------

  // An attack (a "breach") starts from one compromised cell on the right-hand side, away from the attacks
  // already open. It first bursts over a random patch of vulnerable ground (`cap` cells, within `reach` of
  // where it started), then creeps on without limit.
  openBreach(now) {
    if (!this.cols) return false;
    const p = this.cfg.cell, wide = this.w > 900, rand = this.rand;
    const R = this.cfg.radius / p;
    const cx = this.cur && this.zoneOn ? this.cur.x / p : -999, cy = this.cur && this.zoneOn ? this.cur.y / p : -999;
    let best = null;
    for (let tries = 0, found = 0; tries < 60 && found < 8; tries++) {
      const lo = wide ? Math.max(this.cols * 0.5, this.xMin + 2) : this.cols * 0.08;
      const x = Math.floor(lo + (this.cols * (wide ? 0.97 : 0.92) - lo) * rand());
      const y = Math.floor(this.rows * (wide ? 0.06 + 0.88 * rand() : 0.1 + 0.76 * rand()));
      if (x < 1 || x >= this.cols - 1 || y < 1 || y >= this.rows - 1) continue;
      const i = y * this.cols + x;
      if (!this.vul[i] || this.hot[i]) continue;
      const cap = Math.round(Math.PI * R * R * (0.14 + 0.45 * rand() * rand() + 0.15 * rand()));
      const reach = Math.max(3, Math.min(0.85 * R, 1.7 * Math.sqrt(cap / Math.PI) + 1));
      if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < R + 2) continue;
      if (this.zones.some((z) => z.live && Math.hypot(x + 0.5 - z.x, y + 0.5 - z.y) < 0.8 * (reach + z.reach))) continue;
      // Spread out: of several possible places, take the one farthest from the attacks already open.
      let d = 1e9;
      for (let z = 0; z < this.zones.length; z++) {
        const zn = this.zones[z];
        if (zn.live) d = Math.min(d, Math.hypot(x + 0.5 - zn.x, y + 0.5 - zn.y));
      }
      found++;
      if (!best || d > best.d) best = { x: x, y: y, i: i, cap: cap, reach: reach, d: d };
      if (d === 1e9) break;   // nothing open yet: any place will do
    }
    if (best) {
      const x = best.x, y = best.y, i = best.i, cap = best.cap, reach = best.reach;
      let id = 1;
      while (this.zones.some((z) => z.live && z.id === id)) id++;
      this.zones.push({
        id: id, x: x + 0.5, y: y + 0.5, cells: [i], cap: Math.max(8, cap), reach: reach,
        stringy: 0.1 + 0.75 * rand() * this.cfg.rnd,   // 0 = a compact blob, 1 = long arms
        rate: 2.5 + 5 * rand(), creep: 0.6 + 0.7 * rand(), grow: 0, grown: 1,   // cells per round: burst, then creep
        n: 1, touched: 0, lost: 0, near: 0, tx: x + 0.5, ty: y + 0.5,
        age: 0, born: now, seenAt: now + (2500 + 3000 * rand()) * this.slow,
        live: true, doneAt: 0, contained: false,
      });
      this.hot[i] = id;
      this.s[i] = 1; this.fresh[i] = 1; this.patch[i] = 0;
      return true;
    }
    return false;
  }

  growBreach(zn) {
    const cols = this.cols, rows = this.rows, rand = this.rand, cells = zn.cells;
    const xMin = this.xMin, ring = this.ringAt;
    const burst = zn.grown < zn.cap;
    // The larger an attack, the faster it gains ground: its front is longer.
    zn.grow = Math.min(12, zn.grow + (burst ? zn.rate : zn.creep * Math.sqrt(Math.max(1, cells.length / 60))));
    while (zn.grow >= 1 && cells.length) {
      zn.grow -= 1;
      for (let t = 0; t < 8; t++) {
        // Growing from a recent cell makes arms; growing from any cell fills in a blob.
        const from = rand() < zn.stringy ? cells[cells.length - 1 - Math.floor(rand() * Math.min(5, cells.length))] : cells[Math.floor(rand() * cells.length)];
        const fx = from % cols, fy = (from - fx) / cols;
        const k = Math.floor(rand() * 4);
        const x = fx + (k === 0 ? 1 : k === 1 ? -1 : 0), y = fy + (k === 2 ? 1 : k === 3 ? -1 : 0);
        if (x < xMin || x >= cols || y < 0 || y >= rows) continue;
        // Towards the text the ground gets harder to take, so that attacks end in a ragged edge, not a wall.
        if (xMin && x < xMin + this.edge && rand() > ((x - xMin + 1) / (this.edge + 1)) ** 2) continue;
        const i = y * cols + x;
        if (this.hot[i] || !this.vul[i]) continue;
        if (burst && Math.hypot(x + 0.5 - zn.x, y + 0.5 - zn.y) > zn.reach) continue;
        // Not into the defender's ring: that ground is held.
        if (ring && (x + 0.5 - ring.x) * (x + 0.5 - ring.x) + (y + 0.5 - ring.y) * (y + 0.5 - ring.y) < ring.r2) continue;
        this.hot[i] = zn.id;
        cells.push(i);
        zn.grown++;
        break;
      }
    }
  }

  closeBreach(zn, now, contained) {
    if (!zn.live) return;
    zn.live = false; zn.doneAt = now; zn.contained = contained;
    for (let k = 0; k < zn.cells.length; k++) this.hot[zn.cells[k]] = 0;
  }

  // A quick start: when the page opens, a few attacks are already under way. They are played out before
  // the first frame, without a ring, and then fade in together.
  warmUp(now) {
    if (!this.cols || this.mode !== 'defend') return;
    const first = Math.min(this.w > 900 ? 4 : 2, this.cfg.outbreaks);
    const cur = this.cur, on = this.zoneOn;
    this.zoneOn = false;
    if (!this.cur) this.cur = { x: this.w * 0.75, y: this.h * 0.5 };
    for (let k = 0; k < first; k++) this.openBreach(now);
    this.nextBreachAt = Infinity;
    for (let r = 0; r < 24; r++) this.step(now);
    // The ring leaves them alone until they have faded in.
    for (let z = 0; z < this.zones.length; z++) this.zones[z].seenAt = now + 2000 * this.cfg.fade + (1500 + 1500 * this.rand()) * this.slow;
    this.nextBreachAt = now + 2500 * this.slow * this.cfg.spacing;
    this.cur = cur; this.zoneOn = on;
  }

  closeAll(now, contained) {
    if (!this.zones) return;
    for (let z = 0; z < this.zones.length; z++) this.closeBreach(this.zones[z], now, contained);
  }

  // ---- one frame ------------------------------------------------------------

  tick(now) {
    this.clock = now;
    if (!this.visible || !this.cols) { this.last = now; return; }
    const dt = Math.max(0, Math.min(100, now - this.last));
    this.last = now;
    const cfg = this.cfg;

    // With no pointer the ring plays on its own so the banner is never dead. With reduced motion there is
    // no self-play: the ring only exists while the pointer is moving, and goes 2.5 s after it stops.
    const live = this.calm ? now - this.ptr.at < 2500 : (this.ptr.inside || now < this.ptr.until);
    this.live = live;
    if (live) this.lastLive = now;
    this.zoneOn = live || !this.calm;

    // Sides (only with switchSides): defending is home. An attacking turn always ends; the self-playing
    // banner shows one now and then.
    if (this.mode === 'attack') {
      if (now - this.modeAt > GameBanner.ATTACK_MS) this.setMode('defend', now);
    } else if (cfg.sides && !this.calm && !live && now - Math.max(this.modeAt, this.lastLive) > GameBanner.DEFEND_MS) this.setMode('attack', now);

    let tx, ty, k;
    if (live) { tx = this.ptr.x; ty = this.ptr.y; k = 0.3; }
    else if (this.calm) { tx = this.cur ? this.cur.x : this.w * 0.7; ty = this.cur ? this.cur.y : this.h * 0.5; k = 0; }
    else {
      // Self-play. Defending: go to the oldest attack that has been noticed and stay until it is over.
      const p = cfg.cell;
      let target = null;
      if (this.mode === 'defend') {
        for (let z = 0; z < this.zones.length; z++) {
          const zn = this.zones[z];
          if (zn.live && now > zn.seenAt && (!target || zn.born < target.born)) target = zn;
        }
      }
      if (target) {
        // Aim at the nearest attacker that is left: the ring works its way through an attack of any size.
        tx = target.tx * p; ty = target.ty * p;
        k = 0.045;
      }
      else {
        const t = now / 1000 / this.slow, wide = this.w > 900;
        // Nothing to do: drift over the part of the board the attacks use, clear of the text.
        const left = wide ? this.xMin * p : 0;
        const amp = wide ? Math.max(0, (this.w - left) / 2 - cfg.radius * 0.6) : this.w * 0.3;
        tx = (left + this.w) / 2 + amp * Math.sin(t * 0.37);
        ty = this.h * (0.5 + 0.27 * Math.sin(t * 0.53 + 1.3));
        k = this.mode === 'defend' ? 0.012 : 0.05;
      }
    }
    if (!this.cur) this.cur = { x: tx, y: ty };
    // k is the share of the way covered in 1/60 s; the same on screens that refresh faster or slower.
    // The visitor's pointer is followed at once; moving by itself, the ring keeps the game's tempo.
    const pace = live || this.calm ? 1 : this.slow;
    const ease = (share) => 1 - Math.pow(1 - share, dt / 16.667 / pace);
    if (live || this.calm) {
      this.aim = null;
      this.cur.x += (tx - this.cur.x) * ease(k);
      this.cur.y += (ty - this.cur.y) * ease(k);
    } else {
      // Self-play: the ring glides. It follows a point that itself eases towards the target, so it neither
      // jumps nor trembles when the target changes.
      if (!this.aim) this.aim = { x: this.cur.x, y: this.cur.y };
      this.aim.x += (tx - this.aim.x) * ease(0.07);
      this.aim.y += (ty - this.aim.y) * ease(0.07);
      this.cur.x += (this.aim.x - this.cur.x) * ease(k);
      this.cur.y += (this.aim.y - this.cur.y) * ease(k);
    }
    // The ring fades in and out instead of popping.
    this.ringA += ((this.zoneOn ? 1 : 0) - this.ringA) * (1 - Math.exp(-dt / 220));

    if (!this.zoneOn) {
      // Reduced motion, pointer at rest: the game stands still, attacks included. The last flashes fade
      // out, then nothing is redrawn until the pointer moves again.
      this.acc = 0;
      this.idleFor += dt;
      if (this.idleFor > 2500 + 5000 * this.cfg.fade) return;
    } else {
      this.idleFor = 0;
      this.acc += dt;
      const stepMs = 1000 / cfg.speed;
      let n = 0;
      while (this.acc >= stepMs && n < 3) { this.step(now); this.acc -= stepMs; n++; }
      if (this.acc > stepMs) this.acc = 0;
    }

    this.draw(now, dt);
  }

  // One round of the game: score every cell, then let every cell copy its best-scoring neighbour.
  step(now) {
    const cols = this.cols, rows = this.rows, s = this.s, nx = this.nx, sc = this.sc, hot = this.hot, vul = this.vul;
    const p = this.cfg.cell, rand = this.rand;
    const cx = this.cur.x / p, cy = this.cur.y / p;
    const Rc = this.cfg.radius / p;
    const R2 = this.zoneOn ? Rc * Rc : -1;
    const attack = this.mode === 'attack';
    const bHi = this.cfg.b, bLo = 0.9;
    const reach = attack ? 1 : this.cfg.reach;
    // A cell follows its best neighbour only with a certain probability, attackers more hesitantly.
    const qAttack = 1 - 0.5 * this.cfg.rnd, qDefend = 1 - 0.18 * this.cfg.rnd;
    // Attackers hold on to opened ground: there a defender is rarely followed, unless it collaborates.
    const qHeld = qDefend * (1 - this.cfg.hold);
    // Collaboration takes time: each round only a share of the attackers facing it gives way.
    const qWon = qDefend * this.cfg.pace;
    this.ringAt = !attack && R2 > 0 ? { x: cx, y: cy, r2: R2 } : null;
    const zones = this.zones;
    const byId = {};
    for (let z = 0; z < zones.length; z++) {
      const zn = zones[z];
      zn.n = 0; zn.touched = 0; zn.near = 1e9;
      if (zn.live) byId[zn.id] = zn;
    }

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        let c = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= rows) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= cols) continue;
            if (!s[yy * cols + xx]) c++;
          }
        }
        const ddx = x + 0.5 - cx, ddy = y + 0.5 - cy;
        const inRing = ddx * ddx + ddy * ddy < R2;
        if (s[i]) sc[i] = c * ((attack ? inRing && vul[i] : hot[i]) ? bHi : bLo);   // exploits pay on open ground only
        else if (!inRing) sc[i] = c;
        else if (reach > 1) {
          // Collaboration: a defender inside the ring counts every defender within `reach` cells as a partner.
          let partners = 0;
          for (let dy = -reach; dy <= reach; dy++) {
            const yy = y + dy;
            if (yy < 0 || yy >= rows) continue;
            for (let dx = -reach; dx <= reach; dx++) {
              const xx = x + dx;
              if (xx >= 0 && xx < cols && !s[yy * cols + xx]) partners++;
            }
          }
          sc[i] = partners;
        } else sc[i] = c;
        if (inRing && hot[i]) byId[hot[i]].touched++;
      }
    }

    let active = 0, zoneD = 0, changed = 0;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        let bestC = -1, bestD = -1;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= rows) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= cols) continue;
            const j = yy * cols + xx;
            if (s[j]) { if (sc[j] > bestD) bestD = sc[j]; }
            else if (sc[j] > bestC) bestC = sc[j];
          }
        }
        const was = s[i];
        let v = was;
        if (bestD > bestC) v = 1; else if (bestC > bestD) v = 0;
        const ddx = x + 0.5 - cx, ddy = y + 0.5 - cy, d2 = ddx * ddx + ddy * ddy;
        const inRing = d2 < R2;
        // A defender scoring more than 9 has more partners than one neighbourhood holds: it collaborates.
        const strong = bestC > 9;
        if (v !== was && rand() > (v ? qAttack : (hot[i] ? (strong ? qWon : qHeld) : qDefend))) v = was;
        nx[i] = v;
        if (v !== was) {
          changed++;
          if (v) { this.fresh[i] = 1; this.patch[i] = 0; }
          else { this.fresh[i] = 0; if (strong || attack) this.patch[i] = 1; }   // "patched" is collaboration's work
        }
        if (v) {
          active++;
          if (inRing) zoneD++;
          if (hot[i]) { const zn = byId[hot[i]]; zn.n++; if (d2 < zn.near) { zn.near = d2; zn.tx = x + 0.5; zn.ty = y + 0.5; } }
        } else if (hot[i] && strong) {
          // Ground held by collaborating defenders is patched: the attack has lost it.
          byId[hot[i]].lost++;
          hot[i] = 0;
        }
      }
    }
    this.s = nx; this.nx = s;
    this.active = active; this.zoneD = zoneD;
    const g = this.s;
    const compromise = (i) => { if (!g[i]) { g[i] = 1; this.fresh[i] = 1; this.patch[i] = 0; this.active++; return true; } return false; };

    // With switchSides, on the attacker's turn: the visitor's own move, on the cell under the ring's centre.
    // (The defender's ring makes no move of its own. All it does is widen the collaboration.)
    const gx = Math.floor(cx), gy = Math.floor(cy);
    if (this.zoneOn && gx >= 0 && gx < cols && gy >= 0 && gy < rows) {
      const i = gy * cols + gx;
      if (attack) {
        this.still = changed ? 0 : this.still + 1;
        if (!g[i] && (i !== this.seedCell || zoneD === 0 || this.still > 2)) { compromise(i); this.still = 0; }
        else if (g[i] && this.still > 2) { g[i] = 0; this.patch[i] = 1; this.fresh[i] = 0; this.still = 0; }
        // Further footholds at random places inside the ring.
        if (rand() < 0.3 * this.cfg.rnd) {
          const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * Rc * 0.9;
          const x = Math.floor(cx + r * Math.cos(a)), y = Math.floor(cy + r * Math.sin(a));
          if (x >= 0 && x < cols && y >= 0 && y < rows && vul[y * cols + x]) compromise(y * cols + x);
        }
      }
      this.seedCell = i;
    }

    if (attack) return;

    // Attacks spread and re-seed themselves. Nothing ends one but the ring: an attack is over when the ring
    // has reached it and no attacker is left on its ground.
    let open = 0;
    for (let z = 0; z < zones.length; z++) {
      const zn = zones[z];
      if (!zn.live) continue;
      zn.age++;
      if (zn.lost) { zn.cells = zn.cells.filter((i) => hot[i] === zn.id); zn.lost = 0; }
      if (!zn.cells.length || (zn.n === 0 && zn.age > 2 && zn.touched > 0)) { this.closeBreach(zn, now, true); continue; }
      if (zn.n === 0 ? zn.age > 2 : (zn.touched === 0 && rand() < 0.25 * this.cfg.rnd)) {
        const i = zn.cells[Math.floor(rand() * zn.cells.length)];
        if (compromise(i)) { zn.n++; zn.tx = i % cols + 0.5; zn.ty = Math.floor(i / cols) + 0.5; }
      }
      this.growBreach(zn);
      open++;
    }
    for (let z = zones.length - 1; z >= 0; z--) if (!zones[z].live && now - zones[z].doneAt > 900) zones.splice(z, 1);
    const most = Math.min(this.cfg.outbreaks, this.w <= 900 ? 4 : 32);
    if (open < most && now >= this.nextBreachAt && (!this.calm || this.live)) {
      this.openBreach(now);
      // The next one follows soon on a clean board, and after a longer pause while others are open.
      // Now and then two outbreaks come in quick succession. The more are open already, the longer the next
      // one takes, so a visitor who keeps at it can get ahead.
      const quick = rand() < (open < most / 2 ? 0.2 : 0.08);
      this.nextBreachAt = now + this.slow * this.cfg.spacing * (open === 0 ? 800 + 1500 * rand() : quick ? 600 + 800 * rand() : (1800 + 2800 * rand()) * (1 + 1.8 * open / most));
    }
  }

  draw(now, dt) {
    const ctx = this.ctx, p = this.cfg.cell, cols = this.cols, rows = this.rows;
    const s = this.s, hot = this.hot, mask = this.mask, col = this.col;
    const fresh = this.fresh, patch = this.patch, shown = this.shown, lag = this.lag;
    const heat = this.heat, lvl = this.lvl, glow = this.glow, mend = this.mend, mendS = this.mendS, tint = this.tint, fade = this.fadeOf;
    const ringA = this.ringA, soft = this.cfg.fade;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);

    // The population at rest: one faint dot per defender.
    ctx.fillStyle = col.dot;
    for (let x = 0; x < cols; x++) {
      ctx.globalAlpha = col.dotAlpha * mask[x];
      ctx.beginPath();
      for (let y = 0; y < rows; y++) ctx.rect(x * p + p / 2 - 1, y * p + p / 2 - 1, 2, 2);
      ctx.fill();
    }

    // Collaboration made visible: inside the defender's ring the resting cells are linked into a mesh.
    if (ringA > 0.01 && this.cur && this.mode === 'defend' && this.cfg.reach > 1) {
      const R = this.cfg.radius, x0 = this.cur.x, y0 = this.cur.y;
      const c0 = Math.max(0, Math.floor((x0 - R) / p)), c1 = Math.min(cols - 1, Math.ceil((x0 + R) / p));
      const r0 = Math.max(0, Math.floor((y0 - R) / p)), r1 = Math.min(rows - 1, Math.ceil((y0 + R) / p));
      ctx.save();
      ctx.beginPath(); ctx.arc(x0, y0, R, 0, Math.PI * 2); ctx.clip();
      ctx.strokeStyle = col.ring; ctx.lineWidth = 1;
      for (let x = c0; x <= c1; x++) {
        const gx = x * p + p / 2;
        ctx.globalAlpha = 0.2 * ringA * mask[x] * (this.w > 900 ? 1 : 0.5);
        ctx.beginPath();
        ctx.moveTo(gx, r0 * p); ctx.lineTo(gx, (r1 + 1) * p);
        for (let y = r0; y <= r1; y++) { const gy = y * p + p / 2; ctx.moveTo(gx, gy); ctx.lineTo(gx + p, gy); }
        ctx.stroke();
      }
      ctx.restore();
    }

    // Smoothing. The game moves in rounds, five a second; the picture must not jump with them.
    //  - A new attack fades in: all of it is drawn weaker during its first seconds, slowly at first and
    //    then faster.
    //  - A cell shows a change only after its own short random delay, so the cells do not all switch at
    //    the same instant. A change that is taken back within that delay is never shown.
    //  - Every level then eases to its new value: colour in, colour out, highlights, tinted ground.
    fade.fill(1);
    for (let z = 0; z < this.zones.length; z++) {
      const zn = this.zones[z];
      if (zn.live) { const u = Math.min(1, (now - zn.born) / (2400 * soft)); fade[zn.id] = u * u; }
    }
    // How far the attack a cell belongs to, or borders on, has faded in.
    const fadeAt = (i, x, y) => {
      if (hot[i]) return fade[hot[i]];
      let f = 1;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= rows) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= cols) continue;
          const z = hot[yy * cols + xx];
          if (z && fade[z] < f) f = fade[z];
        }
      }
      return f;
    };
    const stepMs = 1000 / this.cfg.speed;
    // A compromised cell comes in over `inMs`: hardly visible at first, then faster and faster (see the
    // curve below). It goes out over `outMs`. These are the times to change if cells should appear more
    // slowly or more quickly.
    const inMs = 2800 * soft, outMs = 1400 * soft;
    const dIn = dt / inMs, dOut = dt / outMs;
    const kTint = 1 - Math.exp(-dt / (800 * soft));
    const kGlow = Math.exp(-dt / (3200 * soft)), kMend = Math.exp(-dt / (1800 * soft)), kMendIn = 1 - Math.exp(-dt / (400 * soft));
    const g = p - 2;

    // The ground an open attack has spread over is tinted. (Also: let the picture catch up with the game.)
    ctx.fillStyle = col.attack;
    for (let y = 0, i = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++, i++) {
        const v = s[i];
        if (v !== shown[i]) {
          if (lag[i] === 0) lag[i] = 1 + Math.random() * stepMs;
          lag[i] -= dt;
          if (lag[i] <= 0) {
            lag[i] = 0; shown[i] = v;
            if (v) { glow[i] = 1; mend[i] = 0; } else { glow[i] = 0; if (patch[i]) mend[i] = 1; }
            fresh[i] = 0; patch[i] = 0;
          }
        } else if (lag[i] !== 0 || fresh[i] || patch[i]) { lag[i] = 0; fresh[i] = 0; patch[i] = 0; }
        const t = tint[i] + ((hot[i] ? 1 : 0) - tint[i]) * kTint;
        tint[i] = t;
        if (t > 0.02) { ctx.globalAlpha = 0.13 * t * (hot[i] ? fade[hot[i]] : 1) * mask[x]; ctx.fillRect(x * p, y * p, p, p); }
      }
    }
    // Compromised cells.
    for (let y = 0, i = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++, i++) {
        let q = heat[i];
        if (shown[i]) { if (q < 1) q = Math.min(1, q + dIn); } else if (q > 0) q = Math.max(0, q - dOut);
        heat[i] = q;
        const h = q * q * (0.4 + 0.6 * q);   // 3 % after a quarter of the time, 18 % at half, 48 % at three quarters
        lvl[i] = h;
        if (h > 0.02) { ctx.globalAlpha = 0.92 * h * fadeAt(i, x, y) * mask[x]; ctx.fillRect(x * p + 1, y * p + 1, g, g); }
      }
    }
    // "Spreading": a cell that has just been compromised comes in light and then deepens.
    ctx.fillStyle = col.fresh;
    for (let y = 0, i = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++, i++) {
        const f = glow[i];
        if (f > 0.02) { ctx.globalAlpha = f * lvl[i] * fadeAt(i, x, y) * mask[x]; ctx.fillRect(x * p + 1, y * p + 1, g, g); glow[i] = f * kGlow; }
      }
    }
    // "Patched": as the red goes, the patch colour comes, then fades.
    ctx.fillStyle = col.patch;
    for (let y = 0, i = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++, i++) {
        const f = mend[i];
        const m = mendS[i] + (f - mendS[i]) * kMendIn;
        mendS[i] = m;
        if (m > 0.02) { ctx.globalAlpha = m * (1 - lvl[i]) * mask[x]; ctx.fillRect(x * p + 1, y * p + 1, g, g); }
        if (f > 0.005) mend[i] = f * kMend; else if (f !== 0) mend[i] = 0;
      }
    }

    // The ring: the visitor's reach. A shrinking arc counts down to the next change of sides.
    if (ringA > 0.01 && this.cur) {
      const attack = this.mode === 'attack';
      const R = this.cfg.radius, x = this.cur.x, y = this.cur.y;
      // Over the text the ring is fainter, like the cells.
      const dim = ringA * (this.w > 900 ? 0.5 + 0.5 * Math.min(1, mask[Math.max(0, Math.min(cols - 1, Math.floor(x / p)))] / col.alpha) : 0.4);
      ctx.fillStyle = attack ? col.attack : col.patch;
      ctx.globalAlpha = 0.07 * dim;
      ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = attack ? col.attack : col.ring;
      ctx.globalAlpha = 0.55 * dim; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.stroke();
      let left = -1;
      if (attack) left = 1 - (now - this.modeAt) / GameBanner.ATTACK_MS;
      else if (this.cfg.sides && !this.calm && !this.live) left = 1 - (now - Math.max(this.modeAt, this.lastLive)) / GameBanner.DEFEND_MS;
      if (left > 0) {
        ctx.globalAlpha = 0.95 * dim; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, left)); ctx.stroke();
      }
      // The circle carries no label. Only with switchSides, the attacker's turn is marked (not on narrow screens).
      if (!attack || this.w <= 900) { ctx.globalAlpha = 1; return; }
      const label = 'attacker';
      ctx.font = '500 16px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tw = ctx.measureText(label).width + 18;
      const lx = Math.max(tw / 2 + 4, Math.min(this.w - tw / 2 - 4, x));
      const ly = y - R - 18 > 14 ? y - R - 18 : y + R + 18;
      ctx.globalAlpha = 0.92 * dim; ctx.fillStyle = col.labelBg;
      ctx.fillRect(lx - tw / 2, ly - 11, tw, 22);
      ctx.globalAlpha = dim; ctx.fillStyle = attack ? col.attackText : col.patchText;
      ctx.fillText(label, lx, ly + 1);
    }
    ctx.globalAlpha = 1;
  }
}

window.GameBanner = GameBanner;
