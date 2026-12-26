// Group spectra by specimen before computing any paired quantity.
function freshSeries(){return {enabled:false,orb:'',order:[],notes:{},tracks:{}};}
let series=freshSeries();
const groupKey=s=>(s.control?'C:':'S:')+s.group;
const groupLabel=g=>g?(g.startsWith('C:')?'Control · ':'')+g.slice(2):'';
function sampleGroups(){
  const keys=[...new Set(files.map(groupKey))];
  return [...new Set([...series.order.filter(g=>keys.includes(g)),...keys])];
}
const analysisGroup=()=>groupKey(current()?.control?files.find(s=>!s.control):current());
const groupTag=g=>'S'+(sampleGroups().indexOf(g)+1);
function importGroup(hint,action,names,groups){
  if(!hint)return action==='control'?'Control':action==='append'?analysisGroup().slice(2):'Sample 1';
  if(groups.has(hint))return groups.get(hint);
  let base=hint.trim().slice(0,480)||'Sample',key=base,i=2;
  while(names.has(key))key=base+' ('+(i++)+')';
  groups.set(hint,key);names.add(key);return key;
}
function invalidateSeries(){for(const t of Object.values(series.tracks))t.confirmed='';}
function restoreSeries(v){
  const o=freshSeries();if(v==null)return o;
  function bad(){throw Error('Invalid series settings in project. ');}
  const key=g=>typeof g==='string'&&/^[CS]:./.test(g)&&g.length<=502;
  if([v.notes,v.tracks].some(q=>q!=null&&(typeof q!=='object'||Array.isArray(q))))bad();
  if(!Array.isArray(v.order)||!v.order.every(key)||v.orb&&!orbitals.includes(v.orb))bad();
  o.enabled=!!v.enabled;o.order=v.order;o.orb=v.orb||'';
  for(const [g,n] of Object.entries(v.notes||{})){
    if(!key(g)||typeof n!=='string'||n.length>1000)bad();o.notes[g]=n;
  }
  for(const [orb,t] of Object.entries(v.tracks||{})){
    if(!t||typeof t!=='object'||Array.isArray(t)||!orbitals.includes(orb)||!key(t.ref)||![t.lo,t.hi,t.be,t.w].every(n=>n===null||Number.isFinite(n))||
      (t.lo==null)!==(t.hi==null)||t.lo!=null&&t.lo>=t.hi||[t.be,t.w].some(n=>n!=null&&n<=0)||typeof t.confirmed!=='string')bad();
    o.tracks[orb]={ref:t.ref,lo:t.lo,hi:t.hi,be:t.be,w:t.w,confirmed:t.confirmed};
  }
  return o;
}
const seriesCore=s=>s.cfg.mode==='narrow'&&s.cfg.orb&&!s.band&&!s.cropped&&!s.data.meta?.auger&&!isBandOnly(s.data.meta);
const seriesOrbs=()=>[...new Set(files.filter(seriesCore).map(displayedModelOrb).filter(Boolean))];
const windowsBE={...Object.fromEntries(Object.entries(augerGroups).map(([orb,a])=>[orb,a.slice(1,3)])),'Cu 2p':[929,937],'Pd 3d':[332,339],'Mo 3d':[226.9,233.7],'Fe 2p':[703,715],'Ni 2p':[849,858],'O 1s':[526,536],'Co 2p':[775,785],'Mn 2p':[635,646],'Cr 2p':[571,581],'Ti 2p':[451,461]};
function trackConfig(orb){
  const keys=sampleGroups(),old=series.tracks[orb];
  const [lo,hi]=windowsBE[orb]||[null,null];
  const ref=keys.find(g=>files.some(s=>groupKey(s)===g&&seriesCore(s)&&s.cfg.orb===orb))||keys[0];
  return old?{...old}: {ref,lo,hi,be:null,w:null,confirmed:''};
}
function trackSignature(orb){
  return JSON.stringify(files.filter(s=>s.cfg.orb===orb||s.data.meta?.auger).map(s=>[s.id,groupKey(s),s.cfg,s.cal,s.gasOK,s.cropped,!!s.band,s.data.meta?.pass,s.data.meta?.photon,s.trace.peaks.map(p=>[p.e,p.width])]));
}
function weakReason(s,p){
  const t=s.trace;
  if(t.failed||t.breaks.size)return 'Background failure or energy gap';
  if(!(t.area>0))return 'Nonpositive net integral';
  if(!p)return 'No apex detected in window';
  if(p.contrast!=null&&p.contrast<8)return 'Weak peak; prominence / estimated noise < 8';
  if(!(p.height>0)||p.width<3*t.step||p.loCross<=t.x[0]||p.hiCross>=t.x.at(-1))return 'Insufficient shape coverage or sampling';
  return '';
}
function augerPair(s,p){
  const def=augerGroups[s.cfg.orb];
  if(!def||!p||p.e<def[1]||p.e>def[2])return null;
  const [label,,,lo,hi]=def;
  const all=files.filter(a=>groupKey(a)===groupKey(s)&&a.data.meta?.auger&&
    [a.data.meta.blockName,a.data.label,a.data.meta.transition].some(n=>String(n).replace(/[ _-]/g,'').toLowerCase().includes(label.replace(' ','').toLowerCase())));
  if(!all.length)return null;
  const a=all[0],m=a.data.meta,b=s.data.meta,q=a.trace.peaks[0];
  const photon=b?.photon??s.cfg.hv,hv=m.photon??a.cfg.hv;
  if(all.length!==1||a.cfg.mode!=='narrow'||a.cropped||a.band||weakReason(a,q)||weakReason(s,p)||!photon||!hv||s.cropped||s.band||s.cfg.guessed||
    Math.abs(hv-photon)>.01||Math.abs(s.cfg.shift-a.cfg.shift)>.0001||(m.work??0)!==(b?.work??0)||
    (m.kinetic&&!Number.isFinite(m.work))||a.cfg.ap!==s.cfg.ap)return {issue:label+' Duplicate data, quality issue or inconsistent referencing; α′ calculation suspended'};
  const ke=augerKE(a,q.e);
  if(ke<lo||ke>hi)return {issue:'Cross-check '+label+' kinetic energy coordinates'};
  return {ke,alpha:ke+p.e};
}
const seriesAnchorNote='Peak may be an energy reference; position constrained';
function seriesRow(g,orb,c){
  const regions=files.filter(s=>groupKey(s)===g&&seriesCore(s)&&s.cfg.orb===orb);
  if(regions.length!==1)return {g,block:regions.length?'Multiple regions for the same orbital. Assign groups.':'Missing independent narrow spectrum'};
  const s=regions[0],t=s.trace;
  if(files.some(b=>b!==s&&!b.cfg.orb&&groupKey(b)===g&&b.cfg.mode==='narrow'&&!b.band&&!b.cropped&&!b.data.meta?.auger&&!isBandOnly(b.data.meta)&&
      b.trace.peaks[0]&&b.trace.x[0]<=t.x.at(-1)&&b.trace.x.at(-1)>=t.x[0]&&matches(b.trace.peaks[0].e,b.trace.peaks,b.cfg.tol,orb).length))
    return {g,block:'An unassigned narrow spectrum in this group may belong to the same orbital. Specify its orbital or group first. '};
  const queue=t.peaks.filter(p=>c.lo==null||p.e>=c.lo&&p.e<=c.hi);
  const p=queue[0],block=weakReason(s,p);
  if(block)return {g,s,block};
  if(!sourceAllows(photonEnergy(s),p.e))return {g,s,block:'inaccessible under the current source'};
  const why=quality(s,p,orb);
  if(t.rescued)why.push('fallback background, use for peak location only');
  const anchored=s.cal&&Math.abs(p.e-s.cal.target)<=Math.max(.05,t.step);
  if(anchored)why.push(seriesAnchorNote);
  if(s.cfg.resolution&&t.step>s.cfg.resolution/2)why.push('Insufficient sampling within instrument bandwidth');
  const altBg=s.trace.actualBg==='linear'?'shirley':'linear';
  const alt=background(t.x,t.y,altBg);
  const otherNet=t.y.map((v,i)=>v-alt.base[i]);
  const altPeak=!alt.warning&&integral(t.x,otherNet)>0?detect(t.x,otherNet,s.cfg.prom,s.cfg.distance).find(q=>c.lo==null||q.e>=c.lo&&q.e<=c.hi):null;
  if(!altPeak)why.push('Main peak unavailable under alternative background');
  if(p.localSn!=null&&!t.noise?.warning&&p.localSn<5)why.push('Peak prominence below 5σ of specified noise');
  if(s.data.recordedShift!=null&&Math.abs(s.data.recordedShift-s.cfg.shift)>1e-5)why.push('File reference shift differs from current setting');
  if(s.cfg.guessed)why.push('Orbital inferred by program');
  if(queue.length>1&&queue[1].prom>p.prom*.35)why.push('Competing peaks in window; check tracked peak');
  if(t.comparison.change!=null&&Math.abs(t.comparison.change)>20)why.push('Integral sensitive to background');
  const aug=augerPair(s,p);
  if(aug?.issue)why.push(aug.issue);
  const extras=t.peaks.filter(q=>q!==p&&!weakReason(s,q)&&sourceAllows(photonEnergy(s),q.e));
  return {g,s,p,why,extras,aug,altPeak,altBg,anchored};
}
function extraChanges(a,b){
  // Compare offsets from the two primary maxima, restricted to shared support.
  const inside=(r,q,t)=>{
    const e=q.e-r.p.e+t.p.e;
    return e>t.s.trace.x[0]+q.width/2&&e<t.s.trace.x.at(-1)-q.width/2;
  };
  const left=b.extras.filter(q=>inside(b,q,a));
  const added=[],matched=[];
  const tol=Math.max(.5,2*a.s.trace.step,2*b.s.trace.step);
  for(const p of a.extras.filter(q=>inside(a,q,b))){
    const dist=q=>Math.abs((p.e-a.p.e)-(q.e-b.p.e));
    left.sort((q,r)=>dist(q)-dist(r));
    if(left.length&&dist(left[0])<=tol)matched.push({p,q:left.shift()});
    else added.push(p);
  }
  return {added,lost:left,matched,tol};
}
function commonPeakWindow(r,b){
  return [r.p,b.p].every(p=>[r.s,b.s].every(s=>p.e>=s.trace.x[0]&&p.e<=s.trace.x.at(-1)));
}
function seriesTrack(orb){
  const c=trackConfig(orb),rows=sampleGroups().map(g=>seriesRow(g,orb,c)),base=rows.find(r=>r.g===c.ref);
  const confirmed=!!c.confirmed&&c.confirmed===trackSignature(orb);
  for(const [i,r] of rows.entries()){
    if(!r.p){r.status=r.block;continue;}
    const prev=rows[i-1];
    if(prev?.p&&commonPeakWindow(r,prev)){
      r.stepE=r.p.e-prev.p.e;r.stepW=r.p.width-prev.p.width;
      const pending=z=>Number.isFinite(z.s.data.recordedShift)?z.s.data.recordedShift-z.s.cfg.shift:0;
      if(Math.abs(pending(r))+Math.abs(pending(prev))>1e-6)r.historyStep=r.stepE+pending(r)-pending(prev);
    }
    if(!base?.p){r.status='Baseline sample unavailable. Select a valid sample.';continue;}
    if(r===base){r.status='Baseline sample';continue;}
    const a=r.s,b=base.s;
    r.de=r.p.e-base.p.e;r.dw=r.p.width-base.p.width;
    if(r.p.width>=5*r.s.trace.step&&base.p.width>=5*base.s.trace.step&&Number.isFinite(r.p.asym)&&Number.isFinite(base.p.asym))r.da=r.p.asym-base.p.asym;
    if(r.aug?.alpha&&base.aug?.alpha)r.dalpha=r.aug.alpha-base.aug.alpha;
    if(!commonPeakWindow(r,base)){
      delete r.de;delete r.dw;delete r.da;delete r.dalpha;r.status='No common main-peak window; comparison suspended';continue;
    }
    r.changes=extraChanges(r,base);
    r.why.push(...base.why.map(n=>'Baseline sample · '+n));
    const m=a.data.meta,n=b.data.meta;
    if((m||n)&&(!m?.pass||!n?.pass))r.why.push('Incomplete pass energy records');
    if(m?.pass&&n?.pass&&Math.abs(m.pass-n.pass)>.01)r.why.push('Different pass energies');
    if((photonEnergy(a)>0)!==(photonEnergy(b)>0))r.why.push('photon energy missing for one spectrum, verify excitation conditions');
    else if(Math.abs((photonEnergy(a)??0)-(photonEnergy(b)??0))>.1||a.cfg.source!==b.cfg.source)r.why.push('Different excitation conditions');
    if(a.cfg.resolution!==b.cfg.resolution||Math.abs(a.trace.step-b.trace.step)>.05*Math.min(a.trace.step,b.trace.step))r.why.push('Different resolutions or steps');
    if(a.trace.actualBg!==b.trace.actualBg||a.cfg.useTransmission!==b.cfg.useTransmission||a.cfg.distance!==b.cfg.distance||a.cfg.prom!==b.cfg.prom)r.why.push('Different backgrounds or detection rules');
    if(a.cfg.ap!==b.cfg.ap)r.why.push('Pressure conditions changed; check gas phase, scattering and potential');
    if(Math.abs(a.cfg.low-b.cfg.low)>1||Math.abs(a.cfg.high-b.cfg.high)>1)r.why.push('Different background endpoints');
    if(!!a.data.demo!==!!b.data.demo)r.why.push('Simulated and measured data cannot corroborate each other');
    if(r.altPeak&&base.altPeak&&r.altBg===base.altBg){
      r.bgE=(r.altPeak.e-base.altPeak.e)-r.de;r.bgW=(r.altPeak.width-base.altPeak.width)-r.dw;
      if(c.be&&Math.abs(r.bgE)>=c.be||c.w&&Math.abs(r.bgW)>=c.w)r.why.push('Background-induced difference reaches the cross-check threshold');
    }
    const branches=z=>new Set(matches(z.p.e,z.s.trace.peaks,z.s.cfg.tol,orb).filter(h=>h.branch).map(h=>h.branch));
    const l=branches(r),h=branches(base);
    if(l.size&&h.size&&![...l].some(v=>h.has(v)))r.why.push('Different spin branches may have been selected');
    const ok=confirmed&&!r.why.length;
    r.shapeOK=confirmed&&r.why.every(q=>q===seriesAnchorNote||q==='Baseline sample · '+seriesAnchorNote);
    r.flagE=ok&&c.be!=null&&Math.abs(r.de)>c.be+1e-9;
    r.flagW=r.shapeOK&&c.w!=null&&Math.abs(r.dw)>c.w+1e-9;
    r.status=!ok&&r.shapeOK?'Position constrained · '+(r.flagW?'width change exceeds threshold':c.w?'width change within threshold':'width threshold missing'):!ok?'Descriptive only':(r.flagE||r.flagW)?'Exceeds cross-check threshold · '+[r.flagE?'Peak position':'',r.flagW?'Width':''].filter(Boolean).join(' '):
      c.be&&c.w?'Neither exceeds threshold':c.be||c.w?'No configured threshold exceeded':'No threshold set';
  }
  return {orb,c,rows,base,confirmed};
}
function seriesTracks(){
  return seriesOrbs().filter(o=>new Set(files.filter(s=>seriesCore(s)&&s.cfg.orb===o).map(groupKey)).size>=2||series.tracks[o]).map(seriesTrack);
}
const peakNumbers=a=>a.slice(0,8).map(p=>fmt(p.e)).join(', ')+(a.length>8?' and others '+a.length+' positions':'');
function seriesMeaning(t,r){
  if(!r.changes)return '';
  const {orb,base}=t,change=r.changes;
  const parts=[];
  if(Math.abs(r.bgE)>=.15||Math.abs(r.bgW)>=.3)parts.push('Changing background substantially affects '+[Math.abs(r.bgE)>=.15?'Peak shift':'',Math.abs(r.bgW)>=.3?'Width difference':''].filter(Boolean).join(' and ')+'. Check background endpoints and energy loss tail first. ');
  if(change.added.length)parts.push('New candidate '+peakNumbers(change.added)+' eV. ');
  if(change.lost.length)parts.push('Previous '+peakNumbers(change.lost)+' eV position no longer paired. ');
  if(r.anchored||base.anchored)parts.push('Calibration constrains reference-peak shifts. Do not infer charge transfer independently from them. ');
  else if(r.flagE&&Math.abs(r.de)>Math.max(r.s.trace.step,base.s.trace.step)+1e-9){
    parts.push(r.de>0?'The main peak shifts to higher BE. Possible causes include lower local electron density, weaker final-state screening or positive charging. ':'The main peak shifts to lower BE. Possible causes include electron enrichment, stronger final-state screening or reduced charging. ');
  }
  else if(Math.abs(r.de)<=Math.max(r.s.trace.step,base.s.trace.step)+1e-9)parts.push('The shift does not exceed the coarser sampling step. Its direction alone cannot establish a mechanism.');
  else if(t.c.be!=null&&Math.abs(r.de)<=t.c.be)parts.push('The shift does not exceed the review threshold. Its direction alone does not support a chemical interpretation.');
  else if(Math.abs(r.de)>=Math.max(r.s.trace.step,base.s.trace.step))parts.push('The peak difference is descriptive only. Check energy referencing, branch correspondence and the shift threshold first.');
  if(r.flagW)parts.push(r.dw>0?'The envelope broadens. Test overlapping coordination environments, unresolved multiplets or differential charging. ':'The envelope narrows. Test reduced overlap, more uniform charging or a change in instrumental resolution. ');
  if(r.shapeOK&&Math.abs(r.da)>.12)parts.push('Half-width asymmetry shifts toward the '+(r.da>0?'higher':'lower')+' BE side. Check neighboring peaks, energy loss tails and background. ');
  const sat=r.extras.filter(q=>q.e-r.p.e>5&&q.e-r.p.e<11.5);
  if(orb==='Cu 2p'&&r.p.e>929&&r.p.e<937){
    if(sat.length)parts.push('High-BE side: '+peakNumbers(sat)+' eV structure is consistent with Cu(II) charge-transfer shake-up. Cu(0) and Cu(II) α′ can overlap. Inspect main lines and loss spectra together. ');
    else if(r.dalpha!=null&&Math.abs(r.dalpha)>1)parts.push('A clear α′ change suggests different relaxation or screening. About 1849 eV supports a Cu(I) oxide candidate; near 1851 eV distinguish metal from Cu(II). ');
    else parts.push('Cu(0) and Cu(I) main peaks are close. Small shifts cannot distinguish them; shake-up structure and available Auger line shapes provide independent evidence. ');
  }
  if(['Fe 2p','Ni 2p'].includes(orb)&&r.p.e>=windowsBE[orb][0]&&r.p.e<=windowsBE[orb][1]){
    if(sat.length)parts.push('High-BE separation from main peak: '+sat.map(q=>fmt(q.e-r.p.e)).join(', ')+' eV. Check ligand charge-transfer satellites and energy loss. ');
    parts.push(orb==='Fe 2p'?'Fe 2p exchange multiplets and overlapping Fe(II)/Fe(III) envelopes can alter apices and widths. Compare complete standard spectra. ':'Metal energy losses, different screened final states and oxide satellites redistribute Ni 2p spectral weight. One apex cannot establish oxidation state. ');
    parts.push(reviewLines11(photonEnergy(r.s),[['O 1s',531]]));
  }
  if(orb==='Mn 2p'){
    parts.push('Overlapping Mn 2p multiplets can move the envelope apex. '+(Math.abs(r.de)<Math.max(r.s.trace.step,base.s.trace.step)?'Shift below one sampling step. Do not interpret its direction before remeasurement. ':reviewLines11(photonEnergy(r.s),cautionReviews[orb])));
  }
  if(orb==='Co 2p')parts.push('Check oxygen coordination, exchange multiplets, final-state screening and Ba 3d interference. '+(sat.length?'High-BE side: '+peakNumbers(sat)+' eV may include a charge-transfer satellite. ':'An unresolved satellite does not rule out an oxide. '));
  if(orb==='Pd 3d')parts.push('Oxygen coordination and metallic screening can both affect the main peak. Compare branch spacings and check asymmetric tails and X-ray-induced reduction. ');
  if(orb==='O 1s')parts.push('Distinguish lattice oxygen, hydroxyl, adsorbates and gas-phase O₂. A high-BE shoulder alone cannot quantify oxygen vacancies. ');
  if(!parts.length)parts.push('Numerical differences only. Use repeat scans under identical conditions to estimate resolvable changes. ');
  return parts.map(part=>part.trim()).join(' ');
}

