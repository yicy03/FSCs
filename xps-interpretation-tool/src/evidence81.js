const isBandOnly=meta=>!!(meta?.ups||meta?.valence);
// No material names, saved envelopes or predicted partners enter these tests.
function independentPeak(t,p){
  return p&&!p.fitted&&!p.manual&&Number.isFinite(p.e)&&p.prom>0&&
    (p.contrast==null||p.contrast>=8)&&p.width>=3*t.step&&
    p.loCross>t.x[0]&&p.hiCross<t.x.at(-1)&&
    !t.interference?.some(h=>Math.abs(h.e-p.e)<t.step/2);
}
// Spacing can seed a resolved pair if the two observed peaks share an offset.
// It cannot change the energy reference or count as an absolute library match.
function spacingSeed(t,orb){
  const info=spin[orb?.at(-1)];
  if(!info||!orb||orb==='Ce 3d'||t.peaks.length!==2||t.failed||t.breaks?.size||!(t.area>0))return null;
  const [p,q]=[...t.peaks].sort((a,b)=>a.e-b.e);
  if(![p,q].every(v=>independentPeak(t,v)))return null;
  const d=q.e-p.e,ratio=p.prom*p.width/(q.prom*q.width);
  if(d<Math.max(1.5,1.2*Math.max(p.width,q.width))||ratio<info[2]*.55||ratio>info[2]*1.8||
     Math.max(p.width,q.width)>1.8*Math.min(p.width,q.width))return null;
  const tol=t.tol??.7;
  const a=anchors.filter(([id,be,g])=>id===orb&&g>0&&Math.abs(d-g)<=Math.min(.18,Math.max(.08,1.25*t.step))&&
    Math.max(Math.abs(p.e-be),Math.abs(q.e-be-g))<=1.5&&p.e+g<=t.x.at(-1))
    .sort((x,y)=>Math.abs(x[2]-d)-Math.abs(y[2]-d)||Math.abs(x[1]-p.e)-Math.abs(y[1]-p.e))[0];
  if(!a)return null;
  const [,be,gap]=a,delta=(p.e-be+q.e-be-gap)/2;
  return {p,q,d,be,gap,delta,outside:Math.max(Math.abs(p.e-be),Math.abs(q.e-be-gap))>tol+1e-8};
}
// Six final-state features of a Ce(IV)-like 3d envelope. Test a common offset
// without applying it. Independent observations only; no imputation across gaps.
const ceIVRefs=[882.5,889.2,898.3,901.2,907.8,917.0];
function ceriumPattern(t){
  if(t.failed||t.breaks?.size||!(t.area>0)||t.peaks.length<6)return null;
  const peaks=t.peaks.filter(p=>independentPeak(t,p));
  let best=null;
  for(const p of peaks){
    const offset=p.e-ceIVRefs[0];
    if(Math.abs(offset)>1.6)continue;
    const found=ceIVRefs.map(e=>{
      const qs=peaks.filter(q=>Math.abs(q.e-e-offset)<=.75);
      return qs.length===1?qs[0]:null;
    });
    if(!found.every(Boolean)||new Set(found).size!==6)continue;
    const errors=found.map((q,i)=>q.e-ceIVRefs[i]),shift=mean(errors);
    const spread=Math.max(...errors.map(d=>Math.abs(d-shift)));
    const gaps=found.slice(0,3).map((q,i)=>found[i+3].e-q.e);
    if(Math.abs(shift)>1.5||spread>.55||gaps.some(d=>Math.abs(d-18.6)>.55))continue;
    if(best)return null;
    best={found,shift,spread,gaps,extra:peaks.filter(q=>!found.includes(q)&&q.e>878&&q.e<920)};
  }
  return best;
}
function ceriumSeeds(s){
  if(s.cfg.orb!=='Ce 3d'||s.cfg.guessed)return null;
  const group=ceriumPattern(s.trace);
  if(!group||group.extra.length)return null;
  return group.found.slice(0,3).map(p=>({e:+p.e.toFixed(5),split:18.6,ratio:1.5,
    g:clamp(p.width*.35,.2,2.5),g2:clamp(p.width*.35,.2,2.5),a:0,lockSplit:false}));
}
function spacingNotice(t,orb){
  const m=spacingSeed(t,orb);
  return m?.outside?'Doublet starting values are suggested only from measured peak spacing of '+m.d.toFixed(3)+' eV. Relative to the '+m.be.toFixed(2)+' eV reference, mean offset is '+(m.delta>=0?'+':'')+m.delta.toFixed(3)+' eV, outside the absolute match tolerance. The axis is not shifted; this does not establish oxidation state. ':'';
}
