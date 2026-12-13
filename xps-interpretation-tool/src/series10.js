// Anonymous target screening and optional independent, same-sample consistency evidence.
function revise10(t,hits,notes,photon){
  const p=t.peaks[0],qs=t.peaks.slice(1).filter(q=>independentPeak(t,q));
  if(hits.some(h=>h.orb==='Co 2p')){
    const sat=t.peaks.find(q=>q.e-p.e>=5&&q.e-p.e<=11&&q.width>=3*t.step&&q.prom>.03*p.prom&&q.contrast>=5);
    if(sat)notes.push('Possible accompanying structure on the high-BE side near +'+(sat.e-p.e).toFixed(2)+' eV. Check signal-to-noise first, then Co 2p multiplets and charge-transfer satellites. Compare a Ba 3d overlap model. Do not infer Co²⁺/Co³⁺ from one satellite area. ');
  }
  if(!hits.length){
    const weak=interval10(t);
    if(weak){
      hits.push(weak);
      notes.push('Unconstrained two-peak fit: spacing '+weak.d.toFixed(2)+' eV, area ratio '+weak.ratio.toFixed(2)+'; spacing candidate '+weak.orb+'. Absolute energy check failed. Listed as pending only; no energy correction or constrained peak fit applied. ');
    }
  }
  if(Math.abs(p.e-185.3)<8&&p.width>=3&&t.x.at(-1)-t.x[0]>=35&&qs.some(q=>Math.abs(q.e-p.e-14.2)<.9&&q.width>=2)&&!hits.some(h=>h.paired)){
    if(!hits.some(h=>h.orb==='Yb 4d'))hits.unshift({orb:'Yb 4d',gap:0,level:'pending',shapeClue:'Two broad structures'});
    notes.push('Two broad structures about 14 eV apart. Compare a trivalent Yb 4d multiplet reference. Do not interpret them as two simple spin-orbit peaks or assign valence directly. ');
  }
  const pair=pair10(t);
  if(pair&&hits.length>1&&!hits.some(h=>h.paired||h.partner||h.broad||h.reason||h.support)){
    const i=hits.findIndex(r=>r.orb===pair.orb);
    if(i>0){
      hits.unshift({...hits.splice(i,1)[0],level:'pending',shapeClue:'Spacing and intensity ratio'});
      notes.push('The spacing and approximate intensity ratio of two independent apices also support '+pair.orb+'. One mineral table record does not establish the phase. Recheck overlapping single lines. ');
    }
  }
  if(Math.abs(p.e-1186)<7&&p.width>2&&qs.some(q=>Math.abs(q.e-p.e-32)<1&&q.width>2&&q.prom>p.prom*.15)){
    if(!hits.some(r=>r.orb==='Gd 3d'))hits.push({orb:'Gd 3d',gap:0,level:'pending'});
    notes.push('Inspect the broad Gd 3d double envelope. Oxide references are 1186 and 1218 eV; the actual energy scale may differ. Do not interpret partner peaks as distinct oxidation states. '+reviewLines11(photon,[['Gd 4d',142.6]]));
  }
  if(hits.some(h=>h.orb==='Al 2p')&&hits.some(h=>h.orb==='Cu 3p')){
    notes.push('Al 2p overlaps Cu 3p. Seek corroboration from independent regions. Absence of a clear partner does not rule out Cu or distinguish aluminum nitride from surface oxide. ');
  }
  if(Math.abs(p.e-1135.3)<7&&p.width>1.3&&qs.some(q=>Math.abs(q.e-p.e-29.2)<1.1&&q.width>1.3)){
    if(!hits.some(r=>r.orb==='Eu 3d'))hits.push({orb:'Eu 3d',gap:0,level:'pending'});
    notes.push('Double envelopes separated by about 29–30 eV are compatible with Eu 3d. Companion structure on the low-energy side may reflect different final states. Compare reference spectra; do not estimate Eu(II) content. ');
  }
}
function inspect10(t,others=[],photon,sourceOf=()=>photon){
  const p=t.peaks[0],notes=[],result={notes,shift:null,hits:[]};
  if(!p||t.area==null||t.breaks.size||t.failed||!independentPeak(t,p)||!sourceAllows(photon,p.e))return result;
  if(t.rescued)notes.push('Fallback background is for location only. Other regions with nonpositive net area are also excluded as energy references. ');
  let comparison;
  try{comparison=comparePair10(t,photon);}catch(e){notes.push('Doublet sensitivity trial unavailable. Check widths and sampling boundaries. ');}
  if(comparison){
    result.pair=comparison;
    notes.push(comparison.orb+' Doublet sensitivity trial (same background, fixed statistical branch ratio). Switching from tabulated splitting and equal widths to measured spacing and independent widths changes R² from '+comparison.r0.toFixed(4)+' to '+comparison.r1.toFixed(4)+'; DW for the latter is '+comparison.dw.toFixed(2)+'. '+
      (comparison.dw<.5?'Residuals still show consecutive structure. Recheck the tail and background. ':'Check parameter stability. ')+'The main model is not replaced. Do not add an oxidation state on this basis. ');
  }
  // Each companion window supplies its own photon energy in a mixed-source acquisition.
  const availableAt=be=>others.filter(trace=>sourceAllows(sourceOf(trace),be,trace.peaks[0]?.e));
  const pick=(lo,hi,be)=>{
    const list=availableAt(be).filter(a=>a!==t&&a.area>0&&!a.failed&&!a.breaks.size&&a.x.at(-1)-a.x[0]<=32&&
      independentPeak(a,a.peaks[0])&&a.peaks[0].e>=lo&&a.peaks[0].e<=hi);
    return list.length===1?list[0].peaks[0].e:null;
  };
  const c=pick(277,291,284.8),o=pick(521,538,531);
  if(!c&&o&&availableAt(284.8).some(a=>a.peaks[0]?.e>=277&&a.peaks[0].e<=291&&a.area!=null&&a.area<=0))
    notes.push('Suspected carbon window has nonpositive net area. Cross-window carbon-reference trial suspended. Check the carbon background and energy-scale record. ');
  if(sourceAllows(photon,30,p.e)&&Math.abs(p.e-30)<6&&p.contrast>=12&&t.x.at(-1)-t.x[0]<30){
    const near=availableAt(54.6).filter(a=>!a.failed&&a.area>0&&a.balance?.percent<15&&independentPeak(a,a.peaks[0])&&a.peaks[0].contrast>=12&&Math.abs(a.peaks[0].e-p.e-24)<.5);
    if(near.length===1){
      result.cross='Ge 3d / Se 3d';
      notes.push('A strong peak in a neighboring region is higher by '+(near[0].peaks[0].e-p.e).toFixed(2)+' eV. If Ge and Se are present, the spacing is compatible with Ge 3d / Se 3d. Compare the reference positions near 30 / 54 eV (10.1002/adfm.202106228). Cross-window spacing clue only; verify oxide layer and other core lines. ');
    }
  }
  if(!c||!o||p.e<10||!(t.area>0))return result;
  const shift=284.8-c;
  if(Math.abs(shift)<.75||Math.abs(shift)>7||o+shift<529||o+shift>533.8)return result;
  const test=p.e+shift;
  if(!sourceAllows(photon,test,p.e))return result;
  result.shift=+shift.toFixed(5);
  const refs=matches(test,[],t.tol).filter(r=>sourceAllows(photon,r.be,p.e)&&!r.singleMineral&&r.gap>=0);
  const broad=p.width>=3&&t.x.at(-1)-t.x[0]>=30?rare9.filter(([el,e])=>sourceAllows(photon,e,p.e)&&Math.abs(e-test)<=2.3).map(([el])=>el+' 4d'):[];
  result.hits=[...new Set([...broad,...refs.map(r=>r.orb)])].slice(0,3);
  notes.push('Conditional same-group trial. If '+c.toFixed(2)+' eV is hydrocarbon carbon at 284.8 eV, '+o.toFixed(2)+' eV would fall at '+(o+shift).toFixed(2)+' eV. '+
    (result.hits.length?'the target peak would fall at '+test.toFixed(2)+' eV. Position candidate: '+result.hits.join(' / ')+'. ':'No robust match. ')+'This is a reference hypothesis. Check carbon and oxygen species and differential charging. The axis is not shifted. ');
  return result;
}

