/* Queue-over-time line chart drawn on a <canvas>, with a time cursor, hover tooltip
 * and click/drag seeking. Lines are rendered once per episode into a cached layer;
 * each animation frame only blits the cache and draws the cursor.
 */
(function () {
  'use strict';

  const PAD = { l: 40, r: 14, t: 12, b: 28 };
  const WINDOW = 10; // seconds, trailing rolling average

  function rolling(values, w) {
    const out = new Array(values.length);
    let sum = 0;
    for (let i = 0; i < values.length; i++) {
      sum += values[i];
      if (i >= w) sum -= values[i - w];
      out[i] = sum / Math.min(i + 1, w);
    }
    return out;
  }

  function niceStep(max, ticks) {
    const raw = max / ticks;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag;
    return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
  }

  function mmss(t) {
    const m = Math.floor(t / 60), s = Math.floor(t % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  class QueueChart {
    constructor(canvas, tip) {
      this.canvas = canvas;
      this.tip = tip;
      this.ctx = canvas.getContext('2d');
      this.cache = document.createElement('canvas');
      this.series = [];
      this.tMax = 1;
      this.hoverX = null;
      this.onSeek = null;
      this.bind();
    }

    /** series: [{ id, label, color, t0, values(raw per second) }] */
    setData(series, tMax) {
      this.series = series.map((s) => ({ ...s, smooth: rolling(s.values, WINDOW) }));
      this.tMax = tMax;
      const peak = Math.max(...this.series.map((s) => Math.max(...s.smooth)));
      this.step = niceStep(peak * 1.1 || 1, 4);
      this.yMax = Math.ceil((peak * 1.1) / this.step) * this.step || 1;
      this.renderCache();
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(this.canvas.clientWidth * dpr);
      const h = Math.round(this.canvas.clientHeight * dpr);
      if (this.canvas.width === w && this.canvas.height === h) return;
      this.canvas.width = w; this.canvas.height = h;
      this.cache.width = w; this.cache.height = h;
      this.dpr = dpr;
      if (this.series.length) this.renderCache();
    }

    get w() { return this.canvas.width / this.dpr; }
    get h() { return this.canvas.height / this.dpr; }
    x(t) { return PAD.l + (t / this.tMax) * (this.w - PAD.l - PAD.r); }
    y(v) { return PAD.t + (1 - v / this.yMax) * (this.h - PAD.t - PAD.b); }
    tAt(px) { return Math.max(0, Math.min(this.tMax, ((px - PAD.l) / (this.w - PAD.l - PAD.r)) * this.tMax)); }

    renderCache() {
      if (!this.dpr) this.resize();
      const ctx = this.cache.getContext('2d');
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.w, this.h);
      ctx.font = '500 11px Overpass, system-ui, sans-serif';
      ctx.fillStyle = '#69727A';
      ctx.strokeStyle = 'rgba(38,43,48,0.10)';
      ctx.lineWidth = 1;

      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (let v = 0; v <= this.yMax + 1e-9; v += this.step) {
        const y = Math.round(this.y(v)) + 0.5;
        ctx.beginPath(); ctx.moveTo(PAD.l, y); ctx.lineTo(this.w - PAD.r, y); ctx.stroke();
        ctx.fillText(String(Math.round(v)), PAD.l - 8, y);
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      const tStep = this.tMax > 1500 ? 300 : 180;
      for (let t = 0; t <= this.tMax; t += tStep) {
        ctx.fillText(mmss(t), this.x(t), this.h - PAD.b + 9);
      }
      ctx.save();
      ctx.translate(11, PAD.t + (this.h - PAD.t - PAD.b) / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('vehicles', 0, 0);
      ctx.restore();

      ctx.lineJoin = 'round';
      for (const s of this.series) {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.id === 'dqn_full_s100' ? 2.4 : 1.8;
        ctx.beginPath();
        s.smooth.forEach((v, i) => {
          const px = this.x(s.t0 + i), py = this.y(v);
          i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        });
        ctx.stroke();
        // Mark where this controller cleared the last vehicle.
        const tEnd = s.t0 + s.values.length - 1;
        ctx.fillStyle = s.color;
        ctx.beginPath(); ctx.arc(this.x(tEnd), this.y(s.smooth[s.smooth.length - 1]), 3, 0, Math.PI * 2); ctx.fill();
      }
    }

    draw(t) {
      if (!this.dpr) return;
      const ctx = this.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.drawImage(this.cache, 0, 0);
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // Played part stays vivid; the future is veiled.
      const cx = this.x(t);
      ctx.fillStyle = 'rgba(227,230,229,0.62)';
      ctx.fillRect(cx, PAD.t - 4, this.w - PAD.r - cx + 2, this.h - PAD.t - PAD.b + 4);

      ctx.strokeStyle = '#262B30';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx, PAD.t - 4); ctx.lineTo(cx, this.h - PAD.b); ctx.stroke();
      for (const s of this.series) {
        const i = Math.floor(t) - s.t0;
        if (i < 0 || i >= s.smooth.length) continue;
        ctx.fillStyle = s.color;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(cx, this.y(s.smooth[i]), 4.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }

      if (this.hoverX !== null) {
        ctx.strokeStyle = 'rgba(38,43,48,0.35)';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(this.hoverX, PAD.t - 4); ctx.lineTo(this.hoverX, this.h - PAD.b); ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    showTip(px) {
      const t = this.tAt(px);
      const rows = this.series.map((s) => {
        const i = Math.floor(t) - s.t0;
        const v = i >= 0 && i < s.values.length ? `${s.values[i]} queued` : 'finished';
        return `<div class="flex items-center gap-2"><span class="inline-block w-2.5 h-2.5 rounded-full" style="background:${s.color}"></span><span class="w-24">${s.label}</span><span class="font-semibold">${v}</span></div>`;
      }).join('');
      this.tip.innerHTML = `<div class="font-bold mb-1">${mmss(t)}</div>${rows}`;
      this.tip.classList.remove('hidden');
      const tw = this.tip.offsetWidth;
      const left = px + 14 + tw > this.w ? px - 14 - tw : px + 14;
      this.tip.style.left = `${left}px`;
    }

    bind() {
      let dragging = false;
      const px = (e) => e.clientX - this.canvas.getBoundingClientRect().left;
      this.canvas.addEventListener('pointerdown', (e) => {
        dragging = true;
        this.canvas.setPointerCapture(e.pointerId);
        if (this.onSeek) this.onSeek(this.tAt(px(e)));
      });
      this.canvas.addEventListener('pointermove', (e) => {
        this.hoverX = px(e);
        this.showTip(this.hoverX);
        if (dragging && this.onSeek) this.onSeek(this.tAt(this.hoverX));
      });
      const end = () => { dragging = false; };
      this.canvas.addEventListener('pointerup', end);
      this.canvas.addEventListener('pointercancel', end);
      this.canvas.addEventListener('pointerleave', () => {
        this.hoverX = null;
        this.tip.classList.add('hidden');
      });
    }
  }

  window.QueueChart = QueueChart;
  window.mmss = mmss;
})();
