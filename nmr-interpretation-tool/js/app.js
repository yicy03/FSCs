/**
 * app.js
 * Streamlined Research-First Controller for NMR-Interpretation Workbench (FSCs Style)
 * 4 Focused Scientific Workspaces:
 *   1. 1D Spectrum Interpretation (JCAMP-DX/CSV import, auto-pick, functional group & solvent diagnosis, ACS report, Karplus & Benzene calculators)
 *   2. Structure Sketcher & NMR Predictor (2D draw / SMILES -> 1H / 13C / DEPT-135 + Real-spectrum overlay & MAE verification)
 *   3. Multi-Spectrum Comparison & Peak-Change Mechanistic Analyzer (Stacked / Overlay / Difference)
 *   4. 2D Correlation NMR (COSY / DQF-COSY / TOCSY / HSQC / HMBC / NOESY / ROESY)
 */
(function (global) {
  'use strict';

  const NMR = global.NMR;
  const Phys = NMR.Physics;
  const $ = (id) => document.getElementById(id);

  // Strict HTML escaping for all external metadata, filenames, and user inputs (prevents DOM XSS)
  function escHtml(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  let importSeq1d = 0;
  let cmpOffTimer = null;

  const state = {
    activeTab: 'tab-1d',
    // 1D Interpretation
    dataSource1d: 'preset', // 'experimental' | 'manual' | 'preset'
    preset1d: NMR.PRESETS_1D[0],
    nucleus1d: '1H',
    freq1d: 400,
    unit1d: 'ppm',
    showBands1d: false,
    showIntegral1d: false,
    ruler1d: false,
    solvent1d: 'none',
    d2oShake1d: false,
    customSticks1d: null,
    realSpectrum1d: null,
    baselineCorr1d: false,
    refShiftPpm1d: 0,
    refCalib1d: null, // { centerPpm, targetH } stable across threshold re-picking
    pubStyle1d: 'ACS',
    lastAnalysis1d: null,
    lastIntegrals1d: null,
    lastAcs1d: '',
    lastDiag1d: null,
    qnmrHasRealIntegrals: false,
    benzSubs: ['CHO', 'H', 'H', 'OCH3', 'H', 'H'],
    // Structure Predictor
    predMode: '1H',
    predFreq: 500,
    predSolvent: 'CDCl3',
    predD2O: false,
    predOverlayReal: false,
    predResult: null,
    predHoveredAtom: -1,
    // Multi-Spectrum Comparison
    cmpSpectra: [],
    cmpMode: 'stacked',
    cmpRefIdx: 0,
    cmpTgtIdx: 1,
    // 2D Correlation
    case2dId: 'artemisinin',
    exp2d: 'DQF-COSY',
    regime2d: 'small',
    showHmbc1J: true
  };

  // Expose read-only snapshot hook for the Nature/Science Publication Figure Studio
  NMR.getAppStateForFigure = function () {
    return {
      state,
      plot1D,
      plotCompare,
      plotPredSpec
    };
  };

  let plot1D, plotKarplus, plotBenz1H, molSketcher, plotPredSpec, plotCompare, plot2D;

  // ---------------------------------------------------------------------------
  // Navigation, Subtabs & Modals
  // ---------------------------------------------------------------------------
  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll('#main-nav .nav-btn').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-tab') === tabId);
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === tabId);
    });
    requestAnimationFrame(() => renderActiveTab());
  }

  function switchSubtab(navGroup, subId) {
    const nav = document.querySelector(`.subnav[data-subnav="${navGroup}"]`);
    if (!nav) return;
    nav.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-sub') === subId);
    });
    const wrap = nav.nextElementSibling;
    if (wrap) {
      wrap.querySelectorAll(':scope > .subpanel').forEach((p) => {
        p.classList.toggle('active', p.id === subId);
      });
    }
    if (subId === 'sub-1d-tools') {
      requestAnimationFrame(() => {
        renderKarplus();
        renderBenzenePredictor();
      });
    }
  }

  function renderActiveTab() {
    switch (state.activeTab) {
      case 'tab-1d':
        render1D(true);
        if ($('sub-1d-tools') && $('sub-1d-tools').classList.contains('active')) {
          renderKarplus();
          renderBenzenePredictor();
        }
        break;
      case 'tab-predict':
        if (molSketcher) molSketcher.render();
        renderPredictedSpectrum(true);
        break;
      case 'tab-compare':
        renderCompare(true);
        break;
      case 'tab-2d':
        render2D();
        break;
      default:
        break;
    }
  }

  function initNavigationAndModals() {
    document.querySelectorAll('#main-nav .nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    document.querySelectorAll('.subnav').forEach((nav) => {
      const group = nav.getAttribute('data-subnav');
      nav.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => switchSubtab(group, btn.getAttribute('data-sub')));
      });
    });

    // Top-bar quick import (imports into 1D and switches to 1D)
    $('file-top-import').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) {
        switchTab('tab-1d');
        importFileTo1D(f);
      }
      e.target.value = '';
    });

    // Reference Dialog (Solvent & IHD)
    const dlgRef = $('dlg-ref');
    $('btn-open-ref').addEventListener('click', () => dlgRef.showModal());
    $('btn-close-ref').addEventListener('click', () => dlgRef.close());
    dlgRef.addEventListener('click', (e) => { if (e.target === dlgRef) dlgRef.close(); });

    // Report Preview Dialog
    const dlgRep = $('dlg-report');
    $('btn-open-report').addEventListener('click', () => {
      buildReportPreview();
      dlgRep.showModal();
    });
    $('btn-close-report').addEventListener('click', () => dlgRep.close());
    dlgRep.addEventListener('click', (e) => { if (e.target === dlgRep) dlgRep.close(); });

    $('btn-copy-report').addEventListener('click', async () => {
      const txt = $('report-preview-body').innerText;
      if (!txt || !navigator.clipboard) return;
      try {
        await navigator.clipboard.writeText(txt);
        $('btn-copy-report').textContent = '✅ 已复制';
        setTimeout(() => { $('btn-copy-report').textContent = '📋 复制纯文本'; }, 1500);
      } catch (e) {
        $('btn-copy-report').textContent = '⚠️ 复制被浏览器拦截';
        setTimeout(() => { $('btn-copy-report').textContent = '📋 复制纯文本'; }, 2000);
      }
    });
    $('btn-print-report').addEventListener('click', () => window.print());
    $('btn-top-export-json').addEventListener('click', () => exportAnalysisJSON());

    window.addEventListener('resize', () => renderActiveTab());
  }

  function exportAnalysisJSON() {
    let payload;
    if (state.dataSource1d === 'experimental' && state.realSpectrum1d) {
      payload = {
        source: 'experimental',
        title: state.realSpectrum1d.meta.title,
        meta: state.realSpectrum1d.meta,
        multiplets: state.realSpectrum1d.analysis.multiplets,
        integrals: state.realSpectrum1d.integrals,
        acs: state.lastAcs1d
      };
    } else if (state.dataSource1d === 'manual' && state.customSticks1d) {
      payload = {
        source: 'manual',
        title: `Manual ${state.nucleus1d} Peak List (${state.freq1d} MHz)`,
        nucleus: state.nucleus1d,
        freqMHz: state.freq1d,
        multiplets: state.customSticks1d.multiplets,
        acs: state.lastAcs1d
      };
    } else {
      payload = { source: 'preset', preset: state.preset1d.name, formula: state.preset1d.formula, acs: state.lastAcs1d };
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nmr-interpretation-report.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  function buildReportPreview() {
    const title =
      state.dataSource1d === 'experimental' && state.realSpectrum1d
        ? state.realSpectrum1d.meta.title
        : state.dataSource1d === 'manual'
        ? `手动峰表输入 (${state.nucleus1d} · ${state.freq1d} MHz)`
        : `${state.preset1d.name} (${state.preset1d.formula})`;
    const findings = state.lastDiag1d ? state.lastDiag1d.findings : [];
    const warnings = state.lastDiag1d ? state.lastDiag1d.warnings : [];
    const predLine = $('pred-acs-box') ? $('pred-acs-box').textContent : '';

    $('report-preview-body').innerHTML = `
      <div style="margin-bottom:10px">
        <strong>样品 / 谱图：</strong>${escHtml(title)}<br/>
        <strong>核素与场强：</strong>${escHtml(state.nucleus1d)} · ${escHtml(state.freq1d)} MHz
      </div>
      <div class="callout" style="margin-bottom:12px">
        <strong>ACS / JOC 标准实验段：</strong><br/>
        <span class="mono" style="font-size:12px">${escHtml(state.lastAcs1d || '尚未生成峰表')}</span>
      </div>
      ${findings.length ? `<div style="margin-bottom:10px"><strong>结构片段与官能团诊断：</strong><ul style="margin:6px 0 0 18px;padding:0">${findings.map((f) => `<li><strong>[${escHtml(f.tag)}]</strong> ${escHtml(f.text)}</li>`).join('')}</ul></div>` : ''}
      ${warnings.length ? `<div class="callout callout-warn" style="margin-bottom:10px"><strong>质量与杂质提醒：</strong><br/>${warnings.map(escHtml).join('<br/>')}</div>` : ''}
      ${predLine && !predLine.includes('等待') ? `<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line)"><strong>结构画板预测谱参考：</strong><div class="mono" style="font-size:12px;color:var(--muted);margin-top:4px">${escHtml(predLine)}</div></div>` : ''}
    `;
  }

  // ---------------------------------------------------------------------------
  // WORKSPACE 1: 1D Spectrum Interpretation
  // ---------------------------------------------------------------------------
  function importFileTo1D(file) {
    if (!file) return;
    const seq = ++importSeq1d;
    const reader = new FileReader();
    reader.onload = () => {
      if (seq !== importSeq1d) return;
      try {
        const text = String(reader.result || '');
        const isJdx = /\.(jdx|dx|jcamp)$/i.test(file.name) || text.includes('##JCAMP-DX=');
        const parsed = isJdx
          ? NMR.JCAMP.parseJCAMP(text)
          : NMR.JCAMP.parseCSV(text, state.freq1d, $('sel-peak-unit').value, state.nucleus1d);
        if (!parsed.meta.title || parsed.meta.title === 'Experimental NMR Spectrum' || parsed.meta.title === 'Imported CSV/TSV Spectrum') {
          parsed.meta.title = file.name;
        }
        loadRealExperimentalSpectrum(parsed, null);
      } catch (err) {
        $('info-1d-preset').innerHTML = `<span style="color:var(--bad)"><strong>导入失败：</strong>${escHtml(err.message)}</span>`;
      }
    };
    reader.onerror = () => {
      if (seq !== importSeq1d) return;
      $('info-1d-preset').innerHTML = `<span style="color:var(--bad)"><strong>文件读取失败：</strong>无法读取 ${escHtml(file.name)}</span>`;
    };
    reader.onabort = () => {
      if (seq !== importSeq1d) return;
      $('info-1d-preset').innerHTML = `<span style="color:var(--warn)">文件读取已取消。</span>`;
    };
    reader.readAsText(file);
  }

  function initTab1D() {
    plot1D = new NMR.Spectrum1DCanvas($('canvas-1d'), {
      reversed: true,
      unit: 'ppm',
      freqMHz: 400,
      showPeakLabels: true
    });

    // Populate clean reference presets
    const selPreset = $('sel-1d-preset');
    NMR.PRESETS_1D.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      selPreset.appendChild(opt);
    });
    selPreset.addEventListener('change', () => {
      const found = NMR.PRESETS_1D.find((p) => p.id === selPreset.value);
      if (found) loadPreset1D(found);
    });

    // Nucleus segmented switch
    document.querySelectorAll('#switch-1d-nucleus button').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.nucleus1d = btn.getAttribute('data-nuc');
        document.querySelectorAll('#switch-1d-nucleus button').forEach((b) => b.classList.toggle('active', b === btn));
        render1D(false);
      });
    });

    $('sel-1d-freq').addEventListener('change', () => {
      state.freq1d = parseFloat($('sel-1d-freq').value);
      plot1D.opts.freqMHz = state.freq1d;
      render1D(true);
    });

    $('sel-1d-solvent').addEventListener('change', () => {
      state.solvent1d = $('sel-1d-solvent').value;
      if (state.solvent1d === 'D2O' || state.solvent1d === 'CD3OD') {
        state.d2oShake1d = true;
        $('btn-1d-d2o').classList.add('active');
      }
      render1D(true);
    });

    $('btn-1d-d2o').addEventListener('click', () => {
      state.d2oShake1d = !state.d2oShake1d;
      $('btn-1d-d2o').classList.toggle('active', state.d2oShake1d);
      render1D(true);
    });

    $('btn-1d-ruler').addEventListener('click', () => {
      state.ruler1d = !state.ruler1d;
      $('btn-1d-ruler').classList.toggle('active', state.ruler1d);
      plot1D.setRulerMode(state.ruler1d);
    });

    $('btn-1d-integral').addEventListener('click', () => {
      state.showIntegral1d = !state.showIntegral1d;
      $('btn-1d-integral').classList.toggle('active', state.showIntegral1d);
      plot1D.opts.showIntegral = state.showIntegral1d;
      plot1D.render();
    });

    $('btn-1d-bands').addEventListener('click', () => {
      state.showBands1d = !state.showBands1d;
      $('btn-1d-bands').classList.toggle('active', state.showBands1d);
      render1D(true);
    });

    $('btn-1d-unit').addEventListener('click', () => {
      state.unit1d = state.unit1d === 'ppm' ? 'Hz' : 'ppm';
      $('btn-1d-unit').textContent = state.unit1d;
      plot1D.opts.unit = state.unit1d;
      render1D(false);
    });

    $('btn-1d-reset').addEventListener('click', () => plot1D.resetZoom());
    $('btn-1d-export-svg').addEventListener('click', () => {
      const title = $('plot-1d-title').textContent || 'NMR Spectrum';
      const svgStr = plot1D.exportSVG(title);
      if (!svgStr) return;
      const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'nmr-spectrum.svg';
      a.click();
      URL.revokeObjectURL(url);
    });
    $('btn-analyze-peaks').addEventListener('click', () => {
      runPeakAnalysis();
      switchSubtab('1d', 'sub-1d-diag');
    });

    // Drag & Drop File Import
    const dz = $('dropzone-1d');
    $('file-1d-import').addEventListener('change', (e) => {
      importFileTo1D(e.target.files && e.target.files[0]);
      e.target.value = '';
    });
    ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('drag-over'); }));
    ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('drag-over'); }));
    dz.addEventListener('drop', (e) => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) importFileTo1D(f);
    });

    // Real Bruker sample loader (supports both standalone embedded offline data and HTTP fetch)
    const fetchSampleJdx = async (url, label, knownH, silentFallback) => {
      try {
        $('info-1d-preset').innerHTML = `正在加载实测谱图 (${label})...`;
        let text = global.NMR_EMBEDDED_SAMPLES && global.NMR_EMBEDDED_SAMPLES[url];
        if (!text) {
          const resp = await fetch(url);
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          text = await resp.text();
        }
        const parsed = NMR.JCAMP.parseJCAMP(text);
        parsed.meta.title = label;
        loadRealExperimentalSpectrum(parsed, knownH);
      } catch (err) {
        if (silentFallback) {
          loadPreset1D(NMR.PRESETS_1D[0]);
        } else {
          $('info-1d-preset').innerHTML = `<span style="color:var(--bad)"><strong>加载失败：</strong>请直接拖拽本地 .jdx / .dx / .csv 文件导入。</span>`;
        }
      }
    };

    const REAL_SAMPLES = {
      geraniol:     { url: 'samples/geraniol_1h.jdx', label: '香叶醇 Geraniol (500 MHz Bruker, CD₃OD, C₁₀H₁₈O)', h: 17 },
      artemisinin:  { url: 'samples/artemisinin_1h.jdx', label: '青蒿素 Artemisinin (500 MHz Bruker, CDCl₃, C₁₅H₂₂O₅)', h: 22 },
      menthol:      { url: 'samples/menthol_1h.jdx', label: '薄荷醇 L-Menthol (500 MHz Bruker, CDCl₃, C₁₀H₂₀O)', h: 20 },
      isoleucine:   { url: 'samples/isoleucine_1h.jdx', label: 'L-异亮氨酸 Isoleucine (600 MHz Bruker, D₂O, C₆H₁₃NO₂)', h: 10 },
      anthranilate: { url: 'samples/methyl_anthranilate_1h.dx', label: '邻氨基苯甲酸甲酯 (400 MHz Bruker, CDCl₃, C₈H₉NO₂)', h: 9 },
      eaa:          { url: 'samples/ethyl_acetoacetate_1h.dx', label: '乙酰乙酸乙酯 (400 MHz Bruker, CDCl₃, C₆H₁₀O₃)', h: 10 },
      bda:          { url: 'samples/benzaldehyde_dimethyl_acetal_1h.dx', label: '苯甲醛二甲缩醛 (400 MHz Bruker, CDCl₃, C₉H₁₂O₂)', h: 12 },
      nitrotol:     { url: 'samples/2_nitrotoluene_1h.dx', label: '邻硝基甲苯 2-Nitrotoluene (400 MHz Bruker, CDCl₃, C₇H₇NO₂)', h: 7 }
    };

    $('sel-real-sample').addEventListener('change', () => {
      const s = REAL_SAMPLES[$('sel-real-sample').value];
      if (s) fetchSampleJdx(s.url, s.label, s.h, false);
    });

    const reprocessReal = () => {
      if (!state.realSpectrum1d) return;
      $('val-real-thresh').textContent = `${parseFloat($('rng-real-thresh').value).toFixed(1)}%`;
      analyzeAndDisplayRealSpectrum(true);
    };
    $('rng-real-thresh').addEventListener('input', reprocessReal);
    $('inp-real-totalh').addEventListener('input', () => {
      state.refCalib1d = null; // Clear single-peak calibration when total-H changes
      reprocessReal();
    });
    $('chk-real-excl-solv').addEventListener('change', reprocessReal);

    // Baseline correction toggle (nmrglue / airPLS inspired)
    $('btn-1d-baseline').addEventListener('click', () => {
      if (!state.realSpectrum1d) return;
      state.baselineCorr1d = !state.baselineCorr1d;
      $('btn-1d-baseline').classList.toggle('active', state.baselineCorr1d);
      applyPreprocessingToReal();
      analyzeAndDisplayRealSpectrum(true);
    });

    // Chemical shift auto-referencing (NMRium inspired)
    $('btn-1d-autoref').addEventListener('click', () => {
      if (!state.realSpectrum1d || !state.realSpectrum1d.picked) return;
      const ref = NMR.JCAMP.autoReferenceShift(state.realSpectrum1d.picked, state.realSpectrum1d.meta.solvent, state.nucleus1d);
      if (!ref) {
        $('info-1d-preset').innerHTML += ` · <span style="color:var(--warn)">未检出 TMS 或已知残余溶剂峰，可手动微调 Δδ。</span>`;
        return;
      }
      state.refShiftPpm1d = Math.max(-0.3, Math.min(0.3, state.refShiftPpm1d + ref.deltaPpm));
      $('rng-1d-refshift').value = state.refShiftPpm1d.toFixed(3);
      $('val-1d-refshift').textContent = `${state.refShiftPpm1d >= 0 ? '+' : ''}${state.refShiftPpm1d.toFixed(3)} ppm`;
      applyPreprocessingToReal();
      analyzeAndDisplayRealSpectrum(true);
    });

    $('rng-1d-refshift').addEventListener('input', () => {
      state.refShiftPpm1d = parseFloat($('rng-1d-refshift').value) || 0;
      $('val-1d-refshift').textContent = `${state.refShiftPpm1d >= 0 ? '+' : ''}${state.refShiftPpm1d.toFixed(3)} ppm`;
      if (state.realSpectrum1d) {
        applyPreprocessingToReal();
        analyzeAndDisplayRealSpectrum(true);
      }
    });

    // Publication style switcher (ACS / RSC / Wiley)
    document.querySelectorAll('#pub-style-btns button').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.pubStyle1d = btn.getAttribute('data-pubstyle');
        document.querySelectorAll('#pub-style-btns button').forEach((b) => b.classList.toggle('active', b === btn));
        if (state.lastAnalysis1d) {
          const meta = state.realSpectrum1d
            ? state.realSpectrum1d.meta
            : { nucleus: state.nucleus1d, freqMHz: state.freq1d, solvent: state.solvent1d !== 'none' ? state.solvent1d : '' };
          state.lastAcs1d = NMR.Research.formatPublicationString(state.lastAnalysis1d.multiplets, state.lastIntegrals1d, meta, state.pubStyle1d);
          $('out-acs-text').textContent = state.lastAcs1d || '—';
        }
      });
    });

    // qNMR inputs live calculation
    ['sel-qnmr-a', 'sel-qnmr-b', 'inp-qnmr-na', 'inp-qnmr-nb', 'inp-qnmr-mwa', 'inp-qnmr-mwb', 'inp-qnmr-ms', 'inp-qnmr-mis', 'inp-qnmr-pis'].forEach((id) => {
      $(id).addEventListener('input', () => renderQNMRResult());
      $(id).addEventListener('change', () => renderQNMRResult());
    });

    // Export & Verify actions
    $('btn-copy-acs').addEventListener('click', async () => {
      if (!state.lastAcs1d || !navigator.clipboard) return;
      try {
        await navigator.clipboard.writeText(state.lastAcs1d);
        $('btn-copy-acs').textContent = '✅ 已复制';
        setTimeout(() => { $('btn-copy-acs').textContent = '📋 复制论文格式'; }, 1500);
      } catch (e) {
        $('btn-copy-acs').textContent = '⚠️ 复制被拦截';
        setTimeout(() => { $('btn-copy-acs').textContent = '📋 复制论文格式'; }, 2000);
      }
    });
    $('btn-export-json').addEventListener('click', () => exportAnalysisJSON());

    const jumpToVerify = () => {
      state.predOverlayReal = true;
      $('btn-pred-overlay').classList.add('active');
      switchTab('tab-predict');
      switchSubtab('pred', 'sub-pred-verify');
    };
    $('btn-send-to-verify').addEventListener('click', jumpToVerify);
    $('btn-send-to-verify-side').addEventListener('click', jumpToVerify);

    // Sub-tab 4: Practical Karplus & Substituted Benzene Calculators
    initBenchCalculators();

    // Auto-load real 500 MHz Bruker Geraniol on startup (falls back cleanly to preset on file://)
    fetchSampleJdx('samples/geraniol_1h.jdx', '香叶醇 Geraniol (500 MHz Bruker, CD₃OD, C₁₀H₁₈O)', 17, true);
  }

  function syncNucleusSwitch(nuc) {
    document.querySelectorAll('#switch-1d-nucleus button').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-nuc') === nuc);
    });
  }

  function loadPreset1D(preset) {
    state.dataSource1d = 'preset';
    state.preset1d = preset;
    state.nucleus1d = preset.nucleus === '13C' ? '13C' : '1H';
    state.freq1d = preset.freqMHz;
    state.customSticks1d = null;
    state.realSpectrum1d = null;
    state.refCalib1d = null;
    syncNucleusSwitch(state.nucleus1d);
    $('sel-1d-preset').value = preset.id;
    $('sel-1d-freq').value = String(preset.freqMHz);
    plot1D.opts.freqMHz = preset.freqMHz;

    $('plot-1d-title').textContent = `1D ${state.nucleus1d} 核磁谱图 · ${preset.formula}`;
    $('info-1d-preset').innerHTML = `<strong>参考样本：${escHtml(preset.name)}</strong> · <code>${escHtml(preset.formula)}</code> · <code>${preset.freqMHz} MHz</code>`;
    $('metrics-1d-bar').textContent = `${preset.freqMHz} MHz · ${state.nucleus1d} · 参考谱`;

    const rawLines = preset.multiplets.map((m) => {
      const exp = Phys.expandMultiplet(m, preset.freqMHz);
      return exp.lines.map((l) => l.ppm.toFixed(4)).join(', ');
    });
    $('input-1d-peaks').value = rawLines.join('\n');
    $('sel-peak-unit').value = 'ppm';

    render1D(false);
    renderPeakAnalysisTable(
      Phys.analyzePeakList(rawLines.join('\n'), 'ppm', preset.freqMHz, state.nucleus1d)
    );
  }

  function applyPreprocessingToReal() {
    const rs = state.realSpectrum1d;
    if (!rs) return;
    const shift = state.refShiftPpm1d || 0;
    rs.xPpm = shift !== 0 ? Float64Array.from(rs.rawXPpm, (v) => v + shift) : rs.rawXPpm;
    if (state.baselineCorr1d) {
      if (!rs.yBaselineCorrected) {
        rs.yBaselineCorrected = NMR.JCAMP.correctBaseline(rs.rawY, 140);
      }
      rs.y = rs.yBaselineCorrected;
    } else {
      rs.y = rs.rawY;
    }
  }

  function loadRealExperimentalSpectrum(parsed, defaultTotalH) {
    state.dataSource1d = 'experimental';
    state.baselineCorr1d = false;
    state.refShiftPpm1d = 0;
    state.refCalib1d = null;
    $('btn-1d-baseline').classList.remove('active');
    $('rng-1d-refshift').value = '0';
    $('val-1d-refshift').textContent = '+0.000 ppm';
    state.realSpectrum1d = {
      meta: parsed.meta,
      rawXPpm: parsed.xPpm,
      rawY: parsed.y,
      xPpm: parsed.xPpm,
      y: parsed.y,
      yBaselineCorrected: null
    };
    state.customSticks1d = null;
    state.nucleus1d = parsed.meta.nucleus === '13C' ? '13C' : '1H';
    state.freq1d = Math.round(parsed.meta.freqMHz * 100) / 100;
    syncNucleusSwitch(state.nucleus1d);
    const freqOpts = Array.from($('sel-1d-freq').options).map((o) => Number(o.value));
    const nearestFreq = freqOpts.reduce((a, b) => (Math.abs(b - parsed.meta.freqMHz) < Math.abs(a - parsed.meta.freqMHz) ? b : a), freqOpts[0] || 400);
    $('sel-1d-freq').value = String(nearestFreq);
    $('inp-real-totalh').value = defaultTotalH ? String(defaultTotalH) : '';
    $('rng-real-thresh').value = '3.0';
    $('val-real-thresh').textContent = '3.0%';
    $('real-spec-controls').open = true;
    plot1D.focusRange = null;
    plot1D.ruler = null;
    analyzeAndDisplayRealSpectrum(false);
  }

  function analyzeAndDisplayRealSpectrum(preserveZoom) {
    const rs = state.realSpectrum1d;
    if (!rs) return;
    const thPct = parseFloat($('rng-real-thresh').value) / 100;
    const excludeSolv = $('chk-real-excl-solv').checked;
    const knownH = parseFloat($('inp-real-totalh').value) || 0;

    const picked = NMR.JCAMP.autoPickPeaks(rs.xPpm, rs.y, rs.meta, {
      thresholdRatio: thPct,
      excludeSolvent: excludeSolv
    });
    $('input-1d-peaks').value = picked.samplePeaks.map((p) => p.ppm.toFixed(3)).join(', ');
    $('sel-peak-unit').value = 'ppm';

    // Pass numeric peak objects directly to avoid string precision truncation (fixes A08)
    const analysis = Phys.analyzePeakList(picked.samplePeaks, 'Hz', rs.meta.freqMHz, state.nucleus1d);
    const integrals =
      state.nucleus1d === '13C'
        ? null
        : NMR.JCAMP.integrateClusters(
            rs.xPpm,
            rs.y,
            picked.baseline,
            analysis.multiplets,
            rs.meta.freqMHz,
            knownH,
            state.refCalib1d,
            excludeSolv ? picked.excludeZones : []
          );
    rs.picked = picked;
    rs.analysis = analysis;
    rs.integrals = integrals;

    const solvNote = (() => {
      if (!picked.solventPeaks.length) return '';
      const seen = new Map();
      for (const s of picked.solventPeaks) {
        if (!seen.has(s.solventTag)) seen.set(s.solventTag, s.ppm.toFixed(2));
      }
      return ` · 溶剂/TMS: <code>${escHtml(Array.from(seen.entries()).map(([k, v]) => `${k} ${v}`).join(', '))}</code>`;
    })();
    const procBadges = [
      state.baselineCorr1d ? '<span class="tag tag-green">已基线拉平</span>' : '',
      Math.abs(state.refShiftPpm1d) >= 0.001 ? `<span class="tag">Δδ ${state.refShiftPpm1d >= 0 ? '+' : ''}${state.refShiftPpm1d.toFixed(3)}</span>` : '',
      state.refCalib1d && Number.isFinite(state.refCalib1d.centerPpm)
        ? `<span class="tag tag-blue">基准 ${state.refCalib1d.centerPpm.toFixed(2)} ppm=${state.refCalib1d.targetH}H</span>`
        : ''
    ].filter(Boolean).join(' ');
    $('plot-1d-title').textContent = rs.meta.title;
    $('info-1d-preset').innerHTML = `
      <strong>实测谱图：${escHtml(rs.meta.title)}</strong> ·
      <code>${rs.meta.freqMHz.toFixed(1)} MHz · ${escHtml(state.nucleus1d)}</code> · 溶剂 <code>${escHtml(rs.meta.solvent || '未知')}</code> ·
      检出 <strong>${analysis.multiplets.length}</strong> 组信号 (${picked.samplePeaks.length} 条谱线)${solvNote} ${procBadges}
    `;
    $('metrics-1d-bar').textContent = `${rs.meta.freqMHz.toFixed(1)} MHz · ${rs.y.length.toLocaleString()} pts · SNR ≈ ${Math.round(picked.snr).toLocaleString()}`;
    $('top-status-tag').textContent = `当前实测: ${rs.meta.title.slice(0, 26)}`;

    renderPeakAnalysisTable(analysis, integrals);
    render1D(preserveZoom);
  }

  function runPeakAnalysis() {
    const raw = $('input-1d-peaks').value.trim();
    if (!raw) return;
    state.dataSource1d = 'manual';
    state.realSpectrum1d = null;
    state.refCalib1d = null;
    const unit = $('sel-peak-unit').value;
    const freq = state.freq1d;
    const nuc = state.nucleus1d;
    const res = Phys.analyzePeakList(raw, unit, freq, nuc);
    renderPeakAnalysisTable(res, null);

    const sticks = [];
    const annotations = [];
    for (const m of res.multiplets) {
      for (const p of m.peaks) sticks.push({ ppm: p.ppm, intensity: p.intensity, lwHz: nuc === '13C' ? 10 : 1.0 });
      annotations.push({
        x: state.unit1d === 'ppm' ? m.centerPpm : m.centerHz,
        ppm: m.centerPpm,
        label: `${m.id} (${m.centerPpm.toFixed(2)})`
      });
    }
    state.customSticks1d = { sticks, annotations, multiplets: res.multiplets };
    $('plot-1d-title').textContent = `手动峰表重建 ${nuc} 谱图`;
    $('info-1d-preset').innerHTML = `<strong>手动峰表解析</strong>：检出 <strong>${res.multiplets.length}</strong> 组信号，匹配 <strong>${res.coupledPairs.length}</strong> 对相近 J 候选关系。`;
    render1D(false);
  }

  function renderPeakAnalysisTable(res, integrals) {
    state.lastAnalysis1d = res;
    state.lastIntegrals1d = integrals || null;
    if (!res.multiplets.length) {
      // Clear ALL stale derived outputs so prior sample data can NEVER leak into report/ACS/qNMR! (fixes E02)
      state.lastAcs1d = '';
      state.lastDiag1d = { findings: [], warnings: ['当前谱图未检测到有效峰信号。'], labImpurities: [], acsText: '' };
      $('output-1d-analysis').innerHTML = `<div class="callout callout-warn">未检测到有效峰信号，请检查输入格式或在右侧调低寻峰阈值。</div>`;
      $('out-research-findings').innerHTML = `<div class="callout callout-warn">未检测到有效峰信号，无法生成结构诊断。</div>`;
      $('out-acs-text').textContent = '—';
      updateQNMRDropdowns(res, null);
      return;
    }
    const hasInt = Array.isArray(integrals) && integrals.length === res.multiplets.length;
    const rows = res.multiplets
      .map(
        (m, idx) => `<tr class="assign-row peak-zoom-row" data-midx="${idx}" title="点击将谱图缩放到 ${m.id} (${m.centerPpm.toFixed(2)} ppm)">
          <td><span class="tag">${m.id}</span></td>
          <td class="mono"><strong>${m.centerPpm.toFixed(3)}</strong><br/><span style="color:var(--muted);font-size:11px">${m.centerHz.toFixed(1)} Hz</span></td>
          ${
            hasInt
              ? `<td class="mono">
                  <strong>${integrals[idx].relIntegral.toFixed(2)} H</strong>
                  <button class="btn btn-sm btn-calib-h" data-cidx="${idx}" style="margin-left:5px;padding:1px 6px;font-size:10.5px" title="将此峰设为积分基准 (NMRium/TopSpin 标定)">设为基准</button>
                </td>`
              : ''
          }
          <td>${m.multCode}</td>
          <td class="mono">${m.jValues.length ? m.jValues.map((j) => `${j} Hz`).join(', ') : '—'}</td>
          <td>${m.envMatches.slice(0, 2).join(' / ')}</td>
        </tr>`
      )
      .join('');

    const pairHtml = res.coupledPairs.length
      ? `<div class="callout callout-green" style="margin-top:8px;margin-bottom:0"><strong>共享 J 耦合自旋对：</strong> ${res.coupledPairs
          .map((cp) => `<span class="tag tag-green">${cp.a} ↔ ${cp.b} (J ≈ ${cp.jAvg} Hz)</span>`)
          .join(' ')}</div>`
      : '';

    $('output-1d-analysis').innerHTML = `
      <div style="font-size:11.5px;color:var(--muted);margin-bottom:4px">提示：点击任意谱峰行可在上方谱图局部放大并高亮该多重峰区间；点击「设为基准」可按该峰重标全谱积分。</div>
      <div class="scroll" style="max-height:320px">
        <table class="data-table">
          <thead><tr><th>组</th><th>中心 δ (ppm)</th>${hasInt ? '<th>积分 (点击标定)</th>' : ''}<th>裂分</th><th>提取 J 值</th><th>可能官能团归属</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      ${pairHtml}
    `;

    // Bind NMRium-style row-click zoom & range highlight
    document.querySelectorAll('#output-1d-analysis tr.peak-zoom-row').forEach((tr) => {
      tr.addEventListener('click', (e) => {
        if (e.target && e.target.closest('.btn-calib-h')) return;
        const idx = parseInt(tr.getAttribute('data-midx'), 10);
        const m = res.multiplets[idx];
        if (!m) return;
        const fUse = state.realSpectrum1d ? state.realSpectrum1d.meta.freqMHz : state.freq1d;
        const pHigh = hasInt && integrals[idx].pHigh ? integrals[idx].pHigh : m.centerPpm + 0.08;
        const pLow = hasInt && integrals[idx].pLow ? integrals[idx].pLow : m.centerPpm - 0.08;
        const scale = state.unit1d === 'ppm' ? 1 : fUse;
        plot1D.focusAndZoom(pLow * scale, pHigh * scale, m.id);
      });
    });

    // Bind TopSpin/NMRium-style per-peak integral calibration (keyed by stable centerPpm, fixes A12!)
    document.querySelectorAll('#output-1d-analysis .btn-calib-h').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.getAttribute('data-cidx'), 10);
        const curH = hasInt ? Math.max(1, Math.round(integrals[idx].relIntegral)) : 1;
        const input = window.prompt(`将 ${res.multiplets[idx].id} (${res.multiplets[idx].centerPpm.toFixed(2)} ppm) 设为多少个质子 (H)？`, String(curH));
        if (input === null) return;
        const val = parseFloat(input);
        if (Number.isFinite(val) && val > 0) {
          state.refCalib1d = { centerPpm: res.multiplets[idx].centerPpm, targetH: val };
          $('inp-real-totalh').value = '';
          analyzeAndDisplayRealSpectrum(true);
        }
      });
    });

    // Populate qNMR dropdowns
    updateQNMRDropdowns(res, integrals);

    if (NMR.Research) {
      const meta = state.realSpectrum1d
        ? state.realSpectrum1d.meta
        : { nucleus: state.nucleus1d, freqMHz: state.freq1d, solvent: state.solvent1d !== 'none' ? state.solvent1d : '' };
      const picked = state.realSpectrum1d ? state.realSpectrum1d.picked : null;
      const diag = NMR.Research.diagnoseSpectrum(res, integrals, meta, picked, state.pubStyle1d);
      state.lastDiag1d = diag;
      state.lastAcs1d = diag.acsText;
      const fHtml = diag.findings
        .map((f) => `<div style="margin-bottom:5px;font-size:12.5px"><span class="tag ${f.level === 'high' ? 'tag-green' : 'tag-blue'}">${escHtml(f.tag)}</span> ${escHtml(f.text)}</div>`)
        .join('');
      const wHtml = diag.warnings
        .map((w) => `<div class="callout callout-warn" style="margin:6px 0;padding:7px 11px;font-size:12.2px">⚠️ ${escHtml(w)}</div>`)
        .join('');
      $('out-research-findings').innerHTML = (fHtml || '<div style="font-size:12.5px;color:var(--muted)">暂未检出高置信度特征骨架，可切换至「结构绘制与预测」叠加核验。</div>') + wHtml;
      $('out-acs-text').textContent = diag.acsText || '—';
    }
  }

  function updateQNMRDropdowns(res, integrals) {
    const selA = $('sel-qnmr-a'), selB = $('sel-qnmr-b');
    if (!selA || !selB) return;
    const mults = (res && res.multiplets) || [];
    const hasInt = state.nucleus1d === '1H' && Array.isArray(integrals) && integrals.length === mults.length;
    state.qnmrHasRealIntegrals = hasInt;
    if (!hasInt || !mults.length) {
      const msg = state.nucleus1d === '13C'
        ? '<option value="">常规去耦 ¹³C 不可直接用于 qNMR 积分</option>'
        : '<option value="">需导入实测 1D ¹H 谱图以获取真实积分面积</option>';
      selA.innerHTML = msg;
      selB.innerHTML = msg;
      renderQNMRResult();
      return;
    }
    const opts = mults.map((m, i) => {
      const area = integrals[i].rawArea;
      const hTxt = ` · ${integrals[i].relIntegral.toFixed(2)}H`;
      return `<option value="${area}" data-mid="${m.id}">${escHtml(m.id)} (${m.centerPpm.toFixed(2)} ppm${hTxt})</option>`;
    }).join('');
    selA.innerHTML = opts;
    selB.innerHTML = opts;
    if (mults.length >= 2) {
      selA.selectedIndex = 0;
      selB.selectedIndex = Math.min(1, mults.length - 1);
    }
    renderQNMRResult();
  }

  function renderQNMRResult() {
    const selA = $('sel-qnmr-a'), selB = $('sel-qnmr-b');
    if (!selA || !selB) return;
    const pOut = $('qnmr-purity-out');
    if (!state.qnmrHasRealIntegrals) {
      $('qnmr-kpis').innerHTML = `<div class="callout callout-warn" style="grid-column:1/-1;margin:0;font-size:12.2px">qNMR 定量仅适用于具备真实积分面积的实测 1D ¹H 谱图（当前为 ${state.nucleus1d === '13C' ? '去耦 ¹³C 谱' : '模拟/手动峰表'}，无真实积分面积，已禁止使用峰高替代）。</div>`;
      pOut.style.display = 'none';
      return;
    }
    if (selA.selectedIndex === selB.selectedIndex && selA.options.length > 1) {
      $('qnmr-kpis').innerHTML = `<div class="callout callout-warn" style="grid-column:1/-1;margin:0;font-size:12.2px">组分 A 与组分 B 选择了同一谱峰，请选择两组互不重叠的不同信号。</div>`;
      pOut.style.display = 'none';
      return;
    }
    const areaA = Number(selA.value);
    const areaB = Number(selB.value);
    const nHA = Number($('inp-qnmr-na').value);
    const nHB = Number($('inp-qnmr-nb').value);
    const rawPis = $('inp-qnmr-pis').value.trim();
    const purityStd = rawPis === '' ? 99.5 : Number(rawPis);
    const stdOpts = {
      mwA: Number($('inp-qnmr-mwa').value) || 0,
      mwB: Number($('inp-qnmr-mwb').value) || 0,
      massSample: Number($('inp-qnmr-ms').value) || 0,
      massStd: Number($('inp-qnmr-mis').value) || 0,
      purityStd
    };
    const r = NMR.Research.computeQNMR(areaA, nHA, areaB, nHB, stdOpts);
    if (!r) {
      $('qnmr-kpis').innerHTML = '';
      pOut.style.display = 'none';
      return;
    }
    $('qnmr-kpis').innerHTML = `
      <div class="kpi-box"><div class="kpi-label">摩尔比 (A : B)</div><div class="kpi-value" style="color:var(--thu)">${r.molRatioAB.toFixed(3)} : 1</div></div>
      <div class="kpi-box"><div class="kpi-label">组分 A 二元摩尔分数</div><div class="kpi-value" style="color:var(--good)">${r.molPctA.toFixed(1)}%</div></div>
      <div class="kpi-box"><div class="kpi-label">组分 B 二元摩尔分数</div><div class="kpi-value">${r.molPctB.toFixed(1)}%</div></div>
    `;
    if (r.purityError) {
      pOut.style.display = 'block';
      pOut.innerHTML = `<span style="color:var(--bad)">⚠️ ${escHtml(r.purityError)}</span>`;
    } else if (r.purityPct !== null) {
      pOut.style.display = 'block';
      pOut.innerHTML = `<strong>内标法定量纯度 (qNMR Purity)：<code>${r.purityPct.toFixed(2)}%</code></strong>（按 W_A = (I_A/n_A)/(I_IS/n_IS)·(MW_A/MW_IS)·(m_IS/m_s)·P_IS 计算；前提为充分弛豫 d1 ≥ 5T₁ 且无重叠）`;
    } else {
      pOut.style.display = 'none';
    }
  }

  function render1D(preserveZoom) {
    const nuc = state.nucleus1d;
    const freq = state.freq1d;
    const unit = state.unit1d;
    const ranges = NMR.SHIFT_RANGES[nuc] || [];
    const nucInfo = NMR.NUCLEI[nuc] || NMR.NUCLEI['1H'];

    // Update clickable shift region legend chips
    const legendEl = $('legend-1d-shifts');
    legendEl.innerHTML = ranges
      .map(
        (r) => `<div class="shift-chip" data-min="${r.min}" data-max="${r.max}" title="${r.desc}">
          <span class="chip-dot" style="background:${r.color}"></span>
          <span>${r.label}</span>
          <span class="mono" style="color:var(--muted)">${r.min}–${r.max}</span>
        </div>`
      )
      .join('');
    legendEl.querySelectorAll('.shift-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const rMin = parseFloat(chip.getAttribute('data-min'));
        const rMax = parseFloat(chip.getAttribute('data-max'));
        const pad = Math.max(0.4, (rMax - rMin) * 0.25);
        const fUse = state.realSpectrum1d ? state.realSpectrum1d.meta.freqMHz : state.freq1d;
        plot1D.viewMin = (rMin - pad) * (state.unit1d === 'ppm' ? 1 : fUse);
        plot1D.viewMax = (rMax + pad) * (state.unit1d === 'ppm' ? 1 : fUse);
        plot1D.render();
      });
    });

    if (state.realSpectrum1d) {
      const rs = state.realSpectrum1d;
      const ds = NMR.JCAMP.downsampleMinMax(rs.xPpm, rs.y, 2400);
      const bl = rs.picked ? rs.picked.baseline : 0;
      const xVals = unit === 'ppm' ? ds.x : Float64Array.from(ds.x, (p) => p * rs.meta.freqMHz);
      const yCorr = Float64Array.from(ds.y, (v) => v - bl);
      // Full-resolution cumulative integral so visual integral steps match table exactly (fixes B05!)
      const rawIntCurve = NMR.JCAMP.computeFullCumulativeIntegral(rs.xPpm, rs.y, bl, 2000);
      const integralCurve = {
        x: unit === 'ppm' ? rawIntCurve.x : Float64Array.from(rawIntCurve.x, (p) => p * rs.meta.freqMHz),
        cum: rawIntCurve.cum,
        total: rawIntCurve.total
      };
      const peakMaxPpm = rs.analysis && rs.analysis.multiplets.length ? Math.max(...rs.analysis.multiplets.map((m) => m.centerPpm)) + 0.6 : 10.5;
      const pMin = Math.max(nuc === '13C' ? -10 : -0.5, Math.min(rs.xPpm[0], rs.xPpm[rs.xPpm.length - 1]));
      const pMax = Math.min(nuc === '13C' ? 235 : Math.max(10.5, Math.min(14.5, peakMaxPpm)), Math.max(rs.xPpm[0], rs.xPpm[rs.xPpm.length - 1]));

      const anns = (rs.analysis ? rs.analysis.multiplets : []).map((m) => ({
        x: unit === 'ppm' ? m.centerPpm : m.centerHz,
        label: `${m.id} (${m.centerPpm.toFixed(2)})`
      }));
      const markers = [];
      if (rs.picked && rs.picked.solventPeaks.length) {
        const seen = new Set();
        for (const sp of rs.picked.solventPeaks) {
          if (seen.has(sp.solventTag)) continue;
          seen.add(sp.solventTag);
          markers.push({
            x: unit === 'ppm' ? sp.ppm : sp.freqHz,
            label: `${sp.solventTag} (${sp.ppm.toFixed(2)})`,
            color: '#cb8830',
            row: 0
          });
        }
      }
      const bands = state.showBands1d
        ? ranges.map((r) => ({
            ...r,
            min: unit === 'ppm' ? r.min : r.min * rs.meta.freqMHz,
            max: unit === 'ppm' ? r.max : r.max * rs.meta.freqMHz
          }))
        : [];

      plot1D.opts.unit = unit;
      plot1D.opts.freqMHz = rs.meta.freqMHz;
      plot1D.setData({
        xMin: unit === 'ppm' ? pMin : pMin * rs.meta.freqMHz,
        xMax: unit === 'ppm' ? pMax : pMax * rs.meta.freqMHz,
        preserveZoom: !!preserveZoom,
        traces: [{ x: xVals, y: yCorr, color: '#23475c', lineWidth: 1.5 }],
        integralCurve,
        bands,
        markers,
        annotations: anns,
        xLabel: unit === 'ppm'
          ? `${nucInfo.symbol} 化学位移 δ (ppm @ ${rs.meta.freqMHz.toFixed(1)} MHz, ${rs.meta.solvent || 'N/A'})`
          : `${nucInfo.symbol} 共振频率 ν (Hz @ ${rs.meta.freqMHz.toFixed(1)} MHz)`
      });
      return;
    }

    let sticks = [];
    let annotations = [];
    if (state.customSticks1d) {
      // Clone sticks so solvent peaks are NEVER mutated back into state.customSticks1d (fixes E05!)
      sticks = state.customSticks1d.sticks.map((s) => ({ ...s }));
      annotations = state.customSticks1d.annotations.map((a) => ({
        ...a,
        x: unit === 'ppm' ? (a.ppm !== undefined ? a.ppm : a.x) : (a.ppm !== undefined ? a.ppm * freq : a.x)
      }));
    } else {
      for (const m of state.preset1d.multiplets) {
        if (state.d2oShake1d && m.exchangeable) continue;
        const exp = Phys.expandMultiplet(m, freq);
        for (const l of exp.lines) sticks.push({ ppm: l.ppm, intensity: l.intensity, lwHz: m.lw || 1.0 });
        annotations.push({
          x: unit === 'ppm' ? m.shift : m.shift * freq,
          label: `${m.label} (${m.shift.toFixed(2)})`
        });
      }
    }

    const solv = NMR.SOLVENTS && NMR.SOLVENTS[state.solvent1d];
    const markers = [];
    if (solv && solv.id !== 'none') {
      if (nuc === '1H') {
        if (solv.hPeak !== null) {
          sticks.push({ ppm: solv.hPeak, intensity: 0.75, lwHz: 1.4 });
          markers.push({ x: unit === 'ppm' ? solv.hPeak : solv.hPeak * freq, label: `溶剂 ${solv.id} (${solv.hPeak})`, color: '#cb8830', row: 3 });
        }
        if (solv.waterPeak !== null && solv.waterPeak !== solv.hPeak) {
          sticks.push({ ppm: solv.waterPeak, intensity: 0.45, lwHz: 3.2 });
          markers.push({ x: unit === 'ppm' ? solv.waterPeak : solv.waterPeak * freq, label: `H₂O (${solv.waterPeak})`, color: '#008db9', row: 4 });
        }
      } else if (nuc === '13C' && solv.cPeaks.length) {
        for (const cp of solv.cPeaks) {
          sticks.push({ ppm: cp, intensity: 0.55, lwHz: 18 });
          markers.push({ x: unit === 'ppm' ? cp : cp * freq, label: `溶剂 ${solv.id} (${cp})`, color: '#cb8830', row: 0 });
        }
      }
    }

    let minPpm = nucInfo.shiftMin;
    let maxPpm = nucInfo.shiftMax;
    if (sticks.length) {
      minPpm = Math.min(minPpm, Math.min(...sticks.map((s) => s.ppm)) - 1);
      maxPpm = Math.max(maxPpm, Math.max(...sticks.map((s) => s.ppm)) + 1);
    }

    const nPts = 4000;
    const ppmGrid = new Float64Array(nPts);
    const xGrid = new Float64Array(nPts);
    for (let i = 0; i < nPts; i++) {
      const ppm = maxPpm - (i / (nPts - 1)) * (maxPpm - minPpm);
      ppmGrid[i] = ppm;
      xGrid[i] = unit === 'ppm' ? ppm : ppm * freq;
    }

    const y = Phys.synthesizeLorentzian(sticks, ppmGrid, freq, nuc === '13C' ? 10 : 1.0);
    const bands = state.showBands1d
      ? ranges.map((r) => ({ ...r, min: unit === 'ppm' ? r.min : r.min * freq, max: unit === 'ppm' ? r.max : r.max * freq }))
      : [];

    plot1D.opts.unit = unit;
    plot1D.opts.freqMHz = freq;
    plot1D.setData({
      xMin: unit === 'ppm' ? minPpm : minPpm * freq,
      xMax: unit === 'ppm' ? maxPpm : maxPpm * freq,
      preserveZoom: !!preserveZoom,
      traces: [{ x: xGrid, y, color: '#660874', lineWidth: 1.55 }],
      bands,
      markers,
      annotations,
      xLabel: unit === 'ppm' ? `${nucInfo.symbol} 化学位移 δ (ppm)` : `${nucInfo.symbol} 共振频率 ν (Hz @ ${freq} MHz)`
    });
  }

  // ---------------------------------------------------------------------------
  // Practical Bench Calculators: Karplus, Substituted Benzene, Solvent & IHD
  // ---------------------------------------------------------------------------
  function initBenchCalculators() {
    // 1. Karplus
    plotKarplus = new NMR.Spectrum1DCanvas($('canvas-karplus'), {
      reversed: false, allowNegative: false, unit: '°', interactive: false, showPeakLabels: false,
      padding: { top: 14, right: 16, bottom: 28, left: 34 }
    });
    $('rng-karp-phi').addEventListener('input', () => renderKarplus());
    $('rng-karp-ewg').addEventListener('input', () => renderKarplus());

    // 2. Substituted Benzene Predictor
    plotBenz1H = new NMR.Spectrum1DCanvas($('canvas-benz-1h'), {
      reversed: true, unit: 'ppm', freqMHz: 400, showPeakLabels: true
    });
    const selWrap = $('benz-sub-selects');
    const optHtml = NMR.BENZENE_SUBSTITUENTS.map((s) => `<option value="${s.id}">${s.label}</option>`).join('');
    selWrap.innerHTML = [0, 1, 2, 3, 4, 5]
      .map((i) => `<div><label class="field-label">C${i + 1}</label><select id="sel-benz-c${i}">${optHtml}</select></div>`)
      .join('');
    const syncBenz = () => { for (let i = 0; i < 6; i++) $(`sel-benz-c${i}`).value = state.benzSubs[i]; };
    for (let i = 0; i < 6; i++) {
      $(`sel-benz-c${i}`).addEventListener('change', () => {
        state.benzSubs[i] = $(`sel-benz-c${i}`).value;
        renderBenzenePredictor();
      });
    }
    $('btn-benz-para').addEventListener('click', () => { state.benzSubs = ['CHO', 'H', 'H', 'OCH3', 'H', 'H']; syncBenz(); renderBenzenePredictor(); });
    $('btn-benz-ortho').addEventListener('click', () => { state.benzSubs = ['COOCH3', 'OH', 'H', 'H', 'H', 'H']; syncBenz(); renderBenzenePredictor(); });
    $('btn-benz-meta').addEventListener('click', () => { state.benzSubs = ['NH2', 'H', 'NO2', 'H', 'H', 'H']; syncBenz(); renderBenzenePredictor(); });
    $('btn-benz-clear').addEventListener('click', () => { state.benzSubs = ['H', 'H', 'H', 'H', 'H', 'H']; syncBenz(); renderBenzenePredictor(); });
    syncBenz();

    // 3. IHD & Solvent Modal
    const updateIHD = () => {
      const formula = $('inp-eluc-formula').value.trim();
      const deptH = parseInt($('inp-eluc-depth').value || '0', 10);
      const unsatC = parseFloat($('inp-eluc-unsatc').value || '0');
      const n5 = $('chk-eluc-n5').checked;
      const res = Phys.parseFormulaAndIHD(formula, n5);
      if (res.error) {
        $('eluc-ihd-kpis').innerHTML = '';
        $('eluc-ihd-hints').innerHTML = `<span style="color:var(--bad)">${res.error}</span>`;
        return;
      }
      const activeH = Math.max(0, res.counts.H - deptH);
      const rings = Number.isInteger(res.omega) ? Math.max(0, res.omega - unsatC) : '—';
      $('eluc-ihd-kpis').innerHTML = `
        <div class="kpi-box"><div class="kpi-label">不饱和度 Ω</div><div class="kpi-value" style="color:var(--thu)">${res.omega}</div></div>
        <div class="kpi-box"><div class="kpi-label">精确分子量</div><div class="kpi-value">${res.exactMass.toFixed(2)}</div></div>
        <div class="kpi-box"><div class="kpi-label">推断环数</div><div class="kpi-value" style="color:var(--good)">${rings}</div></div>
        <div class="kpi-box"><div class="kpi-label">活泼氢估算</div><div class="kpi-value">${activeH} 个</div></div>
      `;
      $('eluc-ihd-hints').innerHTML = `${res.hints.join('<br/>')}${
        activeH > 0 ? `<br/>提示：分子式氢数比 DEPT 碳上氢多出 <strong>${activeH} 个</strong>，可能为 –OH / –NH / –SH 活泼氢。` : ''
      }`;
    };
    ['inp-eluc-formula', 'inp-eluc-depth', 'inp-eluc-unsatc', 'chk-eluc-n5'].forEach((id) => $(id).addEventListener('input', updateIHD));
    document.querySelectorAll('[data-formula-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const f = btn.getAttribute('data-formula-preset');
        $('inp-eluc-formula').value = f;
        if (f === 'C10H18O') { $('inp-eluc-depth').value = '17'; $('inp-eluc-unsatc').value = '2'; }
        else if (f === 'C15H22O5') { $('inp-eluc-depth').value = '22'; $('inp-eluc-unsatc').value = '1'; }
        else if (f === 'C7H8O3') { $('inp-eluc-depth').value = '8'; $('inp-eluc-unsatc').value = '2'; }
        updateIHD();
      });
    });
    updateIHD();

    const solvRows = Object.values(NMR.SOLVENTS)
      .filter((s) => s.id !== 'none')
      .map(
        (s) => `<tr>
          <td><strong>${s.name}</strong></td>
          <td class="mono">${s.hPeak} (${s.hMult})</td>
          <td class="mono">${s.waterPeak}</td>
          <td class="mono">${s.cPeaks.length ? s.cPeaks.join(', ') : '—'} <span style="color:var(--muted);font-size:11px">${s.cMult}</span></td>
        </tr>`
      )
      .join('');
    $('table-solvents-ning').innerHTML = `
      <thead><tr><th>氘代溶剂</th><th>¹H 残余峰 (ppm)</th><th>水峰 δ_H</th><th>¹³C 溶剂峰</th></tr></thead>
      <tbody>${solvRows}</tbody>`;

    // 4. Fulmer (2010) Lab Impurity Table inside Reference Dialog
    const renderFulmerTable = () => {
      const sKey = $('sel-fulmer-solv').value;
      const rows = (NMR.Research.FULMER_IMPURITIES || [])
        .filter((imp) => imp.shifts[sKey])
        .map((imp) => {
          const sigTxt = imp.shifts[sKey].map((x) => `${x.ppm.toFixed(2)} (${x.m}, ${x.h}H)`).join(' · ');
          return `<tr><td><strong>${imp.name}</strong></td><td class="mono">${sigTxt}</td><td style="color:var(--muted);font-size:12px">${imp.note}</td></tr>`;
        })
        .join('');
      $('table-fulmer-impurities').innerHTML = `
        <thead><tr><th>常见残留溶剂 / 杂质</th><th>¹H 特征位移 (ppm)</th><th>来源说明</th></tr></thead>
        <tbody>${rows}</tbody>`;
    };
    $('sel-fulmer-solv').addEventListener('change', renderFulmerTable);
    renderFulmerTable();
  }

  function renderKarplus() {
    if (!plotKarplus) return;
    const phi = parseFloat($('rng-karp-phi').value);
    const ewg = parseInt($('rng-karp-ewg').value, 10);
    const jVal = Phys.karplusJ(phi, ewg);
    $('val-karp-phi').textContent = `${phi}°`;
    $('val-karp-ewg').textContent = `${ewg} 个`;
    const xs = new Float64Array(181);
    const ys = new Float64Array(181);
    for (let d = 0; d <= 180; d++) { xs[d] = d; ys[d] = Phys.karplusJ(d, ewg); }
    plotKarplus.setData({
      xMin: 0, xMax: 180,
      traces: [{ x: xs, y: ys, color: '#087e74', lineWidth: 2 }],
      markers: [{ x: phi, label: `φ=${phi}°, ³J≈${jVal.toFixed(1)}Hz`, color: '#660874', row: 0 }],
      xLabel: '二面角 φ (0° → 180°)'
    });
    let conf = '倾斜构象';
    if (phi <= 15) conf = '顺式重叠 (cis/syn, φ≈0°)';
    else if (phi >= 50 && phi <= 70) conf = '邻位交叉 (gauche / ae·ee, φ≈60°)';
    else if (phi >= 80 && phi <= 100) conf = '正交极小值 (φ≈90°, ³J → 0 Hz)';
    else if (phi >= 165) conf = '反式共平面 (anti / 双直立 aa, φ≈180°)';
    $('out-karplus').innerHTML = `<strong>估算 ³J_HCCH ≈ <code>${jVal.toFixed(1)} Hz</code></strong> · ${conf}`;
  }

  function renderBenzenePredictor() {
    if (!plotBenz1H) return;
    const pred = Phys.predictBenzeneRing(state.benzSubs);
    const svg = $('svg-benzene-ring');
    const cx = 230, cy = 140, r = 56, rSubX = 122, rSubY = 98;
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 3;
      pts.push({
        x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang),
        sx: cx + rSubX * Math.cos(ang), sy: cy + rSubY * Math.sin(ang)
      });
    }
    let html = `<polygon points="${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}" fill="#f3e8ff" stroke="#660874" stroke-width="2.2" />`;
    html += `<circle cx="${cx}" cy="${cy}" r="32" fill="none" stroke="#660874" stroke-width="1.5" stroke-dasharray="5,3" opacity="0.65" />`;
    html += `<text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="11" font-family="ui-monospace, monospace" fill="#6b7280">δ_C / δ_H</text>`;
    pred.ring.forEach((node, i) => {
      const pt = pts[i];
      const ang = -Math.PI / 2 + (i * Math.PI) / 3;
      const col = node.sub.type === 2 ? '#087e74' : node.sub.type === 3 ? '#d45039' : node.isSubstituted ? '#660874' : '#6b7280';
      html += `<line x1="${pt.x.toFixed(1)}" y1="${pt.y.toFixed(1)}" x2="${(cx + 76 * Math.cos(ang)).toFixed(1)}" y2="${(cy + 76 * Math.sin(ang)).toFixed(1)}" stroke="${col}" stroke-width="${node.isSubstituted ? 2.2 : 1.2}" />`;
      html += `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4.5" fill="${col}" />`;
      const lbl = node.isSubstituted ? node.sub.label.split(' ')[0] : `H${i + 1}`;
      html += `<text x="${pt.sx.toFixed(1)}" y="${(pt.sy - 2).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${col}">${lbl}</text>`;
      html += `<text x="${pt.sx.toFixed(1)}" y="${(pt.sy + 12).toFixed(1)}" text-anchor="middle" font-size="10" font-family="ui-monospace, monospace" fill="#1f2933">C${i + 1}: ${node.dC.toFixed(1)}${node.dH !== null ? ` / H:${node.dH.toFixed(2)}` : ' (Cq)'}</text>`;
    });
    svg.innerHTML = html;

    const activeSubs = pred.ring.filter((n) => n.isSubstituted);
    const typeNames = { 1: 'I 类 (烷基/卤素)', 2: 'II 类 (给电子 → 邻/对位高场移)', 3: 'III 类 (吸电子 → 邻位H/对位C低场移)' };
    $('benz-type-summary').innerHTML = activeSubs.length
      ? activeSubs.map((n) => `<strong>C${n.pos} (${n.sub.label.split(' ')[0]})</strong>：${typeNames[n.sub.type]}`).join(' · ')
      : '未取代苯环：δ_C = 128.5 ppm，δ_H = 7.27 ppm。';

    const sticks = [], anns = [];
    for (const m of pred.hMultiplets) {
      const exp = Phys.expandMultiplet(m, 400);
      for (const l of exp.lines) sticks.push({ ppm: l.ppm, intensity: l.intensity, lwHz: 0.9 });
      anns.push({ x: m.shift, label: `${m.label}(${m.shift.toFixed(2)})` });
    }
    const nPts = 1200, ppmGrid = new Float64Array(nPts);
    for (let i = 0; i < nPts; i++) ppmGrid[i] = 9.0 - (i / (nPts - 1)) * 3.0;
    const y = Phys.synthesizeLorentzian(sticks, ppmGrid, 400, 0.9);
    plotBenz1H.setData({ xMin: 6.0, xMax: 9.0, traces: [{ x: ppmGrid, y, color: '#660874' }], annotations: anns, xLabel: '预测芳环 ¹H 化学位移 δ (ppm @ 400 MHz)' });

    $('table-benz-shifts').innerHTML = `
      <thead><tr><th>环位</th><th>取代类型</th><th>预测 δ_C (ppm)</th><th>预测 δ_H (ppm)</th></tr></thead>
      <tbody>${pred.ring.map((r) => `<tr>
        <td class="mono"><strong>C${r.pos}</strong></td>
        <td>${r.isSubstituted ? `<span class="tag">${r.sub.label.split(' ')[0]} (Cq)</span>` : '芳环 CH'}</td>
        <td class="mono">${r.dC.toFixed(1)}</td>
        <td class="mono">${r.dH !== null ? r.dH.toFixed(2) : '—'}</td>
      </tr>`).join('')}</tbody>`;
  }

  // ---------------------------------------------------------------------------
  // WORKSPACE 2: Structure Sketcher & NMR Predictor
  // ---------------------------------------------------------------------------
  function initTabPredict() {
    plotPredSpec = new NMR.Spectrum1DCanvas($('canvas-pred-spec'), {
      reversed: true, allowNegative: false, unit: 'ppm', freqMHz: 500, showPeakLabels: true
    });

    molSketcher = new NMR.MolSketcher(
      $('canvas-mol-sketch'),
      () => runStructurePrediction(),
      (atomIdx) => {
        state.predHoveredAtom = atomIdx;
        highlightPredictedRowForAtom(atomIdx);
        renderPredictedSpectrum(true);
      }
    );

    const selTpl = $('sel-sketch-tpl');
    NMR.SKETCH_TEMPLATES.forEach((t) => {
      const opt = document.createElement('option');
      opt.value = t.smiles;
      opt.textContent = t.name;
      selTpl.appendChild(opt);
    });
    selTpl.addEventListener('change', () => {
      $('inp-sketch-smiles').value = selTpl.value;
      try { molSketcher.loadSMILES(selTpl.value); } catch (e) { /* ignore */ }
    });

    $('btn-sketch-smiles').addEventListener('click', () => {
      const smi = $('inp-sketch-smiles').value.trim();
      if (!smi) return;
      try { molSketcher.loadSMILES(smi); }
      catch (err) { $('pred-acs-box').textContent = `SMILES 解析失败: ${err.message}`; }
    });

    const clearToolActive = () => {
      document.querySelectorAll('#sketch-tools .btn[data-stool], #sketch-atoms-fgs .btn[data-stool], #sketch-atoms-fgs .btn[data-selem]').forEach((b) =>
        b.classList.remove('active')
      );
    };
    document.querySelectorAll('[data-stool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        clearToolActive();
        btn.classList.add('active');
        molSketcher.tool = btn.getAttribute('data-stool');
        const ord = btn.getAttribute('data-order');
        if (ord) { molSketcher.bondOrder = parseInt(ord, 10); molSketcher.activeElement = 'C'; }
      });
    });
    document.querySelectorAll('[data-selem]').forEach((btn) => {
      btn.addEventListener('click', () => {
        clearToolActive();
        btn.classList.add('active');
        molSketcher.tool = 'element';
        molSketcher.activeElement = btn.getAttribute('data-selem');
      });
    });

    $('btn-sketch-undo').addEventListener('click', () => molSketcher.undo());
    $('btn-sketch-center').addEventListener('click', () => { molSketcher.centerMolecule(); molSketcher.render(); });
    $('btn-sketch-clear').addEventListener('click', () => { $('inp-sketch-smiles').value = ''; molSketcher.clear(); });

    document.querySelectorAll('#pred-mode-btns button').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.predMode = btn.getAttribute('data-pmode');
        document.querySelectorAll('#pred-mode-btns button').forEach((b) => b.classList.toggle('active', b === btn));
        renderPredictedSpectrum(false);
      });
    });

    $('sel-pred-freq').addEventListener('change', () => {
      state.predFreq = parseFloat($('sel-pred-freq').value);
      runStructurePrediction();
    });

    $('sel-pred-solvent').addEventListener('change', () => {
      state.predSolvent = $('sel-pred-solvent').value;
      const isProtic = state.predSolvent === 'D2O' || state.predSolvent === 'CD3OD';
      state.predD2O = isProtic;
      $('btn-pred-d2o').classList.toggle('active', state.predD2O);
      runStructurePrediction();
    });

    $('btn-pred-d2o').addEventListener('click', () => {
      state.predD2O = !state.predD2O;
      $('btn-pred-d2o').classList.toggle('active', state.predD2O);
      renderPredictedSpectrum(true);
    });

    $('btn-pred-overlay').addEventListener('click', () => {
      state.predOverlayReal = !state.predOverlayReal;
      $('btn-pred-overlay').classList.toggle('active', state.predOverlayReal);
      if (state.predOverlayReal) switchSubtab('pred', 'sub-pred-verify');
      renderPredictedSpectrum(false);
    });

    $('btn-copy-pred-acs').addEventListener('click', async () => {
      const txt = $('pred-acs-box').textContent;
      if (!txt || !navigator.clipboard) return;
      try {
        await navigator.clipboard.writeText(txt);
        $('btn-copy-pred-acs').textContent = '✅ 已复制';
        setTimeout(() => { $('btn-copy-pred-acs').textContent = '📋 复制预测数据'; }, 1500);
      } catch (e) {
        $('btn-copy-pred-acs').textContent = '⚠️ 复制被拦截';
        setTimeout(() => { $('btn-copy-pred-acs').textContent = '📋 复制预测数据'; }, 2000);
      }
    });

    $('inp-sketch-smiles').value = NMR.SKETCH_TEMPLATES[0].smiles;
    molSketcher.loadSMILES(NMR.SKETCH_TEMPLATES[0].smiles);
  }

  function runStructurePrediction() {
    if (!molSketcher) return;
    state.predResult = NMR.Predictor.predictNMR(molSketcher.getGraph(), state.predFreq, state.predSolvent);
    renderPredictedSpectrum(false);
  }

  function highlightPredictedRowForAtom(atomIdx) {
    document.querySelectorAll('#table-pred-assign tr.assign-row').forEach((tr) => {
      const ids = (tr.getAttribute('data-atoms') || '').split(',').map((s) => parseInt(s, 10));
      tr.classList.toggle('hi', atomIdx >= 0 && ids.includes(atomIdx));
    });
  }

  function renderPredictedSpectrum(preserveZoom) {
    const pr = state.predResult;
    if (!plotPredSpec || !pr || pr.empty) {
      $('pred-mol-kpis').innerHTML = '';
      $('table-pred-assign').innerHTML = '<tbody><tr><td style="color:var(--muted)">请在上方画板绘制结构或输入 SMILES。</td></tr></tbody>';
      $('pred-acs-box').textContent = '等待结构输入...';
      $('out-pred-verify-summary').textContent = '请先输入分子结构。';
      $('table-pred-verify').innerHTML = '';
      if (plotPredSpec) {
        plotPredSpec.setData({ xMin: 0, xMax: 10, preserveZoom: false, traces: [], markers: [], annotations: [], xLabel: '化学位移 δ (ppm)' });
      }
      return;
    }

    $('pred-mol-kpis').innerHTML = `
      <div class="kpi-box"><div class="kpi-label">分子式</div><div class="kpi-value">${escHtml(pr.formula)}</div></div>
      <div class="kpi-box"><div class="kpi-label">精确分子量</div><div class="kpi-value">${pr.exactMass.toFixed(2)}</div></div>
      <div class="kpi-box"><div class="kpi-label">不饱和度 Ω</div><div class="kpi-value" style="color:#e9c9ff">${pr.omega}</div></div>
      <div class="kpi-box"><div class="kpi-label">信号组数</div><div class="kpi-value">${pr.peaks1H.length} ¹H / ${pr.peaks13C.length} ¹³C</div></div>
    `;

    const mode = state.predMode;
    const is1H = mode === '1H';
    const isDept = mode === 'DEPT135';
    const freq = is1H ? state.predFreq : state.predFreq * 0.25145;
    const sticks = [], anns = [], markers = [];

    if (is1H) {
      const visibleH = pr.peaks1H.filter((p) => !(state.predD2O && p.exchangeable));
      for (const p of visibleH) {
        const exp = Phys.expandMultiplet(p, freq);
        for (const l of exp.lines) sticks.push({ ppm: l.ppm, intensity: l.intensity, lwHz: p.lw });
        anns.push({ x: p.shift, label: `${p.id}(${p.shift.toFixed(2)})` });
        if (state.predHoveredAtom >= 0 && p.atomIds.includes(state.predHoveredAtom)) {
          markers.push({ x: p.shift, label: `★ ${p.id} (${p.shift.toFixed(2)} ppm)`, color: '#087e74', row: 0 });
        }
      }
      const xMin = Math.min(0, ...visibleH.map((p) => p.shift - 0.5));
      const xMax = Math.max(10.5, ...visibleH.map((p) => p.shift + 1.0));
      const nPts = 4000, ppmGrid = new Float64Array(nPts);
      for (let i = 0; i < nPts; i++) ppmGrid[i] = xMax - (i / (nPts - 1)) * (xMax - xMin);
      const yPred = Phys.synthesizeLorentzian(sticks, ppmGrid, freq, 0.9);
      const traces = [{ x: ppmGrid, y: yPred, color: '#d45039', lineWidth: 1.6 }];

      if (state.predOverlayReal) {
        if (!state.realSpectrum1d || state.realSpectrum1d.meta.nucleus !== '1H') {
          $('out-pred-verify-summary').innerHTML = '<span style="color:var(--warn)">请先在「1D 谱图解析」工作区导入或选择一张实测 ¹H 谱图，再开启实测叠加评分。</span>';
          $('table-pred-verify').innerHTML = '';
        } else {
          const rs = state.realSpectrum1d;
          const ds = NMR.JCAMP.downsampleMinMax(rs.xPpm, rs.y, 2000);
          const yRealRaw = Float64Array.from(ds.y, (v) => Math.max(0, v - (rs.picked ? rs.picked.baseline : 0)));
          let maxP = 1e-6, maxR = 1e-6;
          for (let i = 0; i < yPred.length; i++) if (yPred[i] > maxP) maxP = yPred[i];
          for (let i = 0; i < ds.x.length; i++) if (ds.x[i] >= 0.3 && ds.x[i] <= 10.5 && yRealRaw[i] > maxR) maxR = yRealRaw[i];
          const yRealScaled = Float64Array.from(yRealRaw, (v) => (v / maxR) * maxP * 0.92);
          traces.unshift({ x: ds.x, y: yRealScaled, color: '#23475c', lineWidth: 1.35 });

          const cmp = NMR.Predictor.comparePredictedToReal(pr, rs.analysis, rs.integrals);
          if (cmp) {
            $('out-pred-verify-summary').innerHTML = `
              <span class="tag ${cmp.badge}" style="margin-right:6px">${escHtml(cmp.verdict)}</span>
              <strong>MAE = <code>${cmp.mae !== null ? cmp.mae.toFixed(3) + ' ppm' : 'N/A'}</code></strong> ·
              预测覆盖 <code>${cmp.coverage !== null ? cmp.coverage.toFixed(1) + '%' : 'N/A'}</code> ·
              实测解释 <code>${cmp.expExplainedPct !== undefined ? cmp.expExplainedPct.toFixed(1) + '%' : '—'}</code> ·
              对照实测谱：<em>${escHtml(rs.meta.title)}</em>（深蓝线=实测谱，红线=结构预测谱）
            `;
            $('table-pred-verify').innerHTML = `
              <thead><tr><th>预测组</th><th>氢数</th><th>预测 δ_H</th><th>匹配实测峰</th><th>偏差 |Δδ|</th><th>判定</th></tr></thead>
              <tbody>${cmp.rows.map((r) => `<tr>
                <td><strong>${escHtml(r.predId)}</strong> (${escHtml(r.label)})</td>
                <td class="mono">${r.protons}H</td>
                <td class="mono">${r.predPpm.toFixed(2)} ppm</td>
                <td class="mono">${escHtml(r.expId)} (${r.expPpm !== null ? r.expPpm.toFixed(2) : '—'})</td>
                <td class="mono">${r.diffPpm !== null ? r.diffPpm.toFixed(2) + ' ppm' : '—'}</td>
                <td><span class="tag ${r.ok ? 'tag-green' : 'tag-red'}">${r.ok ? '✓ 匹配' : '✗ 偏离'}</span></td>
              </tr>`).join('')}</tbody>`;
          }
        }
      } else {
        $('out-pred-verify-summary').textContent = '点击右侧「叠加 1D 实测谱并评分」即可定量计算预测谱与实测谱的 MAE 与匹配覆盖率。';
        $('table-pred-verify').innerHTML = '';
      }

      plotPredSpec.opts.allowNegative = false;
      plotPredSpec.opts.freqMHz = freq;
      plotPredSpec.setData({
        xMin, xMax, preserveZoom: !!preserveZoom, traces, markers, annotations: anns,
        xLabel: state.predOverlayReal && state.realSpectrum1d
          ? `深蓝线: 实测谱 vs 红线: 预测 ¹H NMR (δ ppm @ ${freq} MHz)`
          : `预测 ¹H NMR 化学位移 δ (ppm @ ${freq} MHz)`
      });

      const acsEntries = visibleH.map((p) => {
        const jStr = p.couplings.length ? `, J = ${p.couplings.map((c) => c.j.toFixed(1)).join(', ')} Hz` : '';
        return `${p.shift.toFixed(2)} (${p.multText}${jStr}, ${p.protons}H)`;
      });
      $('pred-acs-box').textContent = `Predicted ¹H NMR (${freq} MHz) δ ${acsEntries.join(', ')}.`;

      $('table-pred-assign').innerHTML = `
        <thead><tr><th>组</th><th>原子</th><th>预测 δ_H</th><th>积分</th><th>裂分 / J</th><th>化学环境</th></tr></thead>
        <tbody>${pr.peaks1H.map((p) => `<tr class="assign-row ${state.predHoveredAtom >= 0 && p.atomIds.includes(state.predHoveredAtom) ? 'hi' : ''}" data-atoms="${p.atomIds.join(',')}">
          <td><span class="tag">${p.id}</span></td>
          <td class="mono">${escHtml(p.label)}</td>
          <td class="mono"><strong>${p.shift.toFixed(2)}</strong></td>
          <td class="mono">${p.protons}H</td>
          <td class="mono">${escHtml(p.multText)}${p.couplings.length ? ' (' + p.couplings.map((c) => c.j.toFixed(1)).join(',') + ')' : ''}</td>
          <td>${escHtml(p.env)}</td>
        </tr>`).join('')}</tbody>`;
    } else {
      for (const c of pr.peaks13C) {
        let amp = c.dept === 'Cq' ? 0.55 : 1.0;
        if (isDept) amp = c.dept === 'Cq' ? 0 : c.dept === 'CH2' ? -1.0 : 0.85;
        if (Math.abs(amp) > 0.01) {
          sticks.push({ ppm: c.shift, intensity: amp, lwHz: 14 });
          anns.push({ x: c.shift, label: `${c.id}(${c.shift.toFixed(0)})`, color: amp < 0 ? '#d45039' : '#660874' });
        }
        if (state.predHoveredAtom >= 0 && c.atomIds.includes(state.predHoveredAtom)) {
          markers.push({ x: c.shift, label: `★ ${c.id} (${c.shift.toFixed(1)} ppm)`, color: '#087e74', row: 0 });
        }
      }
      const minC = pr.peaks13C.length ? Math.min(0, Math.min(...pr.peaks13C.map((c) => c.shift)) - 5) : 0;
      const maxC = pr.peaks13C.length ? Math.max(215, Math.max(...pr.peaks13C.map((c) => c.shift)) + 10) : 215;
      const nPts = 2400, ppmGrid = new Float64Array(nPts);
      for (let i = 0; i < nPts; i++) ppmGrid[i] = maxC - (i / (nPts - 1)) * (maxC - minC);
      const yC = Phys.synthesizeLorentzian(sticks, ppmGrid, freq, 14);
      plotPredSpec.opts.allowNegative = isDept;
      plotPredSpec.opts.freqMHz = freq;
      plotPredSpec.setData({
        xMin: minC, xMax: maxC, preserveZoom: !!preserveZoom,
        traces: [{ x: ppmGrid, y: yC, color: isDept ? '#660874' : '#087e74', lineWidth: 1.6 }],
        markers, annotations: anns,
        xLabel: isDept ? '预测 DEPT-135 (CH/CH₃↑, CH₂↓, Cq 消失)' : `预测 ¹³C NMR 化学位移 δ (ppm @ ${Math.round(freq)} MHz)`
      });
      $('out-pred-verify-summary').textContent = '实测叠加评分当前适用于 ¹H 预测模式；请切回 ¹H 模式查看实验比对。';
      $('table-pred-verify').innerHTML = '';
      $('pred-acs-box').textContent = `Predicted ¹³C NMR (${Math.round(freq)} MHz) δ ${pr.peaks13C.map((c) => `${c.shift.toFixed(1)} (${c.dept})`).join(', ')}.`;
      $('table-pred-assign').innerHTML = `
        <thead><tr><th>组</th><th>原子</th><th>预测 δ_C</th><th>碳数</th><th>DEPT-135</th><th>化学环境</th></tr></thead>
        <tbody>${pr.peaks13C.map((c) => `<tr class="assign-row ${state.predHoveredAtom >= 0 && c.atomIds.includes(state.predHoveredAtom) ? 'hi' : ''}" data-atoms="${c.atomIds.join(',')}">
          <td><span class="tag tag-green">${c.id}</span></td>
          <td class="mono">${escHtml(c.label)}</td>
          <td class="mono"><strong>${c.shift.toFixed(1)}</strong></td>
          <td class="mono">${c.count}C</td>
          <td><span class="tag ${c.dept === 'CH2' ? 'tag-red' : c.dept === 'Cq' ? 'tag-amber' : 'tag-blue'}">${c.dept}${c.dept === 'CH2' ? ' ↓' : c.dept === 'Cq' ? ' (消)' : ' ↑'}</span></td>
          <td>${escHtml(c.env)}</td>
        </tr>`).join('')}</tbody>`;
    }

    document.querySelectorAll('#table-pred-assign tr.assign-row').forEach((tr) => {
      tr.addEventListener('mouseenter', () => {
        const ids = (tr.getAttribute('data-atoms') || '').split(',').map((s) => parseInt(s, 10)).filter(Number.isFinite);
        molSketcher.setHighlightAtoms(ids);
      });
      tr.addEventListener('mouseleave', () => molSketcher.setHighlightAtoms([]));
    });
  }

  // ---------------------------------------------------------------------------
  // WORKSPACE 3: Multi-Spectrum Comparison & Peak-Change Mechanistic Analyzer
  // ---------------------------------------------------------------------------
  function initTabCompare() {
    plotCompare = new NMR.Compare.MultiSpectrumCanvas($('canvas-cmp'));

    const selPreset = $('sel-cmp-preset');
    NMR.Compare.PRESETS.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      selPreset.appendChild(opt);
    });
    selPreset.addEventListener('change', () => loadComparePreset(selPreset.value));

    document.querySelectorAll('#cmp-mode-btns button').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.cmpMode = btn.getAttribute('data-cmpmode');
        document.querySelectorAll('#cmp-mode-btns button').forEach((b) => b.classList.toggle('active', b === btn));
        plotCompare.mode = state.cmpMode;
        plotCompare.render();
      });
    });

    $('sel-cmp-ref').addEventListener('change', () => { state.cmpRefIdx = parseInt($('sel-cmp-ref').value, 10) || 0; renderCompare(true); });
    $('sel-cmp-tgt').addEventListener('change', () => { state.cmpTgtIdx = parseInt($('sel-cmp-tgt').value, 10) || 0; renderCompare(true); });
    $('btn-cmp-reset').addEventListener('click', () => plotCompare.resetZoom());
    $('btn-cmp-clear').addEventListener('click', () => {
      state.cmpSpectra = [];
      state.cmpRefIdx = 0;
      state.cmpTgtIdx = 0;
      $('info-cmp-preset').innerHTML = '对比列表已清空，请批量上传 .jdx/.csv 谱图或选择科研对比场景。';
      renderCompare(false);
    });

    const readFileText = (file) =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error(`读取 ${file.name} 失败`));
        reader.onabort = () => reject(new Error(`已取消读取 ${file.name}`));
        reader.readAsText(file);
      });

    const addUploadedFiles = async (files) => {
      if (!files || !files.length) return;
      const list = Array.from(files);
      const errors = [];
      // Preserve exact user selection order (fixes E10) and retain signed signal values (fixes D05)
      for (const file of list) {
        try {
          const text = await readFileText(file);
          const isJdx = /\.(jdx|dx|jcamp)$/i.test(file.name) || text.includes('##JCAMP-DX=');
          const parsed = isJdx ? NMR.JCAMP.parseJCAMP(text) : NMR.JCAMP.parseCSV(text, state.freq1d, 'ppm', state.nucleus1d);
          appendCompareSpectrum({
            name: file.name,
            nucleus: parsed.meta.nucleus || '1H',
            freqMHz: parsed.meta.freqMHz || 400,
            solvent: parsed.meta.solvent || '',
            xPpm: parsed.xPpm,
            y: NMR.Compare.normalizeY(parsed.y)
          });
        } catch (err) {
          errors.push(`${file.name}: ${err.message}`);
        }
      }
      if (errors.length) {
        $('info-cmp-preset').innerHTML = `<span style="color:var(--bad)">导入失败：${escHtml(errors.join('；'))}</span>`;
      }
    };

    $('file-cmp-import').addEventListener('change', (e) => { addUploadedFiles(e.target.files); e.target.value = ''; });
    const dz = $('dropzone-cmp');
    ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('drag-over'); }));
    ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('drag-over'); }));
    dz.addEventListener('drop', (e) => addUploadedFiles(e.dataTransfer && e.dataTransfer.files));

    $('btn-cmp-add-real1d').addEventListener('click', () => {
      if (state.dataSource1d === 'experimental' && state.realSpectrum1d) {
        const rs = state.realSpectrum1d;
        const bl = rs.picked ? rs.picked.baseline : 0;
        appendCompareSpectrum({
          name: rs.meta.title || '1D 实测谱',
          nucleus: rs.meta.nucleus || state.nucleus1d,
          freqMHz: rs.meta.freqMHz || 400,
          solvent: rs.meta.solvent || '',
          xPpm: rs.xPpm,
          y: NMR.Compare.normalizeY(Float64Array.from(rs.y, (v) => v - bl))
        });
      } else if (state.dataSource1d === 'manual' && state.customSticks1d) {
        const sticks = state.customSticks1d.sticks;
        const maxP = Math.max(11.0, ...sticks.map((s) => s.ppm + 1));
        const minP = Math.min(0, ...sticks.map((s) => s.ppm - 1));
        const N = 3200, xPpm = new Float64Array(N);
        for (let i = 0; i < N; i++) xPpm[i] = maxP - (i / (N - 1)) * (maxP - minP);
        appendCompareSpectrum({
          name: `手动峰表 (${state.nucleus1d} ${state.freq1d} MHz)`,
          nucleus: state.nucleus1d,
          freqMHz: state.freq1d,
          solvent: state.solvent1d !== 'none' ? state.solvent1d : '',
          xPpm,
          y: NMR.Compare.normalizeY(Phys.synthesizeLorentzian(sticks, xPpm, state.freq1d, state.nucleus1d === '13C' ? 10 : 1.0))
        });
      } else {
        const p = state.preset1d, N = 3200, xPpm = new Float64Array(N);
        for (let i = 0; i < N; i++) xPpm[i] = 11.0 - (i / (N - 1)) * 11.0;
        const sticks = [];
        for (const m of p.multiplets) {
          if (state.d2oShake1d && m.exchangeable) continue;
          for (const l of Phys.expandMultiplet(m, state.freq1d).lines) sticks.push({ ppm: l.ppm, intensity: l.intensity, lwHz: m.lw || 1.0 });
        }
        appendCompareSpectrum({
          name: `${p.formula}${state.d2oShake1d ? ' (+D₂O)' : ''} (${state.freq1d} MHz)`,
          nucleus: state.nucleus1d,
          freqMHz: state.freq1d,
          solvent: state.solvent1d !== 'none' ? state.solvent1d : 'CDCl3',
          xPpm,
          y: NMR.Compare.normalizeY(Phys.synthesizeLorentzian(sticks, xPpm, state.freq1d, 1.0))
        });
      }
    });

    $('btn-cmp-add-pred').addEventListener('click', () => {
      const pr = state.predResult;
      if (!pr || pr.empty) return;
      const is1H = state.predMode === '1H';
      const isDept = state.predMode === 'DEPT135';
      const freq = is1H ? state.predFreq : state.predFreq * 0.25145;
      const N = 3200, xPpm = new Float64Array(N);
      const sticks = [];
      if (is1H) {
        const maxP = Math.max(11.5, ...pr.peaks1H.map((p) => p.shift + 1));
        for (let i = 0; i < N; i++) xPpm[i] = maxP - (i / (N - 1)) * maxP;
        for (const m of pr.peaks1H) {
          if (state.predD2O && m.exchangeable) continue;
          for (const l of Phys.expandMultiplet(m, freq).lines) sticks.push({ ppm: l.ppm, intensity: l.intensity, lwHz: m.lw || 0.9 });
        }
      } else {
        for (let i = 0; i < N; i++) xPpm[i] = 220 - (i / (N - 1)) * 225;
        for (const c of pr.peaks13C) {
          const amp = isDept ? (c.dept === 'Cq' ? 0 : c.dept === 'CH2' ? -1.0 : 0.85) : (c.dept === 'Cq' ? 0.55 : 1.0);
          if (Math.abs(amp) > 0.01) sticks.push({ ppm: c.shift, intensity: amp, lwHz: 14 });
        }
      }
      appendCompareSpectrum({
        name: `预测 ${state.predMode} ${pr.formula} (${Math.round(freq)} MHz)`,
        nucleus: is1H ? '1H' : '13C',
        freqMHz: freq,
        solvent: state.predSolvent || '',
        xPpm,
        y: NMR.Compare.normalizeY(Phys.synthesizeLorentzian(sticks, xPpm, freq, is1H ? 0.9 : 14))
      });
    });

    loadComparePreset(NMR.Compare.PRESETS[0].id);
  }

  function appendCompareSpectrum(item) {
    const idx = state.cmpSpectra.length;
    state.cmpSpectra.push({
      id: `sp-${Date.now()}-${idx}`,
      color: NMR.Compare.PALETTE[idx % NMR.Compare.PALETTE.length],
      visible: true, scale: 1.0, offsetPpm: 0.0, ...item
    });
    if (state.cmpSpectra.length >= 2) { state.cmpRefIdx = 0; state.cmpTgtIdx = state.cmpSpectra.length - 1; }
    renderCompare(false);
  }

  function loadComparePreset(presetId) {
    const p = NMR.Compare.PRESETS.find((x) => x.id === presetId) || NMR.Compare.PRESETS[0];
    $('sel-cmp-preset').value = p.id;
    $('info-cmp-preset').innerHTML = `<strong>${escHtml(p.name)}</strong>：${escHtml(p.desc)}`;
    state.cmpSpectra = p.build().map((s, idx) => ({
      id: `p-${idx}`, color: NMR.Compare.PALETTE[idx % NMR.Compare.PALETTE.length],
      visible: true, scale: 1.0, offsetPpm: 0.0, ...s
    }));
    state.cmpRefIdx = 0;
    state.cmpTgtIdx = Math.max(0, state.cmpSpectra.length - 1);
    renderCompare(false);
  }

  function renderCompare(preserveZoom) {
    if (!plotCompare) return;
    const list = state.cmpSpectra;
    const selRef = $('sel-cmp-ref'), selTgt = $('sel-cmp-tgt');
    const opts = list.map((s, i) => `<option value="${i}">#${i + 1} ${escHtml(s.name)}</option>`).join('');
    selRef.innerHTML = opts;
    selTgt.innerHTML = opts;
    state.cmpRefIdx = Math.min(state.cmpRefIdx, Math.max(0, list.length - 1));
    state.cmpTgtIdx = Math.min(state.cmpTgtIdx, Math.max(0, list.length - 1));
    selRef.value = String(state.cmpRefIdx);
    selTgt.value = String(state.cmpTgtIdx);

    plotCompare.mode = state.cmpMode;
    plotCompare.refIdx = state.cmpRefIdx;
    plotCompare.tgtIdx = state.cmpTgtIdx;
    plotCompare.setSpectra(list, preserveZoom);

    const layerBox = $('cmp-layer-list');
    if (!list.length) {
      layerBox.innerHTML = '<div class="muted-note">尚未加载谱图。</div>';
      $('out-cmp-causes').innerHTML = '<div style="font-size:12.5px;color:var(--muted)">请加载至少 2 张谱图进行对比分析。</div>';
      $('table-cmp-deltas').innerHTML = '';
      $('cmp-change-summary').textContent = '等待谱图';
      return;
    }

    layerBox.innerHTML = list.map((s, i) => `
      <div class="layer-card" style="border-left-color:${s.color}">
        <div class="lc-top">
          <label style="font-size:12px;font-weight:600;display:flex;align-items:center;gap:5px;cursor:pointer;color:#fff">
            <input type="checkbox" class="cmp-vis" data-idx="${i}" ${s.visible ? 'checked' : ''} />
            <span>#${i + 1} ${escHtml(s.name)}</span>
          </label>
          <button class="btn btn-sm cmp-del" data-idx="${i}" style="padding:1px 6px;font-size:11px">×</button>
        </div>
        <div class="lc-meta">
          <span>${s.freqMHz} MHz</span>
          <span>${escHtml(s.solvent || '未知溶剂')}</span>
          ${i === state.cmpRefIdx ? '<span class="tag tag-blue">Ref</span>' : ''}
          ${i === state.cmpTgtIdx && i !== state.cmpRefIdx ? '<span class="tag tag-green">Target</span>' : ''}
        </div>
        <div class="two" style="margin-bottom:0;gap:8px">
          <div>
            <div class="control-header"><span>缩放</span><span class="control-val mono">${s.scale.toFixed(1)}×</span></div>
            <input type="range" class="cmp-scale" data-idx="${i}" min="0.2" max="3.0" step="0.1" value="${s.scale}" />
          </div>
          <div>
            <div class="control-header"><span>偏移</span><span class="control-val mono">${s.offsetPpm >= 0 ? '+' : ''}${s.offsetPpm.toFixed(2)}</span></div>
            <input type="range" class="cmp-off" data-idx="${i}" min="-0.3" max="0.3" step="0.01" value="${s.offsetPpm}" />
          </div>
        </div>
      </div>`).join('');

    layerBox.querySelectorAll('.cmp-vis').forEach((el) =>
      el.addEventListener('change', () => { list[parseInt(el.getAttribute('data-idx'), 10)].visible = el.checked; plotCompare.render(); })
    );
    layerBox.querySelectorAll('.cmp-del').forEach((el) =>
      el.addEventListener('click', () => {
        const delIdx = parseInt(el.getAttribute('data-idx'), 10);
        const refId = list[state.cmpRefIdx] && list[state.cmpRefIdx].id;
        const tgtId = list[state.cmpTgtIdx] && list[state.cmpTgtIdx].id;
        list.splice(delIdx, 1);
        const newRef = list.findIndex((s) => s.id === refId);
        const newTgt = list.findIndex((s) => s.id === tgtId);
        state.cmpRefIdx = newRef >= 0 ? newRef : 0;
        state.cmpTgtIdx = newTgt >= 0 ? newTgt : Math.max(0, list.length - 1);
        renderCompare(false);
      })
    );
    layerBox.querySelectorAll('.cmp-scale').forEach((el) =>
      el.addEventListener('input', () => {
        const idx = parseInt(el.getAttribute('data-idx'), 10);
        list[idx].scale = parseFloat(el.value);
        el.previousElementSibling.querySelector('.mono').textContent = `${list[idx].scale.toFixed(1)}×`;
        plotCompare.render();
      })
    );
    layerBox.querySelectorAll('.cmp-off').forEach((el) =>
      el.addEventListener('input', () => {
        const idx = parseInt(el.getAttribute('data-idx'), 10);
        list[idx].offsetPpm = parseFloat(el.value);
        el.previousElementSibling.querySelector('.mono').textContent = `${list[idx].offsetPpm >= 0 ? '+' : ''}${list[idx].offsetPpm.toFixed(2)}`;
        plotCompare.render();
        // Sync offset change back to mechanistic diagnostics (debounced, fixes D06!)
        clearTimeout(cmpOffTimer);
        cmpOffTimer = setTimeout(() => updateCompareDiagnostics(), 180);
      })
    );

    updateCompareDiagnostics();
  }

  function updateCompareDiagnostics() {
    const list = state.cmpSpectra;
    if (list.length < 2 || state.cmpRefIdx === state.cmpTgtIdx) {
      $('cmp-change-summary').textContent = '请选择两张不同谱图';
      $('out-cmp-causes').innerHTML = '<div class="callout">在右侧选择不同的基准谱 (Ref) 与对比谱 (Target)，系统将自动推断谱峰变化机理。</div>';
      $('table-cmp-deltas').innerHTML = '';
      return;
    }

    const applyOff = (s) => (s.offsetPpm ? { ...s, xPpm: Float64Array.from(s.xPpm, (v) => v + s.offsetPpm) } : s);
    const diag = NMR.Compare.analyzeChanges(applyOff(list[state.cmpRefIdx]), applyOff(list[state.cmpTgtIdx]));

    $('cmp-change-summary').textContent = `匹配 ${diag.matched.length} · 消失 ${diag.disappeared.length} · 新增 ${diag.emerged.length}`;
    $('out-cmp-causes').innerHTML = diag.causes.map((c) => `
      <div class="focus-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap">
          <strong style="font-size:13.5px;color:var(--text)">${escHtml(c.title)}</strong>
          <span><span class="tag tag-green">${escHtml(c.prob)}</span> <span class="tag">${escHtml(c.basis)}</span></span>
        </div>
        <div style="font-size:12.5px;color:var(--text-secondary);margin-bottom:5px">${escHtml(c.text)}</div>
        <div style="font-size:12px;color:var(--thu)"><strong>验证建议：</strong>${escHtml(c.nextAction)}</div>
      </div>`).join('');

    const rows = [];
    for (const m of diag.matched) {
      rows.push(`<tr>
        <td class="mono">${m.ref.ppm.toFixed(2)} ppm (${m.ref.count}线)</td>
        <td class="mono">${m.tgt.ppm.toFixed(2)} ppm (${m.tgt.count}线)</td>
        <td class="mono">${m.dPpm >= 0 ? '+' : ''}${m.dPpm.toFixed(3)} ppm</td>
        <td class="mono">${m.fwhmRatio.toFixed(2)}×</td>
        <td><span class="tag ${m.tagClass}">${m.changeType}</span></td>
      </tr>`);
    }
    for (const d of diag.disappeared) {
      rows.push(`<tr>
        <td class="mono">${d.ppm.toFixed(2)} ppm (${d.count}线)</td>
        <td class="mono" style="color:var(--bad)">— (消失)</td>
        <td class="mono">−100%</td><td class="mono">—</td>
        <td><span class="tag tag-red">消失峰 (消耗/交换)</span></td>
      </tr>`);
    }
    for (const e of diag.emerged) {
      rows.push(`<tr>
        <td class="mono" style="color:var(--muted)">—</td>
        <td class="mono">${e.ppm.toFixed(2)} ppm (${e.count}线)</td>
        <td class="mono">+New</td><td class="mono">${e.fwhmHz.toFixed(1)} Hz</td>
        <td><span class="tag tag-green">新增峰 (产物/杂质)</span></td>
      </tr>`);
    }
    $('table-cmp-deltas').innerHTML = `
      <thead><tr><th>基准谱 Ref</th><th>对比谱 Target</th><th>Δδ 偏移</th><th>峰宽比</th><th>变化类型</th></tr></thead>
      <tbody>${rows.join('')}</tbody>`;
  }

  // ---------------------------------------------------------------------------
  // WORKSPACE 4: 2D Correlation NMR (Organic Small-Molecule Structure Elucidation)
  // ---------------------------------------------------------------------------
  function initTab2D() {
    plot2D = new NMR.Spectrum2DCanvas($('canvas-2d'), (pk) => {
      if (!pk) {
        $('inspector-2d-peak').innerHTML = '点击左侧二维谱图中的任意对角峰或交叉峰，即可绘出正交关联线并查看具体归属、偶合路径与相位符号。';
        return;
      }
      $('inspector-2d-peak').innerHTML = `
        <div style="font-weight:700;color:#e9c9ff;font-size:13.5px;margin-bottom:5px">${pk.label}</div>
        <div style="margin-bottom:6px"><span class="tag">${pk.kind}</span></div>
        <div class="mono" style="font-size:12px;color:#ffffff;margin-bottom:6px">
          F₂ = ${pk.f2.toFixed(2)} ppm · F₁ = ${pk.f1.toFixed(plot2D.isHeteronuclear() ? 1 : 2)} ppm
        </div>
        <div style="color:#e2dee5;font-size:12.2px;line-height:1.55">${pk.detail}</div>
      `;
    });

    const selCase = $('sel-2d-case');
    Object.values(NMR.CASES_2D).forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.name;
      selCase.appendChild(opt);
    });
    selCase.addEventListener('change', () => { state.case2dId = selCase.value; render2D(); });

    document.querySelectorAll('#exp-2d-btns button').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.exp2d = btn.getAttribute('data-exp');
        document.querySelectorAll('#exp-2d-btns button').forEach((b) => b.classList.toggle('active', b === btn));
        render2D();
      });
    });

    document.querySelectorAll('#regime-2d-btns button').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.regime2d = btn.getAttribute('data-regime');
        document.querySelectorAll('#regime-2d-btns button').forEach((b) => b.classList.toggle('active', b === btn));
        render2D();
      });
    });

    $('chk-hmbc-1j').addEventListener('change', () => {
      state.showHmbc1J = $('chk-hmbc-1j').checked;
      render2D();
    });

    render2D();
  }

  function render2D() {
    const cData = NMR.CASES_2D[state.case2dId] || NMR.CASES_2D.artemisinin;
    const isNoeRoe = state.exp2d === 'NOESY' || state.exp2d === 'ROESY';
    $('noesy-regime-bar').style.display = isNoeRoe ? 'block' : 'none';
    $('hmbc-artifact-bar').style.display = state.exp2d === 'HMBC' ? 'block' : 'none';
    $('info-2d-case').innerHTML = `<strong style="color:#e9c9ff">${cData.name}</strong><br/>${cData.description}`;

    plot2D.setState(cData, state.exp2d, state.regime2d, state.showHmbc1J);

    $('table-2d-spins').innerHTML = `
      <thead><tr><th>质子</th><th>¹H (ppm)</th><th>直连碳</th><th>¹³C (ppm)</th></tr></thead>
      <tbody>${cData.protons.map((p) => `<tr>
        <td><strong>${p.label}</strong></td>
        <td class="mono">${p.shift.toFixed(2)}</td>
        <td>${p.cLabel}</td>
        <td class="mono">${p.cShift.toFixed(1)}</td>
      </tr>`).join('')}</tbody>`;
  }

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  document.addEventListener('DOMContentLoaded', () => {
    initNavigationAndModals();
    initTab1D();
    initTabPredict();
    initTabCompare();
    initTab2D();
  });
})(window);
