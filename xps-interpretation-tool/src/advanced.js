// One reproducible joint experiment per project. Keep the conventional fit separate.
let jointState=null;
const jLabel=s=>groupLabel(groupKey(s))+' · '+s.data.name;
const jEligible=s=>seriesCore(s)&&!s.trace.breaks.size&&s.trace.x.length>=16;
function jointOrbLabel(orb,rows){
  const named=files.some(s=>s.cfg.orb===orb&&jEligible(s)&&(!rows||rows.some(row=>row.use&&row.id===s.id))&&displayedModelOrb(s));
  return named?orb:blockedPresetLabel;
}
const jStamp=list=>JSON.stringify(list.filter(jEligible).map(s=>[s.id,s.group,s.control,s.cfg.orb,s.cfg.low,s.cfg.high,s.cfg.shift,s.cfg.resolution,s.trace.x.length,s.cfg.noise,!!s.cfg.useTransmission]));
const jAvailable=()=>jointState&&jointState.stamp===jStamp(files);
function jNewLine(s){
  const t=s.trace,p=t.peaks[0],e=p?.e??t.x[t.y.indexOf(Math.max(...t.y))];
  const seed=s.initial.find(q=>Math.abs(q.e-e)<.35&&q.split);
  // A spacing-only suggestion never changes the binding energy or the assignment.
  const gap=!seed&&!s.cfg.guessed&&spacingSeed(t,s.cfg.orb);
  const split=seed?.split??(gap&&gap.p===p?gap.gap:0);
  return {lockSplit:false,e:+e.toFixed(5),g:.32,g2:.32,a:0,split,ratio:seed?.ratio||spin[s.cfg.orb.at(-1)]?.[2]||2};
}
function jCreate(orb){
  const list=files.filter(s=>jEligible(s)&&s.cfg.orb===orb);
  const rows=list.map((s,i)=>({id:s.id,use:i<12,G:s.cfg.resolution||.55,B:2866,C:1643,K:.025,noise:s.trace.noise?.sd||null,terms:ceriumSeeds(s)||[jNewLine(s)]}));
  const acquisitions=list.map(s=>[s.data.meta?.photon,s.data.meta?.pass]);
  const comparable=acquisitions.every(a=>a.every(Number.isFinite))&&new Set(acquisitions.map(String)).size===1;
  return {stamp:jStamp(files),orb,rows,o:{...jDefault,lossBase:'edge',a:'fixed',G:rows.length>1&&comparable&&rows.every(r=>r.G===rows[0].G)?'shared':'local'},result:null};
}
function jCompute(plan,list=files){
  const rows=plan.rows.filter(r=>r.use),sources=rows.map(r=>list.find(s=>s.id===r.id));
  if(sources.some(s=>!s||!jEligible(s)||s.cfg.orb!==plan.orb))throw Error('Select narrow spectra of the same orbital again. ');
  const res=jointFit(rows.map((r,i)=>({...r,x:sources[i].trace.x,y:sources[i].trace.y})),plan.o);
  if(sources.some(s=>s.cfg.useTransmission))res.warnings.push('Pointwise transmission correction applied to '+sources.filter(s=>s.cfg.useTransmission).map(s=>s.data.name).join(', ')+'. Check that intensities are comparable across spectra. ');
  if(rows.some(r=>r.terms.some(t=>t.Gi!=null)))res.warnings.push('Effective G includes instrumental and environmental broadening; it is not the instrumental resolution. Tying γ is a hypothesis to test. ');
  if(rows.some(r=>r.terms.some(t=>t.extra)))res.warnings.push('Additional structure describes unexplained signal only. The active Shirley integral includes it; do not assign it to a separate chemical state or compare its shift. ');
  for(const [i,source] of sources.entries()){
    const s=res.spectra[i];
    const evidence=!source.cfg.guessed&&spacingNotice(source.trace,source.cfg.orb);
    if(evidence)res.warnings.push(evidence);
    if(displayedModelOrb(source)==='Ce 3d'){
      const complete=ceriumPattern(source.trace);
      if(!complete||complete.extra.length||s.components.reduce((n,p)=>n+(p.split?2:1),0)<6)
        res.warnings.push('The six-line evidence or model coverage for Ce 3d is insufficient. Cross-check other final-state contributions and the measured range. ');
      res.warnings.push('Ce 3d components are candidate screened final states. Their area fractions do not directly give Ce³⁺ / Ce⁴⁺ fractions. ');
    }
    s.feature=jResidualFeature(s);
    const fixedA=rows.filter(r=>r.use)[i].terms.flatMap((p,j)=>p.lockAlpha?['#'+(j+1)+' = '+p.a]:[]);
    if(fixedA.length)res.warnings.push('Spectrum'+(i+1)+' Fix α separately '+fixedA.join(', ')+'. Compare with a fit with the constraints released. ');
    if(displayedModelOrb(source)==='W 4f'&&s.components.some(c=>c.extra&&c.e>35&&c.e<40))
      res.warnings.push('Additional structure on the high-BE side of W 4f can overlap W 5p₃/₂, losses or partially oxidized tungsten. A single additional peak cannot establish an oxidation state or support quantification. ');
    if(s.feature)res.warnings.push('Spectrum'+(i+1)+'　'+fmt(s.feature.e,2)+' eV: consecutive positive residuals. Check the background and neighboring lines before testing an additional component. ');
    for(const note of source.data.warnings)if(note.includes('pointwise identical'))res.warnings.push(note);
    if(sources.slice(0,i).some(b=>b.data.x.length===source.data.x.length&&b.data.x.every((x,j)=>x===source.data.x[j]&&b.data.y[j]===source.data.y[j]))){
      res.warnings.push('Raw values are identical across spectra; independence cannot be assumed. Fit values are shown without intervals. ');
      res.cov=null;
      for(const p of [...res.stats,...res.contrasts])p.se=p.lower=p.upper=null;
    }
  }
  if(sources.some(s=>s.cfg.guessed))res.warnings.push('An orbital was suggested automatically. Verify the region manually first. ');
  if(sources.some(s=>s.trace.failed))res.warnings.push('The baseline background was not solved. The joint model uses input intensities; check the starting values. ');
  if(rows.length>1){
    const conditions=sources.map(s=>[s.data.meta?.pass,s.data.meta?.photon]);
    if(conditions.some(a=>a.some(z=>!Number.isFinite(z)))||new Set(conditions.map(String)).size>1)
      res.warnings.push('Pass energy or source differs or is unknown. Verify instrument response before sharing the Gaussian width. ');
    if(new Set(sources.map(s=>s.cfg.shift)).size>1)res.warnings.push('Energy shifts differ among spectra. Check the energy scale. ');
    if(rows.some(r=>r.terms.length!==rows[0].terms.length||r.terms.some((t,j)=>!!t.split!==!!rows[0].terms[j]?.split)))
      res.warnings.push('Component counts or branches differ. Check whether matching indices represent comparable peaks. ');
    if(new Set(sources.map(groupKey)).size<rows.length)res.warnings.push('Regions from the same group are not independent samples. ');
  }
  plan.result=res;
  return res;
}
function jointSave(){
  if(!jAvailable())return null;
  const {orb,rows,o,result}=jointState;
  const doc={orb,rows,o,fitted:!!result,checked:!!result?.checks};
  // Keep unfinished input from creating a project that cannot be reopened.
  jointRestore({...doc,fitted:false},files);
  return doc;
}
function jointRestore(doc,list){
  const bad=()=>{throw Error('Joint fit parameters in the project are incomplete or invalid. ');};
  const allowed=list.filter(s=>jEligible(s)&&s.cfg.orb===doc.orb);
  if(!Array.isArray(doc.rows)||!allowed.length||doc.rows.length!==allowed.length||typeof doc.fitted!=='boolean'||!doc.o)bad();
  const o={};
  for(const k of Object.keys(jDefault)){
    const v=doc.o[k]===undefined&&['starts','K','lossBase','threshold'].includes(k)?jDefault[k]:doc.o[k];if(typeof jDefault[k]==='number'?!Number.isFinite(v):typeof v!=='string'||v.length>30)bad();
    o[k]=v;
  }
  function subset(obj,keys){
    const row={};
    for(const k of keys){if(!(obj[k]===null&&(k==='noise'||k==='Gi'))&&!Number.isFinite(obj[k]))bad();row[k]=obj[k];}
    return row;
  }
  const rows=doc.rows.map((r,i)=>{
    if(!r||r.id!==allowed[i].id||typeof r.use!=='boolean'||!Array.isArray(r.terms)||!r.terms.length||r.terms.length>8||r.terms.some(t=>!t||typeof t!=='object'))bad();
    return {id:r.id,use:r.use,...subset({K:.025,...r},['G','B','C','K','noise']),terms:r.terms.map((t,j)=>({tieG:j>0&&t.tieG===true,extra:j>0&&t.extra===true,...subset({Gi:null,...t},['Gi']),lockSplit:t.lockSplit===true,lockAlpha:t.lockAlpha===true,...subset(t,['e','g','g2','a','split','ratio'])}))};
  });
  if(!jModesValid(o))bad();
  const plan={stamp:jStamp(list),orb:doc.orb,rows,o,result:null};
  if(doc.fitted){jCompute(plan,list);if(doc.checked===true)jSensitivity(plan,list);}
  return plan;
}
const jModeText={local:'Per spectrum',shared:'Shared',fixed:'Fixed',linked:'Match main branch',within:'Share Δ within spectrum'};
const jModeLabel={e:'Center E₀',g:'Main γ',g2:'Partner γ',a:'Asymmetry α',G:'Gaussian G',split:'Doublet splitting',ratio:'Main/partner coefficient ratio',B:'Loss intensity B',C:'Loss scale C',K:'Step coefficient k'};
const jBgText={tougaard:'Tougaard',active:'Active Shirley',activeLine:'Active Shirley + linear',linear:'Linear',constant:'Constant'};
const jWeightText={range:'Scale by each spectrum range',raw:'Equal point weights',noise:'Scale by each spectrum noise σ'};
function jointPanel(){
  const orbs=[...new Set(files.filter(jEligible).map(s=>s.cfg.orb))];
  if(!orbs.length)return '<h3>Joint fit</h3>'+para('Specify an orbital on the main panel. Use independent, gap-free narrow spectra with at least 16 points. Exclude survey excerpts, Auger and valence band spectra. ');
  if(!jAvailable())jointState=jCreate(orbs.includes(current().cfg.orb)?current().cfg.orb:orbs[0]);
  const {rows,o,orb,result}=jointState;
  const pick=(k,label,items)=>'<label>'+label+'<select data-jo="'+k+'">'+choices(Object.entries(items),String(o[k]))+'</select></label>';
  const field=(k,v,i=-1,j=-1)=>'<input type="number" step="any" aria-label="'+html(jModeLabel[k]||k)+'" data-jn="'+k+'" data-ri="'+i+'" data-tj="'+j+'" value="'+html(v)+'">';
  const tg=o.bg==='tougaard',noise=o.weight==='noise';
  let out='<div class="titleRow"><h3>Joint fit · DS ⊗ Gaussian</h3><div class="inline"><select id="jointOrb" aria-label="Joint fit orbital">'+choices(orbs.map(v=>[v,jointOrbLabel(v)]),orb)+'</select><button id="jReset">Reset starting values</button></div></div>'+
    para('Select one or more narrow spectra of the same orbital. Fit peaks and background directly using each current window, shift and input intensity. This model is independent of basic peak fitting and quantification. Save the project before switching orbitals; switching resets this panel. ','mini')+
    '<div class="jBox"><h4>01 Data and starting values</h4>'+table(['Include','Sample and region','BE range / eV','Gaussian G',...(tg?['B','C']:activeStep(o)?['k / eV⁻¹']:[]),...(noise?['Noise σ']:[])],rows.map((r,i)=>{
      const s=files.find(v=>v.id===r.id);
      return '<tr><td><input type="checkbox" aria-label="Include in fit" data-ju="'+i+'" '+(r.use?'checked':'')+'></td><td>'+html(jLabel(s))+'</td><td>'+fmt(s.trace.x[0])+' – '+fmt(s.trace.x.at(-1))+'</td>'+
      ['G',...(tg?['B','C']:activeStep(o)?['K']:[]),...(noise?['noise']:[])].map(k=>'<td>'+field(k,r[k],i)+'</td>').join('')+'</tr>';
    }))+
    para('The first checked spectrum is the difference reference. Share at least one comparable parameter to constrain multiple spectra jointly. Shared parameters start from the first participant; component indices correspond across spectra. Normally start with the strongest peak. Three doublets are suggested when six Ce 3d lines match independently. Check the energy scale for spacing-only starting values. ','mini');
  if(jointOrbLabel(orb,rows)==='Ce 3d')out+=para('The three Ce 3d doublets use trial constraints of 18.6 eV and a main/partner ratio of 1.5. Use “Rebuild from basic peak table” to compare independent peaks. Do not infer oxidation-state fractions from goodness of fit. ','flag');
  if(jointOrbLabel(orb,rows)==='W 4f')out+=para('For a known metal, try “Metal doublet starting values”. W 5p₃/₂, losses and oxides can also contribute on the high-BE side. Compare a fit with α locked to zero for the additional structure alone. ','mini');
  let seq=0;
  const widthMenu=(p,i,j)=>!j?'Main group':'<select data-jwidth="'+i+'" data-tj="'+j+'" aria-label="Within-group width constraint">'+choices([['local','Independent γ'],['tie','Tie γ'],['eff','Tie γ · separate G']],p.Gi!=null?'eff':p.tieG?'tie':'local')+'</select>';
  const terms=rows.flatMap((r,i)=>{
    if(!r.use)return [];
    seq++;
    return r.terms.map((p,j)=>'<tr><td>Spectrum '+seq+' · #'+(j+1)+'</td>'+['e','g','a','split','ratio',...(o.g2!=='linked'?['g2']:[])].map(k=>'<td>'+(k==='g'&&p.tieG?'Match #1':field(k,p[k],i,j))+'</td>').join('')+
      '<td>'+widthMenu(p,i,j)+'</td><td>'+(p.Gi!=null?field('Gi',p.Gi,i,j):'Same spectrum')+'</td>'+
      '<td>'+(j?'<input type="checkbox" aria-label="Additional structure" data-jextra="'+i+'" data-tj="'+j+'" '+(p.extra?'checked':'')+'>':'—')+'</td>'+
      '<td><input type="checkbox" aria-label="Lock component α" data-jalpha="'+i+'" data-tj="'+j+'" '+(p.lockAlpha?'checked':'')+'></td>'+
      '<td><input type="checkbox" aria-label="Lock component splitting" data-jlock="'+i+'" data-tj="'+j+'" '+(p.lockSplit?'checked':'')+'></td><td>'+(j===0?'<button data-jadd="'+i+'">+ Component</button>':'<button data-jdel="'+i+'" data-tj="'+j+'">Remove</button>')+'</td></tr>');
  });
  out+=table(['Spectrum · group','E₀','Half-width γ','α','Splitting','Main / partner',...(o.g2!=='linked'?['Partner γ']:[]),'Within-spectrum width','Effective G','Additional','Lock α','Lock splitting',''],terms)+
    '<div class="inline"><button id="jBasis">Rebuild from basic peak table</button><span class="mini">This replaces the current components in participating spectra. Check the basic peak table first.</span></div>'+
    para('Tying γ links the main-branch lifetime half-width to component #1 in the same spectrum. Separate G allows distinct effective Gaussian widths under this constraint. Additional components test losses or overlap and are excluded from position differences. ','mini')+
    para('Zero splitting denotes a singlet. Lock splitting to fix one group. “Share Δ within spectrum” ties unlocked doublets within each spectrum using the intersection of their bounds. Use only for physically comparable peaks. γ, G, energies and splitting are in eV. γ is the lifetime half-width; G is the Gaussian FWHM. α defaults to zero (Voigt); try releasing it for metals. A component-specific α lock retains that value and overrides shared or free settings. ','mini')+'</div>'+
    '<div class="jBox"><h4>02 Physical constraints and background</h4><div class="trackForm">'+pick('bg','Background',jBgText)+(tg?pick('lossBase','Loss integral input',{edge:'Subtract low-BE plateau',raw:'Raw intensity · include plateau'}):'')+
    Object.keys(jModeLabel).filter(k=>jExposed(o,k)).map(k=>pick(k,jModeLabel[k],Object.fromEntries(Object.entries(jModeText).filter(([v])=>(v!=='linked'||k==='g2')&&(v!=='within'||k==='split'))))).join('')+
    pick('weight','Weights',jWeightText)+pick('starts','Starting-value search',{1:'Single start',3:'3 starts',5:'5 starts',7:'7 starts'})+'</div>'+
    '<div class="trackForm">'+[['drift','Center ± eV'],['dsplit','Splitting ± eV'],...(tg?[['cp','Fixed C′'],['D','Fixed D / eV²'],['threshold','Loss threshold T₀ / eV'],...(o.lossBase==='raw'?[['extend','Low-BE extension / eV']]:[])]:[]),['lag','Covariance lag / points']].map(([k,t])=>'<label>'+t+field(k,o[k])+'</label>').join('')+'</div>'+
    (tg?para((o.lossBase==='edge'?'Subtract the mean of the first 5 low-BE points. They must form a flat, peak-free plateau; extending it gives zero net contribution. ':'Includes the low-end plateau. Extension may introduce an extra slope. ')+' T₀ defaults to 0. Use a nonzero value only with independent loss-spectrum evidence. ','mini'):'')+
    '<details class="inspect"><summary>Model definitions, ranges and uncertainty</summary>'+jMethod(o)+para('γ: 0.02–5; G: 0.03–5 (or 0 if fixed); α: 0–0.45; B: 0–100000; C: 10–100000 eV². Extension: 0–250 eV. Lag −1 selects classical covariance; 0–30 selects within-spectrum HAC. Use 1–12 spectra, each with 16–4096 points and up to 8 peak groups. ')+'</details></div>'+
    '<div class="inline jRun"><button class="primary" id="jRun">Run joint fit</button><button id="jMetal">Metal doublet starting values</button><button id="jSym">Fix α at 0</button><span id="jMsg" class="mini">'+(result?'Calculated':'Awaiting fit')+'</span></div><div id="jOutput">'+(result?jResults(jointState):'')+'</div>';
  return out;
}
function jointEdit(el,commit){
  const d=el.dataset,P=jointState;
  if(!P)return;
  if(el.id==='jointOrb'){if(commit){jointState=jCreate(el.value);renderPanel();}return;}
  if(d.jextra!=null)P.rows[+d.jextra].terms[+d.tj].extra=el.checked;
  else if(d.jwidth!=null){
    const r=P.rows[+d.jwidth],p=r.terms[+d.tj];
    p.tieG=el.value!=='local';p.Gi=el.value==='eff'?(p.Gi??r.G):null;
  }
  else if(d.jalpha!=null)P.rows[+d.jalpha].terms[+d.tj].lockAlpha=el.checked;
  else if(d.jlock!=null)P.rows[+d.jlock].terms[+d.tj].lockSplit=el.checked;
  else if(d.ju!=null)P.rows[+d.ju].use=el.checked;
  else if(d.jo)P.o[d.jo]=d.jo==='starts'?+el.value:el.value;
  else if(d.jn){
    const r=P.rows[+d.ri],item=!r?P.o:+d.tj>=0?r.terms[+d.tj]:r;
    item[d.jn]=el.value.trim()===''?(d.jn==='Gi'?0:null):+el.value;
  }else return;
  P.result=null;
  if($('jOutput'))$('jOutput').innerHTML='';
  if($('jMsg'))$('jMsg').textContent='Parameters changed; refit';
  if(commit&&(d.ju!=null||d.jwidth!=null||['weight','bg','g2','lossBase'].includes(d.jo)))renderPanel();
}
function jointClick(el){
  const P=jointState,d=el.dataset;
  if(!jAvailable())return renderPanel();
  if(el.id==='jReport')return openReport();
  if(el.id==='jTests'){jSensitivity(P);renderPanel();$('jOutput')?.scrollIntoView?.({block:'start'});return;}
  if(el.id==='jCsv'||el.id==='jCurve'||el.id==='jCov')return jointExport(el.id,P);
  if(d.jsvg!=null)return save(jPlot(P.result.spectra[+d.jsvg]),'image/svg+xml','XPS-joint-'+(+d.jsvg+1)+'.svg');
  if(d.jfeature!=null){
    const i=+d.jfeature,r=P.rows.filter(r=>r.use)[i],f=P.result?.spectra[i].feature;
    if(!f||r.terms.length>=8)throw Error('No available candidate, or this spectrum has the maximum number of components. ');
    r.terms.push({e:+f.e.toFixed(6),g:+f.g.toFixed(4),g2:.32,split:0,ratio:2,a:0,extra:true});
    P.result=null;renderPanel();$('jBasis')?.scrollIntoView?.({block:'center'});return;
  }
  if(el.id==='jBasis'){
    const changes=P.rows.filter(r=>r.use).map(r=>{
      const s=files.find(f=>f.id===r.id),main=jNewLine(s);
      if(!s.initial.length)throw Error('The basic peak table is empty. Detect peaks or add starting values manually. ');
      const data=s.initial.map(t=>({...main,e:+t.e.toFixed(6),split:t.split,ratio:t.ratio||2}));
      data.sort((a,b)=>Number(Math.abs(b.e-main.e)<.15)-Number(Math.abs(a.e-main.e)<.15));
      return {r,data};
    });
    for(const {r,data} of changes)r.terms=data;
  }
  if(d.jadd!=null&&P.rows[+d.jadd].terms.length>=8)throw Error('At most 8 peak groups per spectrum. ');
  P.result=null;
  if(el.id==='jRun'){
    $('jOutput').innerHTML='';$('jMsg').textContent='Check inputs';
    try{jCompute(P);}catch(err){$('jMsg').textContent=err.message;throw err;}
  }
  if(el.id==='jReset')jointState=jCreate(P.orb);
  if(el.id==='jMetal'||el.id==='jSym'){
    const metal=el.id==='jMetal';
    P.o.a=metal?'local':'fixed';
    if(metal){P.o.g2='local';P.o.split='local';}
    for(const r of P.rows)for(const t of r.terms)if(!t.lockAlpha||!metal)t.a=metal?.08:0;
  }
  if(d.jadd!=null){
    const r=P.rows[+d.jadd],s=files.find(s=>s.id===r.id);
    const p=s.trace.peaks.find(q=>r.terms.every(t=>Math.abs(q.e-t.e)>.4&&Math.abs(q.e-t.e-t.split)>.4));
    r.terms.push({...r.terms[0],e:p?+p.e.toFixed(5):r.terms.at(-1).e+1,split:0,lockSplit:false,lockAlpha:false,extra:false,tieG:false,Gi:null});
  }
  if(d.jdel!=null)P.rows[+d.jdel].terms.splice(+d.tj,1);
  renderPanel();
  if(el.id==='jRun')$('jOutput')?.scrollIntoView?.({block:'start'});
}
function jPlot(s){
  const x=s.x,lo=x[0],hi=x.at(-1),W=684,h=194,L=83,T=24,zero=278;
  const a=Math.min(...s.bg,...s.model,...s.y),b=Math.max(...s.bg,...s.model,...s.y),
    z=Math.max(...s.residual.map(Math.abs))||1,X=v=>L+(hi-v)*W/(hi-lo),
    Y=v=>T+h*(b-v)/(b-a),R=v=>zero-v*35/z;
  const u=n=>n.toFixed(2),label=(x,y,t,anchor='middle')=>'<text x="'+u(x)+'" y="'+u(y)+'" text-anchor="'+anchor+'">'+html(t)+'</text>',
    line=(a,b,c,d)=>'<path d="M'+u(a)+' '+u(b)+' L'+u(c)+' '+u(d)+'" stroke="#dbe3e8" fill="none"/>';
  let plot='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 792 367" width="792" height="367" role="img" aria-label="Joint fit and residual" style="width:100%;height:auto;display:block;background:white"><rect width="792" height="367" fill="white"/><g font-family="Arial,sans-serif" font-size="12" fill="#415663">';
  for(let i=0;i<5;i++){
    const v=a+(b-a)*i/4;
    plot+=line(L,Y(v),L+W,Y(v))+label(L-8,Y(v)+4,+v.toPrecision(5),'end');
  }
  for(let i=0;i<=6;i++){
    const e=hi-(hi-lo)*i/6;
    plot+=line(X(e),T,X(e),zero+36)+label(X(e),335,e.toFixed(2));
  }
  plot+=line(L,zero,L+W,zero)+label(L-8,zero+4,'0','end')+label(L-8,247,'+'+(+z.toPrecision(3)),'end')+
    label(L-8,317,'−'+(+z.toPrecision(3)),'end')+label(425,358,'Binding energy (eV)')+label(10,15,'Intensity','start')+label(10,234,'Residual','start');
  const path=(v,f,color,width,dash='')=>'<path stroke="'+color+'" stroke-width="'+width+'" '+(dash?'stroke-dasharray="'+dash+'"':'')+' d="'+Array.from(v,(t,i)=>(i?'L':'M')+u(X(x[i]))+' '+u(f(t))).join('')+'" fill="none"/>';
  for(const c of s.components)for(const branch of [c.primary,c.mate])if(branch)
    plot+=path(branch.y.map((v,i)=>v+s.bg[i]),Y,'#8e66b7',1.2,'4 3');
  plot+=path(s.bg,Y,'#c07825',1.6)+path(s.y,Y,'#283b56',1.15)+path(s.model,Y,'#009082',2)+path(s.residual,R,'#b04659',1.4);
  return plot+'</g></svg>';
}
const jSig=v=>Number.isFinite(v)?String(+v.toPrecision(6)):'—';
const jCI=p=>p.se?jSig(p.lower)+' to '+jSig(p.upper):'—';
function jMethod(o){
  return para('DS(t) = Γ(1−α) Re[exp(iπα/2) (γ + it)^(α−1)] / π, t = BE − E₀. Convolve with a unit-area Gaussian and integrate numerically to ±7σ. Positive α tails toward high BE; E₀ differs from the apex. For α > 0 the full-domain integral diverges. A is a coefficient; the main/partner ratio is a coefficient ratio. Only in-window branch integrals are listed, not for RSF quantification. ')+
    (o.bg==='tougaard'?para('Background = constant + ∫ J(E′) B T / [(C + C′T²)² + D T²] dE′, T = BE − E′ > T₀. Integrate using the actual step sizes. '+(o.lossBase==='edge'?'J is the intensity minus the mean of the first 5 points. ':'J is raw intensity; extension uses the mean of the first 5 points. ')+'Solve the constant with the peaks. Specify C′ and D; fix C for a narrow window. '):'')+
    (activeStep(o)?para('The active Shirley background updates with the fitted peaks: a constant plus k times the total peak integral from low BE to each point, with k = 0–1 eV⁻¹. The linear option adds an independent baseline slope. Integration is limited to the current window. '):'')+
    para('Multiple starts perturb free parameters within the same bounds. Prefer converged fits with the lowest weighted residual sum of squares. Trials use the same number of starts. More peaks and longer spectra increase run time. ')+
    para('Parameter intervals are approximate local 95% Wald intervals. '+(o.lag<0?'Classical covariance uses the weighted residual sum of squares divided by the degrees of freedom. ':'Per-spectrum Newey–West covariance with Bartlett weights; lag '+o.lag+' points. ')+'Errors are estimated only for free parameters and comparable ΔE₀ values. No separate intervals are given for apex, convolved width, integral or fixed parameters. Spectra are assumed independent. Intervals exclude systematic errors from energy drift, sample repeatability and background choice. Do not infer significance from intervals when residuals form runs. ');
}
function jResults(plan,report=false){
  const {result:r,rows,orb}=plan,{o}=r,sel=rows.filter(v=>v.use),tg=o.bg==='tougaard';
  let out='<section class="jResults"><h3>Joint fit results · '+html(jointOrbLabel(orb,rows))+'　·　'+r.spectra.length+' spectra</h3>'+
    para((r.converged?'Numerically converged':'Not converged')+'　'+r.N+' points '+r.n+' independent free parameters; degrees of freedom '+r.df+' Weighted residual sum of squares '+jSig(r.initial)+' → '+jSig(r.loss)+' Normalized information matrix condition number '+jSig(r.condition),'readout')+
    para(jBgText[o.bg]+' · '+jWeightText[o.weight]+(tg?' · C′ '+o.cp+' · D '+o.D+' eV² · T₀ '+o.threshold+' eV · '+(o.lossBase==='edge'?'Subtract low-end plateau':'Raw intensity, extension '+o.extend+' eV'):'')+' · E₀ ±'+o.drift+' eV · splitting ±'+o.dsplit+' eV','mini')+
    para(Object.keys(jModes).filter(k=>jExposed(o,k)).map(k=>jModeLabel[k]+' '+jModeText[o[k]]).join('　·　'),'mini');
  if(!report)out+='<div class="inline"><button id="jTests">Check model sensitivity</button><button id="jCsv">Parameter and interval CSV</button><button id="jCurve">Branch curve CSV</button><button id="jCov" '+(r.cov?'':'disabled')+'>Covariance CSV</button><button id="jReport">Analysis report</button></div>';
  if(r.warnings.length)out+='<div class="warnbox">'+r.warnings.map(v=>para(v,'flag')).join('')+'</div>';
  out+=para('The table distinguishes center E₀ from curve apex. Uncertainty applies to free parameters and center differences. For α > 0 the in-window area depends on the energy range. Do not use it directly for quantification. ','mini');
  out+=jTrialTable(r)+jChecks(r)+jWindowText(r.windowTest);
  if(r.contrasts.length)out+='<h4>Between-spectrum differences · matched by component index</h4>'+reportTable(['Spectrum − reference','Component','ΔE₀ / eV','Standard error','Approx. 95% interval'],r.contrasts.map(p=>['Spectrum '+(p.i+1)+' − spectrum 1','#'+(p.j+1),fmt(p.value,5),jSig(p.se),jCI(p)]))+
    para('The difference variance includes −2 Cov(Eᵢ, E₁). Positive values indicate a shift toward higher BE. Rule out uniform charging, energy-scale errors and mismatched components before interpreting other core levels, screening, coordination and chemical states. Shifts are not estimated separately for shared E₀. ','mini');
  for(const [i,s] of r.spectra.entries()){
    const source=files.find(f=>f.id===sel[i].id);
    out+='<div class="track"><h3>Spectrum '+(i+1)+'　'+html(jLabel(source))+'</h3>'+
      para(fmt(s.x[0],3)+' – '+fmt(s.x.at(-1),3)+' eV · shift '+fmt(source.cfg.shift,3)+' eV　R² '+fmt(s.r2,6)+'　RMSE '+jSig(s.rmse)+'　DW '+fmt(s.dw,3)+'　G '+fmt(s.G,4)+' eV · constant '+jSig(s.off)+(s.K!=null?'　k '+jSig(s.K)+' eV⁻¹':'')+(tg?'　B '+jSig(s.B)+'　C '+jSig(s.C):s.slope!=null?' Slope '+jSig(s.slope):''))+
      '<div class="jLegend">Navy: input; teal: joint model; orange: background; dashed purple: branches plus background; red: residual</div>'+jPlot(s)+
      (report?'':'<div class="inline"><button data-jsvg="'+i+'">Export spectrum SVG</button>'+(s.feature&&s.components.length<8?'<button data-jfeature="'+i+'">Add '+fmt(s.feature.e,2)+' eV residual candidate to starting values</button>':'')+'</div>')+
      reportTable(['Component','E₀ / eV','Apex / eV','FWHM','γ','Effective G','α','A','In-window area'],s.components.flatMap((c,j)=>[c.primary,c.mate].filter(Boolean).map((p,k)=>['#'+(j+1)+(k?' Partner':' Main')+(c.extra?' · additional':'')+(c.tieG?' · tied γ':''),fmt(p.e,4),fmt(p.apex,4),fmt(p.w,4),fmt(k?c.g2:c.g,4),fmt(c.effective,4),fmt(c.a,4),jSig(k?c.amp/c.ratio:c.amp),jSig(p.area)])))+
      para(s.components.map((c,j)=>c.split?'#'+(j+1)+' Splitting '+fmt(c.split,4)+(sel[i].terms[j].lockSplit?' eV fixed':' eV')+' · main/partner coefficient ratio '+fmt(c.ratio,4):'#'+(j+1)+' Singlet').join('　'),'mini')+
      sampleEvidence(source).map(v=>para(v,'mini')).join('')+jChemicalContext(source,s)+'</div>';
  }
  out+='<h4>Free parameters and uncertainty</h4>'+reportTable(['Parameter','Starting value','Estimate','Standard error','Approx. 95% interval'],r.stats.map(p=>[p.label+(p.bound?' · at bound':''),jSig(p.start),jSig(p.value),jSig(p.se),jCI(p)]))+jMethod(o);
  if(report)out+=para('Peaks in this section come from the independent joint model. Watched peaks, series and area results elsewhere use the basic model. ','flag');
  return out+'</section>';
}
function jointReport(){
  return jAvailable()&&jointState.result?'<h2>Joint fit and parameter uncertainty</h2>'+jResults(jointState,true):'';
}
function jointExport(key,plan){
  const r=plan.result;if(!r)return;
  const names=r.stats.map(p=>p.label),sel=plan.rows.filter(v=>v.use);
  if(key==='jCov'&&r.cov)return csv('Joint covariance',[['covariance',...names],...r.cov.map((row,i)=>[names[i],...row])]);
  if(key==='jCsv')return csv('Joint parameters',[
    ['Orbital',jointOrbLabel(plan.orb,plan.rows),'Background',jBgText[r.o.bg],'Weights',jWeightText[r.o.weight],'Lag',r.o.lag,'Converged',r.converged?'Yes':'No'],
    ...(r.o.bg==='tougaard'?[['Integral input',r.o.lossBase,'T0/eV',r.o.threshold,'Extension/eV',r.o.lossBase==='raw'?r.o.extend:0,"C'",r.o.cp,'D',r.o.D]]:[]),
    ['Weighted residual sum of squares',r.loss,'BIC',r.info.bic,'AICc',r.info.aicc,'Selected start',r.selected],
    ['Start index','Converged','Initial objective','Final objective','Iterations','Free center value'],
    ...r.trials.map(t=>[t.id,t.ok?'Yes':'No',t.initial,t.loss,t.iter,...t.centers]),
    ...sel.map((v,i)=>['Spectrum '+(i+1),jLabel(files.find(f=>f.id===v.id))]),...r.warnings.map(t=>['Caution',t]),
    ...(r.checks?[['Comparison model','Spectrum','ΔE₀','New apex','New between-spectrum difference','R2','DW','ΔBIC','ΔAICc','Check'],...r.checks.map(p=>[p.name,p.i<0?'—':p.i+1,p.delta,p.apex,p.shift,p.r2,p.dw,p.bic,p.aicc,p.flag])]:[]),
    ...(r.windowTest&&!r.windowTest.error?[['Local window lower bound','Upper bound','Points','Center','Center difference','Splitting difference','DW','Converged'],[r.windowTest.low,r.windowTest.high,r.windowTest.n,r.windowTest.e,r.windowTest.delta,r.windowTest.dsplit,r.windowTest.dw,r.windowTest.ok?'Yes':'No']]:[]),
    ['Parameter','Starting value','Estimate','Standard error','95% lower bound','95% upper bound','Status'],
    ...r.stats.map(p=>[p.label,p.start,p.value,p.se,p.lower,p.upper,p.bound?'At bound':jModeText[p.mode]]),
    ...r.contrasts.map(p=>['ΔE₀ spectrum '+(p.i+1)+'−1 #'+(p.j+1),null,p.value,p.se,p.lower,p.upper]),
    ['Spectrum','Component','E0','Apex','FWHM','γ','α','A','Window integral','G','B','C','Splitting','Main/partner coefficient ratio','k_eV^-1','Constant','Slope','Role','Within-group γ','Effective G'],
    ...r.spectra.flatMap((s,i)=>s.components.flatMap((c,j)=>[c.primary,c.mate].filter(Boolean).map((p,k)=>[i+1,(j+1)+(k?'Partner':'Main'),p.e,p.apex,p.w,k?c.g2:c.g,c.a,k?c.amp/c.ratio:c.amp,p.area,s.G,s.B,s.C,c.split,c.ratio,s.K,s.off,s.slope,c.extra?'Additional':'Main model',c.tieG?'Yes':'No',c.effective])))]);
  if(key==='jCurve')csv('Joint curves',[['Spectrum','Name','BE_eV','Input','Background','Model','residual',...Array.from({length:Math.max(...r.spectra.map(s=>s.components.length))},(_,i)=>['Main'+(i+1),'Partner'+(i+1)]).flat()],
    ...r.spectra.flatMap((s,i)=>s.x.map((e,k)=>[i+1,jLabel(files.find(f=>f.id===sel[i].id)),e,s.y[k],s.bg[k],s.model[k],s.residual[k],...s.components.flatMap(c=>[c.primary.y[k],c.mate?.y[k]])]))]);
}

