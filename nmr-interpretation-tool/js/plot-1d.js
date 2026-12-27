/**
 * plot-1d.js
 * High-DPI interactive 1D NMR Spectrum Canvas & Splitting Tree Renderer.
 * Supports:
 *  - Standard NMR reversed X-axis (downfield left -> upfield right)
 *  - Wheel zoom around cursor, drag pan, double-click reset
 *  - Interactive Ruler Mode (drag between two peaks -> live Δδ ppm & Δν = J Hz)
 *  - Peak picking labels, integral step curve, chemical shift region bands
 *  - Positive/negative phase spectra (DEPT, FT-NMR phase errors, dispersion)
 *  - Color-coded stick overlays (AB/AB2/ABX sub-quartets)
 */
(function (global) {
  'use strict';

  const NMR = (global.NMR = global.NMR || {});

  function getThemeColors() {
    return {
      bg: '#ffffff',
      grid: '#eaf0f2',
      axis: '#9badb9',
      text: '#1f2933',
      muted: '#577082',
      trace: '#660874',
      trace2: '#d45039',
      trace3: '#087e74',
      integral: '#cb8830',
      ruler: '#087e74',
      rulerFill: 'rgba(102, 8, 116, 0.09)',
      zeroLine: '#a0b1bf',
      peakLabel: '#314e61'
    };
  }

  class Spectrum1DCanvas {
    constructor(canvas, options) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.opts = Object.assign(
        {
          reversed: true,
          unit: 'ppm',
          freqMHz: 400,
          allowNegative: false,
          showIntegral: false,
          showGrid: true,
          showPeakLabels: true,
          interactive: true,
          rulerMode: false,
          padding: { top: 28, right: 24, bottom: 38, left: 48 }
        },
        options || {}
      );

      this.data = null;
      this.viewMin = 0;
      this.viewMax = 10;
      this.fullMin = 0;
      this.fullMax = 10;
      this.yScale = 1.0;

      // Interaction state
      this.isDragging = false;
      this.dragStartX = 0;
      this.dragStartMin = 0;
      this.dragStartMax = 0;
      this.rulerStartVal = null;
      this.rulerEndVal = null;
      this.hoverX = null;
      this.hoverVal = null;
      this.focusRange = null; // NMRium-style highlighted multiplet range { min, max, label }
      this.onMeasure = null;

      if (this.opts.interactive) {
        this._bindEvents();
      }
    }

    setData(data) {
      this.data = data;
      if (data.xMin !== undefined && data.xMax !== undefined) {
        this.fullMin = data.xMin;
        this.fullMax = data.xMax;
        if (!data.preserveZoom) {
          this.viewMin = data.xMin;
          this.viewMax = data.xMax;
        }
      }
      this.render();
    }

    resetZoom() {
      this.viewMin = this.fullMin;
      this.viewMax = this.fullMax;
      this.rulerStartVal = null;
      this.rulerEndVal = null;
      this.focusRange = null;
      if (this.onMeasure) this.onMeasure(null);
      this.render();
    }

    focusAndZoom(minVal, maxVal, label) {
      const span = Math.max(0.08, Math.abs(maxVal - minVal));
      const pad = Math.max(0.22, span * 2.2);
      this.focusRange = { min: Math.min(minVal, maxVal), max: Math.max(minVal, maxVal), label: label || '' };
      this.viewMin = Math.min(minVal, maxVal) - pad;
      this.viewMax = Math.max(minVal, maxVal) + pad;
      this.render();
    }

    setRulerMode(enabled) {
      this.opts.rulerMode = enabled;
      this.canvas.style.cursor = enabled ? 'crosshair' : 'grab';
      if (!enabled) {
        this.rulerStartVal = null;
        this.rulerEndVal = null;
        if (this.onMeasure) this.onMeasure(null);
      }
      this.render();
    }

    _valToPx(val, plotX, plotW) {
      const span = this.viewMax - this.viewMin || 1;
      const frac = (val - this.viewMin) / span;
      return this.opts.reversed
        ? plotX + (1 - frac) * plotW
        : plotX + frac * plotW;
    }

    _pxToVal(px, plotX, plotW) {
      const frac = (px - plotX) / (plotW || 1);
      const span = this.viewMax - this.viewMin || 1;
      return this.opts.reversed
        ? this.viewMax - frac * span
        : this.viewMin + frac * span;
    }

    _bindEvents() {
      const c = this.canvas;
      c.style.cursor = 'grab';

      c.addEventListener('wheel', (e) => {
        e.preventDefault();
        const rect = c.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const pad = this.opts.padding;
        const plotW = rect.width - pad.left - pad.right;
        const centerVal = this._pxToVal(px, pad.left, plotW);

        const zoomFactor = e.deltaY > 0 ? 1.18 : 0.84;
        const newMin = centerVal - (centerVal - this.viewMin) * zoomFactor;
        const newMax = centerVal + (this.viewMax - centerVal) * zoomFactor;
        const fullSpan = this.fullMax - this.fullMin;
        if (newMax - newMin > fullSpan * 1.4) {
          this.viewMin = this.fullMin;
          this.viewMax = this.fullMax;
        } else if (newMax - newMin > fullSpan * 0.002) {
          this.viewMin = newMin;
          this.viewMax = newMax;
        }
        this.render();
      }, { passive: false });

      c.addEventListener('mousedown', (e) => {
        const rect = c.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const pad = this.opts.padding;
        const plotW = rect.width - pad.left - pad.right;

        this.isDragging = true;
        this.dragStartX = px;
        this.dragStartMin = this.viewMin;
        this.dragStartMax = this.viewMax;

        if (this.opts.rulerMode || e.shiftKey) {
          this.rulerStartVal = this._pxToVal(px, pad.left, plotW);
          this.rulerEndVal = this.rulerStartVal;
        } else {
          c.style.cursor = 'grabbing';
        }
      });

      window.addEventListener('mousemove', (e) => {
        const rect = c.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const pad = this.opts.padding;
        const plotW = rect.width - pad.left - pad.right;

        const inside = px >= pad.left && px <= rect.width - pad.right && py >= pad.top && py <= rect.height - pad.bottom;
        if (inside) {
          this.hoverX = px;
          this.hoverVal = this._pxToVal(px, pad.left, plotW);
        } else if (!this.isDragging) {
          this.hoverX = null;
          this.hoverVal = null;
        }

        if (this.isDragging) {
          if (this.opts.rulerMode || e.shiftKey) {
            this.rulerEndVal = this._pxToVal(px, pad.left, plotW);
            if (this.onMeasure && this.rulerStartVal !== null) {
              const dv = Math.abs(this.rulerEndVal - this.rulerStartVal);
              const dHz = this.opts.unit === 'ppm' ? dv * this.opts.freqMHz : dv;
              const dPpm = this.opts.unit === 'ppm' ? dv : dv / this.opts.freqMHz;
              this.onMeasure({ start: this.rulerStartVal, end: this.rulerEndVal, dHz, dPpm });
            }
          } else {
            const dxPx = px - this.dragStartX;
            const span = this.dragStartMax - this.dragStartMin;
            const dVal = (dxPx / plotW) * span;
            if (this.opts.reversed) {
              this.viewMin = this.dragStartMin + dVal;
              this.viewMax = this.dragStartMax + dVal;
            } else {
              this.viewMin = this.dragStartMin - dVal;
              this.viewMax = this.dragStartMax - dVal;
            }
          }
          this.render();
        } else if (inside) {
          this.render();
        }
      });

      window.addEventListener('mouseup', () => {
        if (this.isDragging) {
          this.isDragging = false;
          c.style.cursor = this.opts.rulerMode ? 'crosshair' : 'grab';
        }
      });

      c.addEventListener('mouseleave', () => {
        if (!this.isDragging) {
          this.hoverX = null;
          this.hoverVal = null;
          this.render();
        }
      });

      c.addEventListener('dblclick', () => this.resetZoom());
    }

    render() {
      const c = this.canvas;
      const dpr = window.devicePixelRatio || 1;
      const rect = c.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;

      const W = Math.round(rect.width);
      const H = Math.round(rect.height);
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
        c.width = Math.round(W * dpr);
        c.height = Math.round(H * dpr);
      }

      const ctx = this.ctx;
      ctx.save();
      ctx.scale(dpr, dpr);

      const theme = getThemeColors();
      const pad = this.opts.padding;
      const plotX = pad.left;
      const plotY = pad.top;
      const plotW = W - pad.left - pad.right;
      const plotH = H - pad.top - pad.bottom;

      ctx.fillStyle = theme.bg;
      ctx.fillRect(0, 0, W, H);

      if (!this.data) {
        ctx.restore();
        return;
      }

      const { traces, sticks, bands, markers, xLabel, yLabel } = this.data;

      // Determine Y bounds across visible region
      let yMax = 1e-9;
      let yMin = 0;
      if (traces && traces.length) {
        for (const tr of traces) {
          const xs = tr.x;
          const ys = tr.y;
          for (let i = 0; i < xs.length; i++) {
            if (xs[i] >= this.viewMin && xs[i] <= this.viewMax) {
              if (ys[i] > yMax) yMax = ys[i];
              if (ys[i] < yMin) yMin = ys[i];
            }
          }
        }
      }
      if (!this.opts.allowNegative) {
        yMax = yMax * 1.28;
        yMin = -0.05 * yMax;
      } else {
        const absMax = Math.max(Math.abs(yMax), Math.abs(yMin), 1e-9);
        yMax = absMax * 1.24;
        yMin = -absMax * 1.24;
      }
      const ySpan = (yMax - yMin) || 1;
      const yToPx = (val) => plotY + plotH - ((val - yMin) / ySpan) * plotH;

      // Draw optional chemical shift region bands (Tables 2.2 / 2.3 / 2.4)
      if (bands && bands.length) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(plotX, plotY, plotW, plotH);
        ctx.clip();
        for (const b of bands) {
          const x1 = this._valToPx(b.max, plotX, plotW);
          const x2 = this._valToPx(b.min, plotX, plotW);
          const bx = Math.min(x1, x2);
          const bw = Math.abs(x2 - x1);
          ctx.fillStyle = b.color + '1c';
          ctx.fillRect(bx, plotY, bw, plotH);
          if (bw > 34) {
            ctx.fillStyle = b.color;
            ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(b.shortLabel || b.label.split(' ')[0], bx + bw / 2, plotY + 13 + (b.row || 0) * 13);
          }
        }
        ctx.restore();
      }

      // Compute clean X ticks
      const span = this.viewMax - this.viewMin;
      const rawStep = span / Math.max(4, Math.floor(plotW / 85));
      const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1e-6, rawStep))));
      const normStep = rawStep / mag;
      const niceStep = (normStep < 1.5 ? 1 : normStep < 3.5 ? 2 : normStep < 7.5 ? 5 : 10) * mag;
      const firstTick = Math.ceil(this.viewMin / niceStep) * niceStep;

      // Grid & X-axis ticks
      ctx.strokeStyle = theme.grid;
      ctx.lineWidth = 1;
      ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = theme.muted;
      ctx.textAlign = 'center';

      for (let v = firstTick; v <= this.viewMax + 1e-9; v += niceStep) {
        const px = this._valToPx(v, plotX, plotW);
        if (px < plotX - 1 || px > plotX + plotW + 1) continue;
        if (this.opts.showGrid) {
          ctx.beginPath();
          ctx.moveTo(px, plotY);
          ctx.lineTo(px, plotY + plotH);
          ctx.stroke();
        }
        // Tick mark
        ctx.strokeStyle = theme.axis;
        ctx.beginPath();
        ctx.moveTo(px, plotY + plotH);
        ctx.lineTo(px, plotY + plotH + 5);
        ctx.stroke();
        ctx.strokeStyle = theme.grid;
        const decimals = niceStep < 0.1 ? 2 : niceStep < 1 ? 1 : 0;
        ctx.fillText(v.toFixed(decimals), px, plotY + plotH + 17);
      }

      // Zero baseline
      const zeroY = yToPx(0);
      ctx.strokeStyle = theme.zeroLine;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(plotX, zeroY);
      ctx.lineTo(plotX + plotW, zeroY);
      ctx.stroke();

      // Axis frame
      ctx.strokeStyle = theme.axis;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(plotX, plotY);
      ctx.lineTo(plotX, plotY + plotH);
      ctx.lineTo(plotX + plotW, plotY + plotH);
      ctx.stroke();

      // Axis labels (auto-fit font size if label is wider than plot)
      ctx.fillStyle = theme.text;
      const xTitle = xLabel || (this.opts.unit === 'ppm' ? '化学位移 δ (ppm)' : '频率 ν (Hz)');
      let xFontSize = 11;
      ctx.font = `600 ${xFontSize}px ui-sans-serif, system-ui, sans-serif`;
      while (ctx.measureText(xTitle).width > plotW + 24 && xFontSize > 8.5) {
        xFontSize -= 0.5;
        ctx.font = `600 ${xFontSize}px ui-sans-serif, system-ui, sans-serif`;
      }
      ctx.textAlign = 'center';
      ctx.fillText(xTitle, plotX + plotW / 2, H - 6);
      if (yLabel) {
        ctx.save();
        ctx.translate(14, plotY + plotH / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText(yLabel, 0, 0);
        ctx.restore();
      }

      // Clip to plot area for curves & sticks
      ctx.save();
      ctx.beginPath();
      ctx.rect(plotX, plotY, plotW, plotH);
      ctx.clip();

      // Optional vertical reference markers (e.g. true vA, vB or coalescence center)
      if (markers && markers.length) {
        for (const mk of markers) {
          const mx = this._valToPx(mk.x, plotX, plotW);
          ctx.save();
          ctx.strokeStyle = mk.color || '#94a3b8';
          ctx.setLineDash(mk.dash || [4, 4]);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(mx, plotY);
          ctx.lineTo(mx, plotY + plotH);
          ctx.stroke();
          ctx.setLineDash([]);
          if (mk.label) {
            ctx.fillStyle = mk.color || theme.muted;
            ctx.font = '600 10px ui-monospace, monospace';
            ctx.textAlign = 'left';
            ctx.fillText(mk.label, mx + 4, plotY + 14 + (mk.row || 0) * 14);
          }
          ctx.restore();
        }
      }

      // Draw optional stick overlay (color-coded transitions)
      if (sticks && sticks.length) {
        const maxStick = Math.max(...sticks.map((s) => Math.abs(s.intensity)), 1e-9);
        for (const st of sticks) {
          const sx = this._valToPx(st.x, plotX, plotW);
          const sy = yToPx((st.intensity / maxStick) * yMax * 0.82);
          ctx.strokeStyle = st.color || theme.trace2;
          ctx.lineWidth = st.width || 2;
          ctx.beginPath();
          ctx.moveTo(sx, zeroY);
          ctx.lineTo(sx, sy);
          ctx.stroke();
          if (st.label && Math.abs(st.intensity) > maxStick * 0.03) {
            ctx.fillStyle = st.color || theme.peakLabel;
            ctx.font = '600 10px ui-monospace, monospace';
            ctx.textAlign = 'center';
            ctx.fillText(st.label, sx, Math.max(plotY + 12, sy - 6));
          }
        }
      }

      // Draw traces
      if (traces && traces.length) {
        const defaultColors = [theme.trace, theme.trace2, theme.trace3];
        traces.forEach((tr, ti) => {
          const xs = tr.x;
          const ys = tr.y;
          ctx.strokeStyle = tr.color || defaultColors[ti % defaultColors.length];
          ctx.lineWidth = tr.lineWidth || 1.65;
          if (tr.dash) ctx.setLineDash(tr.dash);
          ctx.beginPath();
          let started = false;
          for (let i = 0; i < xs.length; i++) {
            const xVal = xs[i];
            if (xVal < this.viewMin - span * 0.05 || xVal > this.viewMax + span * 0.05) continue;
            const px = this._valToPx(xVal, plotX, plotW);
            const py = yToPx(ys[i]);
            if (!started) {
              ctx.moveTo(px, py);
              started = true;
            } else {
              ctx.lineTo(px, py);
            }
          }
          ctx.stroke();
          ctx.setLineDash([]);

          // Optional Integral curve on primary trace (uses full-resolution integralCurve when provided so steps match table!)
          if (ti === 0 && this.opts.showIntegral && !this.opts.allowNegative) {
            let ix = xs;
            let cum = null;
            let totalArea = 0;
            if (this.data.integralCurve && this.data.integralCurve.x && this.data.integralCurve.cum && this.data.integralCurve.total > 0) {
              ix = this.data.integralCurve.x;
              cum = this.data.integralCurve.cum;
              totalArea = this.data.integralCurve.total;
            } else {
              cum = new Float64Array(xs.length);
              for (let i = xs.length - 2; i >= 0; i--) {
                const dx = Math.abs(xs[i] - xs[i + 1]);
                totalArea += Math.max(0, 0.5 * (ys[i] + ys[i + 1])) * dx;
                cum[i] = totalArea;
              }
            }
            if (totalArea > 0) {
              ctx.strokeStyle = theme.integral;
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              let s2 = false;
              for (let i = 0; i < ix.length; i++) {
                if (ix[i] < this.viewMin || ix[i] > this.viewMax) continue;
                const px = this._valToPx(ix[i], plotX, plotW);
                const py = plotY + plotH - 12 - (cum[i] / totalArea) * (plotH * 0.65);
                if (!s2) {
                  ctx.moveTo(px, py);
                  s2 = true;
                } else {
                  ctx.lineTo(px, py);
                }
              }
              ctx.stroke();
            }
          }
        });
      }

      // Draw peak callouts with bounding-box collision avoidance
      if (this.opts.showPeakLabels && this.data.annotations && this.data.annotations.length) {
        ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        const minTopY = bands && bands.length ? plotY + 48 : (markers && markers.length ? plotY + 30 : plotY + 14);
        const placed = []; // { x1, x2, y }
        for (const ann of this.data.annotations) {
          if (ann.x < this.viewMin || ann.x > this.viewMax) continue;
          const ax = this._valToPx(ann.x, plotX, plotW);
          const tw = ctx.measureText(ann.label).width + 8;
          const x1 = ax - tw / 2;
          const x2 = ax + tw / 2;
          if (x1 < plotX || x2 > plotX + plotW) continue;
          const baseY = ann.y !== undefined ? yToPx(ann.y) - 8 : minTopY;
          let ay = Math.max(minTopY, baseY);
          // Stagger vertically if overlapping an already-placed label
          let placedOk = false;
          for (let attempt = 0; attempt < 3; attempt++) {
            const clash = placed.some((b) => !(x2 < b.x1 || x1 > b.x2) && Math.abs(ay - b.y) < 12);
            if (!clash) {
              placedOk = true;
              break;
            }
            ay += 13;
          }
          if (!placedOk || ay > plotY + plotH - 16) continue;
          placed.push({ x1, x2, y: ay });
          ctx.fillStyle = ann.color || theme.peakLabel;
          ctx.fillText(ann.label, ax, ay);
        }
      }

      // Draw NMRium-style focused multiplet range highlight if active
      if (this.focusRange) {
        const fx1 = this._valToPx(this.focusRange.min, plotX, plotW);
        const fx2 = this._valToPx(this.focusRange.max, plotX, plotW);
        const rx = Math.min(fx1, fx2);
        const rw = Math.max(4, Math.abs(fx2 - fx1));
        ctx.fillStyle = 'rgba(102, 8, 116, 0.11)';
        ctx.fillRect(rx, plotY, rw, plotH);
        ctx.strokeStyle = '#660874';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(rx, plotY); ctx.lineTo(rx, plotY + plotH);
        ctx.moveTo(rx + rw, plotY); ctx.lineTo(rx + rw, plotY + plotH);
        ctx.stroke();
      }

      // Draw Ruler measurement band if active
      if (this.rulerStartVal !== null && this.rulerEndVal !== null) {
        const rx1 = this._valToPx(this.rulerStartVal, plotX, plotW);
        const rx2 = this._valToPx(this.rulerEndVal, plotX, plotW);
        ctx.fillStyle = theme.rulerFill;
        ctx.fillRect(Math.min(rx1, rx2), plotY, Math.abs(rx2 - rx1), plotH);
        ctx.strokeStyle = theme.ruler;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(rx1, plotY); ctx.lineTo(rx1, plotY + plotH);
        ctx.moveTo(rx2, plotY); ctx.lineTo(rx2, plotY + plotH);
        ctx.stroke();

        const dv = Math.abs(this.rulerEndVal - this.rulerStartVal);
        const dHz = this.opts.unit === 'ppm' ? dv * this.opts.freqMHz : dv;
        const dPpm = this.opts.unit === 'ppm' ? dv : dv / this.opts.freqMHz;
        const midX = (rx1 + rx2) / 2;
        const badge = `Δν = ${dHz.toFixed(2)} Hz (${dPpm.toFixed(4)} ppm)`;
        ctx.font = '600 11px ui-monospace, monospace';
        const tw = ctx.measureText(badge).width + 14;
        const bx = Math.min(Math.max(plotX + 4, midX - tw / 2), plotX + plotW - tw - 4);
        ctx.fillStyle = theme.ruler;
        ctx.fillRect(bx, plotY + 6, tw, 20);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.fillText(badge, bx + tw / 2, plotY + 20);
      }

      // Draw hover crosshair
      if (this.hoverX !== null && this.hoverVal !== null) {
        ctx.strokeStyle = 'rgba(100,116,139,0.45)';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(this.hoverX, plotY);
        ctx.lineTo(this.hoverX, plotY + plotH);
        ctx.stroke();
        ctx.setLineDash([]);

        const lbl =
          this.opts.unit === 'ppm'
            ? `${this.hoverVal.toFixed(3)} ppm (${(this.hoverVal * this.opts.freqMHz).toFixed(1)} Hz)`
            : `${this.hoverVal.toFixed(2)} Hz`;
        ctx.font = '11px ui-monospace, monospace';
        const tw = ctx.measureText(lbl).width + 10;
        const tx = Math.min(this.hoverX + 8, plotX + plotW - tw - 4);
        ctx.fillStyle = theme.text;
        ctx.fillRect(tx, plotY + plotH - 22, tw, 18);
        ctx.fillStyle = theme.bg;
        ctx.textAlign = 'left';
        ctx.fillText(lbl, tx + 5, plotY + plotH - 9);
      }

      ctx.restore();
      ctx.restore();
    }

    /**
     * Export current zoomed 1D spectrum view as clean publication-grade SVG vector graphics
     * (inspired by NMRium & FSCs XPS-Interpretation SVG export).
     */
    exportSVG(title) {
      if (!this.data || !this.data.traces || !this.data.traces.length) return '';
      const W = 960, H = 400;
      const pad = { top: 36, right: 28, bottom: 48, left: 52 };
      const plotW = W - pad.left - pad.right;
      const plotH = H - pad.top - pad.bottom;
      const theme = getThemeColors();
      const span = this.viewMax - this.viewMin || 1;
      const valToX = (v) =>
        this.opts.reversed
          ? pad.left + ((this.viewMax - v) / span) * plotW
          : pad.left + ((v - this.viewMin) / span) * plotW;

      let yMax = 0, yMin = 0;
      for (const tr of this.data.traces) {
        for (let i = 0; i < tr.x.length; i++) {
          if (tr.x[i] < this.viewMin || tr.x[i] > this.viewMax) continue;
          if (tr.y[i] > yMax) yMax = tr.y[i];
          if (tr.y[i] < yMin) yMin = tr.y[i];
        }
      }
      if (yMax <= 1e-12) yMax = 1;
      const minYVal = this.opts.allowNegative ? Math.min(-yMax * 0.2, yMin * 1.12) : -yMax * 0.04;
      const maxYVal = yMax * 1.18;
      const ySpan = maxYVal - minYVal || 1;
      const yToPx = (y) => pad.top + ((maxYVal - y) / ySpan) * plotH;

      const rawStep = span / 10;
      const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1e-6, rawStep))));
      const norm = rawStep / mag;
      const step = (norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10) * mag;
      const dec = step < 0.1 ? 2 : step < 1 ? 1 : 0;

      const parts = [];
      parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
      parts.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);
      if (title) {
        parts.push(`<text x="${pad.left}" y="22" font-family="system-ui,sans-serif" font-size="13" font-weight="700" fill="#1f2933">${String(title).replace(/[<>&]/g, '')}</text>`);
      }
      // Grid & X ticks
      const firstTick = Math.ceil(this.viewMin / step) * step;
      for (let v = firstTick; v <= this.viewMax + 1e-9; v += step) {
        const px = valToX(v);
        if (px < pad.left - 1 || px > pad.left + plotW + 1) continue;
        parts.push(`<line x1="${px.toFixed(1)}" y1="${pad.top}" x2="${px.toFixed(1)}" y2="${pad.top + plotH}" stroke="#eaf0f2" stroke-width="1"/>`);
        parts.push(`<line x1="${px.toFixed(1)}" y1="${pad.top + plotH}" x2="${px.toFixed(1)}" y2="${pad.top + plotH + 5}" stroke="#577082" stroke-width="1"/>`);
        parts.push(`<text x="${px.toFixed(1)}" y="${pad.top + plotH + 19}" text-anchor="middle" font-family="ui-monospace,monospace" font-size="11" fill="#577082">${v.toFixed(dec)}</text>`);
      }
      // Axis frame
      parts.push(`<polyline points="${pad.left},${pad.top} ${pad.left},${pad.top + plotH} ${pad.left + plotW},${pad.top + plotH}" fill="none" stroke="#577082" stroke-width="1.2"/>`);
      const xTitle = this.data.xLabel || 'Chemical Shift δ (ppm)';
      parts.push(`<text x="${(pad.left + plotW / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="600" fill="#1f2933">${String(xTitle).replace(/[<>&]/g, '')}</text>`);

      // Clipped traces
      parts.push(`<defs><clipPath id="nmrPlotClip"><rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}"/></clipPath></defs>`);
      parts.push(`<g clip-path="url(#nmrPlotClip)">`);
      for (const tr of this.data.traces) {
        const pts = [];
        for (let i = 0; i < tr.x.length; i++) {
          const xv = tr.x[i];
          if (xv < this.viewMin - span * 0.02 || xv > this.viewMax + span * 0.02) continue;
          pts.push(`${valToX(xv).toFixed(1)},${yToPx(tr.y[i]).toFixed(1)}`);
        }
        if (pts.length) {
          parts.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="${tr.color || theme.trace}" stroke-width="${tr.lineWidth || 1.4}" stroke-linejoin="round"/>`);
        }
      }
      if (this.opts.showPeakLabels && this.data.annotations) {
        for (const ann of this.data.annotations) {
          if (ann.x < this.viewMin || ann.x > this.viewMax) continue;
          const ax = valToX(ann.x);
          parts.push(`<text x="${ax.toFixed(1)}" y="${pad.top + 18}" text-anchor="middle" font-family="ui-monospace,monospace" font-size="10" fill="${ann.color || '#314e61'}">${String(ann.label).replace(/[<>&]/g, '')}</text>`);
        }
      }
      parts.push(`</g></svg>`);
      return parts.join('\n');
    }
  }

  /**
   * Render a crisp First-Order Splitting Tree (Fig. 2.10) into an SVG element
   */
  NMR.renderSplittingTreeSVG = function (svgEl, multiplet, freqMHz) {
    const exp = NMR.Physics.expandMultiplet(multiplet, freqMHz);
    const levels = exp.treeLevels;
    const W = 440;
    const rowH = 44;
    const H = Math.max(150, levels.length * rowH + 54);
    svgEl.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const allFreqs = exp.lines.map((l) => l.freqHz);
    const minF = Math.min(...allFreqs);
    const maxF = Math.max(...allFreqs);
    const span = Math.max(10, (maxF - minF) * 1.45);
    const mid = (minF + maxF) / 2;
    const xOf = (f) => 56 + ((mid + span / 2 - f) / span) * (W - 96);

    let html = '';
    for (let lv = 0; lv < levels.length; lv++) {
      const y = 24 + lv * rowH;
      const lvl = levels[lv];
      // Level label on left
      html += `<text x="6" y="${y + 4}" font-size="10" font-family="ui-monospace, monospace" fill="var(--text-muted)">${lvl.label}</text>`;
      if (lv > 0) {
        const yPrev = 24 + (lv - 1) * rowH;
        for (const node of lvl.lines) {
          const x1 = xOf(node.parentFreqHz);
          const x2 = xOf(node.freqHz);
          html += `<line x1="${x1.toFixed(1)}" y1="${yPrev + 4}" x2="${x2.toFixed(1)}" y2="${y - 4}" stroke="var(--accent)" stroke-width="1.35" opacity="0.72" />`;
        }
      }
      for (const node of lvl.lines) {
        const cx = xOf(node.freqHz);
        html += `<circle cx="${cx.toFixed(1)}" cy="${y}" r="3" fill="var(--accent)" />`;
      }
    }

    // Bottom stick spectrum with relative integer-like intensities (Pascal's triangle)
    const baseY = H - 22;
    const minInt = Math.min(...exp.lines.map((l) => l.intensity));
    const maxInt = Math.max(...exp.lines.map((l) => l.intensity));
    html += `<line x1="44" y1="${baseY}" x2="${W - 24}" y2="${baseY}" stroke="var(--border-strong)" stroke-width="1.2" />`;
    for (const l of exp.lines) {
      const x = xOf(l.freqHz);
      const h = (l.intensity / maxInt) * 28;
      const ratio = Math.round(l.intensity / minInt);
      html += `<line x1="${x.toFixed(1)}" y1="${baseY}" x2="${x.toFixed(1)}" y2="${(baseY - h).toFixed(1)}" stroke="var(--accent-2)" stroke-width="2.2" />`;
      html += `<text x="${x.toFixed(1)}" y="${baseY + 13}" text-anchor="middle" font-size="10" font-family="ui-monospace, monospace" fill="var(--text)">${ratio}</text>`;
    }

    svgEl.innerHTML = html;
  };

  NMR.Spectrum1DCanvas = Spectrum1DCanvas;
})(window);