// Sensitivity comparison: same measured interval, same energy grid and baseline.
// Never used to set a binding energy, RSF or chemical state.
function pair10(t){
  if(t.peaks.length!==2||!(t.area>0)||t.rescued||t.failed||t.breaks.size)return null;
  const [p,q]=t.peaks,d=q.e-p.e;
  if(![p,q].every(a=>independentPeak(t,a))||d<Math.max(2,1.6*p.width,1.6*q.width)||Math.abs(Math.log(p.width/q.width))>.4)return null;
  const options=new Map();
  for(const [orb,e,gap] of anchors){
    if(!gap||!spin[orb.at(-1)]||Math.abs(p.e-e)>5||Math.abs(d-gap)>Math.min(.17,Math.max(.09,.12*Math.min(p.width,q.width),1.2*t.step)))continue;
    const ratio=spin[orb.at(-1)][2],v=p.prom*p.width/(q.prom*q.width*ratio);
    if(v<.65||v>1.5)continue;
    const old=options.get(orb);
    if(!old||Math.abs(old.gap-d)>Math.abs(gap-d))options.set(orb,{orb,be:e,gap,d,ratio});
  }
  return options.size===1?[...options.values()][0]:null;
}
const pairedCache10=new WeakMap();
function comparePair10(t,photon){
  const pair=pair10(t);
  if(!pair||!sourceAllows(photon,pair.be,t.peaks[0].e)||
     !sourceAllows(photon,pair.be+pair.gap,t.peaks[1].e))return null;
  if(pairedCache10.has(t))return pairedCache10.get(t);
  pairedCache10.set(t,null);
  if(t.x.length>2500||t.balance?.percent>=25)return null;
  const {orb,gap,d,ratio}=pair,[p,q]=t.peaks;
  const row={e:p.e,w:p.width,ratio,split:gap};
  if(p.e+gap>=t.x.at(-1)||Math.min(q.width,p.width)<t.res||Math.max(q.width,p.width)>12)return null;
  const a=fit({...t,free:false},[row],.30,.6);
  const b=fit({...t,free:true},[{...row,split:d,w2:q.width}],.30,.6);
  if(![a.r2,b.r2,b.dw].every(Number.isFinite))return null;
  const val={orb,gap,d,ratio,r0:a.r2,r1:b.r2,dw:b.dw,w:b.rows[0].w,w2:b.rows[0].w2};
  pairedCache10.set(t,val);
  return val;
}

