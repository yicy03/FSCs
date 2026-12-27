/**
 * plot-2d.js
 * High-DPI Interactive 2D NMR Contour Spectrum Plotter (COSY, DQF-COSY, TOCSY,
 * NOESY, ROESY, HSQC, HMBC) + 3D Protein Backbone Strip Plotter (CT-HNCA, HNN, HN(C)N)
 * grounded directly in Chapter 6 of Hosur & Kakita (2022).
 */
(function (global) {
  'use strict';

  const NMR = (global.NMR = global.NMR || {});

  function get2DTheme() {
    return {
      bg: '#ffffff',
      panelBg: '#f6f4f9',
      grid: '#eaf0f2',
      diag: 'rgba(102, 8, 116, 0.22)',
      axis: '#9badb9',
      text: '#1f2933',
      muted: '#577082',
      pos: '#660874',
      neg: '#d45039',
      tie: '#087e74',
      proj: '#23475c',
      select: '#cb8830'
    };
  }

  class Spectrum2DCanvas {
    constructor(canvas, onSelectPeak) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.onSelectPeak = onSelectPeak;

      this.caseData = null;
      this.expType = 'DQF-COSY'; // COSY | DQF-COSY | TOCSY | NOESY | ROESY | HSQC | HMBC
      this.omegaTauRegime = 'small'; // 'small' (ωτc<<1), 'mid' (ωτc~1), 'large' (ωτc>>1)
      this.showHmbc1J = true;
      this.selectedPeak = null;
      this.hoverCoord = null;
      this.peaks = []; // computed interactive 2D peaks

      this.pad = { top: 68, right: 48, bottom: 44, left: 74 };
      this._bindEvents();
    }

    setState(caseData, expType, omegaTauRegime, showHmbc1J) {
      const changed = this.caseData !== caseData || this.expType !== expType;
      this.caseData = caseData;
      this.expType = expType;
      if (omegaTauRegime) this.omegaTauRegime = omegaTauRegime;
      if (showHmbc1J !== undefined) this.showHmbc1J = showHmbc1J;
      if (changed) {
        this.selectedPeak = null;
        this._buildPeaks();
        if (this.onSelectPeak) this.onSelectPeak(null);
      } else {
        const prev = this.selectedPeak;
        this._buildPeaks();
        if (prev) {
          this.selectedPeak =
            this.peaks.find(
              (p) => p.label === prev.label && Math.abs(p.f2 - prev.f2) < 1e-3 && Math.abs(p.f1 - prev.f1) < 1e-3
            ) || null;
          if (!this.selectedPeak && this.onSelectPeak) this.onSelectPeak(null);
        }
      }
      this.render();
    }

    isHeteronuclear() {
      return this.expType === 'HSQC' || this.expType === 'HMBC';
    }

    _buildPeaks() {
      this.peaks = [];
      if (!this.caseData) return;
      const byId = {};
      for (const p of this.caseData.protons) byId[p.id] = p;

      const exp = this.expType;

      if (this.isHeteronuclear()) {
        if (exp === 'HSQC') {
          // Count protons sharing the same 13C shift to flag diastereotopic CH2 (Ning Sec. 3.3 Item 4)
          const cCounts = {};
          for (const p of this.caseData.protons) {
            const key = p.cShift.toFixed(1);
            cCounts[key] = (cCounts[key] || 0) + 1;
          }
          for (const p of this.caseData.protons) {
            const isDiastereo = cCounts[p.cShift.toFixed(1)] >= 2;
            this.peaks.push({
              f2: p.shift,
              f1: p.cShift,
              label: `${p.label} – ${p.cLabel}${isDiastereo ? ' (非对映 CH₂)' : ''}`,
              kind: isDiastereo ? 'HSQC (¹J_CH · 同碳不等价双质子!)' : 'HSQC (¹J_CH 直接相连)',
              sign: 1,
              antiphase: false,
              diastereo: isDiastereo,
              strength: 1.0,
              detail: `${p.label} (${p.shift.toFixed(2)} ppm) 直接键连 ${p.cLabel} (${p.cShift.toFixed(1)} ppm)。${
                isDiastereo
                  ? '【Ning Sec. 3.3 法则】同一条 ¹³C 水平线穿过两个不同 δ_H 相关峰，立即确证该碳为含两个化学不等价质子的非对映亚甲基 CH₂！'
                  : 'HSQC 采用 ¹H 间接检测并去耦，交叉峰折叠为无精细结构的单峰，灵敏度比 HETCOR 高 8 倍 (Hosur Eq. 6.84)。'
              }`,
              pA: p
            });
          }
        } else {
          // HMBC
          for (const h of this.caseData.hmbc || []) {
            const p = byId[h.h];
            if (!p) continue;
            this.peaks.push({
              f2: p.shift,
              f1: h.cShift,
              label: `${p.label} → ${h.cLabel} (${h.bonds})`,
              kind: `HMBC (${h.bonds}_CH 长程相关)`,
              sign: 1,
              antiphase: true,
              strength: h.strength || 0.8,
              detail: `通过远程标量耦合 (${h.bonds}_CH ≈ 3–10 Hz) 建立 ${p.label} (${p.shift.toFixed(2)} ppm) 与 ${h.cLabel} (${h.cShift.toFixed(1)} ppm) 的连接，可跨越季碳/杂原子拼接独立自旋片段 (Hosur Sec. 6.6.3.2 & Ning Sec. 6.1.6)。`,
              pA: p
            });
          }
          // Ning Sec. 3.4 & Ex. 6.1: Optional residual 1J_CH breakthrough doublet artifacts!
          if (this.showHmbc1J) {
            const artList = this.caseData.hmbc1JArtifacts ||
              this.caseData.protons.slice(0, 2).map((p) => ({
                h: p.id, cShift: p.cShift, jCH: 132, freqMHz: 500,
                label: `¹J_CH 突破伪影双峰 (${p.cLabel} / ${p.label})`
              }));
            for (const art of artList) {
              const p = byId[art.h];
              if (!p) continue;
              const halfSplitPpm = (art.jCH || 132) / (2 * (art.freqMHz || 500));
              const detailTxt = `【Ning Sec. 3.4 & 例 6.1 Table 6.2 伪影警示】HMBC 中残留的直接键连 ¹J_CH (~${art.jCH} Hz) 信号未被完全滤除，在 F₁ = ${art.cShift} ppm 水平线上以 δ_H = ${p.shift.toFixed(2)} ppm 为中心对称裂分为左右一对双峰 (±${halfSplitPpm.toFixed(2)} ppm)。解谱时必须将其识别为 ¹J 伪影并剔除，切勿误判为远程相关！`;
              this.peaks.push({
                f2: p.shift + halfSplitPpm, f1: art.cShift,
                label: `${art.label} [左支]`, kind: 'HMBC ¹J 突破伪影 (非长程!)',
                isArtifact1J: true, partnerF2: p.shift - halfSplitPpm, strength: 0.72, detail: detailTxt
              });
              this.peaks.push({
                f2: p.shift - halfSplitPpm, f1: art.cShift,
                label: `${art.label} [右支]`, kind: 'HMBC ¹J 突破伪影 (非长程!)',
                isArtifact1J: true, partnerF2: p.shift + halfSplitPpm, strength: 0.72, detail: detailTxt
              });
            }
          }
        }
        return;
      }

      // Homonuclear experiments: diagonal peaks
      for (const p of this.caseData.protons) {
        const isCosy = exp === 'COSY';
        const isDqf = exp === 'DQF-COSY';
        this.peaks.push({
          f2: p.shift,
          f1: p.shift,
          label: `${p.label} (对角峰)`,
          kind: isCosy ? 'COSY 对角峰 (同相色散尾)' : isDqf ? 'DQF-COSY 对角峰 (反相吸收)' : `${exp} 对角峰 (同相吸收)`,
          isDiagonal: true,
          dispersive: isCosy,
          antiphase: isDqf,
          sign: 1,
          strength: 1.0,
          detail: p.desc,
          pA: p,
          pB: p
        });
      }

      const addSymPair = (idA, idB, meta) => {
        const a = byId[idA];
        const b = byId[idB];
        if (!a || !b) return;
        this.peaks.push({ f2: a.shift, f1: b.shift, pA: a, pB: b, isDiagonal: false, ...meta });
        this.peaks.push({ f2: b.shift, f1: a.shift, pA: b, pB: a, isDiagonal: false, ...meta });
      };

      if (exp === 'COSY' || exp === 'DQF-COSY') {
        for (const [a, b, jHz] of this.caseData.cosy || []) {
          addSymPair(a, b, {
            label: `${byId[a]?.label} ↔ ${byId[b]?.label} (J=${jHz} Hz)`,
            kind: `${exp} 标量耦合交叉峰 (反相吸收)`,
            antiphase: true,
            sign: 1,
            jActive: jHz,
            strength: Math.min(1.0, 0.55 + jHz / 22),
            detail: `直接标量耦合 (活性偶合 J = ${jHz} Hz)。交叉峰沿 F₁ 与 F₂ 呈吸收型反相 (+/-) 精细结构 (Fig. 6.17 & 6.24)；若存在其它耦合核则表现为同相被动偶合 (Fig. 6.20)。`
          });
        }
      } else if (exp === 'TOCSY') {
        for (const [a, b, jHz] of this.caseData.cosy || []) {
          addSymPair(a, b, {
            label: `${byId[a]?.label} ↔ ${byId[b]?.label} (直接耦合)`,
            kind: 'TOCSY 直接相关 (同相吸收)',
            antiphase: false,
            sign: 1,
            strength: 0.95,
            detail: `自旋锁各向同性混合 (H_e = 2πJ I_k·I_l, Eq. 6.72) 实现同相净磁化传递，无反相抵消问题。`
          });
        }
        for (const [a, b, str] of this.caseData.tocsy || []) {
          addSymPair(a, b, {
            label: `${byId[a]?.label} ⇢ ${byId[b]?.label} (中继相关)`,
            kind: 'TOCSY 远距离中继峰 (Relayed)',
            antiphase: false,
            relayed: true,
            sign: 1,
            strength: str || 0.65,
            detail: `TOCSY 通过连续耦合网络中继传递磁化（可达 4–5 键，即使两质子间直接 J = 0！如线性 AMX 中的 A–X 峰，或青蒿素 H9 → H7，Sec. 6.6.2.3 & Fig. 6.31b）。`
          });
        }
      } else if (exp === 'NOESY' || exp === 'ROESY') {
        // Table 6.4 exact cross-peak sign rules!
        let crossSign = -1;
        let strengthScale = 1.0;
        if (exp === 'NOESY') {
          if (this.omegaTauRegime === 'small') crossSign = -1; // ω0τc << 1: diag +, cross -
          else if (this.omegaTauRegime === 'mid') { crossSign = 0; strengthScale = 0.08; } // ω0τc ~ 1: NOE vanishes!
          else crossSign = +1; // ω0τc >> 1: diag +, cross + (same sign as exchange!)
        } else {
          // ROESY: cross-peaks ALWAYS opposite sign (-) to diagonal (+) regardless of ω0τc!
          crossSign = -1;
        }
        for (const [a, b, str, note] of this.caseData.noesy || []) {
          addSymPair(a, b, {
            label: `${byId[a]?.label} ··· ${byId[b]?.label} (${note || 'NOE'})`,
            kind: `${exp} 空间偶极相关 (∝ r⁻⁶)`,
            antiphase: false,
            sign: crossSign === 0 ? -1 : crossSign,
            vanished: crossSign === 0,
            strength: (str || 0.75) * strengthScale,
            detail:
              crossSign === 0
                ? `当前处于中等分子量区 (ω₀τ_c ≈ 1)，NOESY 交叉弛豫速率 σ = W₂ - W₀ ≈ 0，空间交叉峰几乎消失！请切换至 ROESY (Table 6.4)。`
                : `空间偶极-偶极相互作用 (${note || '< 5 Å'})，交叉峰强度 ∝ r⁻⁶ (Eq. 4.28 & Sec. 6.6.2.4)。当前模式 (${exp}, ${this.omegaTauRegime}) 对角峰 (+) 与交叉峰 (${crossSign > 0 ? '+' : '-'}) 符号严格遵循教材 Table 6.4。`
          });
        }
      }
    }

    _getAxes() {
      const hMin = this.caseData.hRange[0];
      const hMax = this.caseData.hRange[1];
      if (this.isHeteronuclear()) {
        return {
          xMin: hMin, xMax: hMax, xLabel: 'F₂: ¹H 化学位移 δ (ppm)',
          yMin: this.caseData.cRange[0], yMax: this.caseData.cRange[1], yLabel: 'F₁: ¹³C 化学位移 δ (ppm)'
        };
      }
      return {
        xMin: hMin, xMax: hMax, xLabel: 'F₂: ¹H 化学位移 δ (ppm)',
        yMin: hMin, yMax: hMax, yLabel: 'F₁: ¹H 化学位移 δ (ppm)'
      };
    }

    _bindEvents() {
      const c = this.canvas;
      c.addEventListener('click', (e) => {
        if (!this.caseData) return;
        const rect = c.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const pad = this.pad;
        const plotW = rect.width - pad.left - pad.right;
        const plotH = rect.height - pad.top - pad.bottom;
        const ax = this._getAxes();

        let best = null;
        let bestDist = 22;
        for (const pk of this.peaks) {
          const x = pad.left + ((ax.xMax - pk.f2) / (ax.xMax - ax.xMin)) * plotW;
          const y = pad.top + ((pk.f1 - ax.yMin) / (ax.yMax - ax.yMin)) * plotH;
          const d = Math.hypot(x - px, y - py);
          if (d < bestDist) {
            bestDist = d;
            best = pk;
          }
        }
        this.selectedPeak = best;
        if (this.onSelectPeak) this.onSelectPeak(best);
        this.render();
      });

      c.addEventListener('mousemove', (e) => {
        if (!this.caseData) return;
        const rect = c.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const pad = this.pad;
        const plotW = rect.width - pad.left - pad.right;
        const plotH = rect.height - pad.top - pad.bottom;
        if (px >= pad.left && px <= pad.left + plotW && py >= pad.top && py <= pad.top + plotH) {
          const ax = this._getAxes();
          const f2 = ax.xMax - ((px - pad.left) / plotW) * (ax.xMax - ax.xMin);
          const f1 = ax.yMin + ((py - pad.top) / plotH) * (ax.yMax - ax.yMin);
          this.hoverCoord = { px, py, f2, f1 };
        } else {
          this.hoverCoord = null;
        }
        this.render();
      });

      c.addEventListener('mouseleave', () => {
        this.hoverCoord = null;
        this.render();
      });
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
      const theme = get2DTheme();
      ctx.fillStyle = theme.bg;
      ctx.fillRect(0, 0, W, H);

      if (!this.caseData) {
        ctx.restore();
        return;
      }

      const pad = this.pad;
      const plotX = pad.left;
      const plotY = pad.top;
      const plotW = W - pad.left - pad.right;
      const plotH = H - pad.top - pad.bottom;
      const ax = this._getAxes();

      const xOf = (f2) => plotX + ((ax.xMax - f2) / (ax.xMax - ax.xMin)) * plotW;
      const yOf = (f1) => plotY + ((f1 - ax.yMin) / (ax.yMax - ax.yMin)) * plotH;

      // 1D Top Projection (F2: 1H)
      ctx.strokeStyle = theme.proj;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      const nPts = 260;
      const lwH = (ax.xMax - ax.xMin) * 0.008;
      for (let i = 0; i <= nPts; i++) {
        const f2 = ax.xMax - (i / nPts) * (ax.xMax - ax.xMin);
        let yVal = 0;
        for (const p of this.caseData.protons) {
          const d = f2 - p.shift;
          yVal += (lwH * lwH) / (d * d + lwH * lwH);
        }
        const px = plotX + (i / nPts) * plotW;
        const py = plotY - 8 - Math.min(1.5, yVal) * 28;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // 1D Left Projection (F1: 1H or 13C)
      ctx.beginPath();
      const lwY = (ax.yMax - ax.yMin) * 0.009;
      for (let i = 0; i <= nPts; i++) {
        const f1 = ax.yMin + (i / nPts) * (ax.yMax - ax.yMin);
        let val = 0;
        if (this.isHeteronuclear()) {
          const cSet = new Set();
          for (const p of this.caseData.protons) cSet.add(p.cShift);
          for (const h of this.caseData.hmbc || []) cSet.add(h.cShift);
          for (const cs of cSet) {
            const d = f1 - cs;
            val += (lwY * lwY) / (d * d + lwY * lwY);
          }
        } else {
          for (const p of this.caseData.protons) {
            const d = f1 - p.shift;
            val += (lwY * lwY) / (d * d + lwY * lwY);
          }
        }
        const py = plotY + (i / nPts) * plotH;
        const px = plotX - 8 - Math.min(1.5, val) * 32;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Grid lines
      ctx.strokeStyle = theme.grid;
      ctx.lineWidth = 1;
      ctx.font = '10.5px ui-monospace, monospace';
      ctx.fillStyle = theme.muted;

      const xStep = ax.xMax - ax.xMin > 6 ? 1.0 : 0.5;
      ctx.textAlign = 'center';
      for (let v = Math.ceil(ax.xMin / xStep) * xStep; v <= ax.xMax + 1e-6; v += xStep) {
        const px = xOf(v);
        ctx.beginPath(); ctx.moveTo(px, plotY); ctx.lineTo(px, plotY + plotH); ctx.stroke();
        ctx.fillText(v.toFixed(1), px, plotY + plotH + 16);
      }

      const yStep = this.isHeteronuclear() ? 20 : xStep;
      ctx.textAlign = 'left';
      for (let v = Math.ceil(ax.yMin / yStep) * yStep; v <= ax.yMax + 1e-6; v += yStep) {
        const py = yOf(v);
        ctx.beginPath(); ctx.moveTo(plotX, py); ctx.lineTo(plotX + plotW, py); ctx.stroke();
        ctx.fillText(this.isHeteronuclear() ? v.toFixed(0) : v.toFixed(1), plotX + plotW + 6, py + 3);
      }

      // Diagonal guide for homonuclear spectra
      if (!this.isHeteronuclear()) {
        ctx.strokeStyle = theme.diag;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(xOf(ax.xMax), yOf(ax.yMax));
        ctx.lineTo(xOf(ax.xMin), yOf(ax.yMin));
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Plot border
      ctx.strokeStyle = theme.axis;
      ctx.lineWidth = 1.25;
      ctx.strokeRect(plotX, plotY, plotW, plotH);

      // Axis titles
      ctx.fillStyle = theme.text;
      ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(ax.xLabel, plotX + plotW / 2, H - 8);
      ctx.save();
      ctx.translate(15, plotY + plotH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(ax.yLabel, 0, 0);
      ctx.restore();

      // Proton label ticks along top of 2D box
      ctx.font = '600 9.5px ui-monospace, monospace';
      ctx.fillStyle = theme.muted;
      let lastLblX = -999;
      for (const p of this.caseData.protons) {
        const px = xOf(p.shift);
        if (Math.abs(px - lastLblX) > 22) {
          ctx.fillText(p.label, px, plotY - 46);
          lastLblX = px;
        }
      }

      // Clip interior
      ctx.save();
      ctx.beginPath();
      ctx.rect(plotX, plotY, plotW, plotH);
      ctx.clip();

      // Draw green correlation tie-lines if a peak is selected (like Fig. 6.31!)
      if (this.selectedPeak) {
        const sp = this.selectedPeak;
        const sx = xOf(sp.f2);
        const sy = yOf(sp.f1);
        ctx.strokeStyle = theme.tie;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(sx, plotY); ctx.lineTo(sx, plotY + plotH);
        ctx.moveTo(plotX, sy); ctx.lineTo(plotX + plotW, sy);
        ctx.stroke();
        if (!this.isHeteronuclear() && !sp.isDiagonal) {
          // Complete correlation square across diagonal!
          const sx2 = xOf(sp.f1);
          const sy2 = yOf(sp.f2);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx, sy2);
          ctx.lineTo(sx2, sy2);
          ctx.lineTo(sx2, sy);
          ctx.closePath();
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      // Draw 2D contour peaks
      for (const pk of this.peaks) {
        const cx = xOf(pk.f2);
        const cy = yOf(pk.f1);
        const rBase = (pk.isDiagonal ? 6.5 : 5.5) * (0.65 + 0.5 * (pk.strength || 0.8));

        if (pk.isArtifact1J) {
          // Distinct amber dashed diamond + horizontal bracket linking the symmetric 1J pair!
          ctx.strokeStyle = '#d97706';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([2, 2]);
          ctx.beginPath();
          ctx.moveTo(cx, cy - 6); ctx.lineTo(cx + 6, cy); ctx.lineTo(cx, cy + 6); ctx.lineTo(cx - 6, cy); ctx.closePath();
          ctx.stroke();
          if (pk.partnerF2 !== undefined && pk.f2 > pk.partnerF2) {
            const px2 = xOf(pk.partnerF2);
            ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(px2, cy); ctx.stroke();
            ctx.fillStyle = '#d97706';
            ctx.font = '700 9.5px ui-monospace, monospace';
            ctx.textAlign = 'center';
            ctx.fillText('¹J伪影', (cx + px2) / 2, cy - 8);
          }
          ctx.setLineDash([]);
          if (this.selectedPeak === pk) {
            ctx.strokeStyle = theme.select;
            ctx.lineWidth = 2.2;
            ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.stroke();
          }
          continue;
        }

        if (pk.vanished) {
          ctx.strokeStyle = theme.muted;
          ctx.setLineDash([2, 2]);
          ctx.beginPath();
          ctx.arc(cx, cy, 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          continue;
        }

        if (pk.dispersive) {
          // COSY dispersive diagonal tails (Fig. 6.16)
          ctx.strokeStyle = theme.pos;
          ctx.globalAlpha = 0.25;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(cx - rBase * 2.5, cy); ctx.lineTo(cx + rBase * 2.5, cy);
          ctx.moveTo(cx, cy - rBase * 2.5); ctx.lineTo(cx, cy + rBase * 2.5);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        if (pk.antiphase) {
          // 2x2 antiphase fine structure (+ - / - +, Fig. 6.17 & 6.24)
          const off = 2.6;
          const subR = Math.max(2.2, rBase * 0.45);
          const lobes = [
            [-off, -off, theme.pos],
            [+off, -off, theme.neg],
            [-off, +off, theme.neg],
            [+off, +off, theme.pos]
          ];
          for (const [dx, dy, col] of lobes) {
            ctx.strokeStyle = col;
            ctx.lineWidth = 1.25;
            ctx.beginPath(); ctx.arc(cx + dx, cy + dy, subR, 0, Math.PI * 2); ctx.stroke();
            ctx.fillStyle = col;
            ctx.globalAlpha = 0.35;
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        } else {
          // In-phase concentric contours (TOCSY, NOESY, ROESY, HSQC)
          const col = pk.sign >= 0 ? theme.pos : theme.neg;
          const rings = [1.0, 0.65, 0.32];
          for (const f of rings) {
            ctx.strokeStyle = col;
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.ellipse(cx, cy, rBase * f, rBase * f * 0.85, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.fillStyle = col;
          ctx.globalAlpha = pk.relayed ? 0.25 : 0.45;
          ctx.beginPath();
          ctx.arc(cx, cy, rBase * 0.35, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }

        if (this.selectedPeak === pk) {
          ctx.strokeStyle = theme.select;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(cx, cy, rBase + 5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Hover crosshair readout
      if (this.hoverCoord) {
        const { px, py, f2, f1 } = this.hoverCoord;
        ctx.strokeStyle = 'rgba(100,116,139,0.4)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(px, plotY); ctx.lineTo(px, plotY + plotH);
        ctx.moveTo(plotX, py); ctx.lineTo(plotX + plotW, py);
        ctx.stroke();
        ctx.setLineDash([]);

        const txt = `F₂=${f2.toFixed(2)} ppm, F₁=${f1.toFixed(this.isHeteronuclear() ? 1 : 2)} ppm`;
        ctx.font = '11px ui-monospace, monospace';
        const tw = ctx.measureText(txt).width + 10;
        const bx = Math.min(px + 10, plotX + plotW - tw - 4);
        const by = Math.max(plotY + 6, py - 24);
        ctx.fillStyle = theme.text;
        ctx.fillRect(bx, by, tw, 18);
        ctx.fillStyle = theme.bg;
        ctx.textAlign = 'left';
        ctx.fillText(txt, bx + 5, by + 13);
      }

      ctx.restore();
      ctx.restore();
    }
  }

  /**
   * Render Interactive 3D Protein Backbone Strip Plot (Ch. 6.7: CT-HNCA + HN(CO)CA / HNN + HN(C)N)
   * Reproduces Fig. 6.64–6.65 Glycine checkpoint sign patterns and sequential walk!
   */
  NMR.renderProtein3DStrips = function (containerEl, mode, activeIdx, onSelectStrip) {
    const data = NMR.PROTEIN_3D_STRIP;
    const residues = data.residues;
    const isHnca = mode === 'HNCA';
    const yMin = isHnca ? 40 : 102;
    const yMax = isHnca ? 68 : 126;
    const yPct = (val) => ((val - yMin) / (yMax - yMin)) * 100;

    let html = `<div class="strip-grid">`;
    residues.forEach((res, i) => {
      const prev = i > 0 ? residues[i - 1] : null;
      const next = i < residues.length - 1 ? residues[i + 1] : null;
      const isSelected = i === activeIdx;

      // Determine peaks for this strip
      const peaks = [];
      if (isHnca) {
        // CT-HNCA: strong intra-residue Cα(i), weaker sequential Cα(i-1) (Eq. 6.97-6.99)
        peaks.push({
          val: res.ca,
          kind: 'intra',
          pos: true,
          label: `Cα(${res.code}) ${res.ca}`,
          hint: 'HNCA 残基内强峰 (¹J_NCα ≈ 11 Hz)'
        });
        if (prev) {
          peaks.push({
            val: prev.ca,
            kind: 'seq-prev',
            pos: true,
            isHncoca: true,
            label: `Cα(${prev.code}) ${prev.ca}`,
            hint: 'HNCA + HN(CO)CA 共有前序峰 (²J_NCα ≈ 7 Hz)'
          });
        }
      } else {
        // HNN / HN(C)N (Sec. 6.7.2 & 6.7.4, Figs. 6.64–6.65):
        // Diagonal peak at N(i) (square), sequential peaks at N(i-1) and N(i+1) (circles)
        // Sign flip checkpoint when residue or neighbor is Glycine (no Cβ evolution Γ6 = cos(2π J_CαCβ τ_CN)!)
        const diagSign = res.isGly ? -1 : +1;
        peaks.push({
          val: res.n15,
          kind: 'diag',
          pos: diagSign > 0,
          label: `N(${res.code}) ${res.n15}`,
          hint: res.isGly ? 'Gly 检查点：无 Cβ 偶合，对角峰反号 (-)' : '对角峰 N(i)'
        });
        if (prev) {
          const prevSign = prev.isGly ? +1 : -1;
          peaks.push({
            val: prev.n15,
            kind: 'seq-prev',
            pos: prevSign > 0,
            label: `N(${prev.code}) ${prev.n15}`,
            hint: `前序峰 N(i-1) → 连接至 ${prev.code} 对角峰`
          });
        }
        if (next) {
          const nextSign = res.isGly ? +1 : -1;
          peaks.push({
            val: next.n15,
            kind: 'seq-next',
            pos: nextSign > 0,
            label: `N(${next.code}) ${next.n15}`,
            hint: `后序峰 N(i+1) → 连接至 ${next.code} 对角峰`
          });
        }
      }

      const activeRes = residues[activeIdx];
      const matchVal = activeRes ? (isHnca ? activeRes.ca : activeRes.n15) : null;

      html += `
        <div class="strip-col ${isSelected ? 'active' : ''} ${res.isGly ? 'is-gly' : ''}" data-idx="${i}">
          <div class="strip-head">
            <span class="strip-code">${res.code}</span>
            <span class="strip-meta">HN ${res.hn.toFixed(2)}</span>
            <span class="strip-meta">¹⁵N ${res.n15.toFixed(1)}</span>
          </div>
          <div class="strip-body">
            ${matchVal !== null ? `<div class="strip-guide" style="top:${yPct(matchVal).toFixed(1)}%"></div>` : ''}
            ${peaks
              .map((pk) => {
                const top = yPct(pk.val).toFixed(1);
                const cls = `strip-peak ${pk.kind} ${pk.pos ? 'sign-pos' : 'sign-neg'} ${pk.isHncoca ? 'hncoca' : ''}`;
                return `<div class="${cls}" style="top:${top}%" title="${pk.hint}">
                  <span class="peak-dot"></span>
                  <span class="peak-tag">${pk.label}</span>
                </div>`;
              })
              .join('')}
          </div>
          <div class="strip-foot">${res.isGly ? '★ Gly 检查点' : res.aa}</div>
        </div>
      `;
    });
    html += `</div>`;
    containerEl.innerHTML = html;

    containerEl.querySelectorAll('.strip-col').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = parseInt(el.getAttribute('data-idx'), 10);
        if (onSelectStrip) onSelectStrip(idx);
      });
    });
  };

  NMR.Spectrum2DCanvas = Spectrum2DCanvas;
})(window);
