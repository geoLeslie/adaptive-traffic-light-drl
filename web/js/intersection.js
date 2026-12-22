/* Top-down drawing of the four-arm intersection on a <canvas>.
 *
 * Geometry follows sumo/network/intersection.net.xml: left-hand traffic, one incoming
 * and one outgoing lane per arm. Everything is drawn in a 480 x 480 logical space and
 * scaled to the canvas size.
 */
(function () {
  'use strict';

  const S = 480;            // logical canvas size
  const C = S / 2;          // centre
  const R = 19;             // road half width
  const O = 9.5;            // lane centre offset from the road centreline
  const J = 28;             // junction half size (box)
  const SL = J + 14;        // stop line distance from the centre (zebra sits in between)
  const CAR_L = 9, CAR_W = 6, SPACING = 11;
  const ARM_END = C + 4;    // distance from the centre to the canvas edge (+ a little)
  const ARM_LEN = ARM_END - SL;   // lane length visible on the canvas
  const LAG = 2;                  // s a car spends between leaving its approach and reaching the exit road

  const COLORS = {
    ground: '#CBD2CD',
    block: '#E6E9E6',
    road: '#2C3136',
    marking: 'rgba(247, 247, 242, 0.92)',
    markingSoft: 'rgba(247, 247, 242, 0.45)',
    approach: '#AEB8C1',
    crossing: '#FFFFFF',
    go: '#12A150', amber: '#F0A500', stop: '#D62839', lampOff: '#3B4248',
  };

  // Incoming lane: stop-line point and travel direction (towards the junction).
  const IN = {
    N: { p: [C + O, C - SL], d: [0, 1] },
    S: { p: [C - O, C + SL], d: [0, -1] },
    E: { p: [C + SL, C + O], d: [-1, 0] },
    W: { p: [C - SL, C - O], d: [1, 0] },
  };
  // Outgoing lane: start point at the junction edge and travel direction (away).
  const OUT = {
    N: { p: [C - O, C - SL], d: [0, -1] },
    S: { p: [C + O, C + SL], d: [0, 1] },
    E: { p: [C + SL, C - O], d: [1, 0] },
    W: { p: [C - SL, C + O], d: [-1, 0] },
  };
  // (approach, movement) -> exit arm; matches src/traffic_rl/scenarios.py
  const EXIT = {
    Ns: 'S', Nr: 'W', Nl: 'E',
    Ss: 'N', Sr: 'E', Sl: 'W',
    Es: 'W', Er: 'N', El: 'S',
    Ws: 'E', Wr: 'S', Wl: 'N',
  };
  const APPROACHES = ['N', 'S', 'E', 'W'];
  const NS = { N: true, S: true };

  function lerp(a, b, f) { return a + (b - a) * f; }

  function mix(c1, c2, f) {
    const a = parseInt(c1.slice(1), 16), b = parseInt(c2.slice(1), 16);
    const r = Math.round(lerp(a >> 16, b >> 16, f));
    const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, f));
    const bl = Math.round(lerp(a & 255, b & 255, f));
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
  }

  /** Car colour by how long the car has waited (s). */
  function waitColor(w) {
    if (w <= 30) return mix('#DDE3E8', '#F3C95C', w / 30);
    if (w <= 90) return mix('#F3C95C', '#D62839', (w - 30) / 60);
    return '#B81E31';
  }

  /** Signal colour for one approach given the SUMO phase index (0..5). */
  function signalColor(phase, approach) {
    const ns = !!NS[approach];
    if (ns && phase === 0) return COLORS.go;
    if (ns && phase === 1) return COLORS.amber;
    if (!ns && phase === 3) return COLORS.go;
    if (!ns && phase === 4) return COLORS.amber;
    return COLORS.stop;
  }

  function cubic(p0, p1, p2, p3, t) {
    const u = 1 - t;
    return [
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ];
  }

  /** Position and heading of a crossing car, progress f in [0, 1]. */
  function crossingPose(code, f) {
    const a = code[0];
    const inn = IN[a], out = OUT[EXIT[code]];
    const k = code[1] === 's' ? SL * 0.66 : SL * 0.55;
    const p0 = inn.p, p3 = out.p;
    const p1 = [p0[0] + inn.d[0] * k, p0[1] + inn.d[1] * k];
    const p2 = [p3[0] - out.d[0] * k, p3[1] - out.d[1] * k];
    const SPLIT = 0.5; // first half: through the junction, second half: down the exit road
    if (f < SPLIT) {
      const t = f / SPLIT;
      const pos = cubic(p0, p1, p2, p3, t);
      const ahead = cubic(p0, p1, p2, p3, Math.min(1, t + 0.02));
      const ang = Math.atan2(ahead[1] - pos[1], ahead[0] - pos[0]) || Math.atan2(inn.d[1], inn.d[0]);
      return { x: pos[0], y: pos[1], ang, alpha: 1 };
    }
    const s = ((f - SPLIT) / (1 - SPLIT)) * (ARM_END + 12 - SL);
    return {
      x: p3[0] + out.d[0] * s,
      y: p3[1] + out.d[1] * s,
      ang: Math.atan2(out.d[1], out.d[0]),
      alpha: 1,
    };
  }

  function drawCar(ctx, x, y, ang, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.roundRect(-CAR_L / 2 + 0.8, -CAR_W / 2 + 1, CAR_L, CAR_W, 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(-CAR_L / 2, -CAR_W / 2, CAR_L, CAR_W, 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(38,43,48,0.55)';          // windscreen, at the front
    ctx.fillRect(CAR_L / 2 - 3.4, -CAR_W / 2 + 1, 1.6, CAR_W - 2);
    ctx.restore();
  }

  // ------------------------------------------------------------------ static layer
  function drawStatic(ctx) {
    ctx.fillStyle = COLORS.ground;
    ctx.fillRect(0, 0, S, S);

    // City blocks with a pavement, one per corner.
    const gap = R + 7;
    ctx.fillStyle = COLORS.block;
    [[0, 0], [C + gap, 0], [0, C + gap], [C + gap, C + gap]].forEach(([x, y]) => {
      ctx.beginPath();
      ctx.roundRect(x - 2, y - 2, C - gap + 2, C - gap + 2, 10);
      ctx.fill();
    });

    // Roads
    ctx.fillStyle = COLORS.road;
    ctx.fillRect(C - R, 0, 2 * R, S);
    ctx.fillRect(0, C - R, S, 2 * R);
    ctx.beginPath();
    ctx.roundRect(C - J - 6, C - J - 6, 2 * (J + 6), 2 * (J + 6), 8);
    ctx.fill();

    // Black-and-white kerb stripes along the road edges (as painted on Indonesian kerbs).
    const STRIPE = 6;
    for (const side of [-1, 1]) {
      for (let s = 0; s < S; s += STRIPE) {
        if (Math.abs(s + STRIPE / 2 - C) < J + 6) continue;
        ctx.fillStyle = (Math.floor(s / STRIPE) % 2) ? '#F7F7F2' : '#1F2327';
        ctx.fillRect(C + side * R + (side > 0 ? 0 : -2), s, 2, STRIPE);
        ctx.fillRect(s, C + side * R + (side > 0 ? 0 : -2), STRIPE, 2);
      }
    }

    // Centre lines: dashed far out, solid on the last stretch before the stop line.
    ctx.strokeStyle = COLORS.marking;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([9, 9]);
    ctx.beginPath();
    ctx.moveTo(C, 0); ctx.lineTo(C, C - SL - 40);
    ctx.moveTo(C, C + SL + 40); ctx.lineTo(C, S);
    ctx.moveTo(0, C); ctx.lineTo(C - SL - 40, C);
    ctx.moveTo(C + SL + 40, C); ctx.lineTo(S, C);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(C, C - SL - 40); ctx.lineTo(C, C - SL);
    ctx.moveTo(C, C + SL + 40); ctx.lineTo(C, C + SL);
    ctx.moveTo(C - SL - 40, C); ctx.lineTo(C - SL, C);
    ctx.moveTo(C + SL + 40, C); ctx.lineTo(C + SL, C);
    ctx.stroke();

    // Zebra crossings between the junction box and the stop lines.
    ctx.fillStyle = COLORS.markingSoft;
    const zebraDepth = 9, zebraStart = J + 2.5;
    for (let x = C - R + 2; x < C + R - 2; x += 5) {
      ctx.fillRect(x, C - zebraStart - zebraDepth, 2.6, zebraDepth);
      ctx.fillRect(x, C + zebraStart, 2.6, zebraDepth);
    }
    for (let y = C - R + 2; y < C + R - 2; y += 5) {
      ctx.fillRect(C - zebraStart - zebraDepth, y, zebraDepth, 2.6);
      ctx.fillRect(C + zebraStart, y, zebraDepth, 2.6);
    }

    // Stop lines across each incoming lane.
    ctx.fillStyle = COLORS.marking;
    ctx.fillRect(C, C - SL - 1.5, R, 2.2);          // N (east half)
    ctx.fillRect(C - R, C + SL - 0.7, R, 2.2);      // S (west half)
    ctx.fillRect(C + SL - 0.7, C, 2.2, R);          // E (south half)
    ctx.fillRect(C - SL - 1.5, C - R, 2.2, R);      // W (north half)

    // Direction arrows painted on each incoming lane.
    ctx.fillStyle = COLORS.markingSoft;
    for (const a of APPROACHES) {
      const { p, d } = IN[a];
      const x = p[0] - d[0] * 70, y = p[1] - d[1] * 70;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(d[1], d[0]));
      ctx.beginPath();
      ctx.moveTo(7, 0); ctx.lineTo(0, -4.5); ctx.lineTo(0, -1.5); ctx.lineTo(-8, -1.5);
      ctx.lineTo(-8, 1.5); ctx.lineTo(0, 1.5); ctx.lineTo(0, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Arm labels
    ctx.fillStyle = 'rgba(38,43,48,0.55)';
    ctx.font = '700 13px Overpass, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', C - R - 14, 16);
    ctx.fillText('S', C + R + 14, S - 14);
    ctx.fillText('E', S - 16, C + R + 14);
    ctx.fillText('W', 16, C - R - 14);
  }

  // ------------------------------------------------------------------ cars
  // Distance (px) from the stop line to the centre of the k-th car in a queue.
  const slot = (k) => 1 + CAR_L / 2 + k * SPACING;

  function newCar(s, stopped, w, serial) {
    return { s, serial, w: w || 0, stopF: stopped ? 1 : 0 };
  }

  function waitTarget(k, q, maxWait) {
    return q > 1 ? maxWait * (1 - (k / q) * 0.85) : maxWait;
  }

  /** Cars that leave each approach at second i, with their real turn: the crossing events
   *  of the exit road, moved LAG seconds earlier. Built once per run. */
  function buildLeaves(run) {
    const leaves = Array.from({ length: run.n }, () => [[], [], [], []]);
    run.cross.forEach((codes, i) => {
      if (!codes) return;
      codes.split(',').forEach((code) => {
        leaves[Math.max(0, i - LAG)][APPROACHES.indexOf(code[0])].push(code[1]);
      });
    });
    // Replay the same front removals as stepSecond, including count corrections.
    // This lets a seek rebuild the same visual IDs without replaying the animation.
    run._front = run.veh.map((counts, a) => {
      const first = new Uint32Array(run.n);
      first[0] = a * 1024;
      for (let i = 1; i < run.n; i++) {
        const removed = Math.min(counts[i-1], leaves[i][a].length);
        first[i] = first[i-1] + Math.max(removed, counts[i-1] - counts[i]);
      }
      return first;
    });
    return leaves;
  }

  // ------------------------------------------------------------------ renderer
  class IntersectionView {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.staticLayer = document.createElement('canvas');
      this.run = null;
      this.crossDur = 3.2;
      this.onEvent = null; // callback(type, t) for decision chips
      this.reset();
      this.resize();
    }

    setRun(run) {
      this.run = run;
      if (!run._leaves) run._leaves = buildLeaves(run);
      this.reset();
    }

    reset() {
      this.particles = [];
      this.cars = null;
      this.lastT = null;
      this.lastClock = null;
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(200, Math.round(this.canvas.clientWidth * dpr));
      if (this.canvas.width === w && this.scale) return;
      this.canvas.width = w;
      this.canvas.height = w;
      this.scale = w / S;
      this.staticLayer.width = w;
      this.staticLayer.height = w;
      const sctx = this.staticLayer.getContext('2d');
      sctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      drawStatic(sctx);
    }

    index(t) {
      const run = this.run;
      return Math.max(0, Math.min(run.n - 1, Math.floor(t) - run.t0));
    }

    finished(t) {
      return Math.floor(t) > this.run.t0 + this.run.n - 1;
    }

    /** Place exactly veh[a][i] cars on every approach: q stopped in line, the rest spread out behind. */
    init(i) {
      const run = this.run;
      this.cars = APPROACHES.map((_, a) => {
        const veh = run.veh[a][i];
        const q = Math.min(run.q[a][i], veh);
        const wait = run.wait[a][i];
        const list = [];
        for (let k = 0; k < veh; k++) {
          const stopped = k < q;
          const s = stopped ? slot(k) : slot(q) + (k - q + 1) * SPACING * 2.4;
          list.push(newCar(s, stopped, stopped ? waitTarget(k, q, wait) : 0, run._front[a][i] + k));
        }
        return list;
      });
    }

    /** Apply the counts of simulated second i: cars leave in front, new cars enter at the far end. */
    stepSecond(i, clock) {
      const run = this.run;
      for (let a = 0; a < 4; a++) {
        const list = this.cars[a];
        const turns = run._leaves[i][a];
        const code = APPROACHES[a];
        turns.forEach((turn, j) => {
          const car = list.shift();
          if (car) this.particles.push({ code: code + turn, s0: car.s, serial: car.serial, start: clock + j * 0.25, dur: this.crossDur });
        });
        const target = run.veh[a][i];
        while (list.length > target) {            // counts disagree with the crossing events (rare)
          const car = list.shift();
          this.particles.push({ code: code + 's', s0: car.s, serial: car.serial, start: clock, dur: this.crossDur });
        }
        while (list.length < target) {            // a vehicle entered the approach
          const last = list[list.length - 1];
          list.push(newCar(Math.max(ARM_LEN + CAR_L, last ? last.s + SPACING : 0), false, 0, run._front[a][i] + list.length));
        }
      }
    }

    /** Move cars toward their queue slot or toward the car ahead. Never overtakes, never reverses. */
    update(dt, i, speed) {
      if (dt <= 0) return;
      const run = this.run;
      const V = 22 * Math.min(Math.max(speed, 1), 6);   // px per real second
      for (let a = 0; a < 4; a++) {
        const list = this.cars[a];
        const q = Math.min(run.q[a][i], list.length);
        const wait = run.wait[a][i];
        for (let k = 0; k < list.length; k++) {
          const car = list[k];
          let goal = k < q ? slot(k) : 0;
          if (k > 0) goal = Math.max(goal, list[k - 1].s + SPACING);
          if (car.s > goal) {
            const gap = car.s - goal;
            car.s -= Math.min(gap, V * dt * Math.min(1, 0.3 + gap / 30));
          }
          const stopped = k < q ? 1 : 0;
          car.stopF += (stopped - car.stopF) * Math.min(1, dt * 6);
          car.w += ((stopped ? waitTarget(k, q, wait) : 0) - car.w) * Math.min(1, dt * 5);
        }
      }
    }

    advance(t, clock, speed) {
      const run = this.run;
      if (!run) return;
      const prev = this.lastT;
      const dt = this.lastClock === null ? 0 : Math.min(0.1, Math.max(0, clock - this.lastClock));
      this.lastT = t;
      this.lastClock = clock;
      this.crossDur = Math.max(0.55, 3.2 / Math.max(speed, 0.01));
      const i = this.index(t);

      if (!this.cars || prev === null || t < prev || t - prev > 30) {
        this.particles = [];
        this.init(i);
        return;
      }
      for (let s = Math.floor(prev) + 1; s <= Math.floor(t); s++) {
        const k = s - run.t0;
        if (k < 0 || k >= run.n) continue;
        this.stepSecond(k, clock);
        if (this.onEvent) {
          if (run.decision[k] === 2) this.onEvent('switch', s);
          if (run.forcedSet && run.forcedSet.has(k)) this.onEvent('forced', s);
        }
      }
      this.update(dt, i, speed);
      if (this.particles.length > 400) this.particles.splice(0, this.particles.length - 400);
    }

    draw(t, clock) {
      const ctx = this.ctx;
      const run = this.run;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.staticLayer, 0, 0);
      if (!run || !this.cars) return;
      ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);

      const i = this.index(t);
      const done = this.finished(t);
      const phase = done ? -1 : run.phase[i];

      this.forEachVehicle(t, clock, (...args) => drawCar(ctx, ...args),
        (name, hidden) => this.drawOverflow(ctx, name, hidden, ARM_LEN - 12));

      // Signal heads, drawn last so cars never cover them.
      for (const name of APPROACHES) this.drawSignal(ctx, name, phase);
    }

    // Both renderers share the same reconstructed trajectories and turn events.
    forEachVehicle(t, clock, carAt, overflow) {
      const run = this.run;
      const i = this.index(t);
      for (let a = 0; a < 4; a++) {
        const name = APPROACHES[a];
        const { p, d } = IN[name];
        const ang = Math.atan2(d[1], d[0]);
        const q = Math.min(run.q[a][i], this.cars[a].length);
        let hidden = 0;
        this.cars[a].forEach((car, k) => {
          if (overflow && car.s > ARM_LEN + CAR_L) { if (k < q) hidden++; return; }
          const color = mix(COLORS.approach, waitColor(car.w), car.stopF);
          carAt(p[0] - d[0] * car.s, p[1] - d[1] * car.s, ang, color, 1, car.serial);
        });
        if (hidden > 0) overflow(name, hidden);
      }

      // Cars crossing the junction: first the last stretch of their approach lane, then the turn.
      const alive = [];
      for (const pt of this.particles) {
        const e = clock - pt.start;
        const pre = Math.min(1.2, pt.s0 / 80);
        if (e < pre) {
          const { p, d } = IN[pt.code[0]];
          const s = pre > 0 ? pt.s0 * (1 - Math.max(0, e) / pre) : 0;
          carAt(p[0] - d[0] * s, p[1] - d[1] * s, Math.atan2(d[1], d[0]), COLORS.crossing, 1, pt.serial);
          alive.push(pt);
          continue;
        }
        const f = (e - pre) / pt.dur;
        if (f >= 1) continue;
        const pose = crossingPose(pt.code, f);
        carAt(pose.x, pose.y, pose.ang, COLORS.crossing, pose.alpha, pt.serial);
        alive.push(pt);
      }
      this.particles = alive;
    }

    drawSignal(ctx, name, phase) {
      const { p, d } = IN[name];
      const left = [d[1], -d[0]]; // driver's left (kerb side in left-hand traffic)
      const off = R - O + 8;
      const x = p[0] + left[0] * off - d[0] * 2;
      const y = p[1] + left[1] * off - d[1] * 2;
      const color = phase < 0 ? COLORS.lampOff : signalColor(phase, name);
      ctx.save();
      ctx.fillStyle = '#1B1F23';
      ctx.beginPath();
      ctx.roundRect(x - 6, y - 6, 12, 12, 3.5);
      ctx.fill();
      if (phase >= 0) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawOverflow(ctx, name, extra, s) {
      const { p, d } = IN[name];
      const x = p[0] - d[0] * s, y = p[1] - d[1] * s;
      const label = `+${extra}`;
      ctx.save();
      ctx.font = '800 11px Overpass, system-ui, sans-serif';
      const w = ctx.measureText(label).width + 10;
      ctx.fillStyle = '#D62839';
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - 8, w, 16, 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x, y + 1);
      ctx.restore();
    }
  }

  window.IntersectionView = IntersectionView;
  window.TrafficColors = { waitColor, signalColor, go: COLORS.go, amber: COLORS.amber };
})();