const intervalCache10=new WeakMap();
function interval10(t){
  if(intervalCache10.has(t))return intervalCache10.get(t);
  intervalCache10.set(t,null);
  if(t.peaks.length!==2||t.rescued||!(t.balance?.percent<10)||t.x.length>2500)return null;
  const [p,q]=t.peaks;
  if(!independentPeak(t,q)||q.e-p.e<Math.max(2,1.8*p.width,1.8*q.width)||Math.min(p.contrast,q.contrast)<12)return null;
  let trial;
  try{trial=fit({...t,equalW:false},[p,q].map(a=>({e:a.e,w:a.width,ratio:1,split:0})),.30,.4);}
  catch(err){return null;}
  const [a,b]=trial.rows,d=b.e-a.e,ratio=a.area/b.area;
  if(!(trial.r2>=.97)||!(ratio>0)||Math.abs(Math.log(a.w/b.w))>.25||Math.abs(d-(q.e-p.e))>.15)return null;
  const possible=new Map();
  for(const [orb,e,g] of anchors){
    if(!g||!spin[orb.at(-1)]||Math.abs(d-g)>.10||Math.abs(q.e-p.e-g)>.16||Math.abs(a.e-e)>8)continue;
    if(Math.abs(Math.log(ratio/spin[orb.at(-1)][2]))>.28)continue;
    possible.set(orb,{orb,gap:0,d,ratio,level:'pending'});
  }
  const hit=possible.size===1?[...possible.values()][0]:null;
  intervalCache10.set(t,hit);
  return hit;
}
