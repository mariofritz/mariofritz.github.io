/*
 * GameBanner: the interactive hero banner.
 *
 * The banner is a lattice of cells playing a spatial prisoner's dilemma (Nowak & May, 1992), read as an
 * attacker–defender game. Every cell is a defender or an attacker. Each round, every cell plays its eight
 * neighbours and itself: a defender earns 1 per defending neighbour, an attacker earns b per defending
 * neighbour. Then every cell copies the best scorer it can see. b ("temptation") is the attacker's payoff:
 * high where an exploit pays, below 1 everywhere else.
 *
 * The visitor's pointer carries a ring and starts on the defending side. Attacks break out at random
 * places and grow into irregular shapes. Inside the ring a defender's payoff is multiplied by the defence
 * factor d, so defenders out-score attackers there and the breach is patched. d must be larger than b for
 * that to work (2 against 1.85 by default). A click switches sides: then exploits pay inside the ring.
 *
 * Where the randomness comes from: every attack starts at a random cell and spreads over a random patch of
 * vulnerable ground; part of the ground is hardened and cannot be exploited; and a cell only follows its
 * best neighbour with a certain probability each round, so fronts advance raggedly.
 *
 * On narrow screens (up to 900 px, phones) the board lies behind the text. There it is drawn faintly, shows
 * no label, and only plays by itself: touches and clicks are ignored.
 *
 * Usage:
 *   const banner = new GameBanner(canvasElement, { motion: 'system' });
 *   banner.start();
 *
 * Options (all optional):
 *   startAs      'defend' (default) or 'attack': the side the visitor starts on
 *   temptation   attacker's payoff b where an exploit pays (default 1.85; 1.8–2 gives the richest patterns)
 *   defence      factor d on a defender's payoff inside the ring (default 2; keep it above temptation)
 *   randomness   0–1 (default 0.6): 0 is the strict, symmetric game; higher gives more ragged shapes
 *   cell         cell size in px (default 12)
 *   speed        rounds per second (default 5; keep it low, fast flicker is unpleasant)
 *   radius       radius of the visitor's ring in px (default 130)
 *   swapSides    while nobody steers, show the attacking side now and then (default true)
 *   motion       'system' follows the visitor's reduced-motion setting (nothing moves unless the pointer
 *                does); 'full' always runs the self-playing version
 *   onMode       function called with 'defend' or 'attack' whenever the side changes
 *   accent       colour of compromised cells; default: the CSS variable --accent
 *   seed         a number; the same seed replays the same game (for testing)
 *
 * Colours come from CSS variables (see the top of assets/css/site.css): --accent, --fresh, --patch,
 * --accent-text, --patch-text, --banner-ring, --banner-dot, --banner-dot-alpha, --banner-label-bg. They are
 * read again whenever the theme changes.
 */
class GameBanner {
  constructor(canvas, options) {
    const o = options || {};
    const num = (v, d, lo, hi) => { const n = Number(v ?? d); return Math.max(lo, Math.min(hi, isFinite(n) ? n : d)); };
    this.canvas = canvas;
    this.cfg = {
      accent: o.accent || '',
      cell: Math.round(num(o.cell, 12, 6, 28)),
      speed: num(o.speed, 5, 1, 30),
      b: num(o.temptation, 1.85, 1, 2.5),
      d: num(o.defence, 2, 1, 4),
      rnd: num(o.randomness, 0.6, 0, 1),
      radius: num(o.radius, 130, 30, 400),
      swap: o.swapSides ?? true,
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
  }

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
      this.setMode(this.mode === 'attack' ? 'defend' : 'attack', this.clock);
    };
    this.host.addEventListener('pointermove', this.onMove);
    this.host.addEventListener('pointerdown', this.onDown);
    this.host.addEventListener('pointerleave', this.onLeave);
    this.host.addEventListener('pointercancel', this.onLeave);

