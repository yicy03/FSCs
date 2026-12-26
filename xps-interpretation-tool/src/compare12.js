// Independent of chemical assignments and fit initializers. No alignment to maxima.
let comparison=null,cmpImportPending=false,cmpDemo=null;
const cmpModes={stack:'Stacked',overlay:'Overlay',diff:'Difference'};
const cmpNorms={height:'Peak height',area:'Positive area',none:'No scaling'};
const cmpColors=['#334c70','#8a287d','#007c75','#b66410','#3159cc','#be4947','#6d7111','#26799b'];
const cmpName=s=>s.group+' · '+s.data.name;
function cmpCompatible(a,b){
  if(!a||!b||a===b||a.cfg.mode!==b.cfg.mode||!!a.data.demo!==!!b.data.demo)return false;
  const t=a.trace,u=b.trace;
  const min=Math.min(t.x.at(-1)-t.x[0],u.x.at(-1)-u.x[0]);
  return Math.min(t.x.at(-1),u.x.at(-1))-Math.max(t.x[0],u.x[0])>=.65*min&&
    ![a,b].some(z=>z.data.meta?.auger||z.band||isBandOnly(z.data.meta));
}
function cmpDefaults(list,focus){
  const paired=s=>list.some(q=>cmpCompatible(s,q));
  const first=focus&&list.includes(focus)&&paired(focus)?focus:list.find(paired)||focus||list[0];
  const group=[first,...list.filter(s=>cmpCompatible(first,s))].slice(0,12);
  return {ids:group.map(s=>s.id),ref:first.id,target:group[1]?.id??null,mode:'overlay',
    signal:first.cfg.mode==='survey'?'raw':'net',norm:'height',lo:null,hi:null,gate:1,limit:null,verified:'',include:false};
}
function cmpRead(v,list){
  const ids=new Set(list.map(a=>a.id)),valid=n=>n===null||Number.isFinite(n);
  if(!v||!Array.isArray(v.ids)||!v.ids.length||v.ids.length>12||new Set(v.ids).size!==v.ids.length||
    !v.ids.every(i=>ids.has(i))||!v.ids.includes(v.ref)||v.target===v.ref||
    (v.ids.length===1?v.target!==null:!v.ids.includes(v.target))||
    !Object.keys(cmpModes).includes(v.mode)||!Object.keys(cmpNorms).includes(v.norm)||!['raw','net'].includes(v.signal)||
    ![v.lo,v.hi,v.limit].every(valid)||(v.lo===null)!==(v.hi===null)||v.lo!=null&&v.lo>=v.hi||
    !Number.isFinite(v.gate)||v.gate<=0||v.gate>20||v.limit!=null&&v.limit<=0||
    typeof v.verified!=='string'||typeof v.include!=='boolean')throw Error('Check the reference, target and energy range. The match radius must be positive and at most 20 eV. If set, the shift threshold must be positive.');
  return {ids:v.ids.slice(),ref:v.ref,target:v.target,mode:v.mode,signal:v.signal,norm:v.norm,
    lo:v.lo,hi:v.hi,gate:v.gate,limit:v.limit,verified:v.verified,include:v.include};
}
function cmpSignature(c,list){
  return JSON.stringify([c.ref,c.ids,c.lo,c.hi,c.gate,c.limit,c.ids.map(i=>{
    const s=list.find(q=>q.id===i);
    return [s.group,s.control,s.cfg,s.cal,s.cropped,!!s.band,s.gasOK,s.data.meta?.pass,s.data.meta?.photon,
      s.trace.peaks.map(p=>[p.e,p.width])];
  })]);
}
// Piecewise linear interpolation only within shared, continuous measured support.
function cmpSample(x,y,grid){
  let j=0;
  return grid.map(e=>{
    while(j+1<x.length-1&&x[j+1]<e)j++;
    if(e<x[j]||e>x[j+1])throw Error('Interpolation would exceed the measured range.');
    const f=(e-x[j])/(x[j+1]-x[j]);
    return y[j]*(1-f)+y[j+1]*f;
  });
}
function cmpArea(x,y){
  let total=0;
  for(let i=1;i<x.length;i++){
    const a=y[i-1],b=y[i],pos=Math.max(a,b);
    if(pos<=0)continue;
    total+=(x[i]-x[i-1])*.5*(Math.min(a,b)<0?pos*(pos/Math.abs(a-b)):a+b);
  }
  return total;
}
function cmpWarnings(a,b){
  const list=[],m=a.data.meta,n=b.data.meta;
  const x=a.cfg,y=b.cfg;
  if([a,b].some(s=>Math.abs(s.trace.comparison?.change)>20))list.push('Integral sensitive to background');
  if(a.trace.actualBg!==b.trace.actualBg||x.useTransmission!==y.useTransmission)list.push('background or transmission correction differs');
  if(a.trace.rescued||b.trace.rescued||[a,b].some(s=>s.trace.balance?.percent>=10))list.push('fallback background or excessive negative area');
  if(Math.abs(x.low-y.low)>1||Math.abs(x.high-y.high)>1)list.push('original background endpoints differ by more than 1 eV');
  if(x.prom!==y.prom||x.distance!==y.distance)list.push('peak detection settings differ');
  if(m?.pass&&n?.pass&&Math.abs(m.pass-n.pass)>.01)list.push('Different pass energies');
  if(x.resolution!==y.resolution||Math.max(a.trace.step,b.trace.step)>1.1*Math.min(a.trace.step,b.trace.step))list.push('resolution or sampling differs');
  const hv=photonEnergy(a),hv0=photonEnergy(b);
  if((hv>0)!==(hv0>0))list.push('photon energy missing for one spectrum, verify excitation conditions');
  else if(x.source!==y.source||hv>0&&hv0>0&&Math.abs(hv-hv0)>.1)list.push('source conditions differ');
  if((m?.pass>0)!==(n?.pass>0))list.push('pass energy missing for one spectrum');
  if(x.ap!==y.ap||[a,b].some(s=>s.cfg.ap&&!s.gasOK))list.push('check pressure or gas-phase contributions');
  if([a,b].some(s=>s.cropped||s.data.demo!==a.data.demo))list.push('cropped survey or mixed data sources');
  if([a,b].some(s=>s.data.recordedShift!=null&&Math.abs(s.data.recordedShift-s.cfg.shift)>1e-5))list.push('recorded and current energy shifts differ');
  if(x.orb&&y.orb&&!x.guessed&&!y.guessed&&x.orb!==y.orb)list.push('assigned orbitals differ');
  return list;
}
function cmpPeaks(s,lo,hi){
  return s.trace.peaks.filter(p=>p.e>=lo&&p.e<=hi&&p.loCross>=lo&&p.hiCross<=hi&&
    !weakReason(s,p)&&sourceAllows(photonEnergy(s),p.e)).sort((a,b)=>a.e-b.e);
}
function cmpInterpret(s,r,p,q,c,verified,warnings){
  const d=p.e-q.e,w=p.width-q.width,step=Math.max(s.trace.step,r.trace.step);
  const bits=[],gate=Math.max(step,c.limit||0);
  const bound=(a,b)=>a.cal&&Math.abs(b.e-a.cal.target)<=Math.max(.05,a.trace.step);
  const hazards=[...warnings];
  const constrained=bound(s,p)||bound(r,q);
  for(const [a,v] of [[s,p],[r,q]]){
    if(a.trace.interference?.some(h=>Math.abs(h.e-v.e)<Math.min(.4,a.cfg.tol)))hazards.push('possible satellite, loss or Auger interference');
    if(a.cfg.resolution>0&&a.trace.step>a.cfg.resolution/2)hazards.push('Insufficient sampling within instrument bandwidth');
    if(v.localSn!=null&&v.localSn<5&&!a.trace.noise?.warning)hazards.push('low local signal-to-noise ratio');
  }
  const orb=s.cfg.orb===r.cfg.orb&&!s.cfg.guessed&&!r.cfg.guessed?displayedModelOrb(s):'';
  if(orb){
    const branches=(a,v)=>new Set(matches(v.e,a.trace.peaks,a.cfg.tol,orb).map(h=>h.branch).filter(Boolean));
    const u=branches(s,p),v=branches(r,q);
    if(u.size&&v.size&&![...u].some(k=>v.has(k)))hazards.push('possible spin–orbit branch mismatch');
  }
  const moved=Math.abs(d)>gate+1e-9;
  if(!verified)hazards.push('energy scale and peak correspondence unverified');
  if(c.limit==null)hazards.push('shift threshold missing');
  const shapeOK=!hazards.length;
  if(constrained)hazards.push('referencing constrains the peak position, assess width separately');
  if(!moved)bits.push(Math.abs(d)<=step+1e-9?'The shift does not exceed the coarser sampling step. ':'The shift does not exceed the review threshold. ');
  if(hazards.length)bits.push('Descriptive only — '+[...new Set(hazards)].join(', ')+'. ');
  if(moved&&!hazards.length){
    bits.push(d>0?'Higher binding energy. Consider lower local electron density, stronger electron withdrawal by ligands or weaker final-state screening. ':'Lower binding energy. Consider increased local electron density, reduction or stronger final-state screening. ');
    bits.push('First rule out reference drift, charging and changes in the relative intensities of overlapping peaks. ');
    if(orb==='O 1s')bits.push('Examine lattice oxygen, hydroxyl groups and adsorbates. A shoulder alone cannot establish oxygen vacancies. ');
    if(orb==='C 1s')bits.push('Check adventitious carbon referencing and changes in the relative amounts of oxygenated carbon. ');
    if(['Fe 2p','Co 2p','Cu 2p','Ni 2p','Mn 2p'].includes(orb))bits.push('Check multiplet structure, shake-up satellites and any available Auger lines. ');
    if(orb&&/ (2p|[345]d|[456]f)$/.test(orb))bits.push('Check whether the spin–orbit partner shifts together with the main branch and whether the splitting stays constant. ');
  }
  if(shapeOK&&Math.abs(w)>Math.max(step*2,.1*q.width))
    bits.push(w>0?'For apparent broadening, check for overlapping coordination environments, differential charging and instrumental broadening. ':'Apparent narrowing may reflect fewer overlapping components, more uniform charging or a change in resolution. ');
  return {d,w,why:bits.join(''),eligible:!hazards.length,moved};
}
function cmpPairs(ref,target,c,lo,hi,verified){
  const a=ref.s,b=target.s,warnings=cmpWarnings(a,b),rows=[];
  const base=cmpPeaks(a,lo,hi),dest=cmpPeaks(b,lo,hi);
  const near=(p,set)=>set.filter(q=>Math.abs(q.e-p.e)<=c.gate+1e-9);
  // Require uniqueness on both sides. A crowded interval is not an assignment.
  const paired=new Set();
  for(const q of base){
    const cand=near(q,dest);
    if(cand.length!==1||near(cand[0],base).length!==1){
      rows.push({q,why:cand.length?'Multiple possible matches. Reduce the match radius or fit the components manually. ':'Unmatched reference peak. Check the shift range, signal-to-noise ratio and unresolved peaks. '});continue;
    }
    const p=cand[0];paired.add(p);
    rows.push({p,q,...cmpInterpret(b,a,p,q,c,verified,warnings)});
  }
  for(const p of dest)if(!paired.has(p))rows.push({p,why:near(p,base).length?'Multiple possible matches for this target peak. ':'Candidate detected only in the target. Check shifts, signal-to-noise ratio and background changes. '});
  const linked=rows.filter(row=>row.eligible),moved=linked.filter(row=>row.moved);
  let inference='';
  if(linked.length>=2&&moved.length){
    const v=linked.map(z=>z.d),span=Math.max(...v)-Math.min(...v);
    if(moved.length===linked.length&&v.every(x=>x*v[0]>0)&&span<=Math.max(c.limit,a.trace.step,b.trace.step))
      inference='Several peaks shift together by similar amounts. Check the energy zero, uniform charging and sample bias first. If independent core levels of a semiconductor move together, investigate band bending and Fermi level changes. The two branches of a doublet are not independent chemical evidence. ';
    else if(span>2*Math.max(c.limit,a.trace.step,b.trace.step))inference='Shifts differ across peaks. A common offset alone cannot explain the pattern. Check for a change in the dominant peak and for differential charging. Use other core levels and Auger parameters to distinguish local coordination from screening effects. ';
  }
  return {ref,target,rows,inference,warnings,excluded:[a.trace.peaks.length-base.length,b.trace.peaks.length-dest.length]};
}
function cmpCompute(c,list){
  cmpRead(c,list);
  if(!c.target)throw Error('Select at least two spectra with overlapping energy ranges. Import multiple files or try the example.');
  const scans=[c.ref,...c.ids.filter(i=>i!==c.ref)].map(i=>list.find(q=>q.id===i));
  const full=scans[0].cfg.mode==='survey';
  if(scans.some(s=>!!s.data.demo!==!!scans[0].data.demo))throw Error('Compare simulated and measured spectra separately.');
  if(scans.some(s=>s.data.meta?.auger||isBandOnly(s.data.meta)||s.band))throw Error('This view compares binding energies. Exclude Auger kinetic energy, valence band and UPS regions.');
  if(scans.some(s=>s.cfg.mode!==scans[0].cfg.mode))throw Error('Compare survey spectra and narrow scans separately.');
  if(scans.some(s=>s.trace.breaks.size))throw Error('A gap in the energy grid prevents interpolation. Select a continuous range for each spectrum in the main view.');
  const xmin=Math.max(...scans.map(s=>s.trace.x[0])),xmax=Math.min(...scans.map(s=>s.trace.x.at(-1)));
  const lo=c.lo??xmin,hi=c.hi??xmax;
  if(!(xmax>xmin))throw Error('No common energy range. Remove spectra without overlap.');
  if(lo<xmin-1e-8||hi>xmax+1e-8)throw Error('Choose a window within the common measured range of '+fmt(xmin,4)+' – '+fmt(xmax,4)+' eV.');
  const l=Math.max(lo,xmin),h=Math.min(hi,xmax);
  if(scans.some(s=>h-l<4*s.trace.step-1e-8))throw Error('The common window must span at least four sampling intervals.');
  if(full&&c.signal==='net')throw Error('Use raw intensity for survey spectra.');
  const bad=scans.some(s=>s.trace.failed||!(s.trace.area>0));
  if(!full&&bad&&c.signal==='net')throw Error('Invalid background or nonpositive net area. Use raw intensity for visual review. Peak matching is disabled.');
  const set=new Set([l,h]);
  for(const s of scans)for(const e of s.trace.x)if(e>l&&e<h)set.add(e);
  if(set.size>250000)throw Error('The common energy grid exceeds 250,000 points. Narrow the window.');
  const grid=[...set].sort((a,b)=>a-b);
  const lines=scans.map((s,i)=>{
    const raw=cmpSample(s.trace.x,c.signal==='raw'?s.trace.y:s.trace.net,grid);
    const factor=c.norm==='area'?cmpArea(grid,raw):c.norm==='height'?extent(raw)[1]:1;
    if(!Number.isFinite(factor)||factor<=0)throw Error('No positive signal in this window. Normalization is unavailable.');
    const y=raw.map(v=>v/factor);
    if(!y.every(Number.isFinite))throw Error('Intensity is outside the numerical range.');
    return {s,y,factor,color:cmpColors[i%cmpColors.length],key:'S'+(i+1)};
  });
  const target=lines.find(q=>q.s.id===c.target),ref=lines[0];
  const diff=target.y.map((v,i)=>v-ref.y[i]);
  if(!diff.every(Number.isFinite))throw Error('Difference intensity is out of range. Check the raw signal and scaling.');
  const verified=c.verified!==''&&c.verified===cmpSignature(c,list);
  const disabled=full||bad;
  const parts=disabled?[]:lines.slice(1).map(q=>cmpPairs(ref,q,c,l,h,verified));
  return {c,lines,grid,ref,target,diff,lo:l,hi:h,parts,verified,disabled};
}

