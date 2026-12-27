/**
 * mol-editor.js
 * Zero-dependency interactive 2D Chemical Structure Sketcher + SMILES Parser + Layout Engine
 * for the Research NMR Workbench.
 *
 * Capabilities:
 *  - Interactive Canvas 2D sketcher: draw bonds, cycle bond orders (1/2/3), change elements
 *    (C, N, O, S, F, Cl, Br, I, P), stamp rings (benzene, cyclohexane, cyclopentane, pyridine, furan),
 *    quick-attach functional groups (-OH, -OCH3, -CHO, -COOH, -COCH3, -COOCH3, -NH2, -NO2, -CN),
 *    eraser, undo stack, auto-center, and live hover/selection atom highlighting!
 *  - Clean SMILES parser + 2D coordinate generator so users can paste SMILES or pick research templates.
 */
(function (global) {
  'use strict';

  const NMR = (global.NMR = global.NMR || {});

  const VALENCE = { C: 4, N: 3, O: 2, S: 2, P: 3, F: 1, Cl: 1, Br: 1, I: 1, H: 1 };
  const ELEM_COLOR = {
    C: '#334155', N: '#2563eb', O: '#dc2626', S: '#ca8a04',
    P: '#ea580c', F: '#16a34a', Cl: '#15803d', Br: '#9a3412', I: '#7e22ce'
  };
  const BOND_LEN = 46;

  // ---------------------------------------------------------------------------
  // 1. Strict SMILES Parser + Valence-Aware Kekulization + 2D Layout Generator
  // ---------------------------------------------------------------------------
  function parseBracketAtom(inside) {
    // OpenSMILES bracket atom: [isotope? symbol chiral? hcount? charge? (:class)?]
    const m = inside.match(/^(\d+)?(Cl|Br|[BCNOPSFIH]|[cnos])(?:@{1,2})?(H\d*)?([+-]\d*|\+\+|--)?(?::\d+)?$/);
    if (!m) throw new Error(`不支持或非法的方括号原子 [${inside}]`);
    const isotope = m[1] ? parseInt(m[1], 10) : null;
    const rawSym = m[2];
    const aromatic = rawSym === rawSym.toLowerCase();
    const el = rawSym.length === 2 ? rawSym[0].toUpperCase() + rawSym[1].toLowerCase() : rawSym.toUpperCase();
    let explicitH = 0;
    if (m[3]) {
      explicitH = m[3].length === 1 ? 1 : parseInt(m[3].slice(1), 10);
    }
    let formalCharge = 0;
    if (m[4]) {
      const c = m[4];
      if (c === '+') formalCharge = 1;
      else if (c === '-') formalCharge = -1;
      else if (c === '++') formalCharge = 2;
      else if (c === '--') formalCharge = -2;
      else formalCharge = (c[0] === '+' ? 1 : -1) * parseInt(c.slice(1), 10);
    }
    return { el, aromatic, isotope, explicitH, formalCharge, bracket: true };
  }

  function parseSMILES(smiles) {
    const s = (smiles || '').trim();
    if (!s) throw new Error('请输入有效 SMILES 字符串');
    if (s.includes('.')) {
      throw new Error('当前结构预测器仅支持单分子连通 SMILES，暂不支持含 "." 的多组分/盐类混合物。');
    }

    const atoms = [];
    const bonds = [];
    const stack = [];
    const ringOpen = {};

    let prevIdx = -1;
    let nextOrder = 1;
    let explicitBond = false;
    let nextStereo = null;
    let i = 0;

    const addAtom = (el, aromatic, extra) => {
      const idx = atoms.length;
      const info = Object.assign(
        { id: idx, el, aromatic: !!aromatic, formalCharge: 0, explicitH: null, isotope: null, bracket: false, x: 0, y: 0 },
        extra || {}
      );
      atoms.push(info);
      if (prevIdx >= 0) {
        let ord = nextOrder;
        if (!explicitBond && aromatic && atoms[prevIdx].aromatic) ord = 1.5;
        bonds.push({ a: prevIdx, b: idx, order: ord, stereo: nextStereo });
      } else if (explicitBond) {
        throw new Error('SMILES 开头存在悬空键符号');
      }
      prevIdx = idx;
      nextOrder = 1;
      explicitBond = false;
      nextStereo = null;
      return idx;
    };

    while (i < s.length) {
      const ch = s[i];
      if (ch === ' ') { i++; continue; }
      if (ch === '(') {
        if (prevIdx < 0) throw new Error('SMILES 分支 "(" 缺少前导原子');
        stack.push(prevIdx);
        i++;
      } else if (ch === ')') {
        if (!stack.length) throw new Error('SMILES 括号不匹配：多余的 ")"');
        if (explicitBond) throw new Error('SMILES 分支末尾存在悬空键符号');
        prevIdx = stack.pop();
        nextOrder = 1;
        explicitBond = false;
        nextStereo = null;
        i++;
      } else if (ch === '=') {
        nextOrder = 2; explicitBond = true; i++;
      } else if (ch === '#') {
        nextOrder = 3; explicitBond = true; i++;
      } else if (ch === '-') {
        nextOrder = 1; explicitBond = true; i++;
      } else if (ch === ':') {
        nextOrder = 1.5; explicitBond = true; i++;
      } else if (ch === '/' || ch === '\\') {
        nextStereo = ch; i++;
      } else if ((ch >= '0' && ch <= '9') || ch === '%') {
        let num = ch;
        if (ch === '%') {
          if (i + 2 >= s.length || !/^\d\d$/.test(s.slice(i + 1, i + 3))) {
            throw new Error('SMILES 双位数环编号 "%nn" 格式错误');
          }
          num = s.slice(i + 1, i + 3);
          i += 3;
        } else {
          i++;
        }
        if (prevIdx < 0) throw new Error(`SMILES 环编号 ${num} 缺少前导原子`);
        if (ringOpen[num] !== undefined) {
          const open = ringOpen[num];
          if (open.atom === prevIdx) throw new Error(`SMILES 环编号 ${num} 不能自环连接到同一原子`);
          if (open.explicit && explicitBond && open.order !== nextOrder) {
            throw new Error(`SMILES 环编号 ${num} 两端指定的键级冲突`);
          }
          let ord = open.explicit ? open.order : explicitBond ? nextOrder : 1;
          if (!open.explicit && !explicitBond && atoms[open.atom].aromatic && atoms[prevIdx].aromatic) {
            ord = 1.5;
          }
          bonds.push({ a: open.atom, b: prevIdx, order: ord, stereo: open.stereo || nextStereo });
          delete ringOpen[num];
          nextOrder = 1;
          explicitBond = false;
          nextStereo = null;
        } else {
          // OpenSMILES: bond order preceding ring-open digit belongs to the ring-closure edge!
          ringOpen[num] = { atom: prevIdx, order: nextOrder, explicit: explicitBond, stereo: nextStereo };
          nextOrder = 1;
          explicitBond = false;
          nextStereo = null;
        }
      } else if (ch === '[') {
        const end = s.indexOf(']', i);
        if (end < 0) throw new Error('SMILES 方括号未闭合');
        const inside = s.slice(i + 1, end);
        const parsed = parseBracketAtom(inside);
        addAtom(parsed.el, parsed.aromatic, parsed);
        i = end + 1;
      } else if (ch === 'C' && s[i + 1] === 'l') {
        addAtom('Cl', false); i += 2;
      } else if (ch === 'B' && s[i + 1] === 'r') {
        addAtom('Br', false); i += 2;
      } else if ('CNOSPFIB'.includes(ch)) {
        addAtom(ch, false); i++;
      } else if ('cnos'.includes(ch)) {
        addAtom(ch.toUpperCase(), true); i++;
      } else {
        throw new Error(`SMILES 含有不支持字符 "${ch}"`);
      }
    }

    if (stack.length > 0) {
      throw new Error('SMILES 存在未闭合的分支括号 "("');
    }
    const unclosedRings = Object.keys(ringOpen);
    if (unclosedRings.length > 0) {
      throw new Error(`SMILES 存在未闭合的环编号: ${unclosedRings.join(', ')}`);
    }
    if (explicitBond) {
      throw new Error('SMILES 末尾存在悬空键符号');
    }
    if (!atoms.length) {
      throw new Error('SMILES 未包含任何有效原子');
    }

    // Valence-aware Kekulization of aromatic rings (handles benzene, pyridine, furan, thiophene, pyrrole, indole!)
    kekulizeAromatic(atoms, bonds);
    // Generate clean 2D coordinates
    layoutMolecule2D(atoms, bonds);
    return { atoms, bonds };
  }

  function kekulizeAromatic(atoms, bonds) {
    const aromBondIndices = [];
    for (let i = 0; i < bonds.length; i++) {
      if (bonds[i].order === 1.5) aromBondIndices.push(i);
    }
    if (!aromBondIndices.length) return;

    // Count non-aromatic bond order + explicit H on each atom
    const nonAromOrder = new Array(atoms.length).fill(0);
    const aromDeg = new Array(atoms.length).fill(0);
    for (const b of bonds) {
      if (b.order === 1.5) {
        aromDeg[b.a]++;
        aromDeg[b.b]++;
      } else {
        nonAromOrder[b.a] += b.order;
        nonAromOrder[b.b] += b.order;
      }
    }

    // Determine which aromatic atoms need a pi double bond in Kekulé form:
    // - Neutral aromatic O/S (furan/thiophene) donate a lone pair -> 0 double bonds
    // - Pyrrole-like [nH] or 3-connected neutral aromatic N -> 0 double bonds
    // - Aromatic C (unless carbonyl C=O already has exocyclic double bond) and pyridine-like 2-connected N -> 1 double bond
    const needsDouble = new Set();
    for (let i = 0; i < atoms.length; i++) {
      if (aromDeg[i] === 0) continue;
      const a = atoms[i];
      if ((a.el === 'O' || a.el === 'S') && a.formalCharge === 0) continue;
      if (a.el === 'N' && a.formalCharge === 0) {
        const totalSingle = aromDeg[i] + nonAromOrder[i] + (a.explicitH || 0);
        if (totalSingle >= 3) continue; // pyrrole / N-substituted pyrrole
      }
      if (a.el === 'C' && nonAromOrder[i] >= 2) continue; // e.g. pyridone C=O
      needsDouble.add(i);
    }

    // Candidate aromatic bonds whose BOTH endpoints require a double bond
    const candEdges = aromBondIndices.filter((bi) => needsDouble.has(bonds[bi].a) && needsDouble.has(bonds[bi].b));
    const nodeList = Array.from(needsDouble);
    const adj = new Map(nodeList.map((u) => [u, []]));
    for (const bi of candEdges) {
      const b = bonds[bi];
      adj.get(b.a).push({ to: b.b, bi });
      adj.get(b.b).push({ to: b.a, bi });
    }

    // Backtracking perfect matching on aromatic subgraph (fast for all organic ring systems)
    const matched = new Set();
    const chosenBonds = new Set();
    const solve = () => {
      // Pick unmatched node with fewest available neighbors (MRV heuristic)
      let pick = -1;
      let minDeg = Infinity;
      for (const u of nodeList) {
        if (matched.has(u)) continue;
        let d = 0;
        for (const e of adj.get(u)) if (!matched.has(e.to)) d++;
        if (d === 0) return false;
        if (d < minDeg) { minDeg = d; pick = u; }
      }
      if (pick === -1) return true;
      matched.add(pick);
      for (const e of adj.get(pick)) {
        if (matched.has(e.to)) continue;
        matched.add(e.to);
        chosenBonds.add(e.bi);
        if (solve()) return true;
        chosenBonds.delete(e.bi);
        matched.delete(e.to);
      }
      matched.delete(pick);
      return false;
    };

    const ok = solve();
    if (!ok) {
      throw new Error('芳香环 Kekulization 失败：请检查杂原子氢数（如吡咯需写 [nH]）或芳香键价态。');
    }
    for (const bi of aromBondIndices) {
      bonds[bi].order = chosenBonds.has(bi) ? 2 : 1;
    }
  }

  function layoutMolecule2D(atoms, bonds) {
    const n = atoms.length;
    if (!n) return;
    const adj = Array.from({ length: n }, () => []);
    for (const b of bonds) {
      adj[b.a].push(b.b);
      adj[b.b].push(b.a);
    }

    // Detect small rings (size 3..7) via shortest path excluding edge
    const ringList = [];
    const ringKeySet = new Set();
    for (const b of bonds) {
      // BFS from b.a to b.b without using edge (b.a, b.b)
      const q = [[b.a]];
      const seen = new Set([b.a]);
      let found = null;
      while (q.length && !found) {
        const path = q.shift();
        const last = path[path.length - 1];
        if (path.length > 7) continue;
        for (const nb of adj[last]) {
          if (last === b.a && nb === b.b) continue;
          if (nb === b.b) {
            found = [...path, nb];
            break;
          }
          if (!seen.has(nb)) {
            seen.add(nb);
            q.push([...path, nb]);
          }
        }
      }
      if (found && found.length >= 3 && found.length <= 7) {
        const key = found.slice().sort((x, y) => x - y).join('-');
        if (!ringKeySet.has(key)) {
          ringKeySet.add(key);
          ringList.push(found);
        }
      }
    }

    const placed = new Set();

    // Place rings first (as regular polygons)
    for (const ring of ringList) {
      const k = ring.length;
      const already = ring.filter((id) => placed.has(id));
      if (already.length === 0) {
        const R = BOND_LEN / (2 * Math.sin(Math.PI / k));
        const cx = placed.size ? 180 : 0;
        const cy = 0;
        for (let i = 0; i < k; i++) {
          const ang = -Math.PI / 2 + (2 * Math.PI * i) / k;
          atoms[ring[i]].x = cx + R * Math.cos(ang);
          atoms[ring[i]].y = cy + R * Math.sin(ang);
          placed.add(ring[i]);
        }
      } else if (already.length === 2) {
        // Fused ring sharing an edge!
        const idx0 = ring.indexOf(already[0]);
        const idx1 = ring.indexOf(already[1]);
        if (Math.abs(idx0 - idx1) === 1 || Math.abs(idx0 - idx1) === k - 1) {
          const a = atoms[already[0]];
          const b = atoms[already[1]];
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy) || BOND_LEN;
          const R = len / (2 * Math.sin(Math.PI / k));
          const apothem = len / (2 * Math.tan(Math.PI / k));
          // Pick outward normal away from existing placed centroid
          let sumX = 0, sumY = 0;
          placed.forEach((p) => { sumX += atoms[p].x; sumY += atoms[p].y; });
          const avgX = sumX / placed.size, avgY = sumY / placed.size;
          let nx = -dy / len, ny = dx / len;
          if ((mx + nx * apothem - avgX) ** 2 + (my + ny * apothem - avgY) ** 2 <
              (mx - nx * apothem - avgX) ** 2 + (my - ny * apothem - avgY) ** 2) {
            nx = -nx; ny = -ny;
          }
          const cx = mx + nx * apothem;
          const cy = my + ny * apothem;
          const ang0 = Math.atan2(a.y - cy, a.x - cx);
          const ang1 = Math.atan2(b.y - cy, b.x - cx);
          let step = ((ang1 - ang0 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
          const dir = step >= 0 ? 1 : -1;
          const rot = idx1 === (idx0 + 1) % k ? dir : -dir;
          for (let j = 0; j < k; j++) {
            const rid = ring[(idx0 + j) % k];
            if (!placed.has(rid)) {
              const ang = ang0 + rot * j * (2 * Math.PI / k);
              atoms[rid].x = cx + R * Math.cos(ang);
              atoms[rid].y = cy + R * Math.sin(ang);
              placed.add(rid);
            }
          }
        }
      }
    }

    // BFS place remaining acyclic atoms cleanly at 120° zig-zag angles
    const queue = [];
    if (placed.size === 0) {
      atoms[0].x = 0;
      atoms[0].y = 0;
      placed.add(0);
    }
    placed.forEach((id) => queue.push(id));

    while (placed.size < n) {
      if (!queue.length) {
        const nextUnplaced = atoms.findIndex((_, idx) => !placed.has(idx));
        atoms[nextUnplaced].x = placed.size * 30;
        atoms[nextUnplaced].y = 0;
        placed.add(nextUnplaced);
        queue.push(nextUnplaced);
      }
      const u = queue.shift();
      const placedNbs = adj[u].filter((v) => placed.has(v));
      const unplacedNbs = adj[u].filter((v) => !placed.has(v));
      if (!unplacedNbs.length) continue;

      let baseAngle = 0;
      if (placedNbs.length === 1) {
        const p = atoms[placedNbs[0]];
        baseAngle = Math.atan2(atoms[u].y - p.y, atoms[u].x - p.x);
      } else if (placedNbs.length >= 2) {
        let vx = 0, vy = 0;
        for (const nb of placedNbs) {
          const dx = atoms[u].x - atoms[nb].x;
          const dy = atoms[u].y - atoms[nb].y;
          const l = Math.hypot(dx, dy) || 1;
          vx += dx / l; vy += dy / l;
        }
        baseAngle = Math.atan2(vy, vx);
      }

      const m = unplacedNbs.length;
      unplacedNbs.forEach((v, k) => {
        let ang;
        if (placedNbs.length === 0) {
          ang = (k * 2 * Math.PI) / Math.max(m, 3) - Math.PI / 6;
        } else if (m === 1) {
          // Check if triple bond -> linear 180°
          const isTriple = bonds.some(
            (b) => ((b.a === u && b.b === v) || (b.a === v && b.b === u)) && b.order === 3
          );
          if (isTriple) {
            ang = baseAngle;
          } else {
            // Alternate up/down for zig-zag alkane chains
            const sign = (u % 2 === 0 ? 1 : -1);
            const cand1 = baseAngle + sign * (Math.PI / 3);
            const cand2 = baseAngle - sign * (Math.PI / 3);
            // Pick angle farther from all existing atoms
            const score = (a) => {
              const nx = atoms[u].x + BOND_LEN * Math.cos(a);
              const ny = atoms[u].y + BOND_LEN * Math.sin(a);
              let minD = 1e9;
              placed.forEach((pid) => {
                if (pid !== u) minD = Math.min(minD, Math.hypot(nx - atoms[pid].x, ny - atoms[pid].y));
              });
              return minD;
            };
            ang = score(cand1) >= score(cand2) ? cand1 : cand2;
          }
        } else if (m === 2) {
          ang = baseAngle + (k === 0 ? Math.PI / 3 : -Math.PI / 3);
        } else {
          ang = baseAngle + ((k - (m - 1) / 2) * (2 * Math.PI)) / (m + 1);
        }
        atoms[v].x = atoms[u].x + BOND_LEN * Math.cos(ang);
        atoms[v].y = atoms[u].y + BOND_LEN * Math.sin(ang);
        placed.add(v);
        queue.push(v);
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Interactive 2D Molecular Sketcher Canvas Class
  // ---------------------------------------------------------------------------
  class MolSketcher {
    constructor(canvas, onChange, onHoverAtom) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.onChange = onChange;
      this.onHoverAtom = onHoverAtom;

      this.atoms = [];
      this.bonds = [];
      this.history = [];

      this.tool = 'bond'; // 'bond' | 'erase' | 'ring6-ar' | 'ring6' | 'ring5' | 'ring-pyr' | 'ring-fur' | 'fg-...'
      this.activeElement = 'C';
      this.bondOrder = 1;

      this.hoverAtom = -1;
      this.hoverBond = -1;
      this.highlightAtoms = new Set(); // externally highlighted from spectrum hover!
      this.dragFromAtom = -1;
      this.dragPos = null;
      this.panX = 0;
      this.panY = 0;

      this._bindEvents();
    }

    pushHistory() {
      this.history.push(JSON.stringify({ atoms: this.atoms, bonds: this.bonds }));
      if (this.history.length > 35) this.history.shift();
    }

    undo() {
      if (!this.history.length) return;
      const snap = JSON.parse(this.history.pop());
      this.atoms = snap.atoms;
      this.bonds = snap.bonds;
      this.render();
      if (this.onChange) this.onChange(this.getGraph());
    }

    clear() {
      this.pushHistory();
      this.atoms = [];
      this.bonds = [];
      this.highlightAtoms.clear();
      this.render();
      if (this.onChange) this.onChange(this.getGraph());
    }

    loadSMILES(smiles) {
      const parsed = parseSMILES(smiles);
      this.pushHistory();
      this.atoms = parsed.atoms;
      this.bonds = parsed.bonds;
      this.centerMolecule();
      this.render();
      if (this.onChange) this.onChange(this.getGraph());
    }

    centerMolecule() {
      const rect = this.canvas.getBoundingClientRect();
      const W = rect.width || 560;
      const H = rect.height || 340;
      if (!this.atoms.length) return;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const a of this.atoms) {
        if (a.x < minX) minX = a.x;
        if (a.x > maxX) maxX = a.x;
        if (a.y < minY) minY = a.y;
        if (a.y > maxY) maxY = a.y;
      }
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const spanX = Math.max(1, maxX - minX);
      const spanY = Math.max(1, maxY - minY);
      const pad = 42;
      const scale = Math.min(1.0, (W - 2 * pad) / spanX, (H - 2 * pad) / spanY);
      for (const a of this.atoms) {
        a.x = W / 2 + (a.x - cx) * scale;
        a.y = H / 2 + (a.y - cy) * scale;
      }
    }

    getGraph() {
      return {
        atoms: this.atoms.map((a, idx) => ({
          id: idx,
          el: a.el,
          aromatic: !!a.aromatic,
          formalCharge: a.formalCharge || 0,
          explicitH: a.explicitH !== undefined ? a.explicitH : null,
          isotope: a.isotope || null,
          bracket: !!a.bracket,
          x: a.x,
          y: a.y
        })),
        bonds: this.bonds.map((b) => ({ a: b.a, b: b.b, order: b.order, stereo: b.stereo || null }))
      };
    }

    setHighlightAtoms(atomIndices) {
      this.highlightAtoms = new Set(atomIndices || []);
      this.render();
    }

    _hitAtom(px, py) {
      let best = -1, bestD = 16;
      for (let i = 0; i < this.atoms.length; i++) {
        const d = Math.hypot(this.atoms[i].x - px, this.atoms[i].y - py);
        if (d < bestD) { bestD = d; best = i; }
      }
      return best;
    }

    _hitBond(px, py) {
      let best = -1, bestD = 9;
      for (let i = 0; i < this.bonds.length; i++) {
        const a = this.atoms[this.bonds[i].a];
        const b = this.atoms[this.bonds[i].b];
        const dx = b.x - a.x, dy = b.y - a.y;
        const l2 = dx * dx + dy * dy || 1;
        const t = Math.max(0.15, Math.min(0.85, ((px - a.x) * dx + (py - a.y) * dy) / l2));
        const d = Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
        if (d < bestD) { bestD = d; best = i; }
      }
      return best;
    }

    _findBond(i, j) {
      return this.bonds.findIndex((b) => (b.a === i && b.b === j) || (b.a === j && b.b === i));
    }

    _bestSproutAngle(atomIdx) {
      const a = this.atoms[atomIdx];
      const nbs = [];
      for (const b of this.bonds) {
        if (b.a === atomIdx) nbs.push(this.atoms[b.b]);
        else if (b.b === atomIdx) nbs.push(this.atoms[b.a]);
      }
      if (!nbs.length) return -Math.PI / 6;
      if (nbs.length === 1) {
        const base = Math.atan2(a.y - nbs[0].y, a.x - nbs[0].x);
        return base + Math.PI / 3;
      }
      let vx = 0, vy = 0;
      for (const nb of nbs) {
        const dx = a.x - nb.x, dy = a.y - nb.y;
        const l = Math.hypot(dx, dy) || 1;
        vx += dx / l; vy += dy / l;
      }
      return Math.atan2(vy, vx);
    }

    _stampRing(cx, cy, kind, attachAtomIdx, attachBondIdx) {
      this.pushHistory();
      const k = kind === 'ring5' || kind === 'ring-fur' ? 5 : 6;
      const isArom = kind === 'ring6-ar' || kind === 'ring-pyr' || kind === 'ring-fur';
      // Place heteroatom at vertex index 3 (pyridine) or 2 (furan) so BOTH single-atom attachment (ids[0]=C)
      // AND bond fusion (reusing ids[0], ids[1]=C-C) always preserve the heteroatom cleanly!
      const elems =
        kind === 'ring-pyr' ? ['C', 'C', 'C', 'N', 'C', 'C'] :
        kind === 'ring-fur' ? ['C', 'C', 'O', 'C', 'C'] :
        Array(k).fill('C');
      const orders =
        kind === 'ring6-ar' || kind === 'ring-pyr' ? [2, 1, 2, 1, 2, 1] :
        kind === 'ring-fur' ? [2, 1, 1, 2, 1] :
        Array(k).fill(1);

      const R = BOND_LEN / (2 * Math.sin(Math.PI / k));
      let ringCenterX = cx, ringCenterY = cy, startAng = -Math.PI / 2;
      let sharedAtom = -1;

      if (attachBondIdx >= 0) {
        // Fuse onto existing bond!
        const b = this.bonds[attachBondIdx];
        const a1 = this.atoms[b.a], a2 = this.atoms[b.b];
        const mx = (a1.x + a2.x) / 2, my = (a1.y + a2.y) / 2;
        const dx = a2.x - a1.x, dy = a2.y - a1.y;
        const len = Math.hypot(dx, dy) || BOND_LEN;
        const apothem = len / (2 * Math.tan(Math.PI / k));
        let nx = -dy / len, ny = dx / len;
        if ((mx + nx * apothem - cx) ** 2 + (my + ny * apothem - cy) ** 2 >
            (mx - nx * apothem - cx) ** 2 + (my - ny * apothem - cy) ** 2) {
          nx = -nx; ny = -ny;
        }
        ringCenterX = mx + nx * apothem;
        ringCenterY = my + ny * apothem;
        const ang1 = Math.atan2(a1.y - ringCenterY, a1.x - ringCenterX);
        const ang2 = Math.atan2(a2.y - ringCenterY, a2.x - ringCenterX);
        const diff = ((ang2 - ang1 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
        const dir = diff >= 0 ? 1 : -1;
        const ids = [b.a, b.b];
        for (let j = 2; j < k; j++) {
          const ang = ang1 + dir * j * (2 * Math.PI / k);
          ids.push(this.atoms.length);
          this.atoms.push({ id: this.atoms.length, el: elems[j], x: ringCenterX + R * Math.cos(ang), y: ringCenterY + R * Math.sin(ang) });
        }
        for (let j = 1; j < k; j++) {
          const u = ids[j], v = ids[(j + 1) % k];
          if (this._findBond(u, v) < 0) {
            let ord = 1;
            if (isArom) {
              if (kind === 'ring-fur') {
                // Never assign a double bond onto divalent furan O (ids[2])
                const elU = this.atoms[u].el, elV = this.atoms[v].el;
                ord = (elU === 'C' && elV === 'C' && j === 3) ? 2 : 1;
              } else {
                ord = b.order === 2 ? (j % 2 === 0 ? 2 : 1) : (j % 2 === 1 ? 2 : 1);
              }
            }
            this.bonds.push({ a: u, b: v, order: ord });
          }
        }
        this.render();
        if (this.onChange) this.onChange(this.getGraph());
        return;
      }

      if (attachAtomIdx >= 0) {
        const ang = this._bestSproutAngle(attachAtomIdx);
        const a = this.atoms[attachAtomIdx];
        // Connect ring via single bond to attachAtomIdx
        ringCenterX = a.x + (BOND_LEN + R) * Math.cos(ang);
        ringCenterY = a.y + (BOND_LEN + R) * Math.sin(ang);
        startAng = ang + Math.PI;
        sharedAtom = attachAtomIdx;
      }

      const ids = [];
      for (let i = 0; i < k; i++) {
        const ang = startAng + (2 * Math.PI * i) / k;
        ids.push(this.atoms.length);
        this.atoms.push({
          id: this.atoms.length,
          el: elems[i],
          x: ringCenterX + R * Math.cos(ang),
          y: ringCenterY + R * Math.sin(ang)
        });
      }
      for (let i = 0; i < k; i++) {
        this.bonds.push({ a: ids[i], b: ids[(i + 1) % k], order: orders[i] });
      }
      if (sharedAtom >= 0) {
        this.bonds.push({ a: sharedAtom, b: ids[0], order: 1 });
      }
      this.render();
      if (this.onChange) this.onChange(this.getGraph());
    }

    _attachFG(atomIdx, fgKind) {
      this.pushHistory();
      const a = this.atoms[atomIdx];
      const ang = this._bestSproutAngle(atomIdx);
      const addNode = (parentIdx, el, order, dAng) => {
        const p = this.atoms[parentIdx];
        const idx = this.atoms.length;
        this.atoms.push({ id: idx, el, x: p.x + BOND_LEN * Math.cos(dAng), y: p.y + BOND_LEN * Math.sin(dAng) });
        this.bonds.push({ a: parentIdx, b: idx, order });
        return idx;
      };

      if (fgKind === 'fg-OH') { addNode(atomIdx, 'O', 1, ang); }
      else if (fgKind === 'fg-OCH3') { const o = addNode(atomIdx, 'O', 1, ang); addNode(o, 'C', 1, ang + Math.PI / 3); }
      else if (fgKind === 'fg-NH2') { addNode(atomIdx, 'N', 1, ang); }
      else if (fgKind === 'fg-CHO') { const c = addNode(atomIdx, 'C', 1, ang); addNode(c, 'O', 2, ang + Math.PI / 3); }
      else if (fgKind === 'fg-COOH') {
        const c = addNode(atomIdx, 'C', 1, ang);
        addNode(c, 'O', 2, ang + Math.PI / 3);
        addNode(c, 'O', 1, ang - Math.PI / 3);
      } else if (fgKind === 'fg-COCH3') {
        const c = addNode(atomIdx, 'C', 1, ang);
        addNode(c, 'O', 2, ang + Math.PI / 3);
        addNode(c, 'C', 1, ang - Math.PI / 3);
      } else if (fgKind === 'fg-COOCH3') {
        const c = addNode(atomIdx, 'C', 1, ang);
        addNode(c, 'O', 2, ang + Math.PI / 3);
        const o = addNode(c, 'O', 1, ang - Math.PI / 3);
        addNode(o, 'C', 1, ang);
      } else if (fgKind === 'fg-NO2') {
        const n = addNode(atomIdx, 'N', 1, ang);
        addNode(n, 'O', 2, ang + Math.PI / 3);
        addNode(n, 'O', 2, ang - Math.PI / 3);
      } else if (fgKind === 'fg-CN') {
        const c = addNode(atomIdx, 'C', 1, ang);
        addNode(c, 'N', 3, ang);
      }
      this.render();
      if (this.onChange) this.onChange(this.getGraph());
    }

    _deleteAtom(idx) {
      this.pushHistory();
      this.atoms.splice(idx, 1);
      this.bonds = this.bonds
        .filter((b) => b.a !== idx && b.b !== idx)
        .map((b) => ({
          a: b.a > idx ? b.a - 1 : b.a,
          b: b.b > idx ? b.b - 1 : b.b,
          order: b.order
        }));
      this.hoverAtom = -1;
      this.render();
      if (this.onChange) this.onChange(this.getGraph());
    }

    _bindEvents() {
      const c = this.canvas;
      const getXY = (e) => {
        const r = c.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
      };

      c.addEventListener('mousedown', (e) => {
        const { x, y } = getXY(e);
        const ha = this._hitAtom(x, y);
        const hb = ha < 0 ? this._hitBond(x, y) : -1;

        if (this.tool === 'erase') {
          if (ha >= 0) this._deleteAtom(ha);
          else if (hb >= 0) {
            this.pushHistory();
            this.bonds.splice(hb, 1);
            this.render();
            if (this.onChange) this.onChange(this.getGraph());
          }
          return;
        }

        if (this.tool.startsWith('ring')) {
          this._stampRing(x, y, this.tool, ha, hb);
          return;
        }

        if (this.tool.startsWith('fg-')) {
          if (ha >= 0) {
            this._attachFG(ha, this.tool);
          } else {
            // Create anchor carbon first
            this.pushHistory();
            const idx = this.atoms.length;
            this.atoms.push({ id: idx, el: 'C', x, y });
            this._attachFG(idx, this.tool);
          }
          return;
        }

        if (this.tool === 'element') {
          if (ha >= 0) {
            this.pushHistory();
            this.atoms[ha].el = this.activeElement;
            this.render();
            if (this.onChange) this.onChange(this.getGraph());
          } else {
            this.pushHistory();
            this.atoms.push({ id: this.atoms.length, el: this.activeElement, x, y });
            this.render();
            if (this.onChange) this.onChange(this.getGraph());
          }
          return;
        }

        // Default 'bond' tool
        if (hb >= 0) {
          // Click bond -> cycle 1 -> 2 -> 3 -> 1
          this.pushHistory();
          this.bonds[hb].order = (this.bonds[hb].order % 3) + 1;
          this.render();
          if (this.onChange) this.onChange(this.getGraph());
          return;
        }

        if (ha >= 0) {
          this.dragFromAtom = ha;
          this.dragPos = { x, y };
        } else {
          // Click empty space -> create atom and start drag
          this.pushHistory();
          const idx = this.atoms.length;
          this.atoms.push({ id: idx, el: this.activeElement, x, y });
          this.dragFromAtom = idx;
          this.dragPos = { x, y };
          this.render();
        }
      });

      c.addEventListener('mousemove', (e) => {
        const { x, y } = getXY(e);
        if (this.dragFromAtom >= 0) {
          this.dragPos = { x, y };
          this.render();
          return;
        }
        const ha = this._hitAtom(x, y);
        const hb = ha < 0 ? this._hitBond(x, y) : -1;
        if (ha !== this.hoverAtom || hb !== this.hoverBond) {
          this.hoverAtom = ha;
          this.hoverBond = hb;
          if (this.onHoverAtom) this.onHoverAtom(ha);
          this.render();
        }
      });

      window.addEventListener('mouseup', (e) => {
        if (this.dragFromAtom < 0) return;
        const { x, y } = getXY(e);
        const src = this.dragFromAtom;
        const a = this.atoms[src];
        this.dragFromAtom = -1;
        this.dragPos = null;

        const dist = Math.hypot(x - a.x, y - a.y);
        if (dist < 14) {
          // Click on existing atom -> if element differs, change element; else sprout a new bond at optimal angle!
          if (a.el !== this.activeElement && this.activeElement !== 'C') {
            this.pushHistory();
            a.el = this.activeElement;
          } else {
            this.pushHistory();
            const ang = this._bestSproutAngle(src);
            const nx = a.x + BOND_LEN * Math.cos(ang);
            const ny = a.y + BOND_LEN * Math.sin(ang);
            const target = this._hitAtom(nx, ny);
            if (target >= 0 && target !== src) {
              if (this._findBond(src, target) < 0) this.bonds.push({ a: src, b: target, order: this.bondOrder });
            } else {
              const nid = this.atoms.length;
              this.atoms.push({ id: nid, el: this.activeElement, x: nx, y: ny });
              this.bonds.push({ a: src, b: nid, order: this.bondOrder });
            }
          }
        } else {
          // Dragged to target atom or snapped 30° direction
          const target = this._hitAtom(x, y);
          this.pushHistory();
          if (target >= 0 && target !== src) {
            const bi = this._findBond(src, target);
            if (bi >= 0) this.bonds[bi].order = (this.bonds[bi].order % 3) + 1;
            else this.bonds.push({ a: src, b: target, order: this.bondOrder });
          } else {
            const rawAng = Math.atan2(y - a.y, x - a.x);
            const snapped = Math.round(rawAng / (Math.PI / 6)) * (Math.PI / 6);
            const nid = this.atoms.length;
            this.atoms.push({
              id: nid,
              el: this.activeElement,
              x: a.x + BOND_LEN * Math.cos(snapped),
              y: a.y + BOND_LEN * Math.sin(snapped)
            });
            this.bonds.push({ a: src, b: nid, order: this.bondOrder });
          }
        }
        this.render();
        if (this.onChange) this.onChange(this.getGraph());
      });

      c.addEventListener('mouseleave', () => {
        if (this.hoverAtom >= 0 || this.hoverBond >= 0) {
          this.hoverAtom = -1;
          this.hoverBond = -1;
          if (this.onHoverAtom) this.onHoverAtom(-1);
          this.render();
        }
      });
    }

    _implicitH(idx) {
      const a = this.atoms[idx];
      let boSum = 0;
      for (const b of this.bonds) {
        if (b.a === idx || b.b === idx) boSum += b.order;
      }
      const v = VALENCE[a.el] || 4;
      return Math.max(0, v - Math.round(boSum));
    }

    render() {
      const c = this.canvas;
      const dpr = window.devicePixelRatio || 1;
      const rect = c.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const W = Math.round(rect.width), H = Math.round(rect.height);
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
        c.width = Math.round(W * dpr);
        c.height = Math.round(H * dpr);
      }

      const ctx = this.ctx;
      ctx.save();
      ctx.scale(dpr, dpr);

      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      ctx.fillStyle = dark ? '#0f172a' : '#ffffff';
      ctx.fillRect(0, 0, W, H);

      // Subtle dot grid
      ctx.fillStyle = dark ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.08)';
      for (let gx = 20; gx < W; gx += 24) {
        for (let gy = 20; gy < H; gy += 24) {
          ctx.fillRect(gx, gy, 1.5, 1.5);
        }
      }

      // Draw bonds
      const bondColor = dark ? '#cbd5e1' : '#1e293b';
      for (let i = 0; i < this.bonds.length; i++) {
        const b = this.bonds[i];
        const a1 = this.atoms[b.a], a2 = this.atoms[b.b];
        const dx = a2.x - a1.x, dy = a2.y - a1.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;

        ctx.strokeStyle = i === this.hoverBond ? '#f59e0b' : bondColor;
        ctx.lineWidth = i === this.hoverBond ? 3.2 : 2.1;
        ctx.lineCap = 'round';

        const drawSeg = (off, shrink) => {
          const sx = (dx / len) * shrink, sy = (dy / len) * shrink;
          ctx.beginPath();
          ctx.moveTo(a1.x + off * nx + sx, a1.y + off * ny + sy);
          ctx.lineTo(a2.x + off * nx - sx, a2.y + off * ny - sy);
          ctx.stroke();
        };

        if (b.order === 1) {
          drawSeg(0, 0);
        } else if (b.order === 2) {
          drawSeg(2.8, 2);
          drawSeg(-2.8, 2);
        } else {
          drawSeg(0, 0);
          drawSeg(4.5, 4);
          drawSeg(-4.5, 4);
        }
      }

      // Active drag rubber-band preview
      if (this.dragFromAtom >= 0 && this.dragPos) {
        const a = this.atoms[this.dragFromAtom];
        const rawAng = Math.atan2(this.dragPos.y - a.y, this.dragPos.x - a.x);
        const snapped = Math.round(rawAng / (Math.PI / 6)) * (Math.PI / 6);
        const tx = a.x + BOND_LEN * Math.cos(snapped);
        const ty = a.y + BOND_LEN * Math.sin(snapped);
        ctx.strokeStyle = '#3b82f6';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.setLineDash([]);
      }

      // Draw atoms, highlight halos, heteroatom labels & implicit H
      for (let i = 0; i < this.atoms.length; i++) {
        const a = this.atoms[i];
        const isHi = this.highlightAtoms.has(i) || i === this.hoverAtom;
        if (isHi) {
          ctx.fillStyle = i === this.hoverAtom ? 'rgba(59,130,246,0.24)' : 'rgba(16,185,129,0.28)';
          ctx.beginPath(); ctx.arc(a.x, a.y, 14, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = i === this.hoverAtom ? '#2563eb' : '#059669';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }

        const deg = this.bonds.filter((b) => b.a === i || b.b === i).length;
        const showLabel = a.el !== 'C' || deg === 0;
        if (showLabel) {
          const hCount = this._implicitH(i);
          const lbl = hCount === 0 ? a.el : hCount === 1 ? `${a.el}H` : `${a.el}H${hCount}`;
          ctx.font = '700 13px ui-sans-serif, system-ui, sans-serif';
          const tw = ctx.measureText(lbl).width + 6;
          ctx.fillStyle = dark ? '#0f172a' : '#ffffff';
          ctx.fillRect(a.x - tw / 2, a.y - 8, tw, 16);
          ctx.fillStyle = a.el === 'C' ? (dark ? '#e2e8f0' : '#0f172a') : (ELEM_COLOR[a.el] || '#2563eb');
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(lbl, a.x, a.y + 0.5);
        }

        // Subtle atom number badge when highlighted
        if (isHi) {
          ctx.font = '700 9.5px ui-monospace, monospace';
          ctx.fillStyle = '#059669';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(`${a.el}${i + 1}`, a.x + 11, a.y - 8);
        }
      }

      if (!this.atoms.length) {
        ctx.fillStyle = dark ? '#64748b' : '#94a3b8';
        ctx.font = '13px ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('在画布上点击/拖动绘制分子，或点击上方环/官能团印章、输入 SMILES 生成结构', W / 2, H / 2);
      }

      ctx.restore();
    }
  }

  NMR.parseSMILES = parseSMILES;
  NMR.MolSketcher = MolSketcher;
})(window);
