"use strict";
// Project context never changes the underlying energy match or excludes unexpected elements.
let nextId=1,study={},watch=[],editing=-1;
const groups={
  Matrix:['Unspecified','Oxide / ceramic','Metal / alloy','Polymer / organic material','Carbon material','Sulfide','Mineral / salt','Semiconductor / heterojunction','Supported catalyst'],
  Electrical:['Unknown','Conductor','Semiconductor','Insulator / mixed conductivity'],
  Process:['Unspecified','Air exposure / adsorption','Annealing / heating','Oxidation treatment','Reduction treatment','Ion sputtering','Reaction atmosphere / in situ','Illumination / prolonged acquisition']
};
const studyFields=['Name','Control','Known','Possible','Elements','Likely','Matrix','Electrical','Process','Reference','Targets','Question'];
const splitTags=v=>v.split(/[\s,，;；、/]+/).filter(Boolean);
const symbol=orb=>orb.split(' ')[0];
const elemList='H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(' ');
// Accept closed-choice labels stored in projects from the other edition.
const originalStudyLabels={"Matrix": ["\u672a\u6307\u5b9a", "\u6c27\u5316\u7269 / \u9676\u74f7", "\u91d1\u5c5e / \u5408\u91d1", "\u805a\u5408\u7269 / \u6709\u673a\u7269", "\u78b3\u6750\u6599", "\u786b\u5316\u7269", "\u77ff\u7269 / \u76d0", "\u534a\u5bfc\u4f53 / \u5f02\u8d28\u7ed3", "\u8d1f\u8f7d\u578b\u50ac\u5316\u5242"], "Electrical": ["\u672a\u77e5", "\u5bfc\u4f53", "\u534a\u5bfc\u4f53", "\u7edd\u7f18\u4f53 / \u6df7\u5408\u5bfc\u7535\u6027"], "Process": ["\u672a\u6307\u5b9a", "\u7a7a\u6c14\u66b4\u9732 / \u5438\u9644", "\u9000\u706b / \u52a0\u70ed", "\u6c27\u5316\u5904\u7406", "\u8fd8\u539f\u5904\u7406", "\u79bb\u5b50\u6e85\u5c04", "\u53cd\u5e94\u6c14\u6c1b / \u539f\u4f4d", "\u5149\u7167 / \u957f\u65f6\u95f4\u91c7\u96c6"]};
function normalizeStudy(input={}){
  const obj={};
  for(const field of studyFields){
    let v=input[field]??groups[field]?.[0]??'';
    const originalIndex=originalStudyLabels[field]?.indexOf(v)??-1;
    if(originalIndex>=0)v=groups[field][originalIndex];
    if(typeof v!=='string'||v.length>2000||groups[field]&&!groups[field].includes(v))throw Error('Invalid sample field. Check '+field);
    obj[field]=v.trim();
  }
  for(const field of ['Elements','Likely']){
    const parts=splitTags(obj[field]).map(p=>p[0].toUpperCase()+p.slice(1).toLowerCase());
    if(parts.some(p=>!elemList.includes(p)))throw Error('Enter separate element symbols, e.g., Ti O C. Put chemical formulas in the composition field. ');
    obj[field]=[...new Set(parts)].join(' ');
  }
  obj.Likely=splitTags(obj.Likely).filter(e=>!splitTags(obj.Elements).includes(e)).join(' ');
  const wanted=splitTags(obj.Targets.replace(/([a-z])\s+([1-7]\s*[spdf])/gi,'$1$2'));
  const names=wanted.map(t=>orbitals.find(o=>o.replace(' ','').toLowerCase()===t.toLowerCase()));
  if(names.includes(undefined))throw Error('Use library orbital names, e.g., C 1s, O 1s, Ti 2p. Select the branch in Watched peaks. ');
  obj.Targets=[...new Set(names)].join(', ');
  return obj;
}
function studyTargets(){return study.Targets?study.Targets.split(', '):[];}
function prior(orb){
  return [splitTags(study.Elements).includes(symbol(orb))?'Known elements':splitTags(study.Likely).includes(symbol(orb))?'Possible elements':'',studyTargets().includes(orb)?'Orbitals of interest':''].filter(Boolean).join(' · ');
}
function priorTag(orb){
  const t=prior(orb);
  return t?' <span class="matchTag '+(t.startsWith('Possible')?'maybe':'')+'">'+t+'</span>':'';
}
const isSurveyCrop=s=>!!s.cropped;
function locationKey(s,p){
  return (p.fitted?(p.mate?'b':'f'):p.manual?'m':'o')+'|'+fmt(p.e-s.cfg.shift,4)+'|'+(p.component??'')+'|'+fmt(p.width,4);
}
function focusOptions(s){
  if(isBandOnly(s.data.meta)||s.data.meta?.auger)return [];
  return references(s).filter(p=>!p.manual);
}
const pointType=p=>p.fitted?(p.mate?'Fitted partner branch':p.split?'Fitted main branch':'Fitted singlet'):'Detected apex';
const rowType=p=>p.windowMain?'Measured main peak':p.manual?'Manually selected':pointType(p);
const signed=(x,n=3)=>Number.isFinite(x)?(x>0?'+':'')+fmt(x,n):'—';
function pointText(p){return pointType(p)+' · '+fmt(p.e,3)+' eV'+(p.recommended?.length?' · '+candidateText11(p.recommended[0]):p.fitted?' · '+modelRowLabel:' · unassigned');}
function measured(s,p){
  if(!p.fitted)return p;
  const list=s.trace.peaks.filter(q=>Math.abs(q.e-p.e)<=Math.min(.35,p.width*.35));
  if(list.length!==1)return null;
  if(references(s).some(r=>r.fitted&&r.component!==p.component&&Math.abs(r.e-list[0].e)<=Math.min(.35,r.width*.35)))return null;
  return list[0];
}
function quality(s,p,orb){
  const why=[];
  if(s.cfg.mode==='narrow'&&!(s.trace.area>0))why.push('Net integral nonpositive or unavailable');
  if(p.contrast!=null&&p.contrast<8)why.push('Weak peak; check repeatability');
  if(s.cfg.mode==='survey'||isSurveyCrop(s))why.push('Survey spectra and excerpts are for location only. Acquire an independent high-resolution scan.');
  if(s.trace.balance?.percent>=10)why.push('Large negative area. Check background and window first.');
  if(s.trace.failed||s.trace.breaks.size)why.push('Gap or invalid background in region');
  if(s.band)why.push('Valence band analysis exists. Verify the core-level window.');
  if(s.cfg.orb&&s.cfg.orb!==orb)why.push('Selected orbital differs from the region label');
  if(s.trace.interference.some(h=>Math.abs(h.e-p.e)<Math.min(.4,s.cfg.tol)))why.push('Possible satellite, loss, Auger or gas-phase interference');
  if(s.cfg.ap&&!s.gasOK)why.push('Gas-phase overlap has not been ruled out in the near-ambient-pressure signal');
  if(p.fitted&&s.result?.notes.some(t=>t.includes('reached a constraint')||t.includes('iteration limit')))why.push('Fit reached a boundary or iteration limit');
  if(p.fitted&&p.tail&&p.skew>=.4499)why.push('Tail coefficient reached its upper bound; the line shape constrains the maximum');
  if(p.fitted&&p.pct<1)why.push('Model area fraction below 1%');
  if(p.fitted&&s.result.dw!=null&&(s.result.dw<1||s.result.dw>3)&&s.result.r2<.999)why.push('Strongly correlated residuals. Check line shape and background.');
  if(p.fitted&&s.result.r2<.97)why.push('Substantial residuals remain');
  if(p.fitted&&p.locked)why.push('Position and width are locked');
  if(p.fitted&&p.fixE)why.push('Position locked: position change constrained by reference');
  if(s.trace.noise&&!s.trace.noise.warning&&p.localSn!=null&&p.localSn<5)why.push('Prominence below 5 standard deviations of selected noise region');
  if(p.fitted&&s.cfg.drift===0)why.push('Center not optimized');
  if(p.fitted&&p.mate)why.push('Fixed splitting constrains the partner position. Prefer main-branch comparisons.');
  if(p.e-s.trace.x[0]<p.width/2||s.trace.x.at(-1)-p.e<p.width/2)why.push('Peak near window edge');
  if(!p.width||p.width<3*s.trace.step)why.push('Too few samples across the peak width');
  return why;
}
function matchControl(f){
  if(f.kind==='none')return null;
  if(f.kind==='library'){
    const legacyRare=f.source==='H Table C.2'&&f.name==='Rare-earth 4d envelope reference; cross-check multiplets';
    const line=lines.find(v=>v.orb===f.orb&&v.be===f.be&&(v.source===f.source&&v.state===f.name||legacyRare&&v.source==='van der Heide, 2nd ed., Table C.2'));
    return line?{e:line.be,name:line.state+' · '+line.source+' '+line.orb+line.branch}:null;
  }
  if(f.kind==='manual')return {e:f.be,width:f.width,name:f.name};
  const s=files.find(s=>s.id===f.ref&&s.control);
  const p=s&&focusOptions(s).find(p=>locationKey(s,p)===f.refKey);
  return p?{e:p.e,width:p.width,name:s.group+' · '+s.data.name+' · '+pointType(p),s,p}:null;
}
function comparisonSettings(s){
  const c=s.cfg;
  return JSON.stringify([groupKey(s),c.shift,c.bg,c.resolution,c.mode,c.ap,c.source,c.orb,photonEnergy(s)??null,c.prom,c.distance,c.tol,!!s.cropped,c.low,c.high,c.mix,c.free,c.equalW,c.useTransmission,!!s.cal,!!s.band,c.noise||null,s.result?.rows.map(r=>[!!r.tail,!!r.fixE,!!r.fixW,!!r.locked])]);
}
function compareOne(f){
  const s=files.find(x=>x.id===f.id&&!x.control);
  const p=s&&focusOptions(s).find(x=>locationKey(s,x)===f.key);
  const base=matchControl(f),r={f,s,p,base,why:[],widthWhy:[],de:null,dw:null,ok:false,shapeOK:false};
  if(!p){r.why.push('The previous peak changed, was removed or needs refitting. Select it again. Previous comparison disabled. ');return r;}
  r.why=quality(s,p,f.orb);
  const allowed=(scan,point)=>!point||sourceAllows(photonEnergy(scan),point.e)&&
    (!f.orb||point.recommended.some(h=>h.orb===f.orb)||lines.some(l=>l.orb===f.orb&&sourceAllows(photonEnergy(scan),l.be)));
  if(!allowed(s,p)||!allowed(base?.s,base?.p)||f.kind==='library'&&!sourceAllows(photonEnergy(s),f.be)){
    r.unreachable=true;r.why.push('inaccessible under the current source');return r;
  }
  r.obs=measured(s,p);
  if(f.kind==='none')return r;
  if(!base){r.why.push('Control line invalid. Reselect it. ');return r;}
  if(Number.isFinite(base.e))r.de=p.e-base.e;
  if(f.kind==='library')return r;
  if(f.signature!==comparisonSettings(s)||base.s&&f.refSignature!==comparisonSettings(base.s))r.why.push('Analysis or reference settings changed. Verify comparison conditions again.');
  if(!f.confirmed)r.why.push('Comparable referencing, acquisition conditions and peak assignments have not been confirmed');
  const anchored=(sample,peak)=>sample.cal&&Math.abs(peak.e-sample.cal.target)<=Math.max(.05,sample.trace.step);
  if(f.anchor||anchored(s,p)||base.s&&anchored(base.s,base.p))r.why.push('Possible calibration anchor: position change constrained by reference');
  if(p.fitted&&(p.fixW||base.p?.fixW))r.widthWhy.push('Width fixed, not estimated independently');
  if(base.s){
    const c=base.s,q=base.p;
    if(p.fitted&&q.fitted&&!!p.tail!==!!q.tail)r.why.push('Different fitted line shapes');
    r.baseObs=measured(c,q);
    r.why.push(...quality(c,q,f.orb).map(t=>'Control'+t));
    if(pointType(q)!==pointType(p))r.why.push('Position definitions or spin branches differ');
    if(!p.fitted&&!q.fitted){
      const branch=v=>[...new Set(v.hits.filter(h=>h.orb===f.orb&&h.branch).map(h=>h.branch))];
      const left=branch(p),right=branch(q);
      if(left.length&&right.length&&!left.some(l=>right.includes(l)))r.why.push('Automatically detected peaks may belong to different spin branches');
    }
    if(c.cfg.ap!==s.cfg.ap)r.why.push('Gas-phase conditions differ. Check energy references first.');
    if(!!s.data.demo!==!!c.data.demo)r.why.push('Measured and simulated data cannot establish differences');
    const a=s.data.meta,b=c.data.meta;
    const hv=photonEnergy(s),hv0=photonEnergy(c);
    if(hv>0&&hv0>0&&Math.abs(hv-hv0)>1)r.why.push('Excitation energies differ. Check probing depth and Auger interference.');
    else if((hv>0)!==(hv0>0))r.why.push('photon energy missing for one spectrum, verify excitation conditions');
    if(a&&b&&a.pass!==b.pass||s.cfg.resolution!==c.cfg.resolution||s.cfg.source!==c.cfg.source)r.widthWhy.push('Pass energy, source setting or instrumental broadening differs');
    if(s.trace.actualBg!==c.trace.actualBg||s.cfg.useTransmission!==c.cfg.useTransmission||s.cfg.equalW!==c.cfg.equalW||p.fitted&&(s.cfg.mix!==c.cfg.mix||s.cfg.free!==c.cfg.free||s.result.rows.length!==c.result?.rows.length||p.split!==q.split||p.split&&p.ratio!==q.ratio))r.widthWhy.push('Background or component model differs');
    if(Math.max(s.trace.step,c.trace.step)>1.5*Math.min(s.trace.step,c.trace.step))r.widthWhy.push('Sampling steps differ substantially');
    if(p.fitted&&q.fitted&&(p.mate&&!s.cfg.free||q.mate&&!c.cfg.free))r.widthWhy.push('Partner width tied to main branch');
  }
  if(p.fitted&&[s,base.s].filter(Boolean).some(z=>z.result?.notes.some(n=>/reached a constraint|non-unique|iteration limit|reached the limit/.test(n))))r.widthWhy.push('Fit boundary, overlapping peaks or unconverged optimization');
  if(base.width>0&&p.width>0&&(!base.p||pointType(base.p)===pointType(p)))r.dw=p.width-base.width;
  if(f.orb&&(!p.hits.some(h=>h.orb===f.orb)||base.p&&!base.p.hits.some(h=>h.orb===f.orb)))r.why.push('No line supports the selected orbital within tolerance');
  if(!f.orb)r.why.push('No analysis orbital specified');
  r.why=[...new Set(r.why)];
  r.ok=!r.why.length;
  r.shapeOK=r.why.every(t=>t.includes('position change constrained by reference'))&&!r.widthWhy.length&&r.dw!=null;
  r.clear=r.ok&&r.de!=null&&f.de>0&&Math.abs(r.de)>f.de+1e-9;
  r.wide=r.shapeOK&&f.dw>0&&Math.abs(r.dw)>f.dw+1e-9;
  return r;
}
function comparisons(){
  const list=watch.map(compareOne);
  for(const r of list){
    if(!r.clear||!r.base?.s)continue;
    const others=list.filter(q=>q!==r&&q.clear&&q.base?.s&&q.s!==r.s&&q.base.s!==r.base.s&&groupKey(q.s)===groupKey(r.s)&&groupKey(q.base.s)===groupKey(r.base.s)&&symbol(q.f.orb)!==symbol(r.f.orb)
      &&q.de*r.de>0&&Math.abs(q.de-r.de)<=Math.max(q.f.de,r.f.de));
    if(others.length)r.shared=[...new Set(others.map(q=>q.f.orb))].join(', ');
  }
  return list;
}
function orbitalAdvice(orb,s,p){
  if(!orb)return 'Verify the element and branch first. Only positions and candidates are reported; no specific bonding is inferred. ';
  let advice=cautionText(s,orb)||'Check other core levels of this element, anion or ligand regions in the same group and a standard sample under identical conditions. H 190–201';
  const el=symbol(orb);
  if(orb==='Cu 2p'){
    const satellite=s.trace.interference.some(a=>a.type.startsWith('Cu')&&Math.abs(p.e-a.parent)<.7);
    advice+=(satellite?' High-BE signal consistent with Cu(II) shake-up structure detected. Exclude loss peaks. ':' Corresponding shake-up structure not confirmed. Coverage or signal-to-noise ratio may be limited. ')+' Copper Auger line shape can help distinguish final states. T 41, 44, 48 · F 54';
  }
  if(orb==='C 1s'&&p.e>288)advice+=' Metal cation lines can test competing ester, carboxylate and inorganic carbonate interpretations. P 104–105 · M 136. ';
  if(orb==='O 1s')advice+=' Compare cation oxidation states and measurements before and after mild desorption to distinguish surface adsorption from lattice environments. H 267–268';
  if(['Fe','Co','Ni','Mn','Cr'].includes(el))advice+=' Compare the complete envelope with both satellite branches, including spacing and relative intensity. Do not assign each multiplet component to a new oxidation state. T 41–45';
  if(orb==='N 1s')advice+=' Check organic nitrogen, nitrides and gas-phase background alongside metal core levels. P 108 · T 116–118';
  if(orb==='S 2p'&&splitTags(study.Elements+' '+study.Likely).includes('Mo'))advice+=' The user mentions Mo. S 2s may overlap Mo 3d. ';
  if(orb==='Ca 2p'&&splitTags(study.Elements+' '+study.Likely).includes('Mg'))advice+=' Sample information indicates Mg. Check overlap of the high-BE partner first. ';
  if(orb==='O 1s'&&splitTags(study.Elements+' '+study.Likely).includes('Sb'))advice+=' Sb is indicated; Sb 3d₅/₂ may contribute intensity. ';
  return advice;
}
function mechanism(r){
  if(!r.p||r.unreachable)return [];
  const {f,p,s,base}=r;
  const notes=[];
  if(f.orb&&!p.hits.some(h=>h.orb===f.orb))notes.push('No reference match for this orbital within the set tolerance. Verify energy scale and element first. ');
  if(f.kind==='none')notes.push('No control specified. Only the position and shape in this spectrum can be described; treatment effects cannot be assessed. ');
  else if(f.kind==='library')notes.push('This difference is relative to the selected reference line. Sample, referencing and measurement conditions affect positions; it does not establish a chemical shift. ');
  else if(base){
    if(!r.ok)notes.push(r.shapeOK?'Energy referencing constrains movement of this peak. Compare only independently measured widths. ':'Numerical differences only. Check comparability before attributing a difference to the chemical environment. ');
    else if(r.de==null)notes.push('No control position supplied. Comparing widths only. ');
    else if(!f.de)notes.push('No position difference threshold supplied. Record the difference without interpretation. Estimate a threshold from repeat scans, energy drift and fit reproducibility. ');
    else if(!r.clear)notes.push('Position difference does not exceed the threshold. Evidence is insufficient to resolve a shift; component ratios and shoulders can still be checked. ');
    else if(r.shared)notes.push(' and '+r.shared+' shift in approximately the same direction. Check uniform charging, referencing and changes in common potential first. Compare the separation of the two core levels before discussing local effects. F 49, 425–426 · A 98–99');
    else{
      notes.push((r.de>0?'Shifts toward higher BE. If initial-state effects dominate, test for lower local electron density, more electron-withdrawing ligands or increased oxidation. Weaker final-state screening can produce the same shift. ':'Shifts toward lower BE. If initial-state effects dominate, test for increased local electron density, altered coordination or reduction. Stronger final-state screening can also lower BE. ')+' Check whether other elements shift together, then compare modified Auger parameters and standard samples under identical conditions. One shift cannot quantify charge transfer. H 190–201, 218–219 · F 48–50 · T 36–38');
      if(!p.fitted)notes.push('These are envelope apices. Changes in adjacent component intensities can move the apex; refit components with identical constraints. ');
    }
    if(r.dw!=null&&!r.shapeOK)notes.push('Record the width difference only. Conditions do not yet support interpreting material broadening or narrowing. ');
    if(r.dw!=null&&r.shapeOK){
      if(!f.dw)notes.push('No width difference threshold. Do not infer broadening or narrowing. ');
      else if(!r.wide)notes.push('Width difference does not exceed the threshold. ');
      else notes.push((r.dw>0?'The peak is broader. Check unresolved components, a wider distribution of local environments, differential charging or lifetime broadening. ':'The peak is narrower. Test for a narrower environment distribution, reduced overlap or more uniform charge compensation. ')+' Repeat with identical pass energy, step and background. Vary neutralization and check residuals on both sides. B 145–147 · F 426 · H 218');
    }
  }
  const a=r.obs,b=r.baseObs;
  if(a&&Number.isFinite(a.asym)&&a.width>=5*s.trace.step){
    notes.push('Observed envelope asymmetry at half prominence: '+signed(a.asym,2)+(b&&r.shapeOK&&Number.isFinite(b.asym)&&b.width>=5*base.s.trace.step?'; control '+signed(b.asym,2)+'; difference '+signed(a.asym-b.asym,2):'')+'. Positive values indicate a wider high-BE side. '+(a.asym>.10?'Check unresolved high-BE components, inelastic losses and metallic electronic-excitation tails. P 106–108 · F 54':a.asym<-.10?'Check additional low-BE environments, doublets and satellites from non-monochromatic sources. F 20, 52–54':'Describes the local profile only; overlap is not excluded. '));
  }
  if(r.shapeOK&&a&&b&&Number.isFinite(a.asym)&&Number.isFinite(b.asym)&&a.width>=5*s.trace.step&&b.width>=5*base.s.trace.step&&Math.abs(a.asym-b.asym)>.1){
    notes.push((a.asym>b.asym?'Envelope skews further toward high BE. Check for a new high-BE component, an energy loss tail or differential charging. ':'Envelope skews further toward low BE. Check for a new low-BE component or a weaker high-BE shoulder. ')+' Vary background endpoints and peak distance, then check the non-monochromatic source. Index changes are for screening only. ');
  }
  if(f.orb&&s.trace.notes.some(t=>t.includes('net areas under the two backgrounds')))notes.push('Background choice strongly affects net area. Compare centers, widths and residuals under both backgrounds. ');
  notes.push(orbitalAdvice(f.orb,s,p));
  if(p.fitted&&s.result?.notes.length)notes.push('Model cross-check '+s.result.notes.join(' '));
  return notes;
}
function contextAdvice(photon){
  const list=[];
  if(study.Electrical==='Insulator / mixed conductivity')list.push('For insulating or multiphase samples, check differential charging first. Vary neutralization or measurement position and check relative separations and widths. A single shift cannot correct a local potential distribution. F 425–426');
  if(study.Electrical==='Semiconductor'||study.Matrix==='Semiconductor / heterojunction')list.push('Check Fermi level alignment, band bending and interface potential. Compare multiple core levels with the valence band edge for common shifts. Control thickness, illumination and grounding. H 50–51 · A 98–99');
  if(study.Matrix==='Metal / alloy')list.push('For metals, first check the Fermi edge, surface oxidation and high-BE electronic excitations. A symmetric line shape may fit a tail as an extra component. F 54 · P 106');
  if(study.Matrix==='Polymer / organic material'||study.Matrix==='Carbon material')list.push('For carbon-containing materials, distinguish framework carbon from adventitious carbon. Fixing C 1s may hide a real shift. Seek an independent reliable reference. P 104–105 · H 107');
  if(study.Matrix==='Oxide / ceramic')list.push('Check hydroxyl groups and adsorbed carbonate. High-BE oxygen area does not directly give vacancy concentration. H 267–268. '+reviewLines11(photon,[['O 1s',531]]));
  if(study.Matrix==='Supported catalyst'||study.Process==='Reaction atmosphere / in situ')list.push('Gas phase, adsorbates and support may all contribute. Verify using blanks and a pressure series; control scattering attenuation and sampling depth. T 116–123, 140–141');
  if(study.Matrix==='Sulfide')list.push('Check high-BE sulfur components from air oxidation and cross-check accessible metal core levels. M 24–54, 176. '+reviewLines11(photon,[['O 1s',531]]));
  if(study.Matrix==='Mineral / salt')list.push('The same composition can have different crystal phases. Distinguish them using diffraction or vibrational spectra. M 94, 100, 136, 146');
  if(study.Process==='Ion sputtering')list.push('Check preferential sputtering, reduction and damage using an unsputtered surface and different sputter doses. F 48');
  if(study.Process==='Illumination / prolonged acquisition')list.push('Compare early and late scans for irradiation damage and time-dependent charging. H 147–148');
  if(['Oxidation treatment','Reduction treatment','Air exposure / adsorption','Annealing / heating'].includes(study.Process))list.push('Use matched conditions and blanks before and after treatment. Check new shoulders, adsorbate changes and elemental ratios together. Treatment alone does not prove an oxidation-state change. ');
  return list;
}