function cmpRange(y){
  if(y.length<=3600)return y.map((_,i)=>i);
  const pick=[];
  for(let j=0;j<y.length;){
    const k=Math.min(j+Math.ceil(y.length/1600),y.length);
    let a=j,b=j;
    for(let i=j+1;i<k;i++){if(y[i]<y[a])a=i;if(y[i]>y[b])b=i;}
    pick.push(j,Math.min(a,b),Math.max(a,b),k-1);j=k;
  }
  return [...new Set(pick)];
}
function cmpGraph(z,standalone=false){
  const {c,ref,target,lines,grid,diff,lo,hi}=z;
  const stacked=c.mode==='stack',delta=c.mode==='diff',H=stacked?Math.max(350,106*lines.length+86):370;
  const x=e=>86+804*(hi-e)/(hi-lo),bottom=H-55;
  const label=(x,y,v,anchor='middle',color='#46556a')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" font-size="13" fill="'+color+'">'+html(v)+'</text>';
  const values=delta?[diff]:lines.map(a=>a.y),ranges=values.map(extent);
  let min=Math.min(0,...ranges.map(a=>a[0])),max=Math.max(0,...ranges.map(a=>a[1]));
  if(delta){max=Math.max(Math.abs(min),max);min=-max;}
  if(!(max>min)){min=-1;max=1;}
  const lane=(bottom-34)/(stacked?lines.length:1);
  const y=(v,i=0)=>34+(stacked?i*lane:0)+(max-v)/(max-min)*(lane-(stacked?14:0));
  const head=(delta?target.key+' − '+ref.key+'　':'')+cmpModes[c.mode]+'　/　'+(c.signal==='net'?'Net intensity':'Raw intensity')+'　/　'+cmpNorms[c.norm];
  const legend=delta?[ref,target]:lines,viewHeight=H+(standalone?legend.length*23+14:0);
  let g='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 '+viewHeight+'" style="width:100%;height:auto;font-family:system-ui,sans-serif" role="img" aria-label="'+html(head)+'"><rect width="920" height="'+H+'" fill="white"/>'+label(86,19,head,'start');
  for(let i=0;i<=6;i++){
    const v=hi-(hi-lo)*i/6,X=x(v);
    g+='<path stroke="#ece7f0" d="M'+X+' 30V'+bottom+'"/>'+label(X,bottom+20,fmt(v,hi-lo<1?3:hi-lo<12?2:1));
  }
  if(!stacked)for(let i=0;i<=4;i++){
    const v=min+(max-min)*i/4;
    g+='<path stroke="#ece7f0" d="M86 '+y(v)+'H890"/>'+label(78,y(v)+4,Number(v.toPrecision(4)),'end');
  }
  const point=(i,v,j)=>fmt(x(grid[i]),2)+','+fmt(y(v,j),2);
  for(const [j,ys]of values.entries()){
    const color=lines[j].color;
    if(stacked)g+=label(70,y((min+max)/2,j),lines[j].key,'end',color);
    if(stacked||j===0)g+='<path stroke="#adacba" d="M86 '+y(0,j)+'H890"/>';
    const indices=cmpRange(ys);
    if(delta){
      const pos=[],neg=[];
      for(let k=1;k<indices.length;k++){
        const a=indices[k-1],b=indices[k],v=ys[a],w=ys[b],p=point(a,v,0),q=point(b,w,0);
        if(v*w<0){
          const zero=fmt(x(grid[a]+(grid[b]-grid[a])*v/(v-w)),2)+','+fmt(y(0),2);
          (v>0?pos:neg).push('M'+p+'L'+zero);(w>0?pos:neg).push('M'+zero+'L'+q);
        }else (v+w>=0?pos:neg).push('M'+p+'L'+q);
      }
      for(const [segments,stroke] of [[pos,'#007c59'],[neg,'#bf3a3c']])if(segments.length)g+='<path fill="none" stroke-linecap="round" stroke="'+stroke+'" stroke-width="2" d="'+segments.join('')+'"/>';
    }else{
      g+='<path fill="none" stroke="'+color+'" stroke-width="'+(lines[j]===target?2.3:1.6)+'" '+(j>=8?'stroke-dasharray="6 3"':'')+' d="M'+indices.map(i=>point(i,ys[i],j)).join('L')+'"/>';
    }
  }
  g+=label(488,H-9,'Binding energy / eV   (high → low)');
  if(standalone)legend.forEach((a,i)=>{
    const name=cmpName(a.s);
    g+=label(84,H+18+23*i,a.key+(a===ref?' reference':a===target?' target':'')+'　'+(name.length>52?name.slice(0,50)+'…':name),'start',delta?'#334c70':a.color);
  });
  return g+'</svg>';
}
function cmpRowText(a){
  return [fmt(a.q?.e,3),fmt(a.p?.e,3),signed(a.d),fmt(a.q?.width,3),fmt(a.p?.width,3),signed(a.w),a.why];
}
const cmpHeaders=['Ref. BE','Target BE','ΔBE','Ref. W','Target W','ΔW','Assessment and possible mechanisms'];
function cmpSummary(z){
  const {c,lines,target,ref,verified,parts}=z;
  const head=cmpModes[c.mode]+' · '+cmpNorms[c.norm]+' · '+(c.signal==='raw'?'Raw':'Net')+' intensity · '+fmt(z.lo,3)+' – '+fmt(z.hi,3)+' eV';
  let out='<h3>Compare spectra · '+html(head)+'</h3>'+cmpGraph(z);
  out+='<div class="cmpLegend">'+lines.map(a=>'<span style="color:'+a.color+'">● '+a.key+' '+(a===ref?'reference · ':a===target?'target · ':'')+html(cmpName(a.s))+'</span>　').join('')+'</div>';
  if(c.mode==='diff')out+=para(target.key+' minus '+ref.key+'. Green is positive and red is negative. A shift alone can produce paired lobes of opposite sign. They do not establish the formation or loss of a species.','mini');
  if(z.grid.length>3600)out+=para('The plot retains local extrema. The curves CSV contains the full grid.','mini');
  out+=para('Curves use linear interpolation within the shared measured range without aligning peaks. Peak positions come from automatic net-spectrum maxima on each original grid. W is the width at half prominence. Positions and widths are in eV. Intensity alone does not measure abundance.','mini');
  if(lines.some(a=>a.s.cfg.guessed))out+=para('Some orbital labels are automatic. The comparison uses measured peak maxima. Verify each orbital and spin–orbit branch in the main view.','mini');
  if(lines.some(a=>!a.s.data.meta?.pass||!(photonEnergy(a.s)>0)))out+=para('Some pass energies or source settings are missing. Check the instrument log before confirming comparability.','mini');
  if(c.gate<=Math.max(...lines.map(v=>v.s.trace.step)))out+=para('The match radius is no larger than the coarsest sampling step. You may miss matches.','flag');
  if(c.norm==='none')out+=para('Unscaled intensity. Check that count units, acquisition time, flux and transmission correction agree.','flag');
  out+='<details><summary>Acquisition and normalization</summary>'+reportTable(['ID','Sample and region','Energy shift / eV','Step / eV','Background','Pass energy / eV','Photon energy / eV','Normalization divisor'],lines.map(a=>[a.key,cmpName(a.s),signed(a.s.cfg.shift),fmt(a.s.trace.step,4),a.s.trace.actualBg,fmt(a.s.data.meta?.pass),fmt(photonEnergy(a.s)),Number(a.factor.toPrecision(6))]))+'</details>';
  if(z.disabled)return out+para('Survey spectra are for visual comparison only. An invalid background or nonpositive net area also disables peak matching. Use valid high-resolution scans.','flag');
  out+=para('Each shift is target minus reference. Matching requires a unique peak on each side within a radius of '+fmt(c.gate,3)+' eV. Shift threshold '+(c.limit==null?'Not set':fmt(c.limit,3)+' eV')+'. '+(verified?'You confirmed comparability. Quality checks still apply.':'Comparability unconfirmed. Only numerical differences are shown.'),'mini');
  for(const pair of [...parts].sort((a,b)=>Number(b.target===target)-Number(a.target===target))){
    const {rows,inference,excluded}=pair;
    out+='<section class="cmpResult"><h3>'+pair.target.key+' − '+ref.key+'　'+html(cmpName(pair.target.s))+'</h3>';
    if(inference)out+=para(inference,'flag');
    const matched=rows.filter(v=>v.d!=null);
    if(matched.length&&!matched.some(v=>v.eligible)){
      const strongest=matched.reduce((a,b)=>Math.abs(a.d)>=Math.abs(b.d)?a:b);
      out+=para('Found '+matched.length+(matched.length===1?' peak pair':' peak pairs')+'. The largest absolute shift was '+fmt(strongest.q.e,3)+' → '+fmt(strongest.p.e,3)+' eV (ΔBE '+signed(strongest.d)+' eV). Check referencing, peak overlap and acquisition conditions before assigning a chemical cause.','mini');
    }
    if(excluded.some(Boolean))out+=para('Excluded from reference / target — '+excluded.join(' / ')+' peaks. Check the selected range, peak coverage, signal strength and photon energy.','mini');
    out+=rows.length?reportTable(cmpHeaders,rows.map(cmpRowText)):para('No usable peaks to compare in this pair.','flag');
    out+='</section>';
  }
  return out+para('Treat these mechanisms as hypotheses. A shift must exceed both the coarser sampling step and the user threshold. Width screening uses the greater of two sampling steps or 10% of the reference width. These checks do not establish statistical significance. Verify with independent core levels, repeat scans under matching conditions and calibration records.','mini');
}
function cmpReport(){
  if(!comparison?.include)return '';
  try{return '<h2>Spectrum comparison</h2>'+cmpSummary(cmpCompute(comparison,files)).replaceAll('<details>','<details open>');}
  catch(e){return para('Spectrum comparison is unavailable. '+e.message,'flag');}
}
function cmpDownload(z,what){
  const {c,grid,lines,diff,ref,target,parts}=z;
  const clean=s=>Array.from(cmpName(s).replace(/[\\/:*?"<>|\x00-\x1F]/g,'_')).slice(0,24).join('');
  const prefix=(ref.s.data.demo?'XPS-simulated-':'XPS-')+clean(target.s)+'-vs-'+clean(ref.s)+'-'+lines.length+'-spectra';
  if(what==='svg')return save(cmpGraph(z,true),'image/svg+xml;charset=utf-8',prefix+'-'+c.mode+'.svg');
  if(what==='data')return csv('Curves-'+c.signal+'-'+c.norm,[['BE_eV',...lines.map(a=>a.key+' '+cmpName(a.s)),target.key+' - '+ref.key],
    ...grid.map((e,i)=>[e,...lines.map(a=>a.y[i]),diff[i]])],prefix);
  const rows=[['Reference','Target','Reference_BE_eV','Target_BE_eV','ΔBE_eV','Reference_W_eV','Target_W_eV','ΔW_eV','Assessment and possible mechanisms','Match_radius_eV','Shift_threshold_eV','Comparability confirmed','Shift pattern','Reference_energy_shift_eV','Target_energy_shift_eV']];
  for(const p of parts)for(const r of p.rows)rows.push([cmpName(ref.s),cmpName(p.target.s),r.q?.e,r.p?.e,r.d,r.q?.width,r.p?.width,r.w,r.why,c.gate,c.limit,z.verified?'Yes':'No',p.inference,ref.s.cfg.shift,p.target.s.cfg.shift]);
  if(rows.length===1)throw Error('No usable peaks. You can still export the curves.');
  return csv('Peak-comparison',rows,prefix);
}

function cmpExample12(){
  const list=['Reference','Treatment A','Treatment B'].map((name,i)=>{
    const x=Array.from({length:321},(_,j)=>524+j*.05);
    const g=(e,mu,w)=>Math.exp(-4*Math.log(2)*((e-mu)/w)**2);
    const y=x.map(e=>15+90*g(e,530+[0,.38,-.21][i],1+.15*i)+[40,36,65][i]*g(e,533+[0,.38,.32][i],1.15));
    const s=create({name:'Simulated O 1s',x,y,warnings:[],orb:'O 1s',exercise:true,demo:true});
    s.group=name;return s;
  });
  const cfg=cmpDefaults(list,list[0]);cfg.limit=.15;cfg.verified=cmpSignature(cfg,list);
  return {list,cfg};
}
function cmpOpen(){
  cmpDemo=null;
  if(!comparison||comparison.ids.some(i=>!files.some(s=>s.id===i)))comparison=cmpDefaults(files,current());
  if(!$('compareDialog').open)$('compareDialog').showModal();
  cmpRender();
}
function cmpAfterImport(start,append){
  const prior=comparison;
  comparison=cmpDefaults(files,append&&prior?files.find(s=>s.id===prior.ref):files[start]);
  if(append&&prior&&prior.ids.every(i=>files.some(s=>s.id===i))){
    const ref=files.find(s=>s.id===prior.ref);
    const ids=[...prior.ids,...files.slice(start).filter(s=>cmpCompatible(ref,s)).map(s=>s.id)].slice(0,12);
    comparison={...prior,ids,target:prior.target??ids.find(i=>i!==prior.ref)??null,verified:'',include:false};
  }
  cmpOpen();
}
function cmpContext(){
  return cmpDemo||{list:files,cfg:comparison};
}
function cmpRender(){
  const {list,cfg:c}=cmpContext();
  const chosen=[c.ref,...c.ids.filter(i=>i!==c.ref)];
  const select=(id,label,opts,v)=>'<label>'+label+'<select id="cmp'+id+'">'+choices(opts,String(v))+'</select></label>';
  const options=chosen.map((i,j)=>[String(i),'S'+(j+1)+' · '+cmpName(list.find(s=>s.id===i))]);
  const num=(id,txt,v,hint)=>'<label>'+txt+'<input type="number" step="any" id="cmp'+id+'" value="'+html(v??'')+'" placeholder="'+hint+'"></label>';
  $('cmpExample').textContent=cmpDemo?'Back to my spectra':'Try three spectra';
  const layers=list.map(s=>'<label class="cmpLayer"><input type="checkbox" data-layer="'+s.id+'" '+(chosen.includes(s.id)?'checked ':'')+(c.ref===s.id?'disabled':'')+'><span>'+html(cmpName(s))+'<small>'+fmt(s.trace.x[0],1)+' – '+fmt(s.trace.x.at(-1),1)+' eV　'+(s.cfg.mode==='survey'?'survey spectrum':'narrow spectrum')+'</small></span></label>').join('');
  const panel='<aside><h3>Spectra · '+chosen.length+' / '+list.length+'</h3><p class="mini">Select up to 12 spectra. Choose a new reference below before removing the old one. Automatic selection uses overlap of energy ranges. Check the peak assignments.</p><div id="cmpLayers">'+layers+'</div>'+
    select('Ref','Reference spectrum',list.map(s=>[String(s.id),cmpName(s)]),c.ref)+select('Target','Target for difference and review',options.slice(1),c.target)+
    '<div class="cmpTwo">'+select('Signal','Signal',[['net','Net intensity'],['raw','Raw intensity']],c.signal)+select('Norm','Scaling',Object.entries(cmpNorms),c.norm)+
    num('Lo','Lower bound / eV',c.lo,'Shared range')+num('Hi','Upper bound / eV',c.hi,'Shared range')+num('Gate','Match radius / eV',c.gate,'1')+num('Limit','Peak shift threshold / eV',c.limit,'From repeat scans')+'</div>'+
    '<p class="mini">Select Apply settings after editing. Clear both bounds to use the full common range. Set the shift threshold from calibration uncertainty and repeat scans.</p>'+
    '<label class="cmpLayer"><input type="checkbox" id="cmpVerify" '+(c.verified&&c.verified===cmpSignature(c,list)?'checked':'')+'>I checked that the regions and peaks correspond, the energy scales agree, and the acquisition conditions and backgrounds are comparable.</label>'+
    '<div class="inline"><button id="cmpApply" class="primary">Apply settings</button><button id="cmpReset">Reset</button></div></aside>';
  const buttons=Object.entries(cmpModes).map(([id,name])=>'<button data-mode="'+id+'" aria-pressed="'+(id===c.mode)+'">'+name+'</button>').join('');
  $('cmpBody').innerHTML=(cmpDemo?para('Three simulated spectra. The 0.15 eV threshold is for demonstration only. Your project stays unchanged.','flag'):'')+
    '<div class="cmpGrid"><div class="cmpMain"><div class="inline cmpTabs">'+buttons+'<button id="cmpSwap" '+(c.target?'':'disabled')+'>Swap reference and target</button></div>'+
    '<p id="cmpError" role="alert"></p><div id="cmpOutput"></div></div>'+panel+'</div>';
  try{
    const z=cmpCompute(c,list);
    $('cmpOutput').innerHTML='<div class="inline cmpSave"><button data-export="data">Curves CSV</button><button data-export="peaks" '+(z.disabled?'disabled':'')+'>Peak table CSV</button><button data-export="svg">Export SVG</button>'+
      (cmpDemo?'':'<label class="cmpLayer"><input type="checkbox" id="cmpInclude" '+(c.include?'checked':'')+'>Include in analysis report</label><button id="cmpPreview">Preview report</button>')+
      '</div>'+cmpSummary(z);
  }catch(e){$('cmpError').textContent=e.message;}
}
function cmpAction(el){
  const {list,cfg:prev}=cmpContext();
  let c={...prev,ids:prev.ids.slice()};
  const set=(obj)=>{if(cmpDemo)cmpDemo.cfg=obj;else comparison=obj;cmpRender();};
  const {id,dataset:d}=el;
  if(id==='cmpReset')return set(cmpDefaults(list,list.find(a=>a.id===c.ref)));
  if(id==='cmpInclude'){prev.include=el.checked;return;}
  if(d.export)return cmpDownload(cmpCompute(c,list),d.export);
  if(id==='cmpPreview'){
    prev.include=true;$('cmpInclude').checked=true;openReport();return;
  }
  if(id==='cmpApply'){
    const read=n=>{const el=$('cmp'+n);if(el.validity?.badInput)throw Error('Enter a valid number.');return el.value.trim()?number('cmp'+n):null;};
    c.lo=read('Lo');c.hi=read('Hi');c.limit=read('Limit');c.gate=read('Gate');
    c.verified=$('cmpVerify').checked?cmpSignature(c,list):'';
  }else if(d.mode)c.mode=d.mode;
  else if(id==='cmpSignal')c.signal=el.value;
  else if(id==='cmpNorm')c.norm=el.value;
  else if(id==='cmpTarget')c.target=Number(el.value);
  else if(id==='cmpSwap'||id==='cmpRef'){
    const ref=id==='cmpSwap'?c.target:+el.value;
    if(!c.ids.includes(ref)){
      if(c.ids.length>=12)throw Error('Reduce the selection to 11 spectra or fewer first.');
      c.ids.push(ref);
    }
    if(c.target===ref||!c.target)c.target=c.ref;
    c.ref=ref;c.verified='';
  }else if(d.layer){
    const key=Number(d.layer);
    if(el.checked&&!c.ids.includes(key)){
      if(c.ids.length>=12)throw Error('You can display up to 12 spectra at once.');
      c.ids.push(key);
    }else if(!el.checked&&key!==c.ref)c.ids=c.ids.filter(i=>i!==key);
    if(!c.ids.includes(c.target))c.target=c.ids.find(i=>i!==c.ref)??null;
    c.verified='';
  }else return;
  set(cmpRead(c,list));
}
function setupCompare12(){
  $('compareBtn').onclick=cmpOpen;
  $('cmpAdd').onclick=()=>{
    cmpDemo=null;$('compareDialog').close();$('importBtn').click();
    $('append').value=files.some(s=>s.data.demo)?'series':'more';cmpImportPending=true;
  };
  $('cmpExample').onclick=()=>{cmpDemo=cmpDemo?null:cmpExample12();cmpRender();};
  const box=$('cmpBody');
  function act(el){
    const y=$('cmpLayers').scrollTop;
    try{cmpAction(el);}catch(e){if(el.id!=='cmpApply')cmpRender();$('cmpError').textContent=e.message;}
    $('cmpLayers').scrollTop=y;
  }
  box.addEventListener('click',e=>{const b=e.target.closest('button');if(b)act(b);});
  box.addEventListener('input',e=>{
    if(e.target.type==='number'){
      $('cmpVerify').checked=false;
      $('cmpError').textContent='You have unapplied edits. Finish editing and select Apply settings, or reset the fields.';
      for(const el of box.querySelectorAll('select,[data-layer],.cmpMain button,#cmpInclude'))el.disabled=true;
    }
  });
  box.addEventListener('change',e=>{
    if(e.target.id==='cmpVerify'&&$('cmpOutput').children.length&&!$('cmpRef').disabled){
      const {list,cfg}=cmpContext();
      cfg.verified=e.target.checked?cmpSignature(cfg,list):'';
      cmpRender();return;
    }
    if(e.target.matches('select,[data-layer],#cmpInclude'))act(e.target);
  });
}