// One-at-a-time model perturbations, same observations and weights.
function jSensitivity(plan,list=files){
  const {o,rows,result}=plan,checks=[];
  const variant=(name,options,edit,modify)=>{
    const p={o:{...o,...options},rows:JSON.parse(JSON.stringify(rows)),orb:plan.orb};
    if(edit)for(const r of p.rows)for(const t of r.terms)edit(t);
    try{
      if(modify)modify(p.rows);
      const f=jCompute(p,list);
      const diff=k=>f.converged&&result.converged&&f.info[k]!=null&&result.info[k]!=null?f.info[k]-result.info[k]:null;
      for(const [i,s] of f.spectra.entries()){
        const delta=s.components[0].e-result.spectra[i].components[0].e;
        checks.push({name,i,delta,bic:diff('bic'),aicc:diff('aicc'),apex:s.components[0].primary.apex,r2:s.r2,dw:s.dw,
          shift:f.contrasts.find(p=>p.i===i&&p.j===0)?.value??null,
          flag:!f.converged?'Not converged':!f.cov?'Intervals withheld':s.dw<1.3||s.dw>2.7?'Correlated residuals':'Check residuals'});
      }
    }catch(e){checks.push({name,i:-1,flag:e.message});}
  };
  if(o.bg!=='linear')variant('linear background',{bg:'linear'});
  if(o.bg!=='active')variant('Active Shirley',{bg:'active'});
  if(o.bg!=='activeLine')variant('Active Shirley + linear',{bg:'activeLine'});
  if(o.bg==='tougaard'){
    variant(o.lossBase==='edge'?'Raw intensity · no extension':'Subtract low-end plateau',{lossBase:o.lossBase==='edge'?'raw':'edge',extend:0});
    if(o.threshold)variant('No loss threshold',{threshold:0});
    if(o.lossBase==='raw')variant(o.extend?'No extension':'30 eV extension',{extend:o.extend?0:30});
  }else variant('Tougaard',{bg:'tougaard'});
  if(o.a!=='fixed'||rows.some(r=>r.use&&r.terms.some(t=>t.a)))variant('Symmetric Voigt',{a:'fixed'},t=>t.a=0);
  else variant('Free α per spectrum',{a:'local'},t=>{if(!t.lockAlpha)t.a=.06;});
  if(rows.some(r=>r.use&&r.terms.some(t=>t.split)))variant(o.g2==='linked'?'Independent partner γ':'Tie partner γ',{g2:o.g2==='linked'?'local':'linked'});
  if(result.spectra.length>1&&result.stats.some(p=>p.mode==='shared'))
    variant('Release sharing',Object.fromEntries(Object.keys(jModes).filter(k=>o[k]==='shared').map(k=>[k,'local'])));
  if(o.split==='within'){
    variant('Independent group splitting',{split:'local'});
    variant('Fix splitting at starting value',{split:'fixed'});
  }
  if(o.a!=='fixed'&&rows.some(r=>r.use&&r.terms.some(t=>t.lockAlpha)))variant('Release component α locks',{},t=>t.lockAlpha=false);
  if(rows.some(r=>r.use&&r.terms.some(t=>t.split))&&o.ratio==='fixed')variant('Free main/partner coefficient ratio',{ratio:'local'});
  if(rows.some(r=>r.use&&r.terms.some(t=>t.tieG)))variant('Share G within each spectrum; independent group γ',{},t=>{t.tieG=false;t.Gi=null;});
  if(rows.filter(r=>r.use).every(r=>r.terms.length>1))
    variant('Remove last group from each spectrum',{},null,rr=>{for(const row of rr)if(row.use)row.terms.pop();});
  result.checks=checks;result.windowTest=jWindowStress(plan);
}
function jChecks(r){
  if(!r.checks)return '';
  return '<h4>Model sensitivity · change one setting at a time</h4>'+reportTable(['Comparison model','Spectrum','ΔE₀','New apex','New between-spectrum difference','R²','DW','ΔBIC','ΔAICc','Check'],r.checks.map(p=>[p.name,p.i<0?'—':p.i+1,fmt(p.delta,5),fmt(p.apex,4),fmt(p.shift,5),fmt(p.r2,6),fmt(p.dw,3),fmt(p.bic,1),fmt(p.aicc,1),p.flag]))+
    para('Δ is the alternative minus the current model. Lower information criteria indicate a better fit–complexity tradeoff. Compare only identical data and weights. Multiple spectra share one overall score. Correlated residuals, parameters at bounds or a background derived from noisy data make this exploratory; it does not prove a chemical state. ','mini')+
    para('Only main branch #1 is shown. ΔE₀ is alternative minus current; the between-spectrum difference is relative to spectrum 1 under the alternative, in eV. If model choice changes a value by more than its standard error, report model dependence first. Trials do not replace the current model. ','mini');
}
function jTrialTable(r){
  let out=para('Global BIC '+fmt(r.info.bic,2)+'　AICc '+fmt(r.info.aicc,2)+' Residual variance is counted in addition to the free parameters. ','mini');
  if(r.trials.length<2)return out;
  out+='<h4>Multiple-start check</h4>'+para(r.trials.length+' starts; selected start '+r.selected+' . '+r.near+' starts converged within 1% of the best objective; maximum free-center span '+fmt(r.range,5)+' eV. ','mini');
  out+=reportTable(['Group','Initial objective','Final objective','Iterations','Free E₀ values / eV','Status'],r.trials.map(t=>[t.id,jSig(t.initial),jSig(t.loss),t.iter,t.centers.map(v=>fmt(v,4)).join(' / ')||'Fixed',t.ok?(t.id===r.selected?'Selected':'Converged'):'Not converged']));
  return out;
}
// Check spacings against independent observations in the same sample only.
function jChemicalContext(source,s){
  if(!displayedModelOrb(source))return '';
  if(source.cfg.orb==='Ce 3d'){
    const pairs=s.components.filter(c=>!c.extra&&c.split);
    const widths=pairs.map(c=>fmt(c.primary.w,2));
    return para('Both Ce 3d branches (5/2 and 3/2) contain multiple final states. '+(pairs.length===3?'Widths of the three main branches: '+widths.join(', ')+' eV. Fixed splitting and coefficient ratios are model assumptions. Compare independent components. ':'Compare with a paired final-state model. ')+'Beam-induced reduction, background and charge transfer can all affect line shape. ','mini');
  }
  if(source.cfg.orb!=='C 1s')return '';
  const primary=s.components.filter(c=>!c.extra).sort((a,b)=>a.e-b.e);
  const aromatic=primary.find(c=>c.e>=284&&c.e<=285.6);
  if(!aromatic)return '';
  const band=(lo,hi)=>primary.find(c=>c.e-aromatic.e>=lo&&c.e-aromatic.e<=hi);
  const ether=band(1.1,2),ester=band(3.5,4.5);
  if(!ether||!ester)return '';
  const ox=files.filter(f=>groupKey(f)===groupKey(source)&&seriesCore(f)&&f.cfg.orb==='O 1s'&&!f.cfg.guessed);
  const extra=s.components.find(c=>c.extra&&c.e-aromatic.e>5&&c.e-aromatic.e<8);
  const notes=['Relative spacings of the three main peaks: '+fmt(ether.e-aromatic.e,3)+', '+fmt(ester.e-aromatic.e,3)+' eV. Check environments such as C–C/C–H, C–O and O–C=O. They do not uniquely identify a polymer. '];
  if(ox.length===1){
    const t=ox[0],peaks=t.trace.peaks.filter(p=>!weakReason(t,p)&&p.e>=529&&p.e<=536).slice(0,2);
    if(peaks.length===2)notes.push('The O 1s spectrum in the same group has apices at '+peaks.map(p=>fmt(p.e,3)).join(' and ')+' eV. Cross-check oxygen environments against sample composition. ');
  }
  if(extra)notes.push('Additional structure above the main peak by '+fmt(extra.e-aromatic.e,3)+' eV may reflect an aromatic π→π* excitation mixed with loss background. Compare with PET example R14; do not assign another oxygenated carbon state on this basis. ');
  return notes.map(v=>para(v,'mini')).join('');
}
// Stress test the main spin doublet against an independent smaller window.
// Never compare information criteria across different observations.
function jWindowStress(plan){
  const r=plan.result,rows=plan.rows.filter(v=>v.use);
  if(rows.length!==1||!r.converged)return null;
  const row=rows[0],s=r.spectra[0],t=row.terms[0];
  if(!t.split||row.terms.slice(1).some(p=>!p.extra))return null;
  const low=Math.floor(t.e-5.5),high=Math.ceil(t.e+t.split+5.5);
  if(low<=s.x[0]||high>=s.x.at(-1)||row.terms.slice(1).some(p=>p.e>=low-1&&p.e<=high+1))return null;
  const x=[],y=[];
  s.x.forEach((v,j)=>{if(v>=low&&v<=high){x.push(v);y.push(s.y[j]);}});
  if(x.length<30||s.x.length-x.length<12)return null;
  try{
    const alt=jointFit([{...row,x,y,terms:[t]}],r.o);
    const altMain=alt.spectra[0].components[0],main=s.components[0];
    return {low,high,n:x.length,e:altMain.e,delta:altMain.e-main.e,dsplit:altMain.split-main.split,dw:alt.spectra[0].dw,
      ok:alt.converged,ci:!!alt.cov,extra:row.terms.length>1};
  }catch(e){return {error:e.message};}
}
function jWindowText(v){
  if(!v)return '';
  if(v.error)return para('The local-window recalculation did not finish. '+v.error,'flag');
  return para('Main doublet: local refit '+v.low+'–'+v.high+' eV, '+v.n+' points'+(v.extra?', excluding distant additional structure':'')+'. '+
    (v.ok?'E₀ = '+fmt(v.e,4)+' eV; change from full window: '+signed(v.delta,4)+' eV; splitting change: '+signed(v.dsplit,4)+' eV, DW '+fmt(v.dw,3)+'. '+(v.ci?'':'Refit intervals withheld. '):'Not converged. ')+
    'The sample points differ; do not compare information criteria across windows. This refit retains the original background type and parameter constraints. ','mini');
}