function renderStudy(){
  $('studyStrip').innerHTML='<b>'+html(study.Name||(current().data.demo?'Simulated sample':'Sample under study'))+'</b>　'+html([study.Known,study.Elements?'Known '+study.Elements:'',study.Likely?'Possible '+study.Likely:'',study.Targets?'Watch '+study.Targets:''].filter(Boolean).join(' · ')||'Add composition, treatment conditions and orbitals of interest');
  $('watchBtn').textContent='Watched peaks · '+watch.length;
  const s=current();
  $('confirmOrb').hidden=!s.cfg.guessed||s.cfg.mode==='survey'||tab==='band'||
    evidence9(s.trace,s,files).hits[0]?.orb!==s.cfg.orb;
}
function openStudy(){
  for(const field of studyFields){
    const el=$('meta'+field);
    if(groups[field])el.innerHTML=choices(groups[field].map(v=>[v,v]),study[field]);
    el.value=study[field];
  }
  $('studyError').textContent='';$('studyDialog').showModal();
}
function commitStudy(){
  try{
    study=normalizeStudy(Object.fromEntries(studyFields.map(k=>[k,$('meta'+k).value])));
    $('studyDialog').close();render();
  }catch(err){$('studyError').textContent=err.message;}
}
function refOptions(orb){
  return files.filter(c=>c.control&&(!orb||!c.cfg.orb||c.cfg.orb===orb)).flatMap(c=>focusOptions(c).map(q=>[c.id+'@'+locationKey(c,q),c.group+' · '+c.data.name+' · '+pointText(q)]));
}
function showKind(f){
  const kind=$('focusKind').value,orb=$('focusOrb').value.replace(/^(system|legacy):/,'');
  $('focusHand').hidden=kind!=='manual';$('focusControls').hidden=kind!=='control';
  $('focusLibrary').hidden=kind!=='library';$('focusChecks').hidden=!['manual','control'].includes(kind);
  const options=refOptions(orb);
  $('focusBase').innerHTML=choices([['',options.length?'Select a control peak':'No matching control. Import a control spectrum first.'],...options],f?.ref?f.ref+'@'+f.refKey:'');
  const entries=lines.map((l,i)=>[String(i),l]).filter(([,l])=>l.orb===orb&&sourceAllows(photonEnergy(current()),l.be));
  $('focusLine').innerHTML=choices([['','Select a reference line from the same branch'],...entries.map(([i,l])=>[i,fmt(l.be)+' eV · '+keyLabel(l)+' · '+l.source])],
    entries.find(([,l])=>f&&l.be===f.be&&l.state===f.name&&l.source===f.source)?.[0]??'');
  $('focusComparable').checked=!!f?.confirmed&&f.signature===comparisonSettings(current())&&
    (kind!=='control'||files.some(c=>c.control&&c.id===f.ref&&f.refSignature===comparisonSettings(c)));
}
// Include orbitals supplied by the screening library even without a fit preset.
const focusOrbitals=[...new Set([...orbitals,...screeningAnchors10.map(row=>row[0]),
  ...rare9.map(([el])=>el+' 4d'),...Object.keys(rare3d11).map(el=>el+' 3d')])].sort();