function seriesPlot(t){
  const live=t.rows.filter(r=>r.p);
  if(live.length<2)return para('Fewer than two valid spectra. No overlay drawn. ','flag');
  const low=Math.max(...live.map(r=>r.s.trace.x[0])),high=Math.min(...live.map(r=>r.s.trace.x.at(-1)));
  if(!(high>low)||live.some(r=>r.p.e<low||r.p.e>high))return para('Common energy range does not include all valid peaks. No overlay drawn. ','flag');
  const X=e=>(58+662*(high-e)/(high-low)).toFixed(2);
  const Y=v=>(222-185*v).toFixed(2);
  const label=(x,y,text,fill='#405568',anchor='middle')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" font-family="sans-serif" font-size="13" fill="'+fill+'">'+html(text)+'</text>';
  let graph='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 762 296" width="762" height="296" style="width:100%;height:auto" role="img" aria-label="'+html(t.orb)+' Net spectra over common interval"><defs><clipPath id="clip'+orbitals.indexOf(t.orb)+'"><rect x="57" y="24" width="664" height="220"/></clipPath></defs><rect width="762" height="296" rx="9" fill="#f6fafb"/>';
  for(let i=0;i<=5;i++){
    const e=high-i*(high-low)/5;
    graph+='<path d="M'+X(e)+' 26V244" stroke="#d9e4ea"/>'+label(X(e),262,fmt(e,high-low<8?2:1));
  }
  for(const v of [0,.5,1])graph+='<path d="M58 '+Y(v)+'H720" stroke="#bbccd5"/>'+label(44,+Y(v)+4,fmt(v,1),'#536a75','end');
  graph+=label(389,285,'Binding energy (eV)')+label(58,18,t.orb+'   /   normalized intensity','#244657','start');
  let legend='';
  for(const r of live){
    const a=r.s.trace,i=t.rows.indexOf(r),color=colors[i%colors.length];
    const pts=a.x.map((x,j)=>[x,a.net[j]]).filter(([x])=>x>=low&&x<=high);
    const max=extent(pts.map(v=>v[1]))[1];if(!(max>0))continue;
    const path=pts.map(([x,y])=>X(x)+' '+Y(y/max)).join('L');
    graph+='<path d="M'+path+'" clip-path="url(#clip'+orbitals.indexOf(t.orb)+')" stroke="'+color+'" stroke-width="1.65" fill="none" '+(i>=colors.length?'stroke-dasharray="'+(2+i%6)+' 3"':'')+'/><circle cx="'+X(r.p.e)+'" cy="'+Y(r.p.height/max)+'" r="3.1" stroke="white" fill="'+color+'"/>';
    legend+='<span style="color:'+color+'">● S'+(i+1)+'　'+fmt(r.p.e)+' eV</span>　';
  }
  return '<div class="stackPlot">'+graph+'</svg><div>'+legend+'</div></div>'+para('Each net spectrum is normalized to its maximum in the common range. Dots indicate tracked peaks; no apex alignment is applied. Values below −0.12 are clipped. Do not infer abundance from intensities. ','mini');
}
function seriesSection(t){
  const {orb,c,rows,base}=t;
  let out='<section class="track"><h3>'+html(orb)+'　·　'+(c.lo==null?'Most prominent peak across region':fmt(c.lo)+' – '+fmt(c.hi)+' eV')+'</h3>';
  const flagged=rows.filter(r=>r.flagE||r.flagW).map(r=>groupTag(r.g));
  out+=para('Using '+(base?groupTag(base.g):'removed sample')+' as baseline. '+(t.confirmed?'Common branch and acquisition comparability confirmed; still inspect each spectrum. ':c.confirmed?'Settings changed. Reconfirm. ':'Comparability unconfirmed. Differences are descriptive only. ')+' ΔBE / Δwidth cross-check thresholds: '+fmt(c.be)+' / '+fmt(c.w)+' eV. '+(flagged.length?' Samples exceeding threshold '+flagged.join(', ')+'. ':''),'readout');
  out+=seriesPlot(t);
  out+=reportTable(['ID','Apex BE','ΔBE','Width W','ΔW','Δasymmetry','ΔBE / ΔW vs previous','Interpretation'],rows.map((r,i)=>['S'+(i+1),fmt(r.p?.e,3),signed(r.de),fmt(r.p?.width,3),signed(r.dw),signed(r.da),signed(r.stepE)+' / '+signed(r.stepW),r.status]));
  const hist=rows.map((r,j)=>Number.isFinite(r.historyStep)?'S'+j+' → S'+(j+1)+' ΔBE changes from '+signed(r.stepE)+' to '+signed(r.historyStep)+' eV'+(r.historyStep*r.stepE<0?' (direction reverses)':''):'').filter(Boolean);
  if(hist.length)out+=para('Energy-scale sensitivity: replacing each applicable shift with its file BE ADD, while tracking the same apex, gives '+hist.join(', ')+'. Hypothetical check only; data are unchanged. Verify whether prior processing already applied the shift before interpreting direction. ','flag');
  const sens=rows.filter(r=>Number.isFinite(r.bgE));
  if(sens.length)out+=para('Background sensitivity: switching to '+sens[0].altBg+' and redetecting peaks changes ΔBE and ΔW by '+sens.map(r=>groupTag(r.g)+' ('+signed(r.bgE)+', '+signed(r.bgW)+')').join(', ')+' eV. These are processing differences, not total measurement uncertainty. ','mini');
  if(rows.some(r=>r.aug)){
    out+='<h4>'+html(orb)+' and '+html(augerGroups[orb][0])+' Joint cross-check</h4>'+reportTable(['Sample','Auger kinetic energy','α′ / eV','Δα′ / eV','Auger cross-check'],rows.map((r,i)=>['S'+(i+1),fmt(r.aug?.ke,3),fmt(r.aug?.alpha,3),signed(r.dalpha),r.aug?.issue||(r.aug?'Verify same location and energy scale':'Unpaired')]));
    out+=para('α′ = BE(main branch) + KE(corresponding Auger line), estimated from main maxima of the same spectrum group. Verify transitions manually for multiple channels, especially Ag MNN. Uniform stable charging can cancel through opposite shifts; differential charging, sampling depth and incorrect Auger selection can still interfere. H 218 · F 54 · T 48 · R1 Table 1. ','mini');
  }
  for(const [i,r] of rows.entries()){
    if(!r.p){out+=para('S'+(i+1)+'　'+r.block+'; excluded from the valid spectra for this orbital comparison. ','flag');continue;}
    if(r.why.length)out+=para('S'+(i+1)+'　'+r.why.join(', ')+'. ','flag');
    if(!r.changes)continue;
    out+=para('S'+(i+1)+' pairs '+groupTag(base.g)+'　'+seriesMeaning(t,r));
    const moved=r.changes.matched.filter(({p,q})=>Math.abs(p.e-q.e)>=.5||Math.abs(p.width-q.width)>=.3);
    if(moved.length)out+=para('Secondary peaks paired by spacing relative to the main peak '+moved.slice(0,6).map(({p,q})=>fmt(q.e)+' → '+fmt(p.e)+' eV, ΔW '+signed(p.width-q.width)).join('. ')+'. ','mini');
  }
  const first=base?.p?base:rows.find(r=>r.p);
  if(first)out+=para('Cross-check procedure '+(orb==='Cu 2p'?'Compare the two satellite shapes. Rule out metallic plasmon losses and differential charging. T 41–48 · F 54':orbitalAdvice(orb,first.s,first.p)),'mini');
  if(['Cu 2p','Fe 2p','Ni 2p','Co 2p','Mn 2p','Cr 2p'].includes(orb))out+=para('Metal tails, satellites and multiplets can depart from a symmetric pseudo-Voigt model. Inspect residuals across the full region and compare standard spectra. Do not treat each fitted component as a distinct oxidation state or report state fractions from its area. P 106 · B 145–147 · T 41–45','flag');
  return out+'</section>';
}
function seriesIntro(){
  return para('Compare in the listed order. Differences are current sample minus baseline or previous sample, in eV. W is the observed envelope width at half prominence, not fitted FWHM. Asymmetry = (high-BE half-width − low-BE half-width) / W. Peaks are selected by prominence inside the window. Changing relative intensities of overlapping components can move the apex. ')+
    para('All mechanisms are hypotheses. First exclude differences in energy scale, charging, resolution and background. A 0.50 eV shift, 0.30 eV width difference or 0.12 asymmetry change only expands the guidance. A separate alert flags a between-background change of 0.15 eV in shift or 0.30 eV in width difference. Secondary peaks are paired by spacing from the main peak in the common range, with tolerance equal to the greater of 0.50 eV and twice the larger step. An unpaired peak may have shifted, merged or fallen below threshold; this does not prove appearance or disappearance. ','mini');
}
function pairedSpacing(tracks){
  const rows=[];
  for(const [i,u] of tracks.entries())for(const v of tracks.slice(i+1)){
    if(symbol(u.orb)===symbol(v.orb))continue;
    for(let j=1;j<u.rows.length;j++){
      const a=u.rows[j-1],b=u.rows[j],c=v.rows[j-1],d=v.rows[j];
      if(!Number.isFinite(b.stepE)||!Number.isFinite(d.stepE))continue;
      const same=[a,b,c,d].every(r=>!r.anchored)&&Math.abs(a.s.cfg.shift-c.s.cfg.shift)<1e-6&&Math.abs(b.s.cfg.shift-d.s.cfg.shift)<1e-6;
      const delta=b.stepE-d.stepE;
      const limit=u.c.be&&v.c.be?u.c.be+v.c.be:null;
      const verified=same&&u.confirmed&&v.confirmed&&[a,b,c,d].every(r=>!r.why.length);
      const note=!same?'Region-specific shift or reference constraint; check zero point first':!verified||!limit?'Descriptive only; verify common reference':Math.abs(delta)>limit?'Exceeds sum of cross-check thresholds; inspect local changes':'Within sum of cross-check thresholds';
      rows.push([groupTag(a.g)+' → '+groupTag(b.g),u.orb+' − '+v.orb,signed(b.stepE),signed(d.stepE),signed(delta),note]);
    }
  }
  if(!rows.length)return '';
  return '<h3>Cross-element peak spacing in adjacent samples</h3>'+reportTable(['Order','Orbital A − B','ΔA','ΔB','ΔA − ΔB / eV','cross-check'],rows)+
    para('If two regions of a sample share a stable zero, a common rigid charging shift cancels in the spacing difference. Opposite shifts cannot arise from a common translation alone. Exclude drift between acquisitions, differential charging, switching of the tracked apex and gas-phase overlap before considering coordination or local potential. H 218 · F 426 · T 116–123','mini');
}
function seriesReport(){
  if(!series.enabled||sampleGroups().length<2)return '';
  const tracks=seriesTracks();
  return '<h2>Series comparison · changes and physical interpretation</h2>'+reportTable(['ID','Sample or state','Conditions and prior information','Region count'],sampleGroups().map((g,i)=>['S'+(i+1),groupLabel(g),series.notes[g]||'—',files.filter(s=>groupKey(s)===g).length]))+
    seriesIntro()+pairedSpacing(tracks)+(tracks.length?tracks.map(seriesSection).join(''):para('No comparable common orbital. Add independent narrow spectra and verify orbitals. '));
}
function seriesCSV(){
  const tracks=seriesTracks();if(!tracks.length)throw Error('Import same-orbital narrow spectra from at least two samples. ');
  const rows=[['ID','Sample','Condition','Orbital','Baseline sample','Tracking lower bound','Tracking upper bound','Apex_BE_eV','Width_eV','Asymmetry','ΔBE_vs_baseline','Δwidth','Δasymmetry','ΔBE_vs_previous','Δwidth_vs_previous','Auger_KE','Modified Auger parameter','Δα','BE threshold','Width threshold','Comparability confirmed','Interpretation','Cross-check items','New candidate','No longer paired','Secondary peak pairs: previous → current BE and ΔW','Possible mechanism','Original region','Axis shift','Background','Pass energy','Step','Alternative background','Change in ΔBE with alternative background','Change in ΔW with alternative background','ΔBE vs previous assuming file shift','Negative area as percent of positive area']];
  for(const t of tracks)for(const r of t.rows)rows.push([groupTag(r.g),groupLabel(r.g),series.notes[r.g],t.orb,groupLabel(t.c.ref),t.c.lo,t.c.hi,r.p?.e,r.p?.width,r.p?.asym,r.de,r.dw,r.da,r.stepE,r.stepW,r.aug?.ke,r.aug?.alpha,r.dalpha,t.c.be,t.c.w,t.confirmed?'Yes':'No',r.status,r.why?.join(', '),r.changes&&peakNumbers(r.changes.added),r.changes&&peakNumbers(r.changes.lost),r.changes?.matched.map(({p,q})=>fmt(q.e)+'→'+fmt(p.e)+' ΔW '+signed(p.width-q.width)).join(', '),seriesMeaning(t,r),r.s?.data.name,r.s?.cfg.shift,r.s?.trace.actualBg,r.s?.data.meta?.pass,r.s?.trace.step,r.altBg,r.bgE,r.bgW,r.historyStep,r.s?.trace.balance?.percent]);
  csv('series',rows);
}
function seriesPanel(s){
  const keys=sampleGroups(),orbs=seriesOrbs();
  const orb=orbs.includes(series.orb)?series.orb:seriesTracks()[0]?.orb||orbs[0];
  let out='<div class="titleRow"><h3>Series comparison · '+keys.length+(keys.length===1?' sample':' samples')+'</h3><div class="inline"><button id="showComparison" class="primary">Compare spectra and differences</button><button id="seriesExport">Export differences CSV</button><button id="seriesReport">Preview report</button></div></div>'+
    para('At import choose “New series” or “Add new samples to series”. Use “Add to current sample” for additional narrow spectra of the same sample. Verify grouping and order below. The report lists all common orbitals. ','mini');
  out+=table(['Order','Name and conditions','Imported regions'],keys.map((g,i)=>'<tr><td>S'+(i+1)+' <button data-up="'+i+'" '+(!i?'disabled':'')+' aria-label="Move earlier">↑</button> <button data-down="'+i+'" '+(i===keys.length-1?'disabled':'')+' aria-label="Move later">↓</button></td><td><b>'+html(groupLabel(g))+'</b><br><input class="stateNote" maxlength="1000" id="state'+i+'" placeholder="Conditions, composition or treatment" value="'+html(series.notes[g]||'')+'"></td><td>'+files.filter(f=>groupKey(f)===g).map(f=>'<button data-pick="'+files.indexOf(f)+'">'+html(f.data.meta?.auger?f.data.label:f.cfg.mode==='survey'?'survey spectrum':displayedModelOrb(f)||(f.cfg.guessed?blockedPresetLabel:'Undetermined'))+'</button>').join(' ')+'</td></tr>'));
  out+='<div class="inline"><button id="saveStates">Save conditions</button><button id="useForSeries">Move current region to </button><input id="moveName" maxlength="480" list="knownGroups" value="'+html(s.group)+'"><datalist id="knownGroups">'+keys.filter(g=>g.slice(0,2)===groupKey(s).slice(0,2)).map(g=>'<option value="'+html(g.slice(2))+'"></option>').join('')+'</datalist></div>'+para('Click a region to select its spectrum. Enter an existing name to merge groups or a new name to split one out. Check existing quantification and watched peaks after regrouping. ','mini');
  if(!orb||keys.length<2)return out+para('Import an independent narrow spectrum of the same orbital and confirm region labels. Survey spectra, excerpts and Auger spectra are excluded from core-level tracking. ','flag');
  const t=seriesTrack(orb),c=t.c;
  const num=(id,label,v)=>'<label>'+label+'<input type="number" id="'+id+'" step="any" placeholder="Not set" value="'+html(v??'')+'"></label>';
  out+='<div class="trackForm"><label>Tracked orbital<select id="trackOrb">'+choices(orbs.map(o=>[o,o]),orb)+'</select></label><label>Baseline sample<select id="trackRef">'+choices([...(!keys.includes(c.ref)?[['','Select again']]:[]),...keys.map((g,i)=>[g,'S'+(i+1)+'　'+groupLabel(g)])],c.ref)+'</select></label>'+
    num('trackLo','Lower bound / eV',c.lo)+num('trackHi','Upper bound / eV',c.hi)+num('trackE','Peak shift threshold / eV',c.be)+num('trackW','Width threshold / eV',c.w)+'</div>'+
    '<div class="inline"><label><input type="checkbox" id="trackOK" '+(t.confirmed?'checked':'')+'> Same branch, common energy scale and comparable acquisition verified</label><button id="trackSave" class="primary">Save and compare</button><button id="trackReset">Restore default window</button></div>'+
    para('Leave both bounds blank to track the most prominent peak across the region. Set thresholds from repeatability and energy-scale error. Save before changing orbitals. ','mini')+
    seriesSection(t)+pairedSpacing(seriesTracks())+'<details><summary>Comparison methods and limits</summary>'+seriesIntro()+'</details>';
  return out;
}
function seriesClick(el){
  const keys=sampleGroups(),d=el.dataset,s=current();
  const saveNotes=()=>keys.forEach((g,i)=>{const v=$('state'+i).value.trim();if(v)series.notes[g]=v;else delete series.notes[g];});
  saveNotes();
  if(d.up!=null||d.down!=null){
    const i=Number(d.up??d.down),j=i+(d.up!=null?-1:1);
    if(keys[j]){[keys[i],keys[j]]=[keys[j],keys[i]];series.order=keys;}
  }
  if(d.pick!=null)active=+d.pick;
  if(el.id==='useForSeries'){
    const name=$('moveName').value.trim();
    if(!name)throw Error('Enter the target sample name. ');
    if(name!==s.group){s.group=name;s.quant=false;s.rsf=null;invalidateSeries();}
  }
  if(el.id==='showComparison')return cmpOpen();
  if(el.id==='seriesExport')return seriesCSV();
  if(el.id==='seriesReport')return openReport();
  if(el.id==='trackReset')delete series.tracks[$('trackOrb').value];
  if(el.id==='trackSave'){
    const orb=$('trackOrb').value,ref=$('trackRef').value,n=id=>$(id).value.trim()?number(id):null;
    const lo=n('trackLo'),hi=n('trackHi'),be=n('trackE'),w=n('trackW');
    if(!keys.includes(ref)||(lo==null)!==(hi==null)||lo!=null&&lo>=hi||[be,w].some(v=>v!=null&&v<=0))throw Error('Check the baseline, window bounds and positive cross-check thresholds. ');
    series.orb=orb;series.tracks[orb]={ref,lo,hi,be,w,confirmed:$('trackOK').checked?trackSignature(orb):''};
  }
  render();
}
function setupSeries(){
  for(const event of ['input','change'])$('panel').addEventListener(event,e=>{
    if(tab==='series'&&['trackLo','trackHi','trackRef'].includes(e.target.id)&&$('trackOK'))$('trackOK').checked=false;
  });
  $('seriesBtn').onclick=()=>{tab='series';adding=false;render();};
  $('exportSeries').onclick=()=>attempt(seriesCSV);
  $('panel').addEventListener('change',e=>{
    if(tab!=='series')return;
    if(e.target.id==='trackOrb'){series.orb=e.target.value;renderPanel();}
    if(/^state\d+$/.test(e.target.id)){
      const g=sampleGroups()[+e.target.id.slice(5)],v=e.target.value.trim();
      if(v)series.notes[g]=v;else delete series.notes[g];
    }
  });
}
