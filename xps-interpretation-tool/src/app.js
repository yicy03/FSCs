"use strict";
const $=id=>document.getElementById(id);
const html=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,n=2)=>Number.isFinite(v)?v.toFixed(n):'—';
const neat=v=>Number(v.toFixed(5));
const colors=['#087e74','#536bd3','#cb8830','#a053ac','#008db9','#64842c','#b44764','#614a9d'];
const choices=(a,v)=>a.map(([key,label])=>'<option value="'+html(key)+'" '+(v===key?'selected':'')+'>'+html(label)+'</option>').join('');
const orbitChoices=[['','All orbitals'],...orbitals.map(o=>[o,o])];
const keyLabel=m=>m.orb+m.branch+' · '+(m.singleMineral?'Single mineral line; lookup only · ':'')+m.state;
const marker=(i)=>'<span class="dot" style="--c:'+colors[i%colors.length]+'"></span>';
const table=(headers,rows)=>'<div class="scroll"><table><thead><tr>'+headers.map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
const inputNum=(id,value,attr='')=>'<input type="number" step="any" aria-label="'+id+'" value="'+html(value)+'" '+attr+'>';
function number(id){
  const el=$(id);
  if(!el.value.trim() || !Number.isFinite(+el.value))throw Error('Complete all numeric settings. ');
  return Number(el.value);
}
function tell(text=''){
  $('message').textContent=text;
  $('message').hidden=!text;
}
function attempt(fn) {
  tell();
  try{return fn();}catch(error){tell(error.message);}
}
let files=[],active=0,tab='fit',adding=false,geometry=null,drag=null;
const current=()=>files[active];
const settings=['orb','shift','low','high','bg','mix','drift','prom','distance','tol','resolution'];
const measurement={resolution:0,source:'none',ap:false,free:false,equalW:false,counts:false,useTransmission:false,hv:null};
const extraFields={scale:1,trans:null,gasOK:false,band:null};
const uniqueOrb=hits=>new Set(hits.map(h=>h.orb)).size===1?hits[0].orb:'';
const blockedPresetLabel='Fit preset (inaccessible under the current source)';
function displayedModelOrb(s){
  const {cfg,trace}=s;
  if(!cfg.guessed)return cfg.orb;
  const observed=trace.peaks[0]?.e;
  const ref=observed==null?null:matches(observed,trace.peaks,cfg.tol,cfg.orb)[0];
  return sourceAllows(photonEnergy(s),ref?.be??observed,observed)?cfg.orb:'';
}
function presetLabel(s,orb){
  if(!orb)return blockedPresetLabel;
  const photon=photonEnergy(s);
  return orb+'(fit preset)'+(Number.isFinite(photon)&&photon>0?'':' · '+reviewLines11(photon,[]));
}
const quantRows=(group=analysisGroup())=>files.filter(s=>groupKey(s)===group&&!s.control&&!s.band&&!s.data.meta?.auger&&!isBandOnly(s.data.meta)&&s.quant && s.cfg.mode==='narrow').map(s=>({
  group:groupKey(s),name:s.data.name,overlap:hasSulfurLine(s),rescued:s.trace.rescued,negPct:s.trace.balance?.percent,orb:s.cfg.orb,guessed:!!s.cfg.guessed,cropped:!!s.cropped,ap:s.cfg.ap,scale:s.scale,trans:s.trans,gasOK:s.gasOK,meta:s.data.meta,area:s.trace.area,...qResponse(s),low:s.cfg.low,high:s.cfg.high,bg:s.trace.actualBg,shift:s.cfg.shift
}));
function defaultCfg(data,mode){
  const shift=data.sourceShift||0;
  const low=data.x[0]+shift,high=data.x.at(-1)+shift;
  mode=mode||(high-low>90&&!isBandOnly(data.meta)?'survey':'narrow');
  const survey=mode==='survey';
  return {...measurement,hv:data.meta?.photon??data.importSettings?.photon??null,ap:!!data.meta?.pressureHint,mode,low,high,shift,orb:survey?'':data.orb||'',bg:data.demo?'linear':isBandOnly(data.meta)?'none':'smart',mix:30,drift:0.6,
    prom:survey?2:3,distance:survey?1.4:0.4,tol:survey?1.3:0.7};
}
function validate(cfg){
  if(['equalW','counts','useTransmission'].some(k=>typeof cfg[k]!=='boolean')||cfg.hv!=null&&(!Number.isFinite(cfg.hv)||cfg.hv<=0))throw Error('Verify photon energy and fit options. ');
  validate8(cfg);
  if(!['none','al','mg'].includes(cfg.source)||typeof cfg.free!=='boolean'||typeof cfg.ap!=='boolean'||cfg.resolution<0)throw Error('Enter a nonnegative instrument FWHM and check measurement settings. ');
  if(!['survey','narrow'].includes(cfg.mode)||!['linear','shirley','none','smart'].includes(cfg.bg)||
    (cfg.orb!==''&&!orbitals.includes(cfg.orb)))throw Error('Select a valid spectrum type, background and orbital. ');
  if(!settings.filter(k=>!['orb','bg'].includes(k)).every(k=>Number.isFinite(cfg[k]))||
    cfg.low>=cfg.high||cfg.tol<=0||cfg.tol>5||cfg.prom<0||cfg.prom>100||cfg.distance<0||
    cfg.mix<0||cfg.mix>100||cfg.drift<0||cfg.drift>10)
    throw Error('Check the range, tolerance (0–5 eV), prominence and line-shape fraction (0–100%), peak distance and drift. ');
}
function create(data) {
  const cfg=defaultCfg(data);
  if(data.meta?.pressureHint)cfg.ap=true;
  const trace=analyze(data,cfg);
  if(!data.meta?.unnamed&&!data.meta?.xi&&!data.meta?.auger&&!isBandOnly(data.meta)&&cfg.mode==='narrow'&&!cfg.orb&&trace.area>0&&trace.peaks.length){
    cfg.orb=uniqueOrb(matches(trace.peaks[0].e,trace.peaks,cfg.tol));
    if(displaced9(trace)||manifold9(trace)||broadRare9(trace).length||trace.peaks[0]?.e<10)cfg.orb='';
    if(cfg.orb)cfg.guessed=true;
  }
  let initial=cfg.mode==='survey'?[]:seeds(trace,cfg.orb,!data.meta?.auger&&!isBandOnly(data.meta),!cfg.guessed);
  let result=null;
  if(data.demo && !data.exercise && cfg.mode==='narrow'){
    initial=data.components.map(([e,w,a,split=0,ratio=2])=>({e,w:1.25,split,ratio,locked:false}));
    result=fit(trace,initial,cfg.mix/100,cfg.drift);
  }
  return {...extraFields,group:'Sample 1',id:nextId++,control:false,cal:null,cropped:false,data,cfg,trace,initial,result,manual:[],reviews:{},quant:false,rsf:null};
}
function update(s,cfg,reset=false){
  validate(cfg);
  const delta=cfg.shift-s.cfg.shift,correction=cfg.useTransmission!==s.cfg.useTransmission;
  if(isBandOnly(s.data.meta)&&cfg.orb)throw Error('Core-level matching is not applied to valence band or UPS spectra. ');
  if(cfg.orb!==s.cfg.orb)cfg.guessed=false;
  if(cfg.noise){
    const limits=cfg.noise.map(v=>v+delta);
    cfg.noise=cfg.mode!=='narrow'||limits[0]<cfg.low-1e-6||limits[1]>cfg.high+1e-6?null:limits;
  }
  const trace=analyze(s.data,cfg);
  if(!s.data.meta?.auger&&!isBandOnly(s.data.meta)&&cfg.guessed&&(delta||reset||cfg.tol!==s.cfg.tol||cfg.low!==s.cfg.low||cfg.high!==s.cfg.high)){
    cfg.orb=trace.area>0&&trace.peaks.length?uniqueOrb(matches(trace.peaks[0].e,trace.peaks,cfg.tol)):'';
    if(displaced9(trace)||manifold9(trace)||broadRare9(trace).length||trace.peaks[0]?.e<10)cfg.orb='';
    if(!cfg.orb)cfg.guessed=false;
  }
  const regionChanged=Math.abs(cfg.low-s.cfg.low-delta)>1e-5||Math.abs(cfg.high-s.cfg.high-delta)>1e-5;
  const newModel=correction||reset||regionChanged||cfg.mode!==s.cfg.mode||cfg.orb!==s.cfg.orb;
  if(newModel){
    s.initial=cfg.mode==='narrow'?seeds(trace,cfg.orb,!s.data.meta?.auger&&!isBandOnly(s.data.meta),!cfg.guessed):[];
    s.manual=[];
    s.result=null;
  }else{
    if(delta) s.initial=s.initial.map(p=>({...p,e:p.e+delta}));
    if(delta||['mix','bg','drift','resolution','free','equalW','counts'].some(k=>cfg[k]!==s.cfg[k]))s.result=null;
    if(delta)s.manual=s.manual.map(p=>({...p,e:p.e+delta}));
  }
  if(correction||regionChanged||cfg.mode!==s.cfg.mode||delta||reset)s.band=null;
  if(delta||correction||cfg.hv!==s.cfg.hv)cfg.calc=null;
  if(correction||cfg.ap!==s.cfg.ap||regionChanged||cfg.orb!==s.cfg.orb||cfg.bg!==s.cfg.bg||delta){s.trans=null;s.gasOK=false;}
  if(correction||cfg.ap!==s.cfg.ap||regionChanged||cfg.orb!==s.cfg.orb||cfg.mode!==s.cfg.mode||cfg.bg!==s.cfg.bg){
    s.quant=false;s.rsf=null;cfg.q=null;
  }
  if(!cfg.free)s.initial=s.initial.map(({w2,...p})=>p);
  if(cfg.resolution>s.cfg.resolution)s.initial=s.initial.map(p=>p.locked||p.fixW?p:{...p,w:Math.max(p.w,cfg.resolution),...(p.w2!=null?{w2:Math.max(p.w2,cfg.resolution)}:{})});
  if(delta)s.cal=null;
  if(s.cfg.mode==='survey'&&cfg.mode==='narrow'&&s.data.x.at(-1)-s.data.x[0]>90)s.cropped=true;
  s.trace=trace;s.cfg=cfg;
}
function readCfg(){
  const cfg={...current().cfg,source:$('excitation').value,hv:$('hv').value.trim()?number('hv'):null,useTransmission:$('useTransmission').checked,ap:$('ap').checked};
  for(const key of settings)cfg[key]=['orb','bg'].includes(key)?$(key).value:number(key);
  if(cfg.orb==='blocked-preset')cfg.orb=current().cfg.orb;
  return cfg;
}
function switchFile(i){
  previewModels=null;active=i;adding=false;tab=isBandOnly(current().data.meta)?'band':current().cfg.mode==='survey'?'peaks':'fit';
  tell();render();
}
function loadDemo(){
  jointState=null;
  study=normalizeStudy();watch=[];series=freshSeries();comparison=null;
  files=demoData().map(create);
  switchFile(0);
}
function pickMode(mode){
  const s=current();
  if(mode===s.cfg.mode)return;
  const cfg={...defaultCfg(s.data,mode),hv:s.cfg.hv,useTransmission:s.cfg.useTransmission,ap:s.cfg.ap,source:s.cfg.source,resolution:s.cfg.resolution,low:s.cfg.low,high:s.cfg.high,shift:s.cfg.shift};
  update(s,cfg,true);
  switchFile(active);
}
function selectRange(low,high,zoom=false,orb=''){
  const s=current(),cfg={...s.cfg,low,high};
  const subset=zoom && high-low<=90 && cfg.mode==='survey';
  if(subset){
    Object.assign(cfg,{mode:'narrow',prom:3,distance:0.4,tol:0.7,orb,bg:'smart'});
    const label=(orb||'Selection')+' · '+fmt(low,1)+'–'+fmt(high,1)+' · '+s.data.name;
    const region={...s,id:nextId++,cropped:true,data:{...s.data,name:label},reviews:{},quant:false,rsf:null};
    update(region,cfg,true);
    files.push(region);
    return switchFile(files.length-1);
  }
  update(s,cfg,true);
  adding=false;render();
}
function fitNow(){
  const s=current();
  s.result=fit(s.trace,s.initial,s.cfg.mix/100,s.cfg.drift);
  render();
}
function editModel(s){
  if(s.result)s.initial=s.result.rows.map(({area,pct,...p})=>p);
  s.result=null;
}
function addPeak(e){
  const s=current();
  if(s.cfg.mode==='survey'){
    if([...s.trace.peaks,...s.manual].some(p=>Math.abs(p.e-e)<s.trace.step/2))throw Error('A peak already exists here. ');
    s.manual.push({e,manual:true});
    tab='peaks';
  }else{
    if(s.initial.length>=8)throw Error('Fit up to 8 components at a time. ');
    editModel(s);
    s.initial.push({e:neat(e),w:clamp(1.2,Math.max(s.trace.res,s.trace.step*1.5),(s.cfg.high-s.cfg.low)*0.7),split:0,ratio:2,locked:false});
    tab='fit';
  }
  adding=false;render();
}
function positionMatches(s,p){
  if(isBandOnly(s.data.meta)||s.data.meta?.auger||s.cfg.mode==='narrow'&&!(s.trace.area>0))return [];
  return matches(p.e,s.trace.peaks,s.cfg.tol,s.cfg.guessed?'':s.cfg.orb)
    .filter(h=>sourceAllows(photonEnergy(s),h.be,p.e));
}
const modelRowLabel='Model line position; see the measured main peak for the window assignment';
const lookupOrderLabel='Position matches only, sorted by increasing BE, not confidence';
function rowRanking(s,p){
  if(p.fitted)return modelRowLabel;
  if(!sourceAllows(photonEnergy(s),p.e))return 'unassigned · inaccessible under the current source';
  return p.recommended.map(candidateText11).join(' / ')||'unassigned';
}
function references(s){
  const fromFit=s.result?.rows.map((p,i)=>({...p,component:i+1})).filter(p=>p.pct>0.1).flatMap(p=>{
    const info={fitted:true,split:p.split,component:p.component,pct:p.pct,ratio:p.ratio,locked:p.locked,fixE:p.fixE,fixW:p.fixW,tail:p.tail,skew:p.skew};
    const entries=[{...info,e:p.e,width:p.w}];
    if(p.split)entries.push({...info,e:p.e+p.split,width:p.w2??p.w,mate:true});
    return entries;
  });
  const list=[...s.trace.peaks,...(fromFit||[]),...s.manual];
  const screen=s.cfg.mode==='narrow'&&!s.band&&!s.data.meta?.auger&&!isBandOnly(s.data.meta)?evidence9(s.trace,s,files):null;
  return list.map(p=>{
    const windowMain=!!screen&&p===s.trace.peaks[0];
    const recommended=windowMain?screen.hits:[];
    const hits=positionMatches(s,p);
    const lookup=hits.filter(h=>!recommended.some(r=>r.orb===h.orb))
      .sort((a,b)=>a.be-b.be||a.orb.localeCompare(b.orb,'en'));
    return {...p,hits,lookup,recommended,windowMain,screenStatus:screen?screenStatus(s,screen):'Independent screening not applicable'};
  }).sort((a,b)=>Number(b.windowMain)-Number(a.windowMain)||a.e-b.e);
}
function render(){
  const s=current(),{trace:t,data:d,cfg:c,result:r}=s, survey=c.mode==='survey';
  if(tab==='band')adding=false;
  renderStudy();
  $('seriesBtn').textContent='Series comparison · '+sampleGroups().length;
  $('source').className=d.demo?'tag':'tag user';
  $('removeFile').hidden=files.length===1;
  $('source').textContent=s.control?'Control spectrum':d.demo?'Simulated sample':'Imported';
  $('files').innerHTML=files.map((f,i)=>'<button data-file="'+i+'" title="'+html(f.group+' · '+f.data.name)+'" class="'+(i===active?'active':'')+(f.control?' control':'')+'">'+(f.control?'Control · ':'')+html(sampleGroups().length>1?'S'+(sampleGroups().indexOf(groupKey(f))+1)+' '+(f.data.label||f.data.name):f.data.name)+'</button>').join('');
  const selected=$('files').querySelector('.active');
  if(selected&&selected.offsetLeft<$('files').scrollLeft)$('files').scrollLeft=selected.offsetLeft;
  if(selected && selected.offsetLeft+selected.offsetWidth>$('files').clientWidth+$('files').scrollLeft)
    $('files').scrollLeft=selected.offsetLeft+selected.offsetWidth-$('files').clientWidth;
  $('title').textContent=(sampleGroups().length>1?s.group+' · ':'')+(d.demo&&!d.exercise?'Calcium carbonate · '+d.name:d.name)+(survey?(d.name==='survey spectrum'?'':' / survey spectrum'):d.demo?' High-resolution spectrum':'');
  $('subtitle').textContent=t.x.length.toLocaleString('en-US')+' points · median step '+fmt(t.step,3)+' eV　·　'+
    (survey||tab==='band'?(t.corrected?'Transmission-corrected signal':'Raw signal'):({none:'No background',linear:'Linear background',shirley:'Shirley background'}[t.actualBg]))+(c.shift?' · shift '+fmt(c.shift,3)+' eV':'');
  $('excitation').value=c.source;$('ap').checked=c.ap;
  const meta=d.meta;
  $('hv').value=c.hv??'';$('hv').disabled=!!meta?.photon;
  $('trBox').hidden=!meta?.transmissionValues;$('useTransmission').checked=!!c.useTransmission;
  $('instrument').textContent=meta?'hν '+fmt(meta.photon)+' eV · pass energy '+fmt(meta.pass,1)+' eV · '+(meta.unit||'')+' · '+fmt(meta.dwell,5)+' s/point × '+fmt(meta.sweeps,0)+' scans'+(c.useTransmission?' · divided by transmission channel':meta.transmission?' · transmission channel present; no automatic correction':'')+(meta.xlsx?' · Excel / '+meta.sheet:''):'';
  if(meta?.transmissionValues||c.ap||c.resolution||c.source!=='none')$('conditions').open=true;
  $('pick').disabled=tab==='band';
  $('pick').classList.toggle('active',adding);
  $('pick').textContent=adding?'Cancel peak placement':'Add peak on plot';
  $('gesture').textContent=adding?'Click the curve to add a peak':'Drag to select an energy range · double-click to restore full range';
  $('metrics').textContent=r?'R²  '+fmt(r.r2,5)+'　 RMSE  '+fmt(r.rmse):survey?t.peaks.length+' automatic peaks':'Background-subtracted area '+fmt(t.area,1);
  $('narrow').classList.toggle('active',!survey);
  $('survey').classList.toggle('active',survey);
  $('fitOptions').hidden=$('orbBox').hidden=survey||tab==='band';
  if(d.meta?.auger||isBandOnly(d.meta))$('orbBox').hidden=true;
  for(const key of settings) $(key).value=typeof c[key]==='number'?Number(c[key].toPrecision(12)):c[key];
  const modelOrb=displayedModelOrb(s);
  if(c.guessed&&!modelOrb)$('orb').value='blocked-preset';
  $('run').hidden=tab==='band';
  $('runNote').textContent=tab==='band'?'Valence band extrapolation uses input intensity without background subtraction. ':survey?'Screen candidates using reference energies and splitting. ':'Detecting peaks again replaces the component starting values. Adjust them, then run the fit from the table. ';
  let notes=t.notes.map(n=>'<p class="warn">'+html(n)+'</p>').concat((r?.notes||[]).map(n=>'<p class="warn" data-fit-note>'+html(n)+'</p>'));
  if(!survey&&tab!=='band'){
    if(hasSulfurLine(s))notes.push('<p class="warn">S 2s may overlap; do not quantify the whole window as Mo alone. Use “Compare line shapes” to compare one or two Mo doublets.</p>');
    if(cautions[modelOrb])notes.push('<p>'+html(cautionText(s,modelOrb))+'</p>');
    if(c.guessed)notes.push('<p class="warn">The fit preset is generated from line positions. See main-peak screening for independent attribution.</p>');
    if(!d.demo&&c.orb)notes.push('<p>'+html(c.guessed?presetLabel(s,modelOrb):'Currently restricted to '+modelOrb)+'. If unsure, select “All orbitals” to check overlapping lines.</p>');
    if(!c.orb&&!d.meta?.auger&&!isBandOnly(d.meta))notes.push('<p>Searching all orbitals. Verify the element and core level before fitting chemical states.</p>');
  }else if(survey)notes.push('<p>Drag over a narrow region or select “View peak region” to create a fit view. The original survey spectrum is retained. Auger lines, losses and unresolved doublets can affect survey peak positions.</p>');
  if(t.breaks.size||t.failed)$('metrics').textContent='Check region and background';
  if(tab==='band')$('metrics').textContent=s.band?'Valence band maximum BE '+fmt(s.band.be,3)+' eV':'Extrapolate using input intensity';
  if(s.cropped)notes.unshift('<p class="warn">Region cropped from a survey spectrum or switched modes; for location only. Switching does not improve resolution or change the original step. Excluded from narrow-spectrum quantification.</p>');
  if(s.control)notes.unshift('<p>Independent control spectrum; excluded from sample quantification, mineral comparison and calibration.</p>');
  if(d.meta?.auger)notes.unshift('<p>The Auger spectrum is displayed on the converted BE axis. See Peak attribution for kinetic energy. Excluded from core-level matching and quantification.</p>');
  if(d.exercise)notes.push('<p>Simulated curve for testing comparisons. Material and parameters are illustrative.</p>');
  else if(d.demo)notes.push('<p>Simulated curve with peak positions from M 136. Intensities and widths are illustrative.</p>');
  if(!survey&&tab!=='band'){
    notes.push(guidance9(s));
    const loc=!d.meta?.auger&&!isBandOnly(d.meta)&&localCheck9(t);
    if(loc)notes.push('<button id="local9">Try local linear background (reset peak fit)</button>');
  }
  $('advice').innerHTML=tab==='band'?'<p>Check the Fermi level reference. Avoid noise, band tails and curvature near the apex. Recalculate the intersection after moving the windows. A 91–92, 115</p>'+t.notes.filter(n=>!n.toLowerCase().includes('background')&&!n.toLowerCase().includes('local peak')).map(n=>'<p class="warn">'+html(n)+'</p>').join(''):notes.join('');
  if($('local9'))$('local9').onclick=()=>attempt(()=>{
    const a=localCheck9(t);if(!a)return;
    update(s,{...s.cfg,low:a.low,high:a.high,bg:'linear'},true);render();
  });
  document.body.classList.toggle('jointOpen',tab==='joint');
  renderChart();renderPanel();
}
function ticks(lo,hi,count){
  const raw=(hi-lo)/count;
  const power=10**Math.floor(Math.log10(raw));
  const step=([1,2,2.5,5,10].find(d=>d>=raw/power)||10)*power;
  const out=[];
  for(let i=Math.ceil(lo/step);i<=Math.floor(hi/step)&&out.length<30;i++) out.push(i*step);
  return out;
}
function renderChart(){
  const s=current(),{trace:t,cfg}=s,band=tab==='band',vb=band?s.band:null,f=band?null:s.result;
  const {x,y,base}=t,n=x.length,narrow=!band&&cfg.mode==='narrow';
  const width=Math.max(335,Math.round($('chart').clientWidth||910));
  const height=width<550?332:Math.min(466,Math.max(365,Math.round(width*0.43)));
  const L=width<550?54:72,R=width-16,T=20,B=height-(f?111:53),plotW=R-L;
  const [min,max]=extent(y);
  const total=f?.total.map((v,i)=>v+base[i]);
  const top=Math.max(max,total?extent(total)[1]:max);
  const floor=narrow?Math.min(min,extent(base)[0]):min;
  const span=top-floor||1,low=floor-span*0.05,high=top+span*0.18;
  const X=v=>L+(x.at(-1)-v)/(x.at(-1)-x[0])*plotW;
  const Y=v=>B-(v-low)/(high-low)*(B-T);
  const E=px=>x.at(-1)-(px-L)*(x.at(-1)-x[0])/plotW;
  geometry={L,R,T,B,width,height,E,X};
  const path=(arr,func=Y)=>arr.map((v,i)=>(i&&!t.breaks.has(i)?'L':'M')+fmt(X(x[i]),2)+' '+fmt(func(v),2)).join('');
  const line=(d,color,w,extra='')=>'<path d="'+d+'" stroke="'+color+'" fill="none" stroke-width="'+w+'" '+extra+'/>';
  const label=(a,b,txt,color='#577082',anchor='middle',size=11)=>'<text x="'+a+'" y="'+b+'" font-size="'+size+'" fill="'+color+'" text-anchor="'+anchor+'">'+html(txt)+'</text>';
  const labels=[['#28465b',t.corrected?'Transmission-corrected I / T':'Raw signal']];
  let parts=['<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="XPS binding energy and intensity" font-family="Arial, PingFang SC, Microsoft YaHei, sans-serif"><rect width="100%" height="100%" fill="#fff"/>'];
  const xTicks=ticks(x[0],x.at(-1),Math.max(3,Math.floor(plotW/78)));
  for(const v of xTicks){
    const px=X(v);
    parts.push(line('M'+px+' '+T+'V'+(height-43),'#eaf0f2',1));
    parts.push(label(px,height-27,neat(v)));
  }
  const intensityLabel=v=>Math.abs(v)>=1e5?v.toExponential(1):Math.abs(v)>=1000?(+(v/1000).toFixed(2))+'k':Math.abs(v)>0&&Math.abs(v)<0.001?v.toExponential(1):Number(v.toPrecision(4));
  for(const v of ticks(low,high,5)){
    parts.push(line('M'+L+' '+Y(v)+'H'+R,'#e3ebef',1),label(L-7,Y(v)+4,intensityLabel(v),'#597285','end'));
  }
  parts.push(label(L,12,'Intensity / a.u.','#627582','start'),label((R+L)/2,height-5,'Binding energy BE (eV)','#314e61','middle',12));
  parts.push(line('M'+L+' '+T+'V'+B+'H'+R,'#9badb9',1));
  if(f){
    labels.push(['#d45039','Total fit']);
    const tail=base.map((v,i)=>'L'+fmt(X(x[i]))+' '+fmt(Y(v))).reverse().join('');
    f.components.forEach((arr,j)=>{
      const d=path(arr.map((v,i)=>v+base[i]));
      parts.push('<path d="'+d+tail+'Z" fill="'+colors[j]+'" opacity=".16"/>',line(d,colors[j],1.35));
      labels.push([colors[j],fmt(f.rows[j].e)+' eV']);
    });
  }
  if(narrow && cfg.bg!=='none'){
    labels.push(['#8996a4','Background']);
    parts.push(line(path(base),'#778796',1.25,'stroke-dasharray="5 4"'));
  }
  if(f&&n<=1000){
    for(let i=0;i<n;i++)parts.push('<circle cx="'+fmt(X(x[i]))+'" cy="'+fmt(Y(y[i]))+'" r="1.65" fill="#28465b" opacity=".77"/>');
  }else parts.push(line(path(y),'#23475c',1.35));
  if(f){
    parts.push(line(path(total),'#d45039',1.85));
    const residual=f.normalized??f.residual,maxR=Math.max(...extent(residual).map(Math.abs))||1;
    const zero=B+38;
    parts.push('<rect x="'+L+'" y="'+(zero-23)+'" width="'+plotW+'" height="46" fill="#f5f8fa"/>',
      label(L-8,zero+3,f.normalized?'r/√y':'residual','#627582','end'),line('M'+L+' '+zero+'H'+R,'#a0b1bf',1,'stroke-dasharray="4 4"'),
      line(path(residual,v=>zero-v*19/maxR),'#47677e',1.1),label(R-3,zero-10,'±'+intensityLabel(maxR),'#617989','end',10));
  }
  if(vb){
    for(const [r,color,title] of [[vb.base,'#087e74','Baseline'],[vb.edge,'#d45039','Rising edge']]){
      labels.push([color,title]);
      const pt=e=>fmt(X(e))+' '+fmt(Y(e*r.slope+r.intercept));
      const stop=r===vb.base?r.hi:r.lo;
      parts.push(line('M'+pt(r.lo)+'L'+pt(r.hi),color,2.6),line('M'+pt(stop)+'L'+pt(vb.be),color,1.5,'stroke-dasharray="4 3"'));
    }
    const cx=X(vb.be),cy=Y(vb.be*vb.base.slope+vb.base.intercept);
    parts.push(line('M'+cx+' '+(T+18)+'V'+B,'#956327',1,'stroke-dasharray="4 4"'),
      '<circle cx="'+fmt(cx)+'" cy="'+fmt(cy)+'" r="4" fill="#956327"/>',label(clamp(cx,L+50,R-50),T+12,'VBM '+fmt(vb.be,3)+' eV','#81501a'));
  }
  const marked=band?[]:f?f.rows.flatMap((p,j)=>[p.e,...(p.split?[p.e+p.split]:[])].map(e=>({e,j}))):[...s.manual,...t.peaks];
  const taken=[];
  for(const p of marked.slice(0,22)){
    const px=X(p.e);
    const ix=p.index??nearest(x,p.e);
    const py=Y(total?total[ix]:y[ix]);
    const name=narrow?fmt(p.e):fmt(p.e,1);
    const sx=clamp(px,L+21,R-21);
    let sy=Math.max(14,py-14);
    for(let i=0;i<3&&taken.some(([x0,y0])=>Math.abs(sx-x0)<47&&Math.abs(sy-y0)<16);i++) sy-=17;
    if(sy<12)continue;
    const ink=f?colors[p.j]:'#175964';
    parts.push(line('M'+px+' '+(py-3)+'V'+(sy+4),ink,0.9),label(sx,sy,name,ink,'middle',11));
    taken.push([sx,sy]);
  }
  $('chart').innerHTML=parts.join('')+'</svg>';
  $('legend').innerHTML=labels.map(([color,name])=>'<span><i class="key" style="--c:'+color+'"></i>'+name+'</span>').join('');
}
function nearest(x,v){
  let lo=0,hi=x.length-1;
  while(hi-lo>1){const m=(hi+lo)>>1;if(x[m]<v)lo=m;else hi=m;}
  return Math.abs(x[lo]-v)<Math.abs(x[hi]-v)?lo:hi;
}
function fitPanel(s){
  const {result:f,cfg:c}=s;
  const rows=f?.rows||s.initial;
  const comp=s.trace.comparison;
  const candidates=endpointChecks(s.trace,c.bg);
  const sensitive=candidates.some(a=>a.change==null||Math.abs(a.change)>10);
  const endTable=candidates.length?'<details class="sensitivity" '+(s.trace.balance?.percent>=10?'open':'')+'><summary>'+(sensitive?'Endpoint sensitive · inspect integral change':'Check endpoint sensitivity')+'</summary><p class="notice">Move one boundary inward at a time and recompute the same background. Applying an endpoint redetects peaks and clears the fit, but retains the original spectrum. Less negative area alone does not validate a background. Tested windows retain all automatic apices but may truncate tails. Inspect the original plot first.</p>'+
    table(['Inward shift','New lower bound','New upper bound','Net area','Relative to current','Negative / positive %','Try endpoints'],candidates.map(a=>'<tr><td>'+(a.side==='low'?'Low BE ':'High BE ')+fmt(a.fraction*100,0)+'%</td><td>'+fmt(a.low,3)+'</td><td>'+fmt(a.high,3)+'</td><td>'+fmt(a.area)+'</td><td class="'+(Math.abs(a.change)>10?'warn':'')+'">'+fmt(a.change,1)+'%</td><td>'+fmt(a.negPct,1)+'</td><td>'+(a.area>0?'<button data-window-lo="'+a.low+'" data-window-hi="'+a.high+'">Use as window</button>':'—')+'</td></tr>'))+'</details>':'';
  const editor=rows.map((p,i)=>{
    const check=(k,title)=>'<input type="checkbox" aria-label="'+title+' '+(i+1)+'" data-field="'+k+'" data-index="'+i+'" '+(p[k]?'checked':'')+'>';
    const edit=(k,v)=>inputNum('Component '+(i+1)+' '+k,neat(v),'data-index="'+i+'" data-field="'+k+'"');
    return '<tr><td>'+marker(i)+' '+(i+1)+'</td><td>'+edit('e',p.e)+'</td><td>'+edit('w',p.w)+'</td>'+(c.free?'<td>'+(p.split?edit('w2',p.w2??p.w):'—')+'</td>':'')+
      '<td>'+edit('split',p.split)+'</td><td>'+(p.split?edit('ratio',p.ratio):'—')+'</td>'+
      '<td>'+check('tail','High-BE tail')+(p.tail?' '+fmt(p.skew??0,2):'')+'</td><td>'+check('fixE','Fix position')+'</td><td>'+check('fixW','Fix width')+'</td><td>'+check('locked','Lock all shape parameters')+'</td>'+
      '<td>'+fmt(p.area,1)+'</td><td>'+fmt(p.pct,1)+'</td><td><button class="remove" data-remove="'+i+'" aria-label="Delete component '+(i+1)+'">×</button></td></tr>';
  });
  const modelOrb=displayedModelOrb(s);
  const preset=anchors.filter(a=>a[0]===c.orb&&a[2]>0).map(a=>[a[2]+'',(modelOrb?a[3]+' · ':'')+a[2]+' eV']);
  return '<div class="titleRow"><h3>'+(f?'Fit results':'Component starting values')+' · '+rows.length+(rows.length===1?' component':' components')+'</h3><div class="inline"><button id="addRow">+ Add component</button><button class="primary" id="solve">Run fit</button></div></div>'+
    (editor.length?'<div class="fitgrid">'+table(['Component','Main peak / eV','Peak width / eV',...(c.free?['Partner width / eV']:[]),'Splitting Δ / eV','Low/high area ratio','High-BE tail','Lock position','Lock width','Lock all','Area','Fraction %',''],editor)+'</div>':'<p class="notice">Select components on the plot or enter starting values, then run the fit.</p>')+
    (seriesCore(s)?'<div class="inline"><button id="trialModels">Compare line shapes</button><small>Compare symmetric, tailed and independent-width doublet models on the same data</small></div>'+previewTable(s):'')+
    modelOptions(s)+modelSummary(f)+noisePanel(s)+evidenceBlock(s)+
    (['O 1s','C 1s'].includes(c.orb)?'<div class="inline"><button id="polymer">Load PMMA starting values</button><small>Replace components · only for known poly(methyl methacrylate) samples, P 105</small></div>':'')+
    (preset.length?'<div class="inline"><label for="preset">Doublet preset</label><select id="preset" style="width:auto;max-width:100%">'+choices(preset,preset[0][0])+'</select><button id="setPair">Set doublet</button></div>':'')+
    '<div class="inline"><label class="check"><input type="checkbox" id="equalW" '+(c.equalW?'checked':'')+'>Equal main-branch widths for same orbital</label><label class="check"><input type="checkbox" id="counts" '+(c.counts?'checked':'')+'>Confirm independent raw counts and show Poisson diagnostics</label></div>'+
    ((preset.length||rows.some(p=>p.split))?'<label class="check"><input type="checkbox" id="freeWidth" '+(c.free?'checked':'')+'>Optimize the FWHM of the two branches independently (fixed area ratio)</label>':'')+
    (f?'<div class="readout" id="fitQA"><span>AICc <b>'+fmt(f.aicc,1)+'</b></span><span>χ²ν <b>'+fmt(f.chi2,3)+'</b></span><span>BIC <b>'+fmt(f.bic,1)+'</b></span><span>Parameter count <b>'+f.k+'</b></span><span>Residual DW <b>'+fmt(f.dw)+'</b></span><span>Instrument width floor <b>'+(c.resolution?fmt(c.resolution)+' eV':'Not set')+'</b></span></div>':'')+
    (comp.linear!=null?'<p class="notice">Net area in same window: linear '+fmt(comp.linear)+'　·　Shirley '+fmt(comp.shirley)+' · change relative to linear '+fmt(comp.change,1)+'%</p>':'')+
    endTable+'<p class="notice">Set splitting to 0 for a singlet. The low-BE branch is the main doublet peak; area includes both branches. Area is still optimized when position and width are locked. Percentages are model area fractions.</p>'+
    (f?'<p class="notice" id="assigns">Model line positions are for fit cross-checks only. See independent screening for main-peak attribution and grade.</p>':'');
}
function reviewKey(s,p){return fmt(p.e-s.cfg.shift,3);}
function peaksPanel(s){
  if(isBandOnly(s.data.meta))return para('For valence band or UPS data, use the valence band panel to measure the cutoff and leading edge. ');
  if(s.data.meta?.auger){
    const m=s.data.meta;
    return '<h3>'+html(s.data.label)+' · Auger spectrum</h3>'+para('The plot uses BE coordinates. The table converts them back to kinetic energies. See Series comparison for the main maximum paired with the corresponding core level from the same group and the modified Auger parameter. ')+reportTable(['Displayed coordinate / eV','Kinetic energy / eV','Width at half prominence / eV'],s.trace.peaks.map(p=>[fmt(p.e,3),fmt(augerKE(s,p.e),3),fmt(p.width,3)]));
  }
  const rows=references(s);
  const highlights=rows.map((p,i)=>{
    const ranked=rowRanking(s,p);
    const extra=p.lookup.length?'<details><summary>Another '+p.lookup.length+' lines ('+lookupOrderLabel+')</summary>'+
      p.lookup.map(h=>'<div>'+html(keyLabel(h))+priorTag(h.orb)+' <small>'+fmt(h.be)+' eV · '+html(h.source)+'</small></div>').join('')+'</details>':'';
    const zoom=s.cfg.mode==='survey'?'<button data-zoom="'+i+'">View peak region</button>':'';
    const idx=watch.findIndex(f=>f.id===s.id&&f.key===locationKey(s,p));
    const star=s.control||p.manual?'':'<button class="focusButton" '+(idx>=0?'data-watch-edit="'+idx+'"':'data-star="'+i+'"')+'>'+(idx>=0?'★ Watching':'☆ Watch')+'</button>';
    return '<tr><td>'+fmt(p.e)+'<br><small>'+rowType(p)+'</small><br>'+star+'</td><td>'+fmt(p.width)+'</td>'+      '<td class="wrapCell">'+html(ranked)+extra+'</td><td>'+fmt(p.recommended[0]?.delta)+'</td>'+
      '<td><input class="name" data-review="'+i+'" aria-label="Manual assignment '+fmt(p.e)+'" value="'+html(s.reviews[reviewKey(s,p)])+'" placeholder="Add annotation"></td><td>'+zoom+
      (p.manual?'<button data-unpick="'+i+'">Remove</button>':'')+'</td></tr>';
  });
  const alerts=s.trace.interference;
  const def=augerGroups[s.cfg.orb];
  return para(windowLabel(s),'mini')+evidenceBlock(s)+augerReview(s)+(alerts.length?'<h3>Interference cross-check · measured peak</h3>'+table(['BE / eV','Comparison peak / eV','Spacing / eV','Requires verification','Source'],alerts.map(h=>'<tr><td>'+fmt(h.e)+'</td><td>'+fmt(h.parent)+'</td><td>'+fmt(h.parent==null?null:h.e-h.parent)+'</td><td>'+html(h.type)+'</td><td>'+html(h.source)+'</td></tr>'))+'<p class="notice">Relative positions match only. Original intensities and all candidates are retained. Check the source, blank spectrum and other satellite branch.</p>':'')+
    '<h3>'+(s.result?'Measured peaks and model positions':'Detected positions')+' · '+rows.length+' lines</h3><p class="notice">ΔBE is the tabulated position minus the reference. Element hints come from user information and do not change ranking. Recommendations use only independent screening of the measured main peak. This peak appears first; remaining rows follow increasing BE. Collapsed entries are for lookup only. '+(s.result?'A fitted doublet partner is generated by constraint and is not independent evidence. ':'Widths are estimated at half prominence. ')+' See “Method & reference library” for reference abbreviations.</p>'+
    table(['BE / eV','Width / eV','Candidates and evidence','ΔBE / eV','Manual annotation',''],highlights)+
    '<div class="two"><label>Photoelectron BE / eV<input id="augBE" type="number" step="any" value="'+(def&&s.trace.area>0?fmt(s.trace.peaks.find(p=>p.e>=def[1]&&p.e<=def[2])?.e,3).replace('—',''):'')+'"></label><label>Auger electron KE / eV<input id="augKE" type="number" step="any"></label></div><p class="notice" id="augResult">Modified Auger parameter α′ = BE + KE. Verify the main core-level branch and specified Auger transition for the same element. Automatic trial pairs are available for Cu, Zn, Ag, Sn, In, Cd and Ge. H §6.1.6.1</p>';
}
function mineralTolerance(group=analysisGroup()){
  const regions=files.filter(s=>groupKey(s)===group&&!s.control&&!s.band&&!s.data.meta?.auger&&!isBandOnly(s.data.meta));
  return regions.length?Math.min(...regions.map(s=>s.cfg.tol)):.7;
}
function candidates(group=analysisGroup()){
  // Combine observed maxima only. Do not use imposed model partners as additional evidence.
  const list=files.filter(s=>groupKey(s)===group&&!s.control&&!s.band&&!s.data.meta?.auger&&!isBandOnly(s.data.meta)&&!s.trace.failed&&(s.cfg.mode==='survey'||s.trace.area>0)).flatMap(s=>s.trace.peaks.filter(p=>(p.contrast==null||p.contrast>=8)).map(p=>({e:p.e,photon:photonEnergy(s),orb:s.cfg.orb,overlap:s.trace.interference.some(h=>h.e===p.e)})));
  return mineralMatches(list,mineralTolerance(group));
}
function mineralPanel(){
  const list=candidates();
  return '<div class="titleRow"><h3>'+html(groupLabel(analysisGroup()))+' · mineral line positions</h3><span class="chip">'+list.length+' candidates</span></div>'+
    '<p class="notice">Only independently detected maxima in the sample group are combined, using the smallest matching tolerance among included regions. Manual and constrained positions are excluded; possible interferences are flagged separately. Use ±'+fmt(mineralTolerance())+' eV to check at least two elements, including one other than carbon or oxygen. Complete templates are shown first. Similar mineral phases require structural characterization; mean deviation is for ranking only.</p>'+
    (list.length?list.map(r=>'<div class="mineral"><div class="titleRow"><b>'+r.name+'　'+r.formula+'</b><small>'+mineralRef(r.page)+'　'+r.count+'/'+r.evidence.length+' Mean |Δ| '+fmt(r.error)+' eV</small></div><p>'+
      r.evidence.map(m=>'<span class="'+(m.found==null?'warn':'')+'">'+m.orb+'　'+(m.found==null?'Missing ':fmt(m.found)+(m.overlap?' ⚠ Check interference':''))+' <small>Reference '+fmt(m.expected)+'</small></span>').join('　　 ')+'</p></div>').join(''):
      '<p class="notice warn">Insufficient evidence. Import a survey spectrum or complementary narrow spectra from the same sample. Check the energy scale and orbital settings.</p>');
}
function quantPanel(){
  const chosen=quantRows(),issue=quantIssue(chosen),result=quantify(chosen);
  const anyAP=files.some(s=>groupKey(s)===analysisGroup()&&!s.control&&!isBandOnly(s.data.meta)&&s.cfg.ap&&s.cfg.mode==='narrow');
  let k=0;
  const rows=files.map((s,i)=>{
    const {cfg:c,data:{meta:m}}=s;
    if(groupKey(s)!==analysisGroup()||s.control||s.band||s.data.meta?.auger||isBandOnly(s.data.meta)||c.mode==='survey')return '';
    const cell=(field,label)=>inputNum(label+' '+i,s[field]??'','data-'+field+'="'+i+'" min="0"');
    const detail=m?'<br><small>'+html(m.unit)+' · '+fmt(m.dwell&&m.sweeps?m.dwell*m.sweeps:null,4)+' s · pass energy '+fmt(m.pass,1)+' eV</small>':'';
    const apCell=!anyAP?'':c.ap?'<td>'+cell('trans','Gas transmission')+'</td><td><input type="checkbox" data-gas="'+i+'" aria-label="Gas-phase peaks excluded '+i+'" '+(s.gasOK?'checked':'')+'></td>':'<td colspan="2">Conventional</td>';
    return '<tr><td><input type="checkbox" data-q="'+i+'" '+(s.cropped?'disabled':'')+' aria-label="Include '+html(s.data.name)+'" '+(s.quant?'checked':'')+'></td><td>'+html(s.data.name)+detail+'</td><td>'+html(displayedModelOrb(s)||(c.guessed?blockedPresetLabel:'Select orbital'))+(s.cropped?' · survey excerpt':c.guessed?' · awaiting verification':'')+'</td><td>'+fmt(s.trace.area,1)+'</td><td>'+qCell(s,i)+'</td><td>'+cell('scale','Normalization divisor')+'</td>'+apCell+'<td><b>'+((s.quant&&result)?fmt(result[k++]):'—')+'</b></td><td>'+fmt(c.high,1)+'–'+fmt(c.low,1)+'</td></tr>';
  });
  const different=new Set(chosen.map(r=>r.meta?[r.meta.dwell*r.meta.sweeps,r.meta.pass,r.meta.unit,r.meta.photon].join('/'):'?')).size>1;
  return '<h3>'+html(groupLabel(analysisGroup()))+' · relative atomic fractions from narrow spectra</h3><p class="notice">Select one region per element in the same sample. Match RSF to instrument, source and single-branch or doublet convention. K is the normalization divisor: enter 1 for corrected data; normalize accumulated counts by effective acquisition time if appropriate. Check transmission to avoid double correction.</p>'+
    table(['Include','spectrum','Orbital','Net integral','Effective response and convention','Divisor K',...(anyAP?['Gas T','Gas-phase peaks excluded']:[]),'at.%','Window / eV'],rows)+
    '<p class="'+(issue?'warnbox':'readout')+'">'+(issue||'Normalized to the selected elements. Results give relative composition for these regions only. ')+'</p>'+
    '<details><summary>Cross section, attenuation length and transmission function</summary>'+para('Instrument RSF uses the supplied factor; verify whether it includes transmission and attenuation. The cross-section method uses σ × λ × instrument T. Built-in values follow the Al Kα Scofield table compiled by Crist, C 1s = 1. Use a common scale for manual entries. Enter IMFP or EAL for λ in consistent units, or test (KE / 1000 eV)^p. The default p = 0.7 is approximate. Check matrix, geometry, photoelectron angular distribution and instrument response. ')+para('KE is taken at the strongest peak. The single-branch check uses the nearest splitting reference and measured window; overlap and multiplets can mislead. Inspect both tails and satellites. If data are already divided pointwise by T, instrument T is fixed at 1 in cross-section mode; otherwise enter a positive value. ')+'</details>'+
    (different?'<p class="warnbox">Acquisition times, pass energies, photon energies or intensity units differ or are unknown. Unify response and time normalization before using percentages.</p>':'')+
    (anyAP?'<p class="notice">Near-ambient-pressure spectra require measured or validated gas transmission at each electron energy: T = Igas / Ivacuum in (0, 1]. Exclude gas-phase peaks using a blank or independent region. Do not check the box while gas-phase contributions remain uncorrected. T 116–123</p>':'')+
    '<p class="notice">Normalize each net integral after division by effective response × K × gas T. Conventional spectra use T = 1. Overlap, satellites, depth profiles and background affect areas. H Eq. 5.4 · P 111</p>';
}
function bandPanel(s){
  const vb=s.band,t=s.trace;
  const field=(i,label)=>inputNum(label,vb?.limits[i]??'','id="vb'+i+'" placeholder="eV"');
  return '<div class="titleRow"><h3>Valence band maximum · two-line extrapolation</h3><div class="inline"><button id="bandCSV" '+(vb?'':'disabled')+'>Results CSV</button><button class="primary" id="runBand">Calculate intersection</button></div></div>'+
    '<p class="notice">Import a semiconductor valence band spectrum referenced to the Fermi level at 0 eV. Select a baseline on the right (low BE) and an approximately linear rising edge to its left. Use input intensity and at least 4 points per segment. Enter both windows in ascending order.</p>'+
    (t.x[0]>10||t.x.at(-1)<0||s.cfg.mode==='survey'?'<p class="warnbox">This region may not contain the valence band edge. Import or select a high-resolution valence band spectrum near the Fermi level.</p>':'')+
    '<div class="bandBox"><div>Baseline window / eV<div class="pair">'+field(0,'Baseline lower bound')+' to '+field(1,'Baseline upper bound')+'</div></div><div>Rising-edge window / eV<div class="pair">'+field(2,'Edge lower bound')+' to '+field(3,'Edge upper bound')+'</div></div></div>'+
    '<div id="bandOutput">'+(vb?'<div class="readout"><span>VBM binding energy <b>'+fmt(vb.be,3)+' eV</b></span><span>Statistical standard error '+fmt(vb.se,3)+' eV</span><span>Edge R² '+fmt(vb.edge.r2,4)+'</span></div>'+
      table(['Window','Points','Slope','Intercept','R²'],[vb.base,vb.edge].map((r,i)=>'<tr><td>'+(i?'Leading edge':'Baseline')+'</td><td>'+r.n+'</td><td>'+fmt(r.slope,4)+'</td><td>'+fmt(r.intercept,4)+'</td><td>'+fmt(r.r2,4)+'</td></tr>'))+
      vb.notes.map(n=>'<p class="warnbox">'+html(n)+'</p>').join(''):'')+'</div>'+
    '<p class="notice">Displayed E<sub>F</sub> − E<sub>VBM</sub>. The standard error assumes two independent regressions. It excludes systematic errors from energy scale, window choice, charging and band tails. Move the windows to cross-check. This method cannot directly determine a metal Fermi edge or band gap. A 91–92, 115</p>'+
    '<details><summary>Practice with a simulated valence band</summary><p class="notice">The example sets VBM to 1.35 eV. Save the current project and import the downloaded CSV as a new sample. Use baseline −0.75 to 0.65 eV and rising edge 1.60 to 2.90 eV, then calculate the intersection.</p><button id="exampleVB">Download simulated valence band CSV</button></details>'+energyPanel(s);
}
function renderPanel(){
  const s=current();
  document.body.classList.toggle('jointOpen',tab==='joint');
  if(tab==='series')series.enabled=true;
  if(isBandOnly(s.data.meta)&&tab==='fit')tab='band';
  if(s.cfg.mode==='survey'&&tab==='fit')tab='peaks';
  for(const el of $('tabs').querySelectorAll('button')){
    el.hidden=el.dataset.tab==='fit'&&(s.cfg.mode==='survey'||!!isBandOnly(s.data.meta));
    el.classList.toggle('active',el.dataset.tab===tab);
  }
  $('panel').innerHTML=({fit:fitPanel,joint:jointPanel,peaks:peaksPanel,minerals:mineralPanel,quant:quantPanel,band:bandPanel,focus:focusPanel,series:seriesPanel})[tab](s);
}
$('panel').onclick=event=>attempt(()=>{
  const el=event.target.closest('button');
  if(!el)return;
  const s=current(),d=el.dataset;
  if(tab==='joint')return jointClick(el);
  if(tab==='series')return seriesClick(el);
  if(d.star!=null)return openFocus(references(s)[+d.star]);
  if(d.watchEdit!=null)return openFocus(null,+d.watchEdit);
  if(d.watchRemove!=null){watch.splice(+d.watchRemove,1);render();return;}
  if(el.id==='addFocus')return openFocus();
  if(el.id==='editContext')return openStudy();
  if(el.id==='focusReport')return openReport();
  if(el.id==='exampleVB'){
    csv('VB-synthetic',[['Binding Energy (eV)','Simulated intensity'],...Array.from({length:161},(_,i)=>{
      const e=i*.025-1;
      return [neat(e),neat(40+.34*e+200*Math.max(0,e-1.35)+Math.sin(i*7)*2)];
    })]);return;
  }
  if(el.id==='runBand'){
    s.band=bandEdge(s.trace,[0,1,2,3].map(i=>number('vb'+i)));
    render();return;
  }
  if(el.id==='bandCSV'&&s.band){
    const v=s.band;
    csv('VBM',[['sample','shift_eV','VBM_BE_eV','stat_SE_eV','baseline_min','baseline_max','edge_min','edge_max','base_slope','base_intercept','base_n','edge_slope','edge_intercept','edge_R2','edge_n','warnings'],
      [s.data.name,s.cfg.shift,v.be,v.se,...v.limits,v.base.slope,v.base.intercept,v.base.n,v.edge.slope,v.edge.intercept,v.edge.r2,v.edge.n,v.notes.join(' ')]]);
    return;
  }
  if(d.windowLo!=null){update(s,{...s.cfg,low:+d.windowLo,high:+d.windowHi},true);render();return;}
  if(el.id==='trialModels'||d.applyModel!=null)return previewAction(s,d.applyModel);
  if(el.id==='copyFit')return copyFitModel(s);
  if(el.id==='noiseRun'||el.id==='noiseClear'){
    const noise=el.id==='noiseRun'?[number('noiseLow'),number('noiseHigh')]:null;
    update(s,{...s.cfg,noise});render();return;
  }
  if(el.id==='solve'){previewModels=null;return fitNow();}
  if(el.id==='addRow'){
    const rows=s.result?.rows||s.initial;
    const unused=s.trace.peaks.find(p=>rows.every(r=>Math.abs(p.e-r.e)>0.25&&Math.abs(p.e-r.e-r.split)>0.25));
    return addPeak(unused?.e??(s.cfg.low+s.cfg.high)/2);
  }
  if(el.id==='polymer'){
    const selected=anchors.filter(a=>a[0]===s.cfg.orb&&a[3].startsWith('PMMA'));
    if(!selected.length||selected.some(a=>a[1]<s.trace.x[0]||a[1]>s.trace.x.at(-1)))throw Error('The current region does not cover all PMMA example reference positions. ');
    s.initial=selected.map(a=>({e:a[1],w:Math.max(1.15,s.trace.res,s.trace.step*1.5),split:0,ratio:2,locked:false}));
    s.result=null;render();return;
  }
  if(el.id==='setPair'){
    const split=number('preset');
    const ratio=spin[s.cfg.orb.at(-1)][2];
    const rows=(s.result?.rows||s.initial).slice().sort((a,b)=>a.e-b.e);
    const paired=[],used=new Set();
    for(const p of rows){
      if(used.has(p))continue;
      if(p.e+split>s.trace.x.at(-1))throw Error('A partner lies outside the region. Check starting values or configure each row. ');
      const near=rows.filter(q=>q!==p&&!used.has(q)&&!q.split&&Math.abs(q.e-p.e-split)<Math.min(s.cfg.tol,split*0.35,0.65));
      if(near.length>1||near.some(q=>q.locked||q.fixE||q.fixW))throw Error('Multiple partners are possible or a peak is locked. Check each row. ');
      if(near.length)used.add(near[0]);
      const {area,pct,...raw}=p;
      paired.push({...raw,split,ratio});
    }
    s.initial=paired;s.result=null;
  }else if(d.remove!=null){
    editModel(s);s.initial.splice(+d.remove,1);
  }else if(d.zoom!=null){
    const p=references(s)[+d.zoom],ref=p.recommended[0];
    const main=p.e+Math.min(0,ref?.gap||0);
    return selectRange(Math.max(s.trace.x[0],main-6),Math.min(s.trace.x.at(-1),main+Math.abs(ref?.gap||0)+6),true,ref?.orb||'');
  }else if(d.unpick!=null){
    const e=references(s)[+d.unpick].e;
    s.manual=s.manual.filter(p=>p.e!==e);
  }
  render();
});
$('panel').oninput=({target:el})=>{
  if(tab==='joint')return jointEdit(el,false);
  const d=el.dataset,s=current();
  if(d.band)return changeBand(s);
  if(/^vb[0-3]$/.test(el.id)&&s.band){
    s.band=null;$('bandOutput').innerHTML='';$('bandCSV').disabled=true;$('metrics').textContent='Not calculated';renderChart();
  }
  if(d.review!=null){
    const p=references(s)[+d.review];
    s.reviews[reviewKey(s,p)]=el.value;
  }
  if(['augBE','augKE'].includes(el.id)){
    $('augResult').textContent=$('augBE').value&&$('augKE').value?'Modified Auger parameter α′ = '+fmt(number('augBE')+number('augKE'))+' eV':'Enter both energy values. ';
  }
};
$('panel').onchange=({target:el})=>attempt(()=>{
  if(tab==='joint')return jointEdit(el,true);
  const d=el.dataset,s=current();
  if(d.parameter)return qEdit(el);
  if(d.band)return changeBand(s);
  if(['equalW','counts'].includes(el.id)){editModel(s);update(s,{...s.cfg,[el.id]:el.checked});render();return;}
  if(el.id==='freeWidth'){
    editModel(s);update(s,{...s.cfg,free:el.checked});render();return;
  }
  if(d.field){
    if(el.type!=='checkbox'&&(!Number.isFinite(+el.value)||!el.value.trim())){renderPanel();throw Error('Enter valid component values. ');}
    previewModels=null;$('trials')?.remove();
    editModel(s);
    const p=s.initial[+d.index];
    p[d.field]=el.type==='checkbox'?el.checked:+el.value;
    if(d.field==='tail'&&!p.tail)delete p.skew;
    if(d.field==='split'&&!p.split)delete p.w2;
    if(d.field==='split'&&p.split>0)p.ratio=spin[s.cfg.orb.at(-1)]?.[2]||2;
    renderChart();
    $('metrics').textContent='Starting values changed · awaiting fit';
    if(d.field==='split'||el.type==='checkbox')render();
    else {
      const heading=$('panel').querySelector('h3');
      if(heading)heading.textContent='Component starting values · '+s.initial.length+(s.initial.length===1?' component':' components');
      for(const row of $('panel').querySelectorAll('.fitgrid tbody tr')){
        row.children[row.children.length-3].textContent='—';
        row.children[row.children.length-2].textContent='—';
      }
      $('fitQA')?.remove();$('assigns')?.remove();$('panel').querySelector('.modelCompare')?.remove();
      for(const item of $('advice').querySelectorAll('[data-fit-note]'))item.remove();
    }
  }
  if(d.q!=null){files[+d.q].quant=el.checked;renderPanel();}
  if(d.gas!=null){files[+d.gas].gasOK=el.checked;renderPanel();}
  for(const key of ['rsf','scale','trans'])if(d[key]!=null){files[+d[key]][key]=el.value?+el.value:null;renderPanel();}
});
$('files').onclick=e=>{if(e.target.dataset.file!=null)switchFile(+e.target.dataset.file);};
$('jointBtn').onclick=()=>{tab='joint';adding=false;render();};
$('tabs').onclick=e=>{if(e.target.dataset.tab){tab=e.target.dataset.tab;adding=false;render();}};
$('orb').innerHTML='<option value="blocked-preset" hidden disabled>'+blockedPresetLabel+'</option>'+choices(orbitChoices,'');
for(const key of [...settings,'excitation','ap','hv','useTransmission']){
  $(key).onchange=()=>attempt(()=>{
    const s=current();
    try{
      const cfg=readCfg();
      if(key==='orb'&&s.cfg.guessed&&!displayedModelOrb(s))cfg.guessed=false;
      if(key==='shift'){
        const d=cfg.shift-s.cfg.shift;
        cfg.low+=d;cfg.high+=d;
      }
      update(s,cfg);
    }finally{render();}
  });
}
$('narrow').onclick=()=>attempt(()=>pickMode('narrow'));
$('survey').onclick=()=>attempt(()=>pickMode('survey'));
$('defaults').onclick=()=>attempt(()=>{
  const s=current();
  update(s,defaultCfg(s.data),true);
  switchFile(active);
});
$('run').onclick=()=>attempt(()=>{update(current(),readCfg(),true);render();});
$('pick').onclick=()=>{adding=!adding;render();};
$('resetRange').onclick=()=>attempt(()=>{
  const s=current();
  if(s.data.x.at(-1)-s.data.x[0]>90 && s.cfg.mode==='narrow'){
    update(s,{...defaultCfg(s.data,'survey'),ap:s.cfg.ap,source:s.cfg.source,resolution:s.cfg.resolution,shift:s.cfg.shift,low:s.data.x[0]+s.cfg.shift,high:s.data.x.at(-1)+s.cfg.shift},true);
    switchFile(active);
  }else selectRange(s.data.x[0]+s.cfg.shift,s.data.x.at(-1)+s.cfg.shift);
});
const plot=$('plot');
function pos(ev){
  const box=plot.getBoundingClientRect();
  return clamp((ev.clientX-box.left)*geometry.width/box.width,geometry.L,geometry.R);
}
function clearHover(){
  $('cursor').hidden=$('tooltip').hidden=$('marquee').hidden=true;
}
plot.onpointerdown=e=>{
  if(e.button!==0)return;
  drag=pos(e);plot.setPointerCapture(e.pointerId);
};
plot.onpointermove=e=>{
  const px=pos(e),{E,width}=geometry,t=current().trace;
  const i=nearest(t.x,E(px));
  $('cursor').hidden=$('tooltip').hidden=false;
  $('cursor').style.left=px/width*100+'%';
  $('tooltip').textContent=Math.abs(t.x[i]-E(px))>2.5*t.step?'Missing energy range':fmt(t.x[i],3)+' eV  ·  '+fmt(t.y[i],2);
  $('tooltip').style.left=clamp(px+9,1,width-173)+'px';
  if(drag!=null&&!adding){
    $('marquee').hidden=false;
    $('marquee').style.left=Math.min(drag,px)/width*100+'%';
    $('marquee').style.width=Math.abs(drag-px)/width*100+'%';
  }
};
plot.onpointerup=e=>attempt(()=>{
  if(drag==null)return;
  const start=drag,px=pos(e);
  drag=null;clearHover();
  if(adding){
    const e=geometry.E(px),t=current().trace;
    if(Math.abs(t.x[nearest(t.x,e)]-e)>2.5*t.step)throw Error('Cannot select a peak in a missing energy range. ');
    return addPeak(e);
  }
  if(Math.abs(px-start)>9)selectRange(geometry.E(Math.max(start,px)),geometry.E(Math.min(start,px)),true);
});
plot.onpointercancel=()=>{drag=null;clearHover();};
plot.onpointerleave=clearHover;
plot.ondblclick=()=>$('resetRange').click();
window.addEventListener('resize',()=>{if(files.length)renderChart();});
function prepareCalibration(){
  $('calError').textContent='';
  const s=current();
  const observed=s.trace.peaks.map(p=>[String(neat(p.e-s.cfg.shift)),fmt(p.e-s.cfg.shift,3)+' eV']);
  $('observed').innerHTML=choices([['','Manual input'],...observed],'');
  $('applyAll').checked=false;
  $('measured').value='';
  $('calDialog').showModal();
}
$('calBtn').onclick=prepareCalibration;
$('standard').onchange=()=>$('target').value=$('standard').value;
$('observed').onchange=()=>$('measured').value=$('observed').value;
$('applyShift').onclick=()=>{
  try{
    const shift=number('target')-number('measured');
    const s=current();
    if(number('measured')<s.data.x[0]||number('measured')>s.data.x.at(-1))
      throw Error('The measured reference peak must be within the original energy range. ');
    files=files.map((f,i)=>{
      if(groupKey(f)!==groupKey(s)||i!==active&&!$('applyAll').checked)return f;
      const next={...f},offset=shift-f.cfg.shift;
      update(next,{...f.cfg,shift,low:f.cfg.low+offset,high:f.cfg.high+offset});
      next.cal={target:number('target'),measured:number('measured'),origin:s.data.name,originId:s.id};
      return next;
    });
    $('calDialog').close();
    tell();render();
  }catch(e){$('calError').textContent=e.message;}
};
function catalog(){
  const v=$('search').value.trim().toLowerCase().replace(/\s/g,'');
  const entries=screeningAnchors10.map(row=>{
    const [orb,be,gap,state,source]=row;
    return [orb,(environment10.includes(row)?'Compound environment verified in the reference (not this sample) · ':'')+state,be,gap?fmt(gap):'—',source];
  });
  for(const [name,formula,page,refs] of minerals)
    for(const [orb,be] of Object.entries(refs)) entries.push([orb,name+' '+formula,be,'—','M '+page]);
  const include=entries.filter(row=>!v||(!isNaN(+v)?Math.abs(row[2]-Number(v))<=1:
    row.join('').toLowerCase().replace(/\s/g,'').includes(v)));
  $('catalog').innerHTML=table(['Orbital','Environment / sample','Main line eV','Δ eV','Source'],include.map(row=>'<tr>'+row.map(x=>'<td>'+html(x)+'</td>').join('')+'</tr>'));
}
$('libraryInfo').textContent=orbitals.length+' orbitals · '+minerals.length+' mineral templates';
$('search').oninput=catalog;
$('infoBtn').onclick=()=>{catalog();$('infoDialog').showModal();};
$('removeFile').onclick=()=>{
  if(files.length<=1)return;
  if(!current().control&&files.filter(s=>!s.control).length===1){tell('Retain the last sample spectrum or import a new sample. ');return;}
  if(!window.confirm('Remove '+current().data.name+' and its annotations from the project?'))return;
  const removed=files[active].id;
  if(comparison?.ids.includes(removed))comparison=null;
  files.splice(active,1);invalidateSeries();
  switchFile(Math.min(active,files.length-1));
};
$('importBtn').onclick=()=>{
  $('importError').textContent='';
  $('append').value=current().data.demo?'new':'append';
  for(const option of ['append','control','more'])$('append').querySelector('option[value='+option+']').disabled=!!current().data.demo;
  $('mrs9').checked=false;
  $('importDialog').showModal();
};
$('lightPreset').onchange=()=>$('photon').value=$('lightPreset').value;
$('photon').oninput=()=>$('lightPreset').value='';
$('axis').onchange=()=>$('keOpts').hidden=$('axis').value!=='ke';
$('choose').onclick=()=>$('upload').click();
let readVersion=0;
async function ingest(input){
  if(!input.length)return;
  const token=++readVersion;
  $('importError').textContent='';
  const action=$('append').value,control=action==='control',append=['control','append','more'].includes(action);
  const names=new Set((append?files:[]).map(f=>f.group));
  try{
    const opts={axis:$('axis').value,xcol:number('xcol'),ycol:number('ycol'),applyRecorded:$('recorded').checked};
    opts.allowD=!!$('allowD').checked;opts.thousands=!!$('thousands').checked;
    if($('lightPreset').value)opts.photon=+$('lightPreset').value;
    if(opts.axis==='ke'){if($('photon').value.trim())opts.photon=number('photon');opts.work=number('work');}
    const next=[];
    for(const item of input){
      try{
        const xlsx=/\.xlsx$/i.test(item.name);
        const contents=xlsx?'':await item.text();
        const xi=!xlsx&&/^\s*file_version=/i.test(contents);
        const vamas=/^\s*VAMAS Surface Chemical Analysis/i.test(contents);
        const blocks=xlsx?await parseWorkbook(item,{...opts,sheet:$('xlsxSheet').value}) :xi?parseXI9(contents,$('mrs9').checked):vamas?parseVamas(contents,opts):[parseXY(contents,opts)];
        const groups=new Map(),acquisition=nextId;
        for(const data of blocks){
          if(!xi&&!vamas&&!xlsx){
            const ups=[21.22,40.81].includes(opts.photon),auger=!ups&&isAugerName(item.name);
            if(ups||auger||opts.axis==='ke'){
              data.label=item.name;data.meta={text:true,photon:opts.photon??null,work:opts.work??0,unit:'Text intensity',pass:null,dwell:null,sweeps:null,blockName:item.name,kinetic:opts.axis==='ke',ups,auger};
            }
          }
          const suffix=data.meta?.group;
          const hint=suffix||(action==='series'||action==='more'||xlsx&&action==='new'?item.name.replace(/\.[^.]+$/,''):null);
          const group=importGroup(hint,action,names,groups);names.add(group);
          if(data.meta&&/\b(?:mbar|Torr|mTorr)\b|\d\s*mbar/i.test(suffix||data.meta.sample||''))data.meta.pressureHint=true;
          const name=xi||vamas||xlsx?data.label+' · '+item.name:item.name;
          next.push({...create({...data,name,acquisition,demo:false,importSettings:opts}),group,control});
        }
      }catch(e){throw Error(item.name+' · '+e.message);}
    }
    if(readVersion!==token)return;
    const start=append?files.length:0;
    if(append&&files.some(s=>s.data.demo))throw Error('Import measured data as a new sample first. Do not mix measured and simulated data. ');
    if(!append){if(!current().data.demo||current().data.exercise)study=normalizeStudy();watch=[];}
    jointState=null;files=append?[...files,...next]:next;
    if(!append){series=freshSeries();comparison=null;}else invalidateSeries();
    if(sampleGroups().filter(g=>g.startsWith('S:')).length>1)series.enabled=true;
    $('pasted').value='';
    $('importDialog').close();switchFile(start);
    if(sampleGroups().length>1&&['series','more','new'].includes(action)){tab='series';render();}
    if(cmpImportPending){cmpImportPending=false;cmpAfterImport(start,append);}
  }catch(e){$('importError').textContent=e.message;}
}
$('importDialog').addEventListener('close',()=>{readVersion++;cmpImportPending=false;});
$('upload').onchange=e=>{
  const input=Array.from(e.target.files);e.target.value='';ingest(input);
};
$('pasteBtn').onclick=()=>ingest([{name:'Pasted data',text:async()=>$('pasted').value}]);
document.addEventListener('dragover',e=>e.preventDefault());
document.addEventListener('drop',e=>{
  e.preventDefault();
  if(!$('importDialog').open){
    if(document.querySelector('dialog[open]'))return;
    $('importBtn').click();
  }
  ingest(Array.from(e.dataTransfer.files));
});
function save(text,type,filename){
  const url=URL.createObjectURL(new Blob([text],{type}));
  const a=document.createElement('a');
  a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function csv(name,rows,prefix){
  function cell(v){
    if(v==null)return '';
    if(typeof v==='number')return String(v);
    const safe=/^\s*[=+@-]/.test(v)?"'"+v:String(v);
    return '"'+safe.replace(/"/g,'""')+'"';
  }
  save('\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n'),'text/csv;charset=utf-8',(prefix??((sampleGroups().length>1?groupTag(groupKey(current()))+'-':'')+current().data.name))+'-'+name+'.csv');
}
$('exportJoint').onclick=()=>{$('exportDialog').close();$('jointBtn').onclick();$('jOutput')?.scrollIntoView?.();};
$('exportBtn').onclick=()=>{
  $('exportJoint').disabled=!(jAvailable()&&jointState.result);
  $('exportSeries').disabled=sampleGroups().length<2;
  $('exportFocus').disabled=!watch.length;
  $('csvFit').disabled=!current().result;
  $('csvMinerals').disabled=!candidates().length;
  $('csvQuant').disabled=!quantify(quantRows());
  $('exportDialog').showModal();
};
$('csvPeaks').onclick=()=>{
  const s=current();
  const rows=[['sample','origin','shift_eV','BE_eV','width_eV','peak_type','orbital','state','reference_BE','delta_BE','partner_BE','other_orbital','source','manual_note','match_tolerance_eV','interference_review','source_check','AP_XPS','sample_group','Auger_KE_eV','local_prominence_over_sigma','level','ranking_status','screen_status','window_source','position_matches_only','evidence_source']];
  for(const p of references(s)){
    const first=p.recommended[0],lookup=p.lookup.map(h=>keyLabel(h)+' '+fmt(h.be)+' eV ['+h.source+']');
    rows.push([s.data.name,s.data.demo?'synthetic':'import',s.cfg.shift,p.e,p.width,p.fitted?'fit':p.manual?'manual':'observed',
      first?.orb,first?.state,first?.be,first?.delta,first?.partner,first?.support,first?.source,s.reviews[reviewKey(s,p)],s.cfg.tol,
      s.trace.interference.filter(a=>Math.abs(a.e-p.e)<=Math.min(s.cfg.tol,.35)).map(a=>a.type+' '+a.source).join(' | '),
      s.cfg.source,s.cfg.ap,s.group,s.data.meta?.auger?augerKE(s,p.e):null,p.localSn,evidenceLabels11[first?.level],p.fitted?modelRowLabel:first?'Eligible for ranking':'unassigned',(p.fitted?modelRowLabel:p.screenStatus)+(!sourceAllows(photonEnergy(s),p.e)?' · inaccessible under the current source':''),windowLabel(s),lookup.join(' | '),p.fitted?'model_component':'measured_window']);
  }
  csv('assignments',rows);
};
$('csvData').onclick=()=>{
  const {cfg:c,trace:t,result:r}=current();
  const offset=t.corrected?current().data.x.findIndex(x=>x+c.shift>=c.low-1e-7):0;
  const rows=[['BE_before_shift_eV','BE_eV','intensity','background','net','model_with_background','residual',...(r?.rows.map((_,i)=>'component_'+(i+1))||[]),...(r?.normalized?['residual_over_sqrt_counts']:[]),...(t.corrected?['raw_intensity','transmission']:[])]];
  t.x.forEach((e,i)=>rows.push([e-c.shift,e,t.y[i],t.base[i],t.net[i],r?r.total[i]+t.base[i]:null,r?.residual[i],...(r?.components.map(a=>a[i])||[]),...(r?.normalized?[r.normalized[i]]:[]),...(t.corrected?[current().data.y[i+offset],current().data.meta.transmissionValues[i+offset]]:[])]));
  csv('spectrum',rows);
};
$('csvFit').onclick=()=>{
  const {data:d,cfg:c,result:r}=current();
  if(!r)return;
  const modelOrb=displayedModelOrb(current());
  csv('fit',[['sample','orbital','main_BE_eV','FWHM_eV','split_eV','main_to_partner','combined_area','area_pct','fixed','background','lorentzian_pct','energy_shift','R2','RMSE','low_eV','high_eV','origin','partner_FWHM_eV','instrument_FWHM_eV','free_width','BIC','DW','k','linear_area','Shirley_area','diagnostics','group','locks','high_BE_tail','skew','symmetric_BIC','symmetric_RMSE','AICc','equal_main_width','chi2_reduced','actual_background','transmission_corrected','model_orbital','orbital_origin'],
    ...r.rows.map(p=>[d.name,c.guessed||!sourceAllows(photonEnergy(current()),p.e)?'':c.orb,p.e,p.w,p.split,p.split?p.ratio:null,p.area,p.pct,p.locked,c.bg,c.mix,c.shift,r.r2,r.rmse,c.low,c.high,d.demo?'synthetic':'import',p.split?p.w2??p.w:null,c.resolution,c.free,r.bic,r.dw,r.k,current().trace.comparison.linear,current().trace.comparison.shirley,[...current().trace.notes,...r.notes].join(' '),current().group,fitLocks(p),!!p.tail,p.skew,r.symmetric?.bic,r.symmetric?.rmse,r.aicc,r.linked,r.chi2,current().trace.actualBg,c.useTransmission,modelOrb,c.guessed?'Position preset':'Model setting'])]);
};
$('csvMinerals').onclick=()=>{
  const rows=[['candidate','formula','source_page','all_selected_lines_found','orbital','expected_eV','observed_eV','delta_eV','tolerance_eV','possible_interference','source']];
  for(const ref of candidates()){
    for(const m of ref.evidence){
      rows.push([ref.name,ref.formula,ref.page,ref.complete,m.orb,m.expected,m.found,
        m.found==null?null:m.found-m.expected,mineralTolerance(),m.overlap,mineralRef(ref.page)]);
    }
  }
  csv('mineral-evidence',rows);
};
$('csvQuant').onclick=()=>{
  const rows=quantRows(),pct=quantify(rows);
  if(!pct)return;
  csv('quant',[['sample','orbital','net_area','RSF','relative_at_pct','low_eV','high_eV','background','shift_eV','K','AP_XPS','gas_T','gas_peak_excluded','corrected_area','pass_eV','dwell_s','sweeps','intensity_channel','response_mode','branch','hv_eV','KE_eV','sigma','lambda','exponent','instrument_T','pointwise_T','caution'],...rows.map((r,i)=>[r.name,r.orb,r.area,r.rsf,pct[i],r.low,r.high,r.bg,r.shift,r.scale,r.ap,r.ap?r.trans:1,r.ap?r.gasOK:null,correctedArea(r),r.meta?.pass,r.meta?.dwell,r.meta?.sweeps,r.meta?.unit,r.qMode,r.branch,r.hv,r.ke,r.sigma,r.lambda,r.power,r.T,r.pointwise,r.tip])]);
};
$('svgBtn').onclick=$('exportFig').onclick=()=>{
  const g=geometry,figure=$('chart').querySelector('svg').cloneNode(true);
  const legend=Array.from($('legend').children);
  const cols=Math.max(2,Math.floor((g.width-30)/130));
  const extra=46+Math.ceil(legend.length/cols)*19;
  figure.setAttribute('height',g.height+extra);
  figure.setAttribute('viewBox','0 '+(-extra)+' '+g.width+' '+(g.height+extra));
  let caption='<rect y="'+(-extra)+'" width="100%" height="'+extra+'" fill="white"></rect><text x="18" y="'+(23-extra)+'" font-size="14" fill="#153445">'+html($('title').textContent)+(current().data.demo?' · simulated spectrum':'')+'</text>';
  legend.forEach((item,i)=>{
    const x=18+i%cols*130,y=45-extra+Math.floor(i/cols)*19;
    caption+='<rect x="'+x+'" y="'+(y-5)+'" width="12" height="3" fill="'+item.firstElementChild.style.getPropertyValue('--c')+'"></rect><text x="'+(x+17)+'" y="'+y+'" fill="#334e60" font-size="11">'+html(item.textContent)+'</text>';
  });
  figure.insertAdjacentHTML('beforeend',caption);
  save(figure.outerHTML,'image/svg+xml;charset=utf-8',current().data.name+'.svg');
};
function projectText(){
  return JSON.stringify({format:'XPS-local-9',joint:jointSave(),series,comparison:comparison||undefined,figure:XPSFigures.snapshot(),study,watch,active,files:files.map(({id,group,control,cal,cropped,data,cfg,initial,manual,reviews,rsf,quant,result,scale,trans,gasOK,band})=>
    ({id,group,control,cal,cropped,data,cfg,initial,manual,reviews,rsf,quant,scale,trans,gasOK,windows:band?.limits??null,fitted:!!result}))});
}
function restore(text){
  const doc=JSON.parse(text);
  if(!['XPS-local-1','XPS-local-2','XPS-local-3','XPS-local-4','XPS-local-5','XPS-local-6','XPS-local-7','XPS-local-8','XPS-local-9'].includes(doc.format)||!Array.isArray(doc.files)||!doc.files.length||!Number.isInteger(doc.active)||
    doc.active<0||doc.active>=doc.files.length)throw Error('Unrecognized project format. ');
  const nextStudy=normalizeStudy(doc.study||{}),nextWatch=(doc.watch||[]).map(checkFocus);
  const ids=new Set();
  const next=doc.files.map((item,i)=>{
    const {id=i+1,control=false,cal=null,cropped=item.cfg?.mode==='narrow'&&item.data?.x?.at(-1)-item.data?.x?.[0]>90}=item;
    if(!Number.isSafeInteger(id)||id<1||id>=1e9||ids.has(id)||typeof control!=='boolean'||typeof cropped!=='boolean'||
      cal&&(!Number.isFinite(cal.target)||!Number.isFinite(cal.measured)||typeof cal.origin!=='string'))throw Error('Invalid region ID or reference record. ');
    ids.add(id);
    const group=item.group??(control?'Control':'Sample 1');
    if(typeof group!=='string'||group.length>500||!group.trim())throw Error('Invalid project sample name. ');
    const {data,initial,manual,reviews,rsf,quant,fitted,scale=1,trans=null,gasOK=false,windows=null}=item;
    const cfg={...measurement,...item.cfg};
    if((scale!=null&&!Number.isFinite(scale))||(trans!=null&&!Number.isFinite(trans))||typeof gasOK!=='boolean'||
      (windows!=null&&(!Array.isArray(windows)||windows.length!==4))||typeof quant!=='boolean')throw Error('Invalid quantification or valence band parameters in project. ');
    validate(cfg);
    if(typeof data.name!=='string'||!Array.isArray(data.x)||!Array.isArray(data.y)||data.x.length!==data.y.length||
       data.x.length<8||!data.x.every((v,i)=>Number.isFinite(v)&&(!i||v>data.x[i-1]))||
       !data.y.every(Number.isFinite)||!Array.isArray(data.warnings)||!Array.isArray(manual)||!manual.every(p=>Number.isFinite(p.e))||
       !Array.isArray(initial)||initial.length>8||!initial.every(p=>[p.e,p.w,p.split,p.ratio,p.w2??p.w,p.skew??0].every(Number.isFinite)&&[p.tail,p.locked,p.fixE,p.fixW].every(x=>x==null||typeof x==='boolean')&&(p.skew==null||p.skew>=0&&p.skew<=.45))||
       !reviews||typeof reviews!=='object'||(rsf!=null&&!Number.isFinite(rsf)))throw Error('Invalid project data. ');
    if(data.importSettings&&(!Number.isInteger(data.importSettings.xcol)||!Number.isInteger(data.importSettings.ycol)))throw Error('Invalid import column number. ');
    if(!data.warnings.every(w=>typeof w==='string') || (data.sourceShift!=null && !Number.isFinite(data.sourceShift)) ||
       (data.orb!=null && data.orb!=='' && !orbitals.includes(data.orb)))throw Error('Invalid project energy information. ');
    if(data.meta!=null&&(![data.meta.pass,data.meta.photon,data.meta.dwell,data.meta.sweeps].every(v=>v===null||Number.isFinite(v))||typeof data.meta.unit!=='string'))throw Error('Invalid acquisition parameters. ');
    if(data.meta?.transmissionValues!=null&&(!Array.isArray(data.meta.transmissionValues)||data.meta.transmissionValues.length!==data.x.length||!data.meta.transmissionValues.every(Number.isFinite)))throw Error('Invalid transmission channel data. ');
    if(isBandOnly(data.meta)&&(cfg.orb||quant||fitted))throw Error('A valence band or UPS project contains core-level settings. ');
    if(cfg.noise!=null&&(!Array.isArray(cfg.noise)||cfg.noise.length!==2||!cfg.noise.every(Number.isFinite)||cfg.mode!=='narrow'))throw Error('Invalid project noise window. ');
    const trace=analyze(data,cfg),blocked=trace.breaks.size||trace.failed;
    let result=null;
    if(fitted&&!blocked)try{result=fit(trace,initial,cfg.mix/100,cfg.drift);}catch(err){
      if(['XPS-local-5','XPS-local-6','XPS-local-7','XPS-local-8','XPS-local-9'].includes(doc.format))throw err;
      data.warnings.push('Check the original model. '+err.message);trace.notes.push(data.warnings.at(-1));
    }
    const band=windows?bandEdge(trace,windows):null;
    return {id,group,control,cal,cropped,data,cfg,initial,manual,reviews,rsf,quant:quant&&!control&&!cropped,trace,result,scale,trans,gasOK,band};
  });
  if(!next.some(s=>!s.control))throw Error('The project needs at least one sample spectrum. ');
  const nextJoint=['XPS-local-6','XPS-local-7','XPS-local-8','XPS-local-9'].includes(doc.format)&&doc.joint?jointRestore(doc.joint,next):null;
  const nextCmp=doc.comparison==null?null:cmpRead(doc.comparison,next);
  series=restoreSeries(doc.series);jointState=nextJoint;comparison=nextCmp;
  study=nextStudy;watch=nextWatch;
  nextId=Math.max(...next.map(s=>s.id),...watch.map(f=>f.id),...watch.map(f=>f.ref||0))+1;
  XPSFigures.restoreLayout(doc.figure,next);
  files=next;switchFile(doc.active);if(nextJoint){tab='joint';render();}else if(series.enabled&&sampleGroups().length>1){tab='series';render();}else if(current().band){tab='band';render();}
}
$('saveProject').onclick=()=>{
  try{save(projectText(),'application/json','XPS-project.json');}
  catch(err){window.alert('Could not save the project. '+err.message);}
};
$('openProject').onclick=()=>$('project').click();
$('project').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  const ticket=++readVersion;
  try{
    const text=await file.text();
    if(ticket!==readVersion)return;
    restore(text);
    $('importDialog').close();
  }catch(err){$('importError').textContent=err.message;}
};
$('reviewLinks').innerHTML=refIndex;
setupSeries();setupCompare12();
setupFocus();
$('demoBtn').onclick=()=>{$('importDialog').close();loadDemo();};
loadDemo();