function choosePeak(f){
  const s=current(),pool=focusOptions(s);
  const p=pool.find(p=>locationKey(s,p)===$('focusPeak').value);
  const top=p?.recommended[0]?.orb;
  const automatic=top?'system:'+top:'';
  const legacy=f?.orb&&(!f.orbSource||f.orbSource==='legacy');
  const selected=legacy?'legacy:'+f.orb:f&&f.orbSource!=='system'?f.orb:automatic;
  const options=top?[[automatic,'System recommendation · '+top+'(not specified by user)']]:[];
  if(legacy)options.push([selected,'Previous selection · '+f.orb+'(source not recorded)']);
  const windowChoices=pool.find(point=>point.windowMain)?.recommended||[];
  const orbitChoices=[...new Set([...orbitals,...windowChoices.map(h=>h.orb),f?.orb].filter(Boolean))].sort();
  $('focusOrb').innerHTML=choices([...options,['','Unspecified; retain uncertainty'],
    ...orbitChoices.map(o=>[o,'User specified · '+o])],selected);
  $('focusOrigin').textContent=s.data.name+'　·　'+(p?pointText(p)+'　'+(p.fitted?'FWHM':'Width at half prominence')+' '+fmt(p.width,3)+' eV':'Reselect line position');
  $('focusWidthLabel').firstChild.textContent=p?.fitted?'Control FWHM / eV':'Control width at half prominence / eV';
  showKind(f);
}
function openFocus(p=null,index=-1){
  const f=watch[index];
  if(f){
    const ix=files.findIndex(s=>s.id===f.id&&!s.control);
    if(ix<0)throw Error('Sample spectrum removed. Delete the invalid record before adding another. ');
    if(ix!==active){active=ix;tab='focus';render();}
  }
  const s=current(),pool=focusOptions(s);
  if(isBandOnly(s.data.meta)||s.data.meta?.auger)throw Error('Use Series comparison to check the Auger line against its corresponding core level. ');
  if(s.control)throw Error('Switch to a sample spectrum first, then choose the control under comparison basis. ');
  if(!pool.length)throw Error('No detected or fitted peaks available. Check the window and detection settings. ');
  editing=index;
  $('focusError').textContent='';
  $('focusDialog').showModal();
  const key=f?.key||(p?locationKey(s,p):'');
  $('focusPeak').innerHTML=choices([['','Select a measured or modeled peak to analyze'],...pool.map(x=>[locationKey(s,x),pointText(x)])],key);
  $('focusKind').value=f?.kind||'none';
  for(const [k,v] of Object.entries({Label:f?.label,OriginText:f?.name,BE:f?.be,Width:f?.width,DE:f?.de,DW:f?.dw}))$('focus'+k).value=v??'';
  $('focusAnchor').checked=!!f?.anchor;
  choosePeak(f);
}
function checkFocus(f){
  if(!f||!Number.isInteger(f.id)||f.id<1||f.id>=1e9||f.ref!=null&&(!Number.isInteger(f.ref)||f.ref<1||f.ref>=1e9)||!['none','manual','library','control'].includes(f.kind)||
    !['key','label','orb','refKey','name','source'].every(k=>typeof f[k]==='string'&&f[k].length<=600)||
    f.orb&&!focusOrbitals.includes(f.orb)||f.orbSource!=null&&!['system','user','unspecified','legacy'].includes(f.orbSource)||![f.dw,f.de,f.width].every(v=>v===null||Number.isFinite(v)&&v>0)||
    typeof f.confirmed!=='boolean'||typeof f.anchor!=='boolean')throw Error('Invalid watched-peak data. Thresholds and widths must be positive or blank. ');
  if(f.kind==='control'&&(!Number.isInteger(f.ref)||!f.refKey))throw Error('Select one peak in the control spectrum. ');
  if(f.kind==='manual'&&(!f.name||!Number.isFinite(f.be)&&!f.width))throw Error('Enter a control source and at least a position or width. ');
  if(f.be!==null&&!Number.isFinite(f.be))throw Error('Invalid control binding energy. ');
  if(f.kind==='library'&&(!f.orb||!Number.isFinite(f.be)))throw Error('Select an orbital and reference line. ');
  return f;
}
function commitFocus(){
  try{
    const s=current(),key=$('focusPeak').value;
    if(!focusOptions(s).some(q=>locationKey(s,q)===key))throw Error('Select a sample peak. ');
    const kind=$('focusKind').value,real=kind==='manual'||kind==='control';
    const numeric=id=>$(id).value.trim()?number(id):null;
    const [ref,refKey]=$('focusBase').value.split('@');
    const l=kind==='library'&&$('focusLine').value!==''?lines[+$('focusLine').value]:null;
    const c=kind==='control'&&files.find(c=>c.control&&c.id===Number(ref));
    const selection=$('focusOrb').value;
    const orbSource=selection.includes(':')?selection.split(':')[0]:selection?'user':'unspecified';
    const f=checkFocus({id:s.id,key,signature:comparisonSettings(s),refSignature:c?comparisonSettings(c):'',orb:selection.replace(/^(system|legacy):/,''),orbSource,kind,label:$('focusLabel').value.trim(),
      ref:kind==='control'&&ref?Number(ref):null,refKey:kind==='control'?refKey||'':'',
      name:kind==='manual'?$('focusOriginText').value.trim():l?.state||'',source:l?.source||'',
      be:kind==='manual'?numeric('focusBE'):l?.be??null,width:kind==='manual'?numeric('focusWidth'):null,
      de:real?numeric('focusDE'):null,dw:real?numeric('focusDW'):null,
      confirmed:real&&$('focusComparable').checked,anchor:real&&$('focusAnchor').checked});
    if(watch.some((v,i)=>i!==editing&&v.id===s.id&&v.key===key))throw Error('This peak is already watched. Edit its existing record. ');
    if(editing<0)watch.push(f);else watch[editing]=f;
    $('focusDialog').close();tab='focus';render();
  }catch(err){$('focusError').textContent=err.message;}
}
const kindName={none:'Current spectrum',library:'Reference line',manual:'Manual control',control:'Measured control'};
function focusCard(r,i,interactive=false){
  const {f,s,p,base}=r;
  const unit=v=>Number.isFinite(v)?fmt(v,3)+' eV':'—';
  const warnings=[...r.why,...r.widthWhy];
  const basis=f.kind==='library'?'Difference from reference':'ΔBE';
  const property=p?.fitted?'FWHM':'Width at half prominence';
  const title=(r.unreachable?'inaccessible under the current source':f.orb?(f.orbSource==='system'?'System recommendation':f.orbSource==='user'?'User specified':'Previous selection, source not recorded')+' · '+f.orb:'Orbital requires verification')+(f.label?' · '+f.label:'');
  return '<article class="focusCard"><h4>'+html(title)+'</h4>'+
    '<div class="mini">'+html(s?s.group+' · '+s.data.name:'Spectrum removed')+(p?' · '+pointType(p):'')+'　/　'+(base?.s?.data.demo?'Simulated control':kindName[f.kind])+' '+html(base?.name||'')+'</div>'+
    (p?'<div class="readout"><span>BE <b>'+unit(p.e)+'</b></span><span>'+property+' <b>'+unit(p.width)+'</b></span>'+
      (r.de!=null?'<span>'+basis+' <b>'+signed(r.de)+' eV</b></span>':'')+(r.dw!=null?'<span>Δwidth <b>'+signed(r.dw)+' eV</b></span>':'')+'</div>':'')+
    (p&&base?'<p class="mini">Reference BE '+unit(base.e)+' Reference width '+unit(base.width)+(base.p?' · '+pointType(base.p):'')+
      (f.kind==='library'?'':' Position / width cross-check thresholds '+unit(f.de)+' / '+unit(f.dw)+'　'+(f.confirmed?'User confirmed comparability':'Comparability unconfirmed'))+'</p>':'')+
    (warnings.length?'<p class="flag">Cross-check items '+html(warnings.join('. '))+'</p>':'')+
    comparisonFigure(r)+mechanism(r).map(t=>'<p>'+html(t)+'</p>').join('')+
    (interactive?'<div class="inline"><button data-watch-edit="'+i+'">Edit</button><button data-watch-remove="'+i+'">Stop watching</button></div>':'')+'</article>';
}
function targetList(){
  const requests=studyTargets();
  if(!requests.length)return '';
  const scans=files.filter(s=>!s.control&&!s.band&&!s.data.meta?.auger&&!isBandOnly(s.data.meta));
  const windows=scans.map(s=>({s,points:references(s)}));
  return '<h3>Specified orbital check</h3>'+table(['Orbital','Window and source','Line position / eV','Verification status'],requests.flatMap(orb=>{
    const refs=lines.filter(l=>l.orb===orb);
    return windows.map(({s,points})=>{
      const hv=photonEnergy(s),covered=refs.filter(l=>l.be>=s.trace.x[0]-s.cfg.tol&&l.be<=s.trace.x.at(-1)+s.cfg.tol);
      const observed=points.filter(p=>!p.manual&&p.hits.some(h=>h.orb===orb));
      const blocked=(covered.length?covered:refs).every(l=>!sourceAllows(hv,l.be))||
        (covered.length&&points.some(p=>!sourceAllows(hv,p.e)&&covered.some(l=>Math.abs(l.be-p.e)<=s.cfg.tol))&&!observed.length);
      const status=blocked?'inaccessible under the current source':!(hv>0)?'Unknown source; acquisition conditions unverified'+(covered.length?'':' · Reference interval not covered'):covered.length?'Accessible under source':'Reference interval not covered';
      const text=observed.map(p=>fmt(p.e,2)+(p.fitted?' Model':' Apex')+' ('+
        (p.recommended[0]?.orb===orb?candidateText11(p.recommended[0]):'Position match only')+')').join(', ');
      return '<tr><td>'+html(orb)+'</td><td>'+html(windowLabel(s))+'</td><td>'+html(blocked?'—':text||'—')+'</td><td>'+status+'</td></tr>';
    });
  }));
}
function focusPanel(s){
  const rows=comparisons();
  return '<div class="titleRow"><h3>Watched peaks · '+rows.length+'</h3><div class="inline"><button id="editContext">Sample information</button><button id="focusReport">Report preview</button><button class="primary" id="addFocus" '+(s.control?'disabled':'')+'>+ Select current peak</button></div></div>'+
    '<p class="notice">'+(s.control?'Viewing a control. Switch to the sample spectrum to select a watched peak. ':'Select Watch in Peak attribution, or select an apex, fitted component or doublet branch here. ')+' Differences are sample minus control. Add a control from the import dialog.</p>'+
    targetList()+contextAdvice(photonEnergy(s)).map(a=>'<p class="notice">'+html(a)+'</p>').join('')+
    (rows.length?rows.map((r,i)=>focusCard(r,i,true)).join(''):'<div class="readout">No individual peak selected. Record a position alone or compare with a control spectrum, manual data or reference value.</div>')+
    relativeChecks(rows)+'<p class="notice">Asymmetry index = (high-BE half-width − low-BE half-width) / their sum, using half-prominence intersections of a detected peak. This describes the observed envelope, not a fitted tail parameter. See “Method & reference library”.</p>';
}
function setupFocus(){
  $('studyBtn').onclick=openStudy;$('commitStudy').onclick=commitStudy;
  $('watchBtn').onclick=()=>{tab='focus';adding=false;render();};
  $('focusPeak').onchange=()=>choosePeak();
  $('focusOrb').onchange=$('focusKind').onchange=()=>showKind();
  $('focusBase').onchange=$('focusBE').oninput=$('focusWidth').oninput=()=>{$('focusComparable').checked=false;};
  $('commitFocus').onclick=commitFocus;
  $('confirmOrb').onclick=()=>{if(!$('confirmOrb').hidden){current().cfg.guessed=false;render();}};
  $('reportBtn').onclick=()=>attempt(openReport);
  $('openReport').onclick=()=>{$('exportDialog').close();attempt(openReport);};
  $('reportClose').onclick=()=>$('reportDialog').close();
  $('reportSave').onclick=()=>save(renderReport(),'text/html;charset=utf-8','XPS-report.html');
  $('reportPrint').onclick=()=>attempt(()=>$('reportFrame').contentWindow.print());
  $('exportFocus').onclick=()=>csv('focused',[['sample','orbital','note','point_type','BE_eV','width_eV','baseline_type','baseline','baseline_BE','baseline_width','delta_BE','delta_width','position_limit','width_limit','checks','interpretation','user_orbital','level','ranking_status','selection_source','selected_orbital'],
    ...comparisons().map(r=>{
      const first=r.unreachable?null:r.p?.recommended[0];
      return [r.s?.data.name,first?.orb,r.f.label,r.p?pointType(r.p):'',r.p?.e,r.p?.width,kindName[r.f.kind],r.base?.name,r.base?.e,r.base?.width,r.de,r.dw,r.f.de,r.f.dw,
        [...r.why,...r.widthWhy].join(' '),mechanism(r).join(' '),r.f.orbSource==='user'?r.f.orb:'',evidenceLabels11[first?.level],r.p?.fitted?modelRowLabel:first?'Eligible for ranking':'unassigned',r.f.orbSource||(r.f.orb?'legacy':'unspecified'),r.f.orb];
    })]);
}

