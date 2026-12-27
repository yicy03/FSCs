/**
 * nmr-predictor.js
 * Graph-Topological Empirical 1H / 13C / DEPT NMR Predictor &
 * Real-vs-Predicted Structure Consistency Verifier.
 *
 * Grounded in:
 *  - Ning (2011) Tables 2.2 & 2.3 (Aliphatic & Substituted Benzene 13C increments), Sec. 2.3.5 (Carbonyls)
 *  - Shoolery / Pretsch additive 1H shift rules, Pascual-Meier-Simon alkene 1H rules
 *  - Grant-Paul / Lindeman-Adams alkane 13C rules + γ-gauche steric shielding
 *  - Morgan iterative graph-symmetry equivalence partitioning for chemical equivalence & (n+1) splitting
 */
(function (global) {
  'use strict';

  const NMR = (global.NMR = global.NMR || {});
  const Pred = (NMR.Predictor = {});

  const VALENCE = { C: 4, N: 3, O: 2, S: 2, P: 3, F: 1, Cl: 1, Br: 1, I: 1 };

  // Pretsch / Shoolery α-substituent 1H deshielding increments (calibrated against real 400-600 MHz spectra)
  const ALPHA_H = {
    R: 0.0, Ph: 1.42, alkene: 0.72, alkyne: 1.05,
    OH: 2.45, OR: 2.42, OAr: 2.86, OCOR: 2.88,
    NH2: 1.65, NHR: 1.58, NR2: 1.48, NHCOR: 2.15, NO2: 3.35,
    CHO: 1.32, COR: 1.24, COOH: 1.24, COOR: 1.18, COOAr: 1.45, CONH2: 1.15, CN: 1.35,
    F: 3.15, Cl: 2.45, Br: 2.35, I: 2.15, SR: 1.45
  };

  // Beta-substituent 1H attenuation increments
  const BETA_H = {
    R: 0.0, Ph: 0.35, alkene: 0.15,
    OH: 0.38, OR: 0.34, OCOR: 0.42,
    NH2: 0.25, NR2: 0.22, NO2: 0.65,
    CHO: 0.35, COR: 0.32, COOH: 0.32, COOR: 0.28, COOAr: 0.35, CN: 0.42,
    F: 0.45, Cl: 0.55, Br: 0.58, I: 0.55
  };

  // Aliphatic 13C α / β substituent increments (Ning Table 2.2 + Pretsch calibration)
  const ALPHA_C = {
    OH: 48.0, OR: 52.0, OAr: 57.8, OCOR: 54.5,
    NH2: 28.5, NHR: 36.5, NR2: 40.0, NHCOR: 30.0, NO2: 61.5,
    CHO: 30.0, COR: 29.0, COOH: 20.0, COOR: 21.0, COOAr: 21.5, CONH2: 22.0, CN: 4.0,
    Ph: 23.0, alkene: 19.0, alkyne: 5.0,
    F: 70.0, Cl: 31.0, Br: 20.0, I: -7.0, SR: 18.0
  };
  const BETA_C = {
    OH: 9.5, OR: 8.5, OAr: 7.5, OCOR: 6.8,
    NH2: 11.0, NHR: 8.0, NR2: 6.5, NO2: 3.0,
    CHO: -2.0, COR: 2.5, COOH: 2.0, COOR: 2.0, COOAr: 2.0, CONH2: 2.5, CN: 2.0,
    Ph: 8.5, alkene: 7.0, F: 7.5, Cl: 10.0, Br: 10.0, I: 11.0, SR: 6.0
  };

  // Extra Pretsch aromatic ring increments missing from Ning Table 2.3 (acyloxy, anilide, conjugated vinyl, acetal)
  const EXTRA_BENZ_SUBS = {
    OCOR:      { id: 'OCOR',      zC: [22.4, -7.1, 0.4, -3.2],   zH: [0, -0.25, 0.03, -0.13] },
    NHCOR:     { id: 'NHCOR',     zC: [9.7, -8.1, 0.2, -4.4],    zH: [0, 0.12, -0.07, -0.28] },
    VINYL_EWG: { id: 'VINYL_EWG', zC: [6.0, 0.5, 0.4, 2.2],      zH: [0, 0.28, 0.14, 0.14] },
    VINYL:     { id: 'VINYL',     zC: [9.1, -2.4, 0.2, -0.5],    zH: [0, 0.06, -0.04, -0.09] },
    CHOR2:     { id: 'CHOR2',     zC: [9.5, -1.8, -0.2, -0.4],   zH: [0, 0.17, 0.07, 0.07] }
  };

  // Pascual-Meier-Simon alkene 1H increments (base = 5.25 ppm)
  const VINYL_H = {
    R:      { gem: 0.45, cis: -0.22, trans: -0.28 },
    CH2O:   { gem: 0.64, cis: -0.01, trans: -0.02 },
    Ph:     { gem: 1.38, cis: 0.36,  trans: -0.07 },
    COR:    { gem: 1.10, cis: 1.12,  trans: 0.87 },
    CHO:    { gem: 1.02, cis: 0.95,  trans: 1.17 },
    COOH:   { gem: 0.80, cis: 0.98,  trans: 0.32 },
    COOR:   { gem: 0.80, cis: 1.18,  trans: 0.55 },
    OR:     { gem: 1.22, cis: -1.07, trans: -1.21 },
    OCOR:   { gem: 2.11, cis: -0.35, trans: -0.64 },
    Cl:     { gem: 1.08, cis: 0.18,  trans: 0.13 },
    Br:     { gem: 1.07, cis: 0.45,  trans: 0.55 },
    CN:     { gem: 0.27, cis: 0.75,  trans: 0.55 }
  };

  // Helper: map substituent tag to Ning Table 2.3 + Pretsch benzene substituent ID
  function mapToBenzSubId(tag) {
    const map = {
      OH: 'OH', OR: 'OCH3', OAr: 'OCH3', OCOR: 'OCOR',
      NH2: 'NH2', NHR: 'NHMe', NR2: 'NMe2', NHCOR: 'NHCOR',
      NO2: 'NO2', CHO: 'CHO', COR: 'COCH3', COOH: 'COOH', COOR: 'COOCH3', COOAr: 'COOCH3', CONH2: 'COOCH3',
      Ph: 'Ph', F: 'F', Cl: 'Cl', Br: 'Br', I: 'I',
      CH3: 'CH3', Et: 'Et', iPr: 'iPr', tBu: 'tBu', CH2OH: 'CH2OH', CH2Cl: 'CH2Cl', CHOR2: 'CHOR2',
      alkene: 'VINYL', alkeneEWG: 'VINYL_EWG', alkyne: 'CCH',
      R: 'Et'
    };
    return map[tag] || 'H';
  }

  /**
   * Analyze topology: collapse explicit H atoms, compute formal-charge-aware H counts,
   * hybridization, rings, aromatic rings, and fixed-point Morgan symmetry classes!
   */
  function analyzeTopology(graph) {
    const rawAtoms = graph.atoms || [];
    const rawBonds = graph.bonds || [];

    // 1. Fold explicit H atoms attached to heavy atoms into their parent's explicitH count
    //    so [H]C([H])([H])[H] becomes C with hCount=4 (CH4), NOT CH16!
    const heavyMap = new Map();
    const atoms = [];
    const attachedExplicitH = [];
    const rawAdj = Array.from({ length: rawAtoms.length }, () => []);
    for (const b of rawBonds) {
      if (b.a >= 0 && b.a < rawAtoms.length && b.b >= 0 && b.b < rawAtoms.length) {
        rawAdj[b.a].push(b.b);
        rawAdj[b.b].push(b.a);
      }
    }
    const foldedHIndices = new Set();
    for (let i = 0; i < rawAtoms.length; i++) {
      if (rawAtoms[i].el === 'H' && rawAdj[i].length === 1 && rawAtoms[rawAdj[i][0]].el !== 'H') {
        foldedHIndices.add(i);
      }
    }
    for (let i = 0; i < rawAtoms.length; i++) {
      if (foldedHIndices.has(i)) continue;
      heavyMap.set(i, atoms.length);
      atoms.push(rawAtoms[i]);
      attachedExplicitH.push(0);
    }
    for (const hi of foldedHIndices) {
      const parentNew = heavyMap.get(rawAdj[hi][0]);
      if (parentNew !== undefined) attachedExplicitH[parentNew]++;
    }
    const bonds = [];
    for (const b of rawBonds) {
      if (foldedHIndices.has(b.a) || foldedHIndices.has(b.b)) continue;
      const na = heavyMap.get(b.a);
      const nb = heavyMap.get(b.b);
      if (na !== undefined && nb !== undefined) {
        bonds.push({ a: na, b: nb, order: b.order, stereo: b.stereo || null });
      }
    }

    const n = atoms.length;
    const adj = Array.from({ length: n }, () => []);
    for (const b of bonds) {
      adj[b.a].push({ to: b.b, order: b.order, stereo: b.stereo || null, isForward: true });
      adj[b.b].push({ to: b.a, order: b.order, stereo: b.stereo || null, isForward: false });
    }

    const info = atoms.map((a, idx) => {
      const nbs = adj[idx];
      const boSum = nbs.reduce((s, e) => s + e.order, 0);
      const maxBo = nbs.reduce((m, e) => Math.max(m, e.order), 0);
      const charge = a.formalCharge || 0;
      let hCount = 0;
      if (a.el === 'H') {
        hCount = 0;
      } else if (a.bracket && a.explicitH !== null && a.explicitH !== undefined) {
        // OpenSMILES: bracket atom's explicit H count is exact (e.g. [O-] -> 0, [NH3+] -> 3, [nH] -> 1)
        hCount = a.explicitH + attachedExplicitH[idx];
      } else {
        const baseVal = VALENCE[a.el] !== undefined ? VALENCE[a.el] : 4;
        const adjVal = a.el === 'N' && charge === 1 ? 4 : a.el === 'O' && charge === -1 ? 1 : a.el === 'O' && charge === 1 ? 3 : baseVal;
        hCount = Math.max(attachedExplicitH[idx], adjVal - Math.round(boSum));
      }
      let hyb = 'sp3';
      if (maxBo === 3 || nbs.filter((e) => e.order === 2).length >= 2) hyb = 'sp';
      else if (maxBo === 2) hyb = 'sp2';
      return { idx, el: a.el, formalCharge: charge, nbs, boSum, maxBo, hCount, hyb, rings: [], aromRingIdx: -1 };
    });

    // Zero implicit H on zwitterionic nitro O drawn without brackets (single-bonded terminal O on N that also has an =O)
    for (const a of info) {
      if (a.el === 'O' && a.nbs.length === 1 && a.nbs[0].order === 1 && a.formalCharge <= 0) {
        const nb = info[a.nbs[0].to];
        if (nb.el === 'N' && nb.nbs.some((e) => e.to !== a.idx && info[e.to].el === 'O' && e.order === 2)) {
          a.hCount = 0;
        }
      }
    }

    // Find all simple rings of size 3..6
    const rings = [];
    const ringSet = new Set();
    for (const b of bonds) {
      const q = [[b.a]];
      const seen = new Set([b.a]);
      let found = null;
      while (q.length && !found) {
        const path = q.shift();
        const last = path[path.length - 1];
        if (path.length > 6) continue;
        for (const e of adj[last]) {
          if (last === b.a && e.to === b.b) continue;
          if (e.to === b.b) { found = [...path, e.to]; break; }
          if (!seen.has(e.to)) { seen.add(e.to); q.push([...path, e.to]); }
        }
      }
      if (found && found.length >= 3 && found.length <= 6) {
        const key = found.slice().sort((x, y) => x - y).join('-');
        if (!ringSet.has(key)) {
          ringSet.add(key);
          rings.push(found);
        }
      }
    }

    // Identify aromatic rings (6-membered with 3 double bonds; 5-membered with 2 double bonds + O/N/S)
    const aromRings = [];
    rings.forEach((ring, rIdx) => {
      ring.forEach((id) => info[id].rings.push(rIdx));
      let dbl = 0;
      for (let i = 0; i < ring.length; i++) {
        const u = ring[i], v = ring[(i + 1) % ring.length];
        const edge = adj[u].find((e) => e.to === v);
        if (edge && edge.order === 2) dbl++;
      }
      const hasHet = ring.some((id) => info[id].el === 'O' || info[id].el === 'N' || info[id].el === 'S');
      const isArom = (ring.length === 6 && dbl === 3) || (ring.length === 5 && dbl === 2 && hasHet);
      if (isArom) {
        const aIdx = aromRings.length;
        aromRings.push({ atoms: ring, size: ring.length });
        ring.forEach((id) => {
          info[id].aromRingIdx = aIdx;
          info[id].hyb = 'sp2';
        });
      }
    });

    // Morgan iterative symmetry class partitioning — iterate until partition stabilizes (fixed point)!
    let classes = info.map((a) => `${a.el}:${a.formalCharge}:${a.hCount}:${a.hyb}:${a.aromRingIdx >= 0 ? 'Ar' : 'Al'}:${a.nbs.length}`);
    let prevUnique = 0;
    const maxRounds = Math.max(8, n + 2);
    for (let round = 0; round < maxRounds; round++) {
      const next = info.map((a, idx) => {
        const sigs = a.nbs
          .map((e) => {
            const effOrd = a.aromRingIdx >= 0 && info[e.to].aromRingIdx === a.aromRingIdx ? 1.5 : e.order;
            return `${effOrd}-${classes[e.to]}`;
          })
          .sort()
          .join(',');
        return `${classes[idx]}[${sigs}]`;
      });
      const map = new Map();
      let cid = 0;
      classes = next.map((s) => {
        if (!map.has(s)) map.set(s, cid++);
        return map.get(s);
      });
      if (cid === prevUnique) break;
      prevUnique = cid;
    }
    info.forEach((a, idx) => { a.symClass = classes[idx]; });

    return { info, adj, rings, aromRings };
  }

  /**
   * Classify the functional-group nature of neighbor atom `v` as viewed from atom `u`
   */
  function classifySubstituent(u, v, info) {
    const nb = info[v];
    const otherNbs = nb.nbs.filter((e) => e.to !== u);
    const el = nb.el;

    if (el === 'O') {
      if (nb.hCount >= 1) return 'OH';
      if (otherNbs.length === 1) {
        const o2 = info[otherNbs[0].to];
        if (o2.el === 'C' && o2.nbs.some((e) => info[e.to].el === 'O' && e.order === 2)) return 'OCOR';
        if (o2.aromRingIdx >= 0) return 'OAr';
        return 'OR';
      }
      return 'OR';
    }
    if (el === 'N') {
      // Recognize both N(=O)=O and zwitterionic [N+](=O)[O-]
      const nitroO = otherNbs.filter((e) => info[e.to].el === 'O' && (e.order === 2 || info[e.to].nbs.length === 1)).length;
      if (nitroO >= 2) return 'NO2';
      if (nb.hCount >= 2) return 'NH2';
      if (nb.hCount === 1) {
        const hasCO = otherNbs.some((e) => info[e.to].el === 'C' && info[e.to].nbs.some((x) => info[x.to].el === 'O' && x.order === 2));
        return hasCO ? 'NHCOR' : 'NHR';
      }
      return 'NR2';
    }
    if (el === 'F' || el === 'Cl' || el === 'Br' || el === 'I') return el;
    if (el === 'S') return 'SR';
    if (el === 'C') {
      // Check carbonyl C=O
      const hasDblO = otherNbs.some((e) => info[e.to].el === 'O' && e.order === 2);
      if (hasDblO) {
        if (nb.hCount === 1) return 'CHO';
        const sO = otherNbs.find((e) => info[e.to].el === 'O' && e.order === 1);
        if (sO) {
          if (info[sO.to].hCount >= 1) return 'COOH';
          const oTail = info[sO.to].nbs.find((e) => e.to !== v);
          if (oTail && info[oTail.to].aromRingIdx >= 0) return 'COOAr';
          return 'COOR';
        }
        if (otherNbs.some((e) => info[e.to].el === 'N')) return 'CONH2';
        return 'COR';
      }
      if (otherNbs.some((e) => info[e.to].el === 'N' && e.order === 3)) return 'CN';
      if (nb.aromRingIdx >= 0) return 'Ph';
      if (otherNbs.some((e) => info[e.to].el === 'C' && e.order === 3)) return 'alkyne';
      const dblC = otherNbs.find((e) => info[e.to].el === 'C' && e.order === 2);
      if (dblC) {
        // Check whether the alkene is conjugated to an EWG (e.g. -CH=CH-CHO / -CH=CH-COOR)
        const hasConjEWG = info[dblC.to].nbs.some((e) => {
          if (e.to === v) return false;
          const t2 = info[e.to];
          return (t2.el === 'C' && t2.nbs.some((x) => info[x.to].el === 'O' && x.order === 2)) || (t2.el === 'C' && t2.nbs.some((x) => info[x.to].el === 'N' && x.order === 3));
        });
        return hasConjEWG ? 'alkeneEWG' : 'alkene';
      }
      if (nb.hCount === 3) return 'CH3';
      if (nb.hCount === 1 && otherNbs.filter((e) => info[e.to].el === 'O').length >= 2) return 'CHOR2';
      if (nb.hCount === 2 && otherNbs.some((e) => info[e.to].el === 'O' && info[e.to].hCount >= 1)) return 'CH2OH';
      if (nb.hCount === 2 && otherNbs.some((e) => info[e.to].el === 'Cl')) return 'CH2Cl';
      return 'R';
    }
    return 'R';
  }

  /**
   * Main Prediction API: given molecular graph { atoms, bonds }, returns complete
   * formula, IHD, 1H predictions, 13C predictions (with DEPT), and atom-to-peak maps!
   * Supports optional solvent ('CDCl3' | 'DMSO' | 'CD3OD' | 'D2O').
   */
  Pred.predictNMR = function (graph, freqMHz, solvent) {
    const fMHz = freqMHz || 400;
    const solv = solvent || 'CDCl3';
    const topo = analyzeTopology(graph);
    const { info, rings, aromRings } = topo;

    if (!info.length) {
      return { empty: true, formula: '—', omega: 0, exactMass: 0, peaks1H: [], peaks13C: [] };
    }

    // Formula & IHD (including net formal charge when ionic, e.g. carboxylate C2H3O2-)
    const counts = { C: 0, H: 0, O: 0, N: 0, S: 0, P: 0, F: 0, Cl: 0, Br: 0, I: 0 };
    let netCharge = 0;
    for (const a of info) {
      if (counts[a.el] !== undefined) counts[a.el]++;
      counts.H += a.hCount;
      netCharge += a.formalCharge || 0;
    }
    const formulaParts = ['C', 'H', 'N', 'O', 'F', 'P', 'S', 'Cl', 'Br', 'I']
      .filter((el) => counts[el] > 0)
      .map((el) => `${el}${counts[el] > 1 ? counts[el] : ''}`);
    const baseFormula = formulaParts.join('');
    const chargeSuffix = netCharge === 0 ? '' : (Math.abs(netCharge) > 1 ? String(Math.abs(netCharge)) : '') + (netCharge > 0 ? '+' : '-');
    const formula = baseFormula + chargeSuffix;
    const ihdRes = NMR.Physics.parseFormulaAndIHD ? NMR.Physics.parseFormulaAndIHD(baseFormula, false) : { omega: 0, exactMass: 0 };

    // Precompute Ning Table 2.3 + Pretsch predictions for each 6-membered aromatic ring!
    const benzById = Object.assign({}, EXTRA_BENZ_SUBS);
    if (NMR.BENZENE_SUBSTITUENTS) {
      for (const s of NMR.BENZENE_SUBSTITUENTS) benzById[s.id] = s;
    }

    const aromShiftMap = {}; // atomIdx -> { dC, dH }
    const aromRingSubs = {}; // aromRingIdx -> array of subTags by ring position
    for (let rIdx = 0; rIdx < aromRings.length; rIdx++) {
      const ar = aromRings[rIdx];
      const k = ar.size;
      if (k === 6) {
        const nIdx = ar.atoms.findIndex((id) => info[id].el === 'N');
        const subTags = ar.atoms.map((id) => {
          const ext = info[id].nbs.find((e) => !ar.atoms.includes(e.to));
          if (!ext) return 'H';
          return mapToBenzSubId(classifySubstituent(id, ext.to, info));
        });
        aromRingSubs[rIdx] = subTags;
        for (let i = 0; i < 6; i++) {
          const aid = ar.atoms[i];
          if (info[aid].el !== 'C') continue;
          let dC = 128.5, dH = 7.27;
          if (nIdx >= 0) {
            const distN = Math.min((i - nIdx + 6) % 6, (nIdx - i + 6) % 6);
            dC = distN === 1 ? 149.9 : distN === 2 ? 123.8 : 135.9;
            dH = distN === 1 ? 8.60 : distN === 2 ? 7.25 : 7.64;
          }
          for (let j = 0; j < 6; j++) {
            const sub = benzById[subTags[j]] || benzById.H;
            if (!sub) continue;
            const dist = Math.min((i - j + 6) % 6, (j - i + 6) % 6);
            dC += sub.zC[dist];
            if (dist > 0) {
              let zh = sub.zH[dist];
              // Steric inhibition of resonance: bulky/ortho-disubstituted -NO2 twists out of ring plane (~-0.16 ppm at ortho H)
              if (subTags[j] === 'NO2' && dist === 1) {
                const orthoL = subTags[(j + 5) % 6];
                const orthoR = subTags[(j + 1) % 6];
                if (orthoL !== 'H' || orthoR !== 'H') zh -= 0.16;
              }
              dH += zh;
            }
          }
          // Intramolecular H-bond deshielding (e.g., ortho-NH2/OH next to COOR/CHO enhances carbonyl deshielding at ortho H)
          const prevSub = subTags[(i + 5) % 6];
          const nextSub = subTags[(i + 1) % 6];
          if ((prevSub === 'COOCH3' || prevSub === 'COOH' || prevSub === 'CHO') && (subTags[(i + 4) % 6] === 'NH2' || subTags[(i + 4) % 6] === 'OH')) dH += 0.11;
          if ((nextSub === 'COOCH3' || nextSub === 'COOH' || nextSub === 'CHO') && (subTags[(i + 2) % 6] === 'NH2' || subTags[(i + 2) % 6] === 'OH')) dH += 0.11;
          aromShiftMap[aid] = { dC, dH };
        }
      } else if (k === 5) {
        const hetPos = ar.atoms.findIndex((id) => info[id].el !== 'C');
        for (let i = 0; i < 5; i++) {
          const aid = ar.atoms[i];
          if (info[aid].el !== 'C') continue;
          const distH = hetPos >= 0 ? Math.min((i - hetPos + 5) % 5, (hetPos - i + 5) % 5) : 1;
          const isAlpha = distH === 1;
          const hetEl = hetPos >= 0 ? info[ar.atoms[hetPos]].el : 'O';
          let dC = hetEl === 'O' ? (isAlpha ? 142.8 : 109.6) : hetEl === 'S' ? (isAlpha ? 125.1 : 127.0) : (isAlpha ? 118.5 : 108.2);
          let dH = hetEl === 'O' ? (isAlpha ? 7.42 : 6.37) : hetEl === 'S' ? (isAlpha ? 7.31 : 7.09) : (isAlpha ? 6.68 : 6.22);
          const ext = info[aid].nbs.find((e) => !ar.atoms.includes(e.to));
          if (ext) dC += 12.0;
          aromShiftMap[aid] = { dC, dH };
        }
      }
    }

    // ------------------- 13C Predictions (grouped by symmetry class) -------------------
    const cBySym = new Map();
    for (const a of info) {
      if (a.el !== 'C') continue;
      let dC = 20.0;
      let env = '脂肪碳';
      const dept = a.hCount === 0 ? 'Cq' : a.hCount === 1 ? 'CH' : a.hCount === 2 ? 'CH2' : a.hCount === 3 ? 'CH3' : 'CH4';

      if (aromShiftMap[a.idx]) {
        dC = aromShiftMap[a.idx].dC;
        env = a.hCount === 0 ? '芳环季碳 (Ning Eq. 2.2)' : '芳环 CH (Ning Eq. 2.2)';
      } else if (a.nbs.some((e) => info[e.to].el === 'O' && e.order === 2)) {
        // Carbonyl C=O (Ning Sec. 2.3.5) — check formate ester / formic acid / formamide BEFORE plain aldehyde!
        const hasSingleO = a.nbs.find((e) => info[e.to].el === 'O' && e.order === 1);
        const hasN = a.nbs.some((e) => info[e.to].el === 'N');
        const hasCl = a.nbs.some((e) => info[e.to].el === 'Cl');
        const isConj = a.nbs.some((e) => info[e.to].el === 'C' && (info[e.to].hyb === 'sp2' || info[e.to].aromRingIdx >= 0));
        if (hasSingleO && a.hCount === 1) {
          const isAcid = info[hasSingleO.to].hCount >= 1;
          dC = isAcid ? 166.0 : 161.2;
          env = isAcid ? '甲酸羰基 H–COOH' : '甲酸酯羰基 H–COOR';
        } else if (hasN && a.hCount === 1) {
          dC = 162.5;
          env = '甲酰胺羰基 H–CON<';
        } else if (a.hCount === 1) {
          dC = isConj ? 192.5 : 201.5;
          env = isConj ? '共轭醛羰基 –CHO' : '脂肪醛羰基 –CHO';
        } else if (hasSingleO) {
          const isAcid = info[hasSingleO.to].hCount >= 1;
          dC = (isAcid ? 178.5 : 172.0) - (isConj ? 5.5 : 0);
          env = isAcid ? '羧酸羰基 –COOH' : '酯羰基 –COOR';
        } else if (hasN) { dC = isConj ? 168.5 : 172.5; env = '酰胺羰基 –CON<'; }
        else if (hasCl) { dC = 171.0; env = '酰氯羰基 –COCl'; }
        else { dC = isConj ? 197.5 : 208.5; env = isConj ? '共轭酮羰基 C=O' : '脂肪酮羰基 C=O'; }
      } else if (a.nbs.some((e) => info[e.to].el === 'N' && e.order === 3)) {
        dC = 118.2; env = '腈基 –C≡N';
      } else if (a.hyb === 'sp') {
        dC = a.hCount === 1 ? 71.5 : 82.0; env = '炔碳 C≡C';
      } else if (a.hyb === 'sp2') {
        // Alkene carbon (base 123.3 ppm, Ning Sec. 2.3.3)
        dC = 123.3;
        env = '烯烃碳 C=C';
        const dblNb = a.nbs.find((e) => e.order === 2 && info[e.to].el === 'C');
        for (const e of a.nbs) {
          if (dblNb && e.to === dblNb.to) continue;
          const tag = classifySubstituent(a.idx, e.to, info);
          if (tag === 'CH3' || tag === 'R' || tag === 'CH2OH') dC += 10.6;
          else if (tag === 'Ph') dC += 12.5;
          else if (tag === 'OR' || tag === 'OH' || tag === 'OCOR') dC += 28.0;
          else if (tag === 'Cl') dC += 3.0;
          else if (tag === 'COR' || tag === 'CHO' || tag === 'COOH' || tag === 'COOR') dC += 5.0;
        }
        if (dblNb) {
          for (const e of info[dblNb.to].nbs) {
            if (e.to === a.idx) continue;
            const tag = classifySubstituent(dblNb.to, e.to, info);
            if (tag === 'CH3' || tag === 'R' || tag === 'CH2OH') dC -= 6.5;
            else if (tag === 'Ph') dC -= 9.5;
            else if (tag === 'OR' || tag === 'OH') dC -= 34.0;
            else if (tag === 'COR' || tag === 'CHO' || tag === 'COOH' || tag === 'COOR') dC += 14.0;
          }
        }
      } else {
        // Aliphatic sp3 carbon (Grant-Paul + Ning Table 2.2)
        dC = -2.3;
        let nAlphaC = 0, nBetaC = 0, nGammaC = 0;
        const visited = new Set([a.idx]);
        const alphaHet = [];
        const betaHet = [];
        for (const e1 of a.nbs) {
          visited.add(e1.to);
          const tag1 = classifySubstituent(a.idx, e1.to, info);
          if (info[e1.to].el === 'C' && tag1 !== 'CHO' && tag1 !== 'COR' && tag1 !== 'COOH' && tag1 !== 'COOR' && tag1 !== 'COOAr' && tag1 !== 'CONH2' && tag1 !== 'CN' && tag1 !== 'Ph' && tag1 !== 'alkene' && tag1 !== 'alkeneEWG' && tag1 !== 'alkyne') {
            nAlphaC++;
          } else {
            alphaHet.push(tag1);
          }
        }
        for (const e1 of a.nbs) {
          if (info[e1.to].el !== 'C' || info[e1.to].aromRingIdx >= 0 || info[e1.to].hyb !== 'sp3') continue;
          for (const e2 of info[e1.to].nbs) {
            if (visited.has(e2.to)) continue;
            visited.add(e2.to);
            if (info[e2.to].el === 'C' && info[e2.to].hyb === 'sp3' && info[e2.to].aromRingIdx < 0) nBetaC++;
            else betaHet.push(classifySubstituent(e1.to, e2.to, info));
            if (info[e2.to].el === 'C' && info[e2.to].hyb === 'sp3' && info[e2.to].aromRingIdx < 0) {
              for (const e3 of info[e2.to].nbs) {
                if (!visited.has(e3.to) && info[e3.to].el === 'C' && info[e3.to].hyb === 'sp3') {
                  visited.add(e3.to);
                  nGammaC++;
                }
              }
            }
          }
        }
        // Slightly attenuate second strong alpha substituent (steric/additive saturation)
        dC += 9.1 * nAlphaC + 8.8 * nBetaC - 2.5 * nGammaC;
        alphaHet.sort((x, y) => (ALPHA_C[y] || 0) - (ALPHA_C[x] || 0));
        alphaHet.forEach((t, ti) => { dC += (ALPHA_C[t] || 0) * (ti === 0 ? 1.0 : 0.72); });
        for (const t of betaHet) dC += (BETA_C[t] || 0) * 0.65;
        // Cyclopropane ring strain (Ning Sec. 2.3.2 -> ~2.8 ppm)
        const in3Ring = a.rings.some((rIdx) => rings[rIdx].length === 3);
        if (in3Ring) dC -= 21.0;
        env = alphaHet.length ? `饱和 ${dept} (α-${alphaHet[0]})` : `饱和烷烃 ${dept}`;
      }

      dC = Math.max(-5, Math.min(225, Math.round(dC * 10) / 10));
      if (!cBySym.has(a.symClass)) {
        cBySym.set(a.symClass, { atomIds: [a.idx], dC, dept, env, count: 1 });
      } else {
        const g = cBySym.get(a.symClass);
        g.atomIds.push(a.idx);
        g.count++;
      }
    }

    const peaks13C = Array.from(cBySym.values())
      .sort((a, b) => b.dC - a.dC)
      .map((g, i) => ({
        id: `C${i + 1}`,
        label: g.atomIds.map((id) => `C${id + 1}`).join('/'),
        atomIds: g.atomIds,
        shift: g.dC,
        dept: g.dept,
        count: g.count,
        env: g.env
      }));

    // Precompute order-independent alphaTags for every atom BEFORE computing any couplings (fixes C07!)
    const preAlphaTags = info.map((a) => {
      const tags = [];
      for (const e of a.nbs) {
        const tag = classifySubstituent(a.idx, e.to, info);
        if (tag !== 'CH3' && tag !== 'R' && tag !== 'CH2OH' && tag !== 'CH2Cl') {
          tags.push(tag);
        }
      }
      return tags;
    });

    // Helper: detect alkene E/Z geometry from SMILES '/' and '\' markers around a C=C bond (u, v)
    const detectAlkeneGeometry = (u, v) => {
      const getDir = (center, other) => {
        for (const e of info[center].nbs) {
          if (e.to === other || !e.stereo) continue;
          // In OpenSMILES, a '/' written before `center` (isForward=false) points from nb->center,
          // so relative to center->nb it has the opposite direction!
          const eff = e.isForward ? e.stereo : (e.stereo === '/' ? '\\' : '/');
          return eff;
        }
        return null;
      };
      const dU = getDir(u, v);
      const dV = getDir(v, u);
      if (!dU || !dV) return 'unspecified';
      // Same direction from both ends means substituents on same side (cis / Z); opposite means trans (E)!
      return dU === dV ? 'cis' : 'trans';
    };

    // Symmetric order-independent vicinal J(u, v) for any bonded pair of C-H atoms (fixes C07 & C08!)
    const symmetricVicinalJ = (u, v) => {
      const a = info[u], b = info[v];
      const isAldU = a.nbs.some((e) => info[e.to].el === 'O' && e.order === 2);
      const isAldV = b.nbs.some((e) => info[e.to].el === 'O' && e.order === 2);
      if (isAldU || isAldV) {
        // Aliphatic R-CHO 3J is ~2.9 Hz; conjugated =CH-CHO is ~7.7 Hz
        const other = isAldU ? b : a;
        return other.hyb === 'sp2' ? 7.7 : 2.9;
      }
      const edge = a.nbs.find((e) => e.to === v);
      if (edge && edge.order === 2) {
        const geom = detectAlkeneGeometry(u, v);
        if (geom === 'cis') return 9.6;
        return 15.2; // trans or default E
      }
      if (a.hyb === 'sp2' || b.hyb === 'sp2') return 6.8;
      const ewg = new Set(['OH', 'OR', 'OCOR', 'F', 'Cl', 'Br']);
      const hasEwg = preAlphaTags[u].some((t) => ewg.has(t)) || preAlphaTags[v].some((t) => ewg.has(t));
      return hasEwg ? 6.6 : 7.1;
    };

    const mergeCoupling = (list, jVal, nCount) => {
      const same = list.find((c) => Math.abs(c.j - jVal) < 0.35);
      if (same) same.n += nCount;
      else list.push({ j: jVal, n: nCount });
    };

    // ------------------- 1H Predictions (grouped by symmetry class) -------------------
    const hBySym = new Map();
    const extraSplitEntries = []; // For chemically distinct terminal =CH2 cis/trans protons
    for (const a of info) {
      if (a.hCount === 0) continue;
      let dH = 1.2;
      let env = '脂肪质子';
      let exchangeable = false;
      const couplings = [];

      const isDMSO = solv === 'DMSO';
      if (a.el === 'O') {
        exchangeable = true;
        const pNb = a.nbs[0] ? info[a.nbs[0].to] : null;
        if (pNb && pNb.el === 'C' && pNb.nbs.some((e) => info[e.to].el === 'O' && e.order === 2)) {
          dH = isDMSO ? 12.1 : 11.4; env = '羧酸活泼氢 –COOH (D₂O 可交换)';
        } else if (pNb && pNb.aromRingIdx >= 0) {
          dH = isDMSO ? 9.2 : 5.6; env = '酚羟基 Ar–OH (D₂O 可交换)';
        } else {
          dH = isDMSO ? 4.6 : 2.6; env = '醇羟基 R–OH (D₂O 可交换)';
        }
      } else if (a.el === 'N') {
        exchangeable = true;
        const pNb = a.nbs[0] ? info[a.nbs[0].to] : null;
        if (pNb && pNb.el === 'C' && pNb.nbs.some((e) => info[e.to].el === 'O' && e.order === 2)) {
          dH = isDMSO ? 9.7 : 7.4; env = '酰胺质子 –CONH– (D₂O 可交换)';
        } else if (pNb && pNb.aromRingIdx >= 0) {
          dH = isDMSO ? 5.3 : 4.0; env = '芳胺质子 Ar–NH (D₂O 可交换)';
        } else {
          dH = isDMSO ? 2.4 : 1.8; env = '脂肪胺质子 R–NH (D₂O 可交换)';
        }
      } else if (a.el === 'S') {
        exchangeable = true;
        dH = 1.6; env = '巯基 –SH';
      } else if (a.el === 'C') {
        if (aromShiftMap[a.idx]) {
          dH = aromShiftMap[a.idx].dH;
          env = '芳环质子 Ar–H';
          const ar = aromRings[a.aromRingIdx];
          const pos = ar.atoms.indexOf(a.idx);
          const hasN = ar.atoms.some((id) => info[id].el === 'N');
          let nOrtho = 0, nMeta = 0;
          for (let j = 0; j < ar.size; j++) {
            const oid = ar.atoms[j];
            if (oid === a.idx || info[oid].el !== 'C' || info[oid].hCount === 0) continue;
            if (info[oid].symClass === a.symClass) continue;
            const dist = Math.min((pos - j + ar.size) % ar.size, (j - pos + ar.size) % ar.size);
            if (dist === 1) nOrtho++;
            else if (dist === 2 && ar.size === 6) nMeta++;
          }
          if (nOrtho > 0) couplings.push({ j: ar.size === 5 ? 3.2 : hasN ? 6.5 : 8.2, n: nOrtho });
          if (nMeta > 0) couplings.push({ j: 2.0, n: nMeta });
        } else if (a.nbs.some((e) => info[e.to].el === 'O' && e.order === 2)) {
          // Check formate ester H-COOR / formic acid H-COOH / formamide H-CON< BEFORE aldehyde -CHO!
          const singleO = a.nbs.find((e) => info[e.to].el === 'O' && e.order === 1);
          const hasN = a.nbs.some((e) => info[e.to].el === 'N');
          if (singleO) {
            dH = 8.05;
            env = info[singleO.to].hCount >= 1 ? '甲酸质子 H–COOH' : '甲酸酯质子 H–COOR';
          } else if (hasN) {
            dH = 8.02;
            env = '甲酰胺质子 H–CON<';
          } else {
            const isAromAld = a.nbs.some((e) => info[e.to].aromRingIdx >= 0);
            const isEnal = !isAromAld && a.nbs.some((e) => info[e.to].el === 'C' && info[e.to].hyb === 'sp2');
            dH = isAromAld ? 9.90 : isEnal ? 9.70 : 9.76;
            env = '醛基质子 –CHO';
            for (const e of a.nbs) {
              if (info[e.to].el === 'C' && info[e.to].hCount > 0) {
                mergeCoupling(couplings, symmetricVicinalJ(a.idx, e.to), info[e.to].hCount);
              }
            }
          }
        } else if (a.hyb === 'sp') {
          dH = 2.45; env = '端炔质子 ≡C–H (三键各向异性屏蔽)';
        } else if (a.hyb === 'sp2') {
          // Vinylic =C-H (Pascual-Meier-Simon) with consistent terminal =CH2 cis/trans splitting (fixes C08!)
          const dblNb = a.nbs.find((e) => e.order === 2 && info[e.to].el === 'C');
          if (a.hCount === 2 && dblNb && info[dblNb.to].hCount === 1) {
            // Terminal =CH2 coupled to monosubstituted =CH-R: split into distinct Ha (trans) and Hb (cis)
            const partner = info[dblNb.to];
            const extSub = partner.nbs.find((e) => e.to !== a.idx);
            const tag = extSub ? classifySubstituent(dblNb.to, extSub.to, info) : 'R';
            const v = VINYL_H[tag] || VINYL_H.R;
            const dTrans = Math.max(0.1, Math.min(13.0, Math.round((5.25 + v.trans) * 100) / 100));
            const dCis = Math.max(0.1, Math.min(13.0, Math.round((5.25 + v.cis) * 100) / 100));
            extraSplitEntries.push({
              atomIds: [a.idx],
              shift: dCis,
              protons: 1,
              couplings: [{ j: 16.5, n: 1 }, { j: 1.8, n: 1 }],
              multText: 'dd',
              exchangeable: false,
              env: '端烯质子 =CH₂ (顺位取代基 / 反式 ³J)',
              lw: 0.9
            });
            extraSplitEntries.push({
              atomIds: [a.idx],
              shift: dTrans,
              protons: 1,
              couplings: [{ j: 10.2, n: 1 }, { j: 1.8, n: 1 }],
              multText: 'dd',
              exchangeable: false,
              env: '端烯质子 =CH₂ (反位取代基 / 顺式 ³J)',
              lw: 0.9
            });
            continue;
          }

          dH = 5.25;
          env = '烯烃质子 C=C–H';
          for (const e of a.nbs) {
            if (dblNb && e.to === dblNb.to) continue;
            const tag = classifySubstituent(a.idx, e.to, info);
            const v = VINYL_H[tag] || VINYL_H.R;
            dH += v.gem;
            if (info[e.to].el === 'C' && info[e.to].hCount > 0 && info[e.to].symClass !== a.symClass) {
              mergeCoupling(couplings, symmetricVicinalJ(a.idx, e.to), info[e.to].hCount);
            }
          }
          if (dblNb) {
            const partner = info[dblNb.to];
            const extSubs = partner.nbs.filter((e) => e.to !== a.idx);
            const geom = detectAlkeneGeometry(a.idx, dblNb.to);
            extSubs.forEach((e, si) => {
              const tag = classifySubstituent(dblNb.to, e.to, info);
              const v = VINYL_H[tag] || VINYL_H.R;
              if (extSubs.length === 1 && geom === 'cis') dH += v.trans;
              else dH += si === 0 ? v.cis : v.trans;
            });
            if (partner.hCount > 0 && partner.symClass !== a.symClass) {
              if (partner.hCount === 1) {
                mergeCoupling(couplings, symmetricVicinalJ(a.idx, dblNb.to), 1);
              } else {
                couplings.push({ j: 16.5, n: 1 });
                couplings.push({ j: 10.2, n: 1 });
              }
            }
          }
        } else {
          // Aliphatic sp3 C-H (Shoolery / Pretsch additive + 2nd-sphere conjugation/anisotropy corrections)
          dH = a.hCount === 4 ? 0.23 : a.hCount === 3 ? 0.86 : a.hCount === 2 ? 1.25 : 1.52;
          const alphaTags = preAlphaTags[a.idx].slice();
          for (const e of a.nbs) {
            const tag = classifySubstituent(a.idx, e.to, info);
            if (tag === 'CH3' || tag === 'R' || tag === 'CH2OH' || tag === 'CH2Cl') {
              // Beta substituents on neighboring sp3 carbon (now properly catches CH2OH/CH2Cl for ethanol/chloroethane!)
              for (const e2 of info[e.to].nbs) {
                if (e2.to === a.idx) continue;
                const tag2 = classifySubstituent(e.to, e2.to, info);
                dH += (BETA_H[tag2] || 0);
              }
            }
            // Symmetric order-independent vicinal 3J couplings
            if (info[e.to].el === 'C' && info[e.to].hCount > 0 && info[e.to].symClass !== a.symClass) {
              mergeCoupling(couplings, symmetricVicinalJ(a.idx, e.to), info[e.to].hCount);
            }
          }
          // Apply largest-first α-increments with Pretsch/Curphy-Morrison saturation for di/tri-substituted C-H
          alphaTags.sort((x, y) => (ALPHA_H[y] || 0) - (ALPHA_H[x] || 0));
          const hasAllylicHet = a.hCount === 2 && (alphaTags.includes('OH') || alphaTags.includes('OR')) && alphaTags.includes('alkene');
          alphaTags.forEach((tag, ti) => {
            const inc = ALPHA_H[tag] || 0;
            const isMethineHet = a.hCount === 1 && (tag === 'OH' || tag === 'OR' || tag === 'NH2' || tag === 'NHR' || tag === 'NR2');
            if (ti === 0) dH += inc * (isMethineHet ? 0.85 : 1.0);
            else if (ti === 1) dH += inc * (a.hCount === 1 ? 0.60 : hasAllylicHet ? 0.56 : 0.82);
            else dH += inc * (a.hCount === 1 ? 0.36 : 0.65);
          });

          // 2nd-sphere physical corrections:
          for (const e of a.nbs) {
            const nb = info[e.to];
            if (nb.aromRingIdx >= 0 && aromRingSubs[nb.aromRingIdx]) {
              const ar = aromRings[nb.aromRingIdx];
              const subs = aromRingSubs[nb.aromRingIdx];
              const pos = ar.atoms.indexOf(nb.idx);
              if (pos >= 0 && ar.size === 6) {
                for (const off of [1, 5]) {
                  const oSub = subs[(pos + off) % 6];
                  if (oSub === 'NO2') dH += 0.24;
                  else if (oSub === 'CHO' || oSub === 'COCH3' || oSub === 'COOCH3' || oSub === 'COOH') dH += 0.16;
                }
              }
            }
            if (nb.el === 'O' && nb.nbs.length === 2) {
              const otherO = nb.nbs.find((x) => x.to !== a.idx);
              const arC = otherO ? info[otherO.to] : null;
              if (arC && arC.aromRingIdx >= 0 && aromRingSubs[arC.aromRingIdx]) {
                const ar = aromRings[arC.aromRingIdx];
                const subs = aromRingSubs[arC.aromRingIdx];
                const pos = ar.atoms.indexOf(arC.idx);
                if (pos >= 0 && ar.size === 6) {
                  const hasRingEWG = [1, 3, 5].some((off) => ['CHO', 'NO2', 'COOCH3', 'COOH', 'COCH3', 'CN'].includes(subs[(pos + off) % 6]));
                  if (hasRingEWG) dH += 0.14;
                }
              } else if (arC && arC.el === 'C' && arC.nbs.some((x) => info[x.to].el === 'O' && x.order === 2)) {
                if (arC.nbs.some((x) => info[x.to].aromRingIdx >= 0)) dH += 0.18;
              }
            }
            if (nb.el === 'C' && nb.nbs.some((x) => info[x.to].el === 'O' && x.order === 2)) {
              const alphaC = nb.nbs.find((x) => x.to !== a.idx && info[x.to].el === 'C' && info[x.to].hyb === 'sp3');
              if (alphaC && info[alphaC.to].nbs.some((y) => y.to !== nb.idx && info[y.to].el === 'C' && info[y.to].nbs.some((z) => info[z.to].el === 'O' && z.order === 2))) {
                dH += 0.15;
              }
            }
          }

          const in3Ring = a.rings.some((rIdx) => rings[rIdx].length === 3);
          if (in3Ring) dH = Math.max(0.2, dH - 0.85);
          const in6SatRing = a.rings.some((rIdx) => rings[rIdx].length === 6) && a.aromRingIdx < 0;
          if (in6SatRing && a.hCount === 1 && alphaTags.includes('OH')) dH -= 0.22;
          env = alphaTags.length ? `饱和 C–H (α-${alphaTags[0]})` : a.hCount === 4 ? '甲烷 CH₄' : a.hCount === 3 ? '饱和甲基 –CH₃' : a.hCount === 2 ? '饱和亚甲基 –CH₂–' : '饱和次甲基 >CH–';
        }
      }

      dH = Math.max(0.1, Math.min(13.0, Math.round(dH * 100) / 100));

      const multText = (() => {
        if (exchangeable) return 'br s';
        if (!couplings.length) return 's';
        if (couplings.length === 1) {
          const map = { 1: 'd', 2: 't', 3: 'q', 4: 'quint', 5: 'sext', 6: 'sept' };
          return map[couplings[0].n] || 'm';
        }
        if (couplings.length === 2 && couplings[0].n === 1 && couplings[1].n === 1) return 'dd';
        if (couplings.length === 2 && couplings[0].n === 1 && couplings[1].n === 2) return 'dt';
        if (couplings.length === 2 && couplings[0].n === 2 && couplings[1].n === 1) return 'td';
        return 'm';
      })();

      if (!hBySym.has(a.symClass)) {
        hBySym.set(a.symClass, {
          atomIds: [a.idx],
          shift: dH,
          protons: a.hCount,
          couplings,
          multText,
          exchangeable,
          env,
          lw: exchangeable ? 2.4 : 0.9
        });
      } else {
        const g = hBySym.get(a.symClass);
        g.atomIds.push(a.idx);
        g.protons += a.hCount;
      }
    }

    const peaks1H = Array.from(hBySym.values())
      .concat(extraSplitEntries)
      .sort((a, b) => b.shift - a.shift)
      .map((g, i) => ({
        id: `H${i + 1}`,
        label: g.atomIds.map((id) => `${info[id].el}${id + 1}`).join('/'),
        ...g
      }));

    return {
      empty: false,
      formula,
      omega: ihdRes.omega || 0,
      exactMass: ihdRes.exactMass || 0,
      totalH: counts.H,
      totalC: counts.C,
      peaks1H,
      peaks13C,
      freqMHz: fMHz
    };
  };

  /**
   * Compare Predicted 1H NMR peaks against a loaded Real Experimental 1H spectrum's multiplets!
   * Uses capacity-constrained minimum-cost matching (preventing e.g. 9H from being explained by a single 1H peak!),
   * uncapped MAE, and reports both predicted proton coverage AND experimental integral explanation rate.
   */
  Pred.comparePredictedToReal = function (predResult, realAnalysis, realIntegrals) {
    if (!predResult || predResult.empty || !realAnalysis || !realAnalysis.multiplets.length) {
      return null;
    }
    const predGroups = predResult.peaks1H.filter((p) => !p.exchangeable);
    const hasRealInt = Array.isArray(realIntegrals) && realIntegrals.length === realAnalysis.multiplets.length;
    const expGroups = realAnalysis.multiplets.map((m, i) => ({
      idx: i,
      id: m.id,
      ppm: m.centerPpm,
      intH: hasRealInt ? realIntegrals[i].relIntegral : 1,
      mult: m.multCode
    }));

    if (!predGroups.length) {
      return {
        mae: null,
        coverage: null,
        expExplainedPct: 0,
        verdict: '无非交换质子可供 1H 谱比对 (N/A)',
        badge: 'tag-amber',
        rows: []
      };
    }

    const majorExp = hasRealInt ? expGroups.filter((eg) => eg.intH >= 0.35) : expGroups;
    const pool = majorExp.length ? majorExp : expGroups;

    // Integral capacity per experimental multiplet: allows genuine overlapping peaks (e.g. 6H = 3H+3H)
    // while strictly preventing a 1H peak from absorbing 9H of predicted protons!
    const remCap = new Map();
    const usedByExp = new Map();
    for (const eg of expGroups) {
      const cap = hasRealInt ? Math.max(0.65, eg.intH * 1.45 + 0.35) : Infinity;
      remCap.set(eg.id, cap);
      usedByExp.set(eg.id, 0);
    }

    // Build all candidate (predIdx, expObj, diff) pairs and greedily assign globally closest pairs within capacity
    const candPairs = [];
    predGroups.forEach((pg, pi) => {
      for (const eg of pool) {
        candPairs.push({ pi, eg, diff: Math.abs(pg.shift - eg.ppm), minor: false });
      }
      if (pool.length < expGroups.length) {
        for (const eg of expGroups) {
          if (!pool.includes(eg)) {
            candPairs.push({ pi, eg, diff: Math.abs(pg.shift - eg.ppm), minor: true });
          }
        }
      }
    });
    candPairs.sort((a, b) => (a.minor !== b.minor ? (a.minor ? 1 : -1) : a.diff - b.diff));

    const assigned = new Array(predGroups.length).fill(null);
    for (const cp of candPairs) {
      if (assigned[cp.pi]) continue;
      if (cp.diff > 0.45) continue;
      const pg = predGroups[cp.pi];
      const avail = remCap.get(cp.eg.id);
      if (avail >= pg.protons * 0.65) {
        assigned[cp.pi] = { eg: cp.eg, diff: cp.diff, ok: true };
        remCap.set(cp.eg.id, Math.max(0, avail - pg.protons));
        usedByExp.set(cp.eg.id, (usedByExp.get(cp.eg.id) || 0) + pg.protons);
      }
    }

    let weightedErr = 0;
    let totalPredH = 0;
    let matchedH = 0;
    const rows = predGroups.map((pg, pi) => {
      totalPredH += pg.protons;
      const hit = assigned[pi];
      if (hit) {
        matchedH += pg.protons;
        weightedErr += hit.diff * pg.protons;
        return {
          predId: pg.id,
          label: pg.label,
          predPpm: pg.shift,
          protons: pg.protons,
          expId: hit.eg.id,
          expPpm: hit.eg.ppm,
          diffPpm: hit.diff,
          ok: true
        };
      }
      // Unmatched (either outside 0.45 ppm or experimental peak integral capacity exhausted): find nearest for uncapped error
      let nearest = null;
      let bestDiff = Infinity;
      for (const eg of expGroups) {
        const d = Math.abs(pg.shift - eg.ppm);
        if (d < bestDiff) { bestDiff = d; nearest = eg; }
      }
      if (nearest) weightedErr += bestDiff * pg.protons;
      return {
        predId: pg.id,
        label: pg.label,
        predPpm: pg.shift,
        protons: pg.protons,
        expId: nearest ? `${nearest.id} (未匹配)` : '—',
        expPpm: nearest ? nearest.ppm : null,
        diffPpm: nearest ? bestDiff : null,
        ok: false
      };
    });

    const mae = totalPredH > 0 ? weightedErr / totalPredH : null;
    const coverage = totalPredH > 0 ? (matchedH / totalPredH) * 100 : null;

    // Experimental integral explanation rate (fraction of major experimental integral explained by matched protons)
    const totalMajorExpH = pool.reduce((s, eg) => s + Math.max(0, eg.intH), 0);
    const explainedExpH = pool.reduce((s, eg) => s + Math.min(Math.max(0, eg.intH), usedByExp.get(eg.id) || 0), 0);
    const expExplainedPct = totalMajorExpH > 0 ? (explainedExpH / totalMajorExpH) * 100 : 0;

    let verdict = '结构与实测谱图存在较大偏差（建议核查骨架、取代基或积分容量）';
    let badge = 'tag-red';
    if (mae !== null && mae <= 0.25 && coverage >= 85 && (!hasRealInt || expExplainedPct >= 55)) {
      verdict = '高度吻合（预测峰位与实测主信号在积分容量约束下一致，MAE ≤ 0.25 ppm）';
      badge = 'tag-green';
    } else if (mae !== null && mae <= 0.50 && coverage >= 65) {
      verdict = '基本吻合（大部分特征峰匹配，局部受溶剂/立体构象或重叠影响）';
      badge = 'tag-amber';
    }

    return { mae, coverage, expExplainedPct, verdict, badge, rows };
  };

  // Curated Research Molecule Templates for Quick Testing in the Structure Sketcher
  NMR.SKETCH_TEMPLATES = [
    { id: 'geraniol',     name: '香叶醇 Geraniol (可与实测谱比对)',          smiles: 'CC(=CCCC(=CCO)C)C' },
    { id: 'menthol',      name: '薄荷醇 L-Menthol (可与实测谱比对)',         smiles: 'CC1CCC(C(C)C)C(O)C1' },
    { id: 'isoleucine',   name: 'L-异亮氨酸 Isoleucine (可与实测谱比对)',     smiles: 'CCC(C)C(N)C(=O)O' },
    { id: 'anthranilate', name: '邻氨基苯甲酸甲酯 (可与实测谱比对)',          smiles: 'COC(=O)c1ccccc1N' },
    { id: 'eaa',          name: '乙酰乙酸乙酯 (可与实测谱比对)',              smiles: 'CC(=O)CC(=O)OCC' },
    { id: 'bda',          name: '苯甲醛二甲缩醛 (可与实测谱比对)',            smiles: 'COC(OC)c1ccccc1' },
    { id: 'nitrotol',     name: '邻硝基甲苯 2-Nitrotoluene (可与实测谱比对)', smiles: 'Cc1ccccc1[N+](=O)[O-]' },
    { id: 'anisaldehyde', name: '对甲氧基苯甲醛 (II+III类苯环)',             smiles: 'COc1ccc(C=O)cc1' },
    { id: 'aspirin',      name: '阿司匹林 Aspirin (邻位二取代苯)',         smiles: 'CC(=O)Oc1ccccc1C(=O)O' },
    { id: 'ibuprofen',    name: '布洛芬 Ibuprofen (芳环+异丁基+丙酸)',     smiles: 'CC(C)Cc1ccc(C(C)C(=O)O)cc1' },
    { id: 'ethylbut',     name: '丁酸乙酯 Ethyl Butyrate',                smiles: 'CCCC(=O)OCC' },
    { id: 'paracetamol',  name: '对乙酰氨基酚 Paracetamol',               smiles: 'CC(=O)Nc1ccc(O)cc1' },
    { id: 'pyridine_3c',  name: '烟酸甲酯 (吡啶杂环)',                     smiles: 'COC(=O)c1cccnc1' },
    { id: 'cinnamald',    name: '反式肉桂醛 (苯环+共轭烯醛)',              smiles: 'O=CC=Cc1ccccc1' }
  ];
})(window);
