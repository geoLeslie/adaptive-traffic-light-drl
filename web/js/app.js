/* Page controller: episode selection, shared simulation clock, panels, charts, tables. */
(function () {
  'use strict';

  const D = window.REPLAY_DATA;
  if (!D) {
    document.getElementById('panels').innerHTML =
      '<p class="text-stop font-semibold">Replay data not found. Run <code>python scripts/build_web_data.py</code> to create web/data/replays.js.</p>';
    return;
  }

  // ------------------------------------------------------------------ content
  const CTRL = {
    fixed_pkji: {
      label: 'PKJI fixed timer', short: 'Fixed timer', color: '#0B8580',
      how: 'Green for 15 s north–south and 17 s east–west, a 40 s cycle designed with PKJI. It never looks at the traffic.',
      switchText: 'Timer ends green',
    },
    queue_rule: {
      label: 'Queue rule', short: 'Queue rule', color: '#7A5AA6',
      how: 'Every 5 s, switches when the red road’s longest queue is more than 3 cars longer than the green road’s.',
      switchText: 'Switch',
    },
    dqn_full_s100: {
      label: 'DQN agent', short: 'DQN', color: '#1D4F91',
      how: 'Every 5 s, a neural network reads queues, waiting times and green time, then keeps the green or switches.',
      switchText: 'Switch',
    },
  };
  const ORDER = ['fixed_pkji', 'queue_rule', 'dqn_full_s100'];

  const SCENARIO = {
    balanced: { title: 'Balanced', blurb: 'Even traffic, about 300 vehicles/h on each approach' },
    unbalanced: { title: 'Unbalanced', blurb: 'One road carries three times the traffic of the other' },
    surge: { title: 'Surge', blurb: 'One approach surges for ten minutes' },
    shift: { title: 'Shift', blurb: 'The busy road swaps partway through' },
    stress: { title: 'Stress', blurb: 'Near capacity and never seen in training' },
  };

  const PHASE_TEXT = ['North–south green', 'North–south yellow', 'All red', 'East–west green', 'East–west yellow', 'All red'];
  const PHASE_DOT = ['#12A150', '#F0A500', '#D62839', '#12A150', '#F0A500', '#D62839'];
  const SPEEDS = [1, 5, 10, 30, 60];
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const fmt = (v, d = 1) => Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const mmss = window.mmss;
  const $ = (id) => document.getElementById(id);

  function episodeNote(ep) {
    const s = (c) => ep.runs[c].summary;
    const pk = fmt(s('fixed_pkji').avg_wait_s, 2), qr = fmt(s('queue_rule').avg_wait_s, 2), dq = fmt(s('dqn_full_s100').avg_wait_s, 2);
    const pa = ep.perApproach || {};
    switch (ep.scenario) {
      case 'balanced':
        return { text: `Light, even traffic. All three controllers keep up, and the DQN keeps the average wait lowest: ${dq} s, against ${qr} s for the queue rule and ${pk} s for the fixed timer.` };
      case 'unbalanced': {
        const ew = (pa.E || 0) + (pa.W || 0), ns = (pa.N || 0) + (pa.S || 0);
        const busy = ew >= ns ? 'East–west' : 'North–south';
        return {
          text: `${busy} carries ${Math.max(ew, ns)} of ${ep.vehicles} vehicles. This is the one replayed episode where the queue rule beats the DQN (${qr} s against ${dq} s). Twice, the agent hands the green to an almost empty north–south road while 14 cars still wait on the east approach.`,
          jumps: [{ label: 'Watch the switch at 16:48', t: 998 }, { label: 'Watch the switch at 20:18', t: 1208 }],
        };
      }
      case 'shift':
        return { text: `The busy road changes halfway through. The fixed timer keeps its 15/17 s split and ends at ${pk} s average wait. Both adaptive controllers follow the change: ${qr} s for the queue rule and ${dq} s for the DQN.`, jumps: [{ label: 'Jump to 15:00', t: 900 }] };
      case 'stress':
        return { text: `About 480 vehicles/h on every approach, a pattern the agent never saw in training. Queues spill back on every arm, and the DQN still ends with the lowest average wait: ${dq} s, against ${qr} s for the queue rule and ${pk} s for the fixed timer.`, jumps: [{ label: 'Jump to the peak at 25:00', t: 1500 }] };
      default:
        return { text: '' };
    }
  }

  // ------------------------------------------------------------------ state
  const state = { ep: null, t: 0, tMax: 1, playing: false, speed: 10, clock: 0, lastTs: null, lastSecond: -1 };
  const views = {};
  const panelEls = {};
  const raceEls = {};
  const chart = new window.QueueChart($('queue-chart'), $('chart-tip'));
  chart.onSeek = (t) => seek(t);

  // ------------------------------------------------------------------ build static UI
  function buildPicker() {
    const box = $('episode-picker');
    D.episodes.forEach((ep, idx) => {
      const meta = SCENARIO[ep.scenario] || { title: ep.scenario, blurb: '' };
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ep-btn text-left rounded-xl px-4 py-3 bg-slab/70 ring-1 ring-asphalt/10';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', 'false');
      b.dataset.idx = idx;
      b.innerHTML = `
        <span class="flex items-baseline justify-between gap-2">
          <span class="font-extrabold text-lg leading-tight">${meta.title}</span>
          <span class="ep-meta text-xs text-asphalt-mute tabular-nums">${ep.vehicles} vehicles</span>
        </span>
        <span class="ep-meta block text-sm text-asphalt-mute leading-snug mt-0.5">${meta.blurb}</span>`;
      b.addEventListener('click', () => selectEpisode(idx, true));
      box.appendChild(b);
    });
  }

  function buildSpeed() {
    const g = $('speed-group');
    SPEEDS.forEach((s) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg px-2.5 py-1 rounded-full text-sm font-semibold tabular-nums';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(s === state.speed));
      b.textContent = `${s}×`;
      b.addEventListener('click', () => {
        state.speed = s;
        g.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      });
      g.appendChild(b);
    });
  }

  function buildPanels() {
    const box = $('panels');
    ORDER.forEach((id) => {
      const c = CTRL[id];
      const el = document.createElement('article');
      el.className = 'min-w-0';
      el.setAttribute('aria-label', c.label);
      el.innerHTML = `
        <header class="border-t-4 pt-3" style="border-color:${c.color}">
          <h3 class="text-xl font-extrabold tracking-tight">${c.label}</h3>
          <p class="text-sm text-asphalt-mute leading-snug mt-1 min-h-[2.6em]">${c.how}</p>
        </header>
        <div class="relative mt-3">
          <canvas class="block w-full aspect-square rounded-2xl" role="img" aria-label="Intersection controlled by ${c.label}"></canvas>
          <div data-chip class="chip pointer-events-none absolute top-3 left-1/2 rounded-full px-3 py-1 text-sm font-bold text-white shadow-lg"></div>
          <div data-done class="hidden absolute inset-x-3 bottom-3 rounded-xl bg-asphalt/90 text-white px-4 py-3 text-sm"></div>
        </div>
        <dl class="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 tabular-nums">
          <div class="col-span-2 flex items-center gap-2">
            <span data-phase-dot class="w-3 h-3 rounded-full shrink-0"></span>
            <dt class="sr-only">Signal</dt>
            <dd class="font-bold"><span data-phase></span> <span data-phase-time class="text-asphalt-mute font-semibold"></span></dd>
          </div>
          <div><dt class="text-xs text-asphalt-mute">Stopped now</dt><dd class="text-2xl font-extrabold leading-tight" data-queue></dd></div>
          <div><dt class="text-xs text-asphalt-mute">Longest wait now</dt><dd class="text-2xl font-extrabold leading-tight" data-wait></dd></div>
          <div><dt class="text-xs text-asphalt-mute">Crossed</dt><dd class="text-lg font-bold leading-tight" data-crossed></dd></div>
          <div><dt class="text-xs text-asphalt-mute" data-extra-label>Switches</dt><dd class="text-lg font-bold leading-tight" data-extra></dd></div>
        </dl>`;
      box.appendChild(el);
      const q = (sel) => el.querySelector(sel);
      panelEls[id] = {
        chip: q('[data-chip]'), done: q('[data-done]'), phase: q('[data-phase]'), phaseTime: q('[data-phase-time]'),
        phaseDot: q('[data-phase-dot]'), queue: q('[data-queue]'), wait: q('[data-wait]'),
        crossed: q('[data-crossed]'), extra: q('[data-extra]'), extraLabel: q('[data-extra-label]'), chipTimer: 0,
      };
      if (id === 'dqn_full_s100') panelEls[id].extraLabel.textContent = 'Switches / reward';
      const view = new window.IntersectionView(q('canvas'));
      view.onEvent = (type) => showChip(id, type);
      views[id] = view;
    });
  }

  function buildRace() {
    const box = $('race');
    ORDER.forEach((id) => {
      const c = CTRL[id];
      const row = document.createElement('div');
      row.className = 'grid grid-cols-[7.5rem_minmax(0,1fr)_auto] sm:grid-cols-[10rem_minmax(0,1fr)_14rem] items-center gap-3 sm:gap-5';
      row.innerHTML = `
        <span class="font-bold text-sm sm:text-base">${c.short}</span>
        <div class="h-7 rounded-md bg-asphalt/10 overflow-hidden"><div class="race-fill h-full rounded-md" style="width:0;background:${c.color}"></div></div>
        <span class="tabular-nums text-sm"><b data-v class="text-base"></b> <span data-d class="text-asphalt-mute"></span></span>`;
      box.appendChild(row);
      raceEls[id] = { fill: row.querySelector('.race-fill'), v: row.querySelector('[data-v]'), d: row.querySelector('[data-d]') };
    });
  }

  function buildLegend() {
    $('chart-legend').innerHTML = ORDER.map((id) =>
      `<span class="flex items-center gap-2 font-semibold"><span class="inline-block w-5 h-[3px] rounded" style="background:${CTRL[id].color}"></span>${CTRL[id].label}</span>`
    ).join('') + '<span class="flex items-center gap-2 text-asphalt-mute"><span class="inline-block w-2.5 h-2.5 rounded-full bg-asphalt-mute"></span>Dot: last vehicle cleared</span>';
  }

  // ------------------------------------------------------------------ episode
  function selectEpisode(idx, userAction) {
    const ep = D.episodes[idx];
    state.ep = ep;
    document.querySelectorAll('#episode-picker button').forEach((b) =>
      b.setAttribute('aria-checked', String(Number(b.dataset.idx) === idx)));

    ORDER.forEach((id) => {
      const run = ep.runs[id];
      if (!run.cum) {
        run.cum = new Float64Array(run.n);
        let acc = 0;
        for (let i = 0; i < run.n; i++) { acc += run.queueTotal[i]; run.cum[i] = acc; }
        run.forcedSet = new Set(run.forced);
      }
      views[id].setRun(run);
    });
    state.tMax = Math.max(...ORDER.map((id) => ep.runs[id].t0 + ep.runs[id].n - 1));
    state.raceMax = Math.max(...ORDER.map((id) => ep.runs[id].cum[ep.runs[id].n - 1]));

    $('hero-count').textContent = ep.vehicles.toLocaleString('en-US');
    $('clock-end').textContent = mmss(state.tMax);
    const scrub = $('scrubber');
    scrub.max = String(state.tMax);

    chart.setData(ORDER.map((id) => ({
      id, label: CTRL[id].short, color: CTRL[id].color, t0: ep.runs[id].t0, values: ep.runs[id].queueTotal,
    })), state.tMax);

    renderNote(ep);
    renderEpisodeTable(ep);
    seek(0);
    if (userAction && !reduceMotion) setPlaying(true);
  }

  function renderNote(ep) {
    const note = episodeNote(ep);
    const box = $('episode-note');
    const meta = SCENARIO[ep.scenario] || { title: ep.scenario };
    box.innerHTML = `<p class="max-w-[95ch] text-asphalt-soft"><b class="text-asphalt">${meta.title}, seed ${ep.seed}.</b> ${note.text}</p>`;
    (note.jumps || []).forEach((j) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rounded-full bg-sign text-white text-sm font-bold px-4 py-1.5 hover:bg-sign-deep';
      b.textContent = j.label;
      b.addEventListener('click', () => {
        seek(j.t);
        state.speed = Math.min(state.speed, 5);
        document.querySelectorAll('#speed-group button').forEach((x) => x.setAttribute('aria-checked', String(x.textContent === `${state.speed}×`)));
        setPlaying(true);
        $('replay').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
      });
      box.appendChild(b);
    });
  }

  // ------------------------------------------------------------------ results tables
  const EP_METRICS = [
    { key: 'avg_wait_s', label: 'Average wait per vehicle', f: (v) => `${fmt(v, 2)} s`, better: 'low' },
    { key: 'max_wait_s', label: 'Longest wait of any vehicle', f: (v) => `${fmt(v, 0)} s`, better: 'low' },
    { key: 'avg_queue', label: 'Vehicles stopped, on average', f: (v) => fmt(v, 2), better: 'low' },
    { key: 'end_time_s', label: 'Time to clear every vehicle', f: (v) => mmss(v), better: 'low' },
    { key: 'throughput', label: 'Vehicles served', f: (v) => fmt(v, 0), better: 'high' },
    { key: 'switches', label: 'Signal switches', f: (v) => fmt(v, 0), better: null },
  ];

  function bestOf(values, better) {
    if (!better) return null;
    const target = better === 'low' ? Math.min(...values) : Math.max(...values);
    return values.filter((v) => v === target).length === values.length ? null : target;
  }

  function renderEpisodeTable(ep) {
    const meta = SCENARIO[ep.scenario] || { title: ep.scenario };
    $('ep-sub').textContent = `${meta.title} traffic, seed ${ep.seed}, ${ep.vehicles} vehicles. Results are for the whole episode, until the last vehicle left the network.`;
    $('episode-table').innerHTML = EP_METRICS.map((m) => {
      const vals = ORDER.map((id) => ep.runs[id].summary[m.key]);
      const max = Math.max(...vals) || 1;
      const best = bestOf(vals, m.better);
      const rows = ORDER.map((id, k) => {
        const v = vals[k];
        const isBest = best !== null && v === best;
        return `
          <div class="grid grid-cols-[6.5rem_minmax(0,1fr)_4.5rem] items-center gap-3">
            <span class="text-sm ${isBest ? 'font-bold' : 'text-asphalt-mute'}">${CTRL[id].short}</span>
            <div class="h-2.5 rounded-full bg-asphalt/10"><div class="h-full rounded-full" style="width:${(v / max) * 100}%;background:${CTRL[id].color};opacity:${isBest || best === null ? 1 : 0.45}"></div></div>
            <span class="text-right tabular-nums ${isBest ? 'font-extrabold' : 'font-semibold text-asphalt-soft'}">${m.f(v)}</span>
          </div>`;
      }).join('');
      const hint = m.better === 'low' ? 'lower is better' : m.better === 'high' ? 'higher is better' : '';
      return `<div><h3 class="font-bold">${m.label} <span class="text-xs font-normal text-asphalt-mute">${hint}</span></h3><div class="mt-3 space-y-2">${rows}</div></div>`;
    }).join('');
  }

  const OVERALL_METRICS = [
    { key: 'avg_wait', label: 'Average wait', unit: 's' },
    { key: 'max_wait', label: 'Longest wait', unit: 's' },
    { key: 'worst_approach_avg_wait', label: 'Worst approach', unit: 's' },
    { key: 'avg_queue', label: 'Average queue', unit: 'veh' },
  ];
  let overallMetric = 'avg_wait';

  function buildMetricGroup() {
    const g = $('metric-group');
    OVERALL_METRICS.forEach((m) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg px-3.5 py-1.5 rounded-full text-sm font-semibold';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(m.key === overallMetric));
      b.textContent = m.label;
      b.addEventListener('click', () => {
        overallMetric = m.key;
        g.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
        renderOverall();
      });
      g.appendChild(b);
    });
  }

  function renderOverall() {
    const { scenarios, table } = D.overall;
    const m = OVERALL_METRICS.find((x) => x.key === overallMetric);
    $('overall-head').innerHTML = `
      <tr class="text-sm text-asphalt-mute">
        <th class="py-2 pr-4 font-semibold">Traffic pattern</th>
        ${ORDER.map((id) => `<th class="py-2 px-4 font-semibold"><span class="inline-flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-full" style="background:${CTRL[id].color}"></span>${CTRL[id].label}</span></th>`).join('')}
        <th class="py-2 pl-4 font-semibold text-right">DQN vs fixed timer</th>
      </tr>`;
    $('overall-body').innerHTML = scenarios.map((sc) => {
      const row = table[sc];
      const vals = ORDER.map((id) => row[id][m.key][0]);
      const best = Math.min(...vals);
      const max = Math.max(...vals) || 1;
      const isAll = sc === 'ALL';
      const name = isAll ? `All ${row.dqn_full_s100.episodes} episodes`
        : `${SCENARIO[sc].title}${sc === 'stress' ? ' <span class="text-xs font-semibold text-stop ml-1">unseen in training</span>' : ''}`;
      const change = ((vals[2] - vals[0]) / vals[0]) * 100;
      const cells = ORDER.map((id, k) => {
        const [mean, sd] = row[id][m.key];
        const isBest = mean === best;
        return `<td class="py-3 px-4 align-top">
          <div class="${isBest ? 'font-extrabold' : 'font-semibold text-asphalt-soft'}">${fmt(mean, 2)} <span class="text-xs font-normal text-asphalt-mute">± ${fmt(sd, 2)} ${m.unit}</span></div>
          <div class="mt-1.5 h-1.5 rounded-full bg-asphalt/10 max-w-[12rem]"><div class="h-full rounded-full" style="width:${(mean / max) * 100}%;background:${CTRL[id].color};opacity:${isBest ? 1 : 0.45}"></div></div>
        </td>`;
      }).join('');
      return `<tr class="border-t ${isAll ? 'border-asphalt/40 border-t-2 text-lg' : 'border-asphalt/10'}">
        <th scope="row" class="py-3 pr-4 align-top ${isAll ? 'font-black' : 'font-bold'}">${name}</th>
        ${cells}
        <td class="py-3 pl-4 align-top text-right font-extrabold ${change < 0 ? 'text-go' : 'text-stop'}">${change > 0 ? '+' : '−'}${fmt(Math.abs(change), 1)}%</td>
      </tr>`;
    }).join('');
  }

  // ------------------------------------------------------------------ playback
  function setPlaying(on) {
    if (on && state.t >= state.tMax) seek(0);
    state.playing = on;
    $('icon-play').classList.toggle('hidden', on);
    $('icon-pause').classList.toggle('hidden', !on);
    $('btn-play').setAttribute('aria-label', on ? 'Pause' : 'Play');
    state.lastTs = null;
  }

  function seek(t) {
    state.t = Math.max(0, Math.min(state.tMax, t));
    state.lastSecond = -1;
    ORDER.forEach((id) => views[id].reset());
  }

  function showChip(id, type) {
    const el = panelEls[id];
    const forced = type === 'forced';
    el.chip.textContent = forced ? 'Forced switch at 60 s' : CTRL[id].switchText;
    el.chip.style.background = forced ? '#D62839' : CTRL[id].color;
    el.chip.classList.add('show');
    clearTimeout(el.chipTimer);
    el.chipTimer = setTimeout(() => el.chip.classList.remove('show'), 900);
  }

  function updateStats() {
    const ep = state.ep;
    const sec = Math.floor(state.t);
    if (sec === state.lastSecond) return;
    state.lastSecond = sec;

    $('clock').textContent = mmss(state.t);
    const scrub = $('scrubber');
    scrub.value = String(sec);
    scrub.style.setProperty('--p', `${(state.t / state.tMax) * 100}%`);

    const base = cumAt(ep.runs.fixed_pkji, sec);
    ORDER.forEach((id) => {
      const run = ep.runs[id];
      const el = panelEls[id];
      const view = views[id];
      const i = view.index(sec);
      const done = view.finished(sec);
      if (done) {
        el.phase.textContent = 'Signal idle';
        el.phaseTime.textContent = '';
        el.phaseDot.style.background = '#69727A';
        el.queue.textContent = '0';
        el.wait.textContent = '0 s';
        el.wait.style.color = '';
        el.done.classList.remove('hidden');
        el.done.innerHTML = `<b>All vehicles cleared at ${mmss(run.summary.end_time_s)}.</b> Average wait ${fmt(run.summary.avg_wait_s, 2)} s.`;
      } else {
        const ph = run.phase[i];
        el.phase.textContent = PHASE_TEXT[ph];
        el.phaseTime.textContent = `${run.tip[i]} s`;
        el.phaseDot.style.background = PHASE_DOT[ph];
        el.queue.textContent = String(run.queueTotal[i]);
        const w = Math.max(run.wait[0][i], run.wait[1][i], run.wait[2][i], run.wait[3][i]);
        el.wait.textContent = `${w} s`;
        el.wait.style.color = w >= 90 ? '#B81E31' : w >= 30 ? '#B47A00' : '';
        el.done.classList.add('hidden');
      }
      el.crossed.textContent = String(run.crossed[i]);
      el.extra.textContent = run.cumReward
        ? `${run.switches[i]} / ${fmt(run.cumReward[i], 1)}`
        : String(run.switches[i]);

      const v = cumAt(run, sec);
      const r = raceEls[id];
      r.fill.style.width = `${(v / (state.raceMax || 1)) * 100}%`;
      r.v.textContent = `${fmt(v / 3600, 2)} vehicle-hours`;
      r.d.textContent = id === 'fixed_pkji' || base < 1 ? '' : `${v <= base ? '−' : '+'}${fmt(Math.abs((v - base) / base) * 100, 0)}%`;
    });
  }

  function cumAt(run, sec) {
    const i = Math.max(0, Math.min(run.n - 1, sec - run.t0));
    return sec < run.t0 ? 0 : run.cum[i];
  }

  function frame(ts) {
    if (state.playing) {
      if (state.lastTs !== null) {
        const dt = Math.min(0.1, (ts - state.lastTs) / 1000);
        state.clock += dt;
        state.t += dt * state.speed;
        if (state.t >= state.tMax) { state.t = state.tMax; setPlaying(false); }
      }
      state.lastTs = ts;
    }
    ORDER.forEach((id) => {
      views[id].advance(state.t, state.clock, state.speed);
    });
    if (!drawStreet?.(state.t, state.clock)) {
      ORDER.forEach(id => views[id].draw(state.t, state.clock));
    }
    chart.draw(state.t);
    updateStats();
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------------ events
  function bindControls() {
    $('btn-play').addEventListener('click', () => setPlaying(!state.playing));
    $('btn-restart').addEventListener('click', () => { seek(0); setPlaying(true); });
    $('scrubber').addEventListener('input', (e) => seek(Number(e.target.value)));

    document.addEventListener('keydown', (e) => {
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Space' && tag !== 'BUTTON') {
        e.preventDefault();
        setPlaying(!state.playing);
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const step = (e.shiftKey ? 60 : 10) * (e.key === 'ArrowRight' ? 1 : -1);
        seek(state.t + step);
      }
    });

    // Canvas sizes follow their CSS boxes (also catches the first layout pass).
    const ro = new ResizeObserver(() => {
      ORDER.forEach((id) => views[id].resize());
      chart.resize();
    });
    ORDER.forEach((id) => ro.observe(views[id].canvas));
    ro.observe(chart.canvas);
  }

  // ------------------------------------------------------------------ init
  buildPicker();
  buildSpeed();
  buildPanels();
  const drawStreet = window.StreetReplay?.mount(ORDER.map(id => views[id]));
  buildRace();
  buildLegend();
  buildMetricGroup();
  renderOverall();
  bindControls();
  chart.resize();
  // Optional deep link, e.g. index.html?ep=stress&t=1500&paused (handy for demos and recordings).
  const params = new URLSearchParams(location.search);
  // The landing view shows busy approaches and contrasting phases at 28:46.
  const landing = !params.has('ep') && !params.has('t');
  const requested = landing ? 'stress' : params.get('ep');
  const epParam = D.episodes.findIndex((e) => e.scenario === requested || e.id === requested);
  selectEpisode(Math.max(0, epParam), false);
  if (params.has('t')) seek(Number(params.get('t')) || 0);
  else if (landing && epParam >= 0) seek(1726);
  if (!reduceMotion && !params.has('paused')) setPlaying(true);
  requestAnimationFrame(frame);

  // Start at the three-way comparison while preserving deep links and scroll history.
  if (!location.hash && !window.scrollY && performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') {
    const tools = $('camera-tools');
    tools.style.scrollMarginTop = ($('replay').offsetHeight + 12) + 'px';
    tools.scrollIntoView({block: 'start', behavior: 'instant'});
  }

  // Redraw static layers once the web font is ready so canvas labels use Overpass.
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      ORDER.forEach((id) => { const v = views[id]; v.canvas.width = 0; v.resize(); });
      chart.renderCache();
    });
  }
})();