// Compare unshifted-in-the-plot net signals on one calibrated BE axis, peak-normalized per window.
function comparisonFigure(r){
  const a=r.s,b=r.base?.s;
  if(!r.p||!b||!r.base.p||[a,b].some(s=>s.cfg.mode==='survey'||s.trace.breaks.size||s.trace.failed||s.band))return '';
  const v=r.p.e,w=r.base.e,margin=Math.max(1.1,1.85*Math.max(r.p.width,r.base.p.width));
  const low=Math.max(Math.min(v,w)-margin,a.trace.x[0],b.trace.x[0]);
  const high=Math.min(Math.max(v,w)+margin,a.trace.x.at(-1),b.trace.x.at(-1));
  if(!(high>Math.max(v,w)&&low<Math.min(v,w)))return '';
  const bounds=[a,b].map(s=>extent(s.trace.net.filter((_,i)=>s.trace.x[i]>=low&&s.trace.x[i]<=high)));
  if(bounds.some(v=>!(v[1]>0)))return '';
  const bottom=Math.min(-.02,...bounds.map(([min,max])=>min/max));
  const X=e=>46+(high-e)*574/(high-low),Y=y=>40+(1-y)*106/(1-bottom);
  const label=(x,y,t,c='#597180')=>'<text x="'+fmt(x)+'" y="'+y+'" font-size="11" text-anchor="middle" fill="'+c+'">'+html(t)+'</text>';
  const path=(d,c,width,dash='')=>'<path d="'+d+'" stroke="'+c+'" stroke-width="'+width+'" fill="none" stroke-dasharray="'+dash+'"/>';
  let out='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 660 192" role="img" aria-label="Sample and control net spectra normalized on a common axis"><rect x="0" y="0" width="660" height="192" rx="6" fill="#f5f9fa"/>';
  for(let j=0;j<=4;j++){
    const e=low+j*(high-low)/4;
    out+=path('M'+fmt(X(e))+' 35V149','#dce7e8',1)+label(X(e),164,fmt(e));
  }
  out+=path('M46 '+fmt(Y(0))+'H620','#8ea8b0',1)+label(25,46,'1')+label(25,Y(0)+4,'0')+label(332,184,'Binding energy BE / eV');
  for(const [s,pos,color,name,x0] of [[b,w,'#a15b19','Control',370],[a,v,'#00796f','Sample',127]]){
    const t=s.trace,pts=[];
    for(let j=0;j<t.x.length;j++)if(t.x[j]>=low&&t.x[j]<=high)pts.push(j);
    const peak=extent(pts.map(j=>t.net[j]))[1];
    if(!(peak>0)||pts.length<5)return '';
    const stride=Math.max(1,Math.ceil(pts.length/2200));
    let d='';
    for(let k=0;k<pts.length;k+=stride){
      const j=pts[k];
      d+=(k?'L':'M')+fmt(X(t.x[j]))+' '+fmt(Y(t.net[j]/peak));
    }
    out+=path('M'+fmt(X(pos))+' 30V149',color,1,'3 4')+path(d,color,1.7,s===b?'5 3':'')+
         path('M'+(x0-78)+' 16h29',color,2,s===b?'5 3':'')+label(x0+14,20,name+'  '+fmt(pos,3)+' eV',color);
  }
  return '<div class="comparePlot">'+out+'</svg><div class="mini">Net signals on a common corrected BE axis, each normalized to its maximum in the displayed region. Vertical lines mark selected positions. Compare profiles, not absolute intensities.</div></div>';
}
function relativeChecks(list){
  const rows=[];
  const eligible=list.filter(r=>r.ok&&r.base?.s&&Number.isFinite(r.de));
  for(const [i,r] of eligible.entries())for(const q of eligible.slice(i+1)){
    if(groupKey(q.s)!==groupKey(r.s)||groupKey(q.base.s)!==groupKey(r.base.s)||r.s===q.s||r.base.s===q.base.s||symbol(r.f.orb)===symbol(q.f.orb))continue;
    const before=r.base.e-q.base.e,after=r.p.e-q.p.e,delta=after-before;
    const limit=r.f.de&&q.f.de?r.f.de+q.f.de:null;
    rows.push([r.f.orb+' ('+fmt(r.p.e)+') − '+q.f.orb+' ('+fmt(q.p.e)+')',signed(before),signed(after),signed(delta),limit?(Math.abs(delta)>limit?'Exceeds sum of thresholds; check relative shift':'Within sum of thresholds'):'No cross-check threshold set']);
  }
  return rows.length?'<h3>Cross-element peak spacing check</h3>'+reportTable(['Line order','Control spacing','Sample spacing','Spacing difference / eV','Interpretation'],rows)+
    '<p class="mini">With a reliable common energy scale, a uniform shift cancels in peak spacing. The sum of the thresholds is only a conservative cross-check. Differential charging, separate calibration and local potential differences can still affect spacing.</p>':'';
}