    if ('ResizeObserver' in window) {
      this.ro = new ResizeObserver(() => {
        clearTimeout(this.resizeTimer);
        this.resizeTimer = setTimeout(() => {
          if (canvas.clientWidth !== this.w || canvas.clientHeight !== this.h) { this.buildGrid(); this.setMode(this.mode, this.clock); }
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
    };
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
    this.heat = new Float32Array(n);   // eased "compromised" display level
    this.fresh = new Float32Array(n);  // flash: defender just turned attacker
    this.patch = new Float32Array(n);  // flash: attacker just turned defender
    this.hot = new Uint8Array(n);      // which open breach a cell belongs to (0 = none)
    this.vul = this.landscape(cols, rows);  // 1 = ground an exploit can work on, 0 = hardened
    this.mask = new Float32Array(cols); // fades the board out behind the headline
    const wide = w > 900;
    for (let x = 0; x < cols; x++) {
      let m = 0.22;   // narrow screens: the board is behind the text, so it stays faint
      if (wide) {
        const u = ((x + 0.5) * p / w - 0.3) / 0.3;
        const t = Math.max(0, Math.min(1, u));
        m = 0.1 + 0.9 * t * t * (3 - 2 * t);
      }
      this.mask[x] = m;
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
    this.nextBreachAt = now + 500;
    if (changed && this.cfg.onMode) this.cfg.onMode(mode);
  }

  // ---- attacks ----------------------------------------------------------------

  // A breach starts from one compromised cell and spreads over a random patch of vulnerable ground.
  // The patch never reaches further than 0.85 ring radii from where it started, so a ring parked on it
  // covers all of it.
  openBreach(now) {
    if (!this.cols) return false;
    const p = this.cfg.cell, wide = this.w > 900, rand = this.rand;
    const R = this.cfg.radius / p;
    const cx = this.cur && this.zoneOn ? this.cur.x / p : -999, cy = this.cur && this.zoneOn ? this.cur.y / p : -999;
    for (let tries = 0; tries < 60; tries++) {
      const x = Math.floor(this.cols * (wide ? 0.5 + 0.47 * rand() : 0.08 + 0.84 * rand()));
      const y = Math.floor(this.rows * (0.1 + (wide ? 0.46 : 0.76) * rand()));
      if (x < 1 || x >= this.cols - 1 || y < 1 || y >= this.rows - 1) continue;
      const i = y * this.cols + x;
      if (!this.vul[i] || this.hot[i]) continue;
      const cap = Math.round(Math.PI * R * R * (0.14 + 0.45 * rand() * rand() + 0.15 * rand()));
      const reach = Math.max(3, Math.min(0.85 * R, 1.7 * Math.sqrt(cap / Math.PI) + 1));
      if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < R + 2) continue;
      if (this.zones.some((z) => z.live && Math.hypot(x + 0.5 - z.x, y + 0.5 - z.y) < 0.8 * (reach + z.reach))) continue;
      let id = 1;
      while (this.zones.some((z) => z.live && z.id === id)) id++;
      this.zones.push({
        id: id, x: x + 0.5, y: y + 0.5, cells: [i], cap: Math.max(8, cap), reach: reach,
        stringy: 0.1 + 0.75 * rand() * this.cfg.rnd,   // 0 = a compact blob, 1 = long arms
        rate: 2.5 + 5 * rand(), grow: 0,
        n: 1, touched: 0, ax: x + 0.5, ay: y + 0.5, sx: x + 0.5, sy: y + 0.5,
        age: 0, born: now, seenAt: now + 3000 + 3500 * rand(), endAt: now + 11000 + 8000 * rand(),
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
    const xMin = this.w > 900 ? Math.floor(cols * 0.45) : 0;
    zn.grow += zn.rate;
    while (zn.grow >= 1 && cells.length < zn.cap) {
      zn.grow -= 1;
      for (let t = 0; t < 6; t++) {
        // Growing from a recent cell makes arms; growing from any cell fills in a blob.
        const from = rand() < zn.stringy ? cells[cells.length - 1 - Math.floor(rand() * Math.min(5, cells.length))] : cells[Math.floor(rand() * cells.length)];
        const fx = from % cols, fy = (from - fx) / cols;
        const k = Math.floor(rand() * 4);
        const x = fx + (k === 0 ? 1 : k === 1 ? -1 : 0), y = fy + (k === 2 ? 1 : k === 3 ? -1 : 0);
        if (x < xMin || x >= cols || y < 0 || y >= rows) continue;
        const i = y * cols + x;
        if (this.hot[i] || !this.vul[i]) continue;
        if (Math.hypot(x + 0.5 - zn.x, y + 0.5 - zn.y) > zn.reach) continue;
        this.hot[i] = zn.id;
        cells.push(i);
        zn.sx += x + 0.5; zn.sy += y + 0.5;
        break;
      }
    }
  }

  closeBreach(zn, now, contained) {
    if (!zn.live) return;
    zn.live = false; zn.doneAt = now; zn.contained = contained;
    for (let k = 0; k < zn.cells.length; k++) this.hot[zn.cells[k]] = 0;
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
    // no self-play: the ring only exists while the pointer is moving, and fades out 2.5 s after it stops.
    const live = this.calm ? now - this.ptr.at < 2500 : (this.ptr.inside || now < this.ptr.until);
    this.live = live;
    if (live) this.lastLive = now;
    this.zoneOn = live || !this.calm;

    // Sides: defending is home. An attacking turn always ends; the self-playing banner shows one now and then.
    if (this.mode === 'attack') {
      if (now - this.modeAt > GameBanner.ATTACK_MS) this.setMode('defend', now);
    } else if (cfg.swap && !this.calm && !live && now - Math.max(this.modeAt, this.lastLive) > GameBanner.DEFEND_MS) this.setMode('attack', now);

    let tx, ty, k;
    if (live) { tx = this.ptr.x; ty = this.ptr.y; k = 0.3; }
    else if (this.calm) { tx = this.cur ? this.cur.x : this.w * 0.7; ty = this.cur ? this.cur.y : this.h * 0.5; k = 0; }
    else {
      // Self-play. Defending: go to the oldest breach that has been noticed and stay until it is contained.
      const p = cfg.cell;
      let target = null;
      if (this.mode === 'defend') {
        for (let z = 0; z < this.zones.length; z++) {
          const zn = this.zones[z];
          if (zn.live && now > zn.seenAt && (!target || zn.born < target.born)) target = zn;
        }
      }
      if (target) {
        // Aim at the attackers that are left, so that an arm sticking out of the ring is followed.
        const m = target.n > 0 ? target.n : target.cells.length;
        tx = (target.n > 0 ? target.ax : target.sx) / m * p;
        ty = (target.n > 0 ? target.ay : target.sy) / m * p;
        k = 0.035;
      }
      else {
        const t = now / 1000, wide = this.w > 900;
        tx = this.w * ((wide ? 0.72 : 0.5) + (wide ? 0.17 : 0.3) * Math.sin(t * 0.37));
        ty = this.h * (0.5 + 0.27 * Math.sin(t * 0.53 + 1.3));
        k = this.mode === 'defend' ? 0.012 : 0.05;
      }
    }
    if (!this.cur) this.cur = { x: tx, y: ty };
    this.cur.x += (tx - this.cur.x) * k;
    this.cur.y += (ty - this.cur.y) * k;

    // Nothing on the board and no ring: after the last fades have played out, stop redrawing.
    if (!this.zoneOn && this.active === 0 && !this.zones.length) {
      this.idleFor += dt;
      if (this.idleFor > 2500) return;
    } else this.idleFor = 0;

    this.acc += dt;
    const stepMs = 1000 / cfg.speed;
    let n = 0;
    while (this.acc >= stepMs && n < 3) { this.step(now); this.acc -= stepMs; n++; }
    if (this.acc > stepMs) this.acc = 0;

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
    const bHi = this.cfg.b, bLo = 0.9, dRing = attack ? 1 : this.cfg.d;
    // A cell follows its best neighbour only with a certain probability, attackers more hesitantly.
    const qAttack = 1 - 0.5 * this.cfg.rnd, qDefend = 1 - 0.18 * this.cfg.rnd;
    const zones = this.zones;
    const byId = {};
    for (let z = 0; z < zones.length; z++) {
      const zn = zones[z];
      zn.n = 0; zn.touched = 0; zn.ax = 0; zn.ay = 0;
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
        else sc[i] = c * (inRing ? dRing : 1);                                      // the ring amplifies defence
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
        if (v !== was && rand() > (v ? qAttack : qDefend)) v = was;
        nx[i] = v;
        if (v !== was) { changed++; if (v) { this.fresh[i] = 1; this.patch[i] = 0; } else { this.patch[i] = 1; this.fresh[i] = 0; } }
        if (v) {
          active++;
          const ddx = x + 0.5 - cx, ddy = y + 0.5 - cy;
          if (ddx * ddx + ddy * ddy < R2) zoneD++;
          if (hot[i]) { const zn = byId[hot[i]]; zn.n++; zn.ax += x + 0.5; zn.ay += y + 0.5; }
        }
      }
    }
    this.s = nx; this.nx = s;
    this.active = active; this.zoneD = zoneD;
    const g = this.s;
    const compromise = (i) => { if (!g[i]) { g[i] = 1; this.fresh[i] = 1; this.patch[i] = 0; this.active++; return true; } return false; };

    // The visitor's own move, on the cell under the ring's centre.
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
      } else if (g[i]) { g[i] = 0; this.patch[i] = 1; this.fresh[i] = 0; }
      this.seedCell = i;
    }

    if (attack) return;

    // Breaches: they spread, re-seed themselves, and end when contained or when the attacker gives up.
    // With reduced motion they only exist while the pointer is moving.
    let open = 0;
    for (let z = 0; z < zones.length; z++) {
      const zn = zones[z];
      if (!zn.live) continue;
      zn.age++;
      if (this.calm && !this.live) { this.closeBreach(zn, now, false); continue; }
      if (zn.n === 0 && zn.age > 2) {
        if (zn.touched > 0) { this.closeBreach(zn, now, true); continue; }
        compromise(zn.cells[Math.floor(rand() * zn.cells.length)]);
      } else if (now > zn.endAt && zn.touched === 0) { this.closeBreach(zn, now, false); continue; }
      else if (zn.touched === 0 && rand() < 0.25 * this.cfg.rnd) compromise(zn.cells[Math.floor(rand() * zn.cells.length)]);
      this.growBreach(zn);
      open++;
    }
    for (let z = zones.length - 1; z >= 0; z--) if (!zones[z].live && now - zones[z].doneAt > 900) zones.splice(z, 1);
    const most = this.calm ? 1 : (this.w > 900 ? 4 : 2);
    if (open < most && now >= this.nextBreachAt && (!this.calm || this.live)) {
      this.openBreach(now);
      this.nextBreachAt = now + (open === 0 ? 500 : 900) + 1700 * rand();
    }
  }

  draw(now, dt) {
    const ctx = this.ctx, p = this.cfg.cell, cols = this.cols, rows = this.rows;
    const s = this.s, heat = this.heat, fresh = this.fresh, patch = this.patch, mask = this.mask, col = this.col;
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

    // The ground an open breach has spread over is tinted; a contained breach flashes blue and fades.
    for (let z = 0; z < this.zones.length; z++) {
      const zn = this.zones[z];
      let a;
      if (zn.live) { ctx.fillStyle = col.attack; a = 0.13 * Math.min(1, (now - zn.born) / 600); }
      else if (zn.contained) { ctx.fillStyle = col.patch; a = 0.4 * (1 - (now - zn.doneAt) / 800); }
      else { ctx.fillStyle = col.attack; a = 0.13 * (1 - (now - zn.doneAt) / 800); }
      if (a <= 0.004) continue;
      for (let k = 0; k < zn.cells.length; k++) {
        const i = zn.cells[k], x = i % cols, y = (i - x) / cols;
        ctx.globalAlpha = a * mask[x];
        ctx.fillRect(x * p, y * p, p, p);
      }
    }

    const kHeat = 1 - Math.exp(-dt / 110), kFresh = Math.exp(-dt / 320), kPatch = Math.exp(-dt / 520);
    const g = p - 2;
    ctx.fillStyle = col.attack;
    for (let y = 0, i = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++, i++) {
        const h = heat[i] + ((s[i] ? 1 : 0) - heat[i]) * kHeat;
        heat[i] = h;
        if (h > 0.02) { ctx.globalAlpha = 0.92 * h * mask[x]; ctx.fillRect(x * p + 1, y * p + 1, g, g); }
      }
    }
    ctx.fillStyle = col.fresh;
    for (let y = 0, i = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++, i++) {
        const f = fresh[i];
        if (f > 0.02) { ctx.globalAlpha = f * mask[x]; ctx.fillRect(x * p + 1, y * p + 1, g, g); fresh[i] = f * kFresh; }
      }
    }
    ctx.fillStyle = col.patch;
    for (let y = 0, i = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++, i++) {
        const f = patch[i];
        if (f > 0.02) { ctx.globalAlpha = 0.85 * f * mask[x]; ctx.fillRect(x * p + 1, y * p + 1, g, g); patch[i] = f * kPatch; }
      }
    }

    // The ring: the visitor's reach. A shrinking arc counts down to the next change of sides.
    if (this.zoneOn && this.cur) {
      const attack = this.mode === 'attack';
      const R = this.cfg.radius, x = this.cur.x, y = this.cur.y;
      const dim = this.w > 900 ? 1 : 0.4;
      ctx.fillStyle = attack ? col.attack : col.patch;
      ctx.globalAlpha = 0.07 * dim;
      ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = attack ? col.attack : col.ring;
      ctx.globalAlpha = 0.55 * dim; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.stroke();
      let left = -1;
      if (attack) left = 1 - (now - this.modeAt) / GameBanner.ATTACK_MS;
      else if (this.cfg.swap && !this.calm && !this.live) left = 1 - (now - Math.max(this.modeAt, this.lastLive)) / GameBanner.DEFEND_MS;
      if (left > 0) {
        ctx.globalAlpha = 0.95 * dim; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, left)); ctx.stroke();
      }
      if (this.w <= 900) { ctx.globalAlpha = 1; return; }   // no label over the text on narrow screens
      const label = (this.live ? 'you: ' : 'auto: ') + (attack ? 'attacker' : 'defender');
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
