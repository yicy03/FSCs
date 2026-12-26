"use strict";
const $=id=>document.getElementById(id);
const html=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,n=2)=>Number.isFinite(v)?v.toFixed(n):'—';
const neat=v=>Number(v.toFixed(5));
const colors=['#087e74','#536bd3','#cb8830','#a053ac','#008db9','#64842c','#b44764','#614a9d'];
const choices=(a,v)=>a.map(([key,label])=>'<option value="'+html(key)+'" '+(v===key?'selected':'')+'>'+html(label)+'</option>').join('');
const orbitChoices=[['','全部轨道'],...orbitals.map(o=>[o,o])];
const keyLabel=m=>m.orb+m.branch+' · '+(m.singleMineral?'矿物单线，仅供查表 · ':'')+m.state;
const marker=(i)=>'<span class="dot" style="--c:'+colors[i%colors.length]+'"></span>';
const table=(headers,rows)=>'<div class="scroll"><table><thead><tr>'+headers.map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
const inputNum=(id,value,attr='')=>'<input type="number" step="any" aria-label="'+id+'" value="'+html(value)+'" '+attr+'>';
function number(id){
  const el=$(id);
  if(!el.value.trim() || !Number.isFinite(+el.value))throw Error('请完整填写数值设置。');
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
const blockedPresetLabel='拟合预设（当前光源不可达）';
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
  return orb+'（拟合预设）'+(Number.isFinite(photon)&&photon>0?'':' · '+reviewLines11(photon,[]));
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
  if(['equalW','counts','useTransmission'].some(k=>typeof cfg[k]!=='boolean')||cfg.hv!=null&&(!Number.isFinite(cfg.hv)||cfg.hv<=0))throw Error('请核实光子能量与拟合开关。');
  validate8(cfg);
  if(!['none','al','mg'].includes(cfg.source)||typeof cfg.free!=='boolean'||typeof cfg.ap!=='boolean'||cfg.resolution<0)throw Error('请填写非负仪器半高宽并检查测量设置。');
  if(!['survey','narrow'].includes(cfg.mode)||!['linear','shirley','none','smart'].includes(cfg.bg)||
    (cfg.orb!==''&&!orbitals.includes(cfg.orb)))throw Error('请选择有效的谱图类型、背景和轨道。');
  if(!settings.filter(k=>!['orb','bg'].includes(k)).every(k=>Number.isFinite(cfg[k]))||
    cfg.low>=cfg.high||cfg.tol<=0||cfg.tol>5||cfg.prom<0||cfg.prom>100||cfg.distance<0||
    cfg.mix<0||cfg.mix>100||cfg.drift<0||cfg.drift>10)
    throw Error('检查区间、容差（0–5 eV）、显著度与峰形比例（0–100%）、峰距和偏移范围。');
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
  return {...extraFields,group:'样品 1',id:nextId++,control:false,cal:null,cropped:false,data,cfg,trace,initial,result,manual:[],reviews:{},quant:false,rsf:null};
}
function update(s,cfg,reset=false){
  validate(cfg);
  const delta=cfg.shift-s.cfg.shift,correction=cfg.useTransmission!==s.cfg.useTransmission;
  if(isBandOnly(s.data.meta)&&cfg.orb)throw Error('价带或 UPS 不进行芯能级匹配。');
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
    const label=(orb||'选区')+' · '+fmt(low,1)+'–'+fmt(high,1)+' · '+s.data.name;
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
    if([...s.trace.peaks,...s.manual].some(p=>Math.abs(p.e-e)<s.trace.step/2))throw Error('此处已有峰。');
    s.manual.push({e,manual:true});
    tab='peaks';
  }else{
    if(s.initial.length>=8)throw Error('单次最多拟合 8 个组分。');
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
const modelRowLabel='模型线位，窗级归属见实测主峰行';
const lookupOrderLabel='仅位置匹配，按 BE 升序排列，不代表可信度';
function rowRanking(s,p){
  if(p.fitted)return modelRowLabel;
  if(!sourceAllows(photonEnergy(s),p.e))return '未判 · 当前光源不可达';
  return p.recommended.map(candidateText11).join(' / ')||'未判';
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
    return {...p,hits,lookup,recommended,windowMain,screenStatus:screen?screenStatus(s,screen):'独立筛查不适用'};
  }).sort((a,b)=>Number(b.windowMain)-Number(a.windowMain)||a.e-b.e);
}
function render(){
  const s=current(),{trace:t,data:d,cfg:c,result:r}=s, survey=c.mode==='survey';
  if(tab==='band')adding=false;
  renderStudy();
  $('seriesBtn').textContent='系列对比 · '+sampleGroups().length;
  $('source').className=d.demo?'tag':'tag user';
  $('removeFile').hidden=files.length===1;
  $('source').textContent=s.control?'对照谱':d.demo?'模拟样品':'已导入';
  $('files').innerHTML=files.map((f,i)=>'<button data-file="'+i+'" title="'+html(f.group+' · '+f.data.name)+'" class="'+(i===active?'active':'')+(f.control?' control':'')+'">'+(f.control?'对照 · ':'')+html(sampleGroups().length>1?'S'+(sampleGroups().indexOf(groupKey(f))+1)+' '+(f.data.label||f.data.name):f.data.name)+'</button>').join('');
  const selected=$('files').querySelector('.active');
  if(selected&&selected.offsetLeft<$('files').scrollLeft)$('files').scrollLeft=selected.offsetLeft;
  if(selected && selected.offsetLeft+selected.offsetWidth>$('files').clientWidth+$('files').scrollLeft)
    $('files').scrollLeft=selected.offsetLeft+selected.offsetWidth-$('files').clientWidth;
  $('title').textContent=(sampleGroups().length>1?s.group+' · ':'')+(d.demo&&!d.exercise?'碳酸钙 · '+d.name:d.name)+(survey?(d.name==='全谱'?'':'  /  全谱'):d.demo?'  高分辨谱':'');
  $('subtitle').textContent=t.x.length.toLocaleString('en-US')+' 点　·　步长中位数 '+fmt(t.step,3)+' eV　·　'+
    (survey||tab==='band'?(t.corrected?'传输校正信号':'原始信号'):({none:'无',linear:'线性',shirley:'Shirley'}[t.actualBg]+'背景'))+(c.shift?'　·　平移 '+fmt(c.shift,3)+' eV':'');
  $('excitation').value=c.source;$('ap').checked=c.ap;
  const meta=d.meta;
  $('hv').value=c.hv??'';$('hv').disabled=!!meta?.photon;
  $('trBox').hidden=!meta?.transmissionValues;$('useTransmission').checked=!!c.useTransmission;
  $('instrument').textContent=meta?'hν '+fmt(meta.photon)+' eV · 通能 '+fmt(meta.pass,1)+' eV · '+(meta.unit||'')+' · '+fmt(meta.dwell,5)+' s/点 × '+fmt(meta.sweeps,0)+' 扫描'+(c.useTransmission?' · 已除传输通道':meta.transmission?' · 有传输通道，未自动校正':'')+(meta.xlsx?' · Excel / '+meta.sheet:''):'';
  if(meta?.transmissionValues||c.ap||c.resolution||c.source!=='none')$('conditions').open=true;
  $('pick').disabled=tab==='band';
  $('pick').classList.toggle('active',adding);
  $('pick').textContent=adding?'取消加峰':'点选加峰';
  $('gesture').textContent=adding?'单击曲线位置添加峰':'拖动选取能量区间 · 双击恢复全范围';
  $('metrics').textContent=r?'R²  '+fmt(r.r2,5)+'　 RMSE  '+fmt(r.rmse):survey?t.peaks.length+' 个自动峰':'背景扣除面积  '+fmt(t.area,1);
  $('narrow').classList.toggle('active',!survey);
  $('survey').classList.toggle('active',survey);
  $('fitOptions').hidden=$('orbBox').hidden=survey||tab==='band';
  if(d.meta?.auger||isBandOnly(d.meta))$('orbBox').hidden=true;
  for(const key of settings) $(key).value=typeof c[key]==='number'?Number(c[key].toPrecision(12)):c[key];
  const modelOrb=displayedModelOrb(s);
  if(c.guessed&&!modelOrb)$('orb').value='blocked-preset';
  $('run').hidden=tab==='band';
  $('runNote').textContent=tab==='band'?'价带外推使用未扣背景的输入强度。':survey?'按参考能量和分裂关系筛查候选。':'重新寻峰会替换组分初值。调整初值后在表格中启动拟合。';
  let notes=t.notes.map(n=>'<p class="warn">'+html(n)+'</p>').concat((r?.notes||[]).map(n=>'<p class="warn" data-fit-note>'+html(n)+'</p>'));
  if(!survey&&tab!=='band'){
    if(hasSulfurLine(s))notes.push('<p class="warn">可能混有 S 2s，整窗不作 Mo 单元素定量。可在「试算多种线形」比较一组或两组 Mo 双峰。</p>');
    if(cautions[modelOrb])notes.push('<p>'+html(cautionText(s,modelOrb))+'</p>');
    if(c.guessed)notes.push('<p class="warn">拟合预设由线位生成，独立归属见主峰筛查。</p>');
    if(!d.demo&&c.orb)notes.push('<p>'+html(c.guessed?presetLabel(s,modelOrb):'当前限定 '+modelOrb)+'。若归属存疑，将目标轨道改为“全部轨道”检查重叠线。</p>');
    if(!c.orb&&!d.meta?.auger&&!isBandOnly(d.meta))notes.push('<p>当前检索全部轨道。先核实元素与芯能级，再拟合化学态。</p>');
  }else if(survey)notes.push('<p>拖选窄区或点“查看峰区”新建拟合页，原全谱保留。全谱峰位可能受俄歇线、损失峰和未分辨的双峰影响。</p>');
  if(t.breaks.size||t.failed)$('metrics').textContent='检查谱区与背景';
  if(tab==='band')$('metrics').textContent=s.band?'价带顶 BE  '+fmt(s.band.be,3)+' eV':'使用输入强度外推';
  if(s.cropped)notes.unshift('<p class="warn">全谱截取或切换的谱区，仅供定位。切换模式不会提高分辨率或改变原始步长，已排除出窄谱定量。</p>');
  if(s.control)notes.unshift('<p>这是独立对照谱，不参与待测样品定量、矿物比对或校正。</p>');
  if(d.meta?.auger)notes.unshift('<p>俄歇谱以换算后的 BE 坐标显示。动能见峰位归属，不参与芯能级匹配及定量。</p>');
  if(d.exercise)notes.push('<p>这是为验证比较功能生成的模拟曲线，材料与参数均为演示设定。</p>');
  else if(d.demo)notes.push('<p>当前为模拟曲线，峰位参考 M 136。强度与峰宽为演示设定。</p>');
  if(!survey&&tab!=='band'){
    notes.push(guidance9(s));
    const loc=!d.meta?.auger&&!isBandOnly(d.meta)&&localCheck9(t);
    if(loc)notes.push('<button id="local9">试用局部线性背景（重置分峰）</button>');
  }
  $('advice').innerHTML=tab==='band'?'<p>检查费米能级参照，避开噪声、带尾和峰顶弯曲区域。窗口移动时应重新计算交点。A 91–92、115</p>'+t.notes.filter(n=>!n.includes('背景')&&!n.includes('局部峰')).map(n=>'<p class="warn">'+html(n)+'</p>').join(''):notes.join('');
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
  const labels=[['#28465b',t.corrected?'传输校正 I / T':'原始信号']];
  let parts=['<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="XPS 结合能与强度曲线" font-family="Arial, PingFang SC, Microsoft YaHei, sans-serif"><rect width="100%" height="100%" fill="#fff"/>'];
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
  parts.push(label(L,12,'强度 / a.u.','#627582','start'),label((R+L)/2,height-5,'结合能 BE (eV)','#314e61','middle',12));
  parts.push(line('M'+L+' '+T+'V'+B+'H'+R,'#9badb9',1));
  if(f){
    labels.push(['#d45039','拟合总线']);
    const tail=base.map((v,i)=>'L'+fmt(X(x[i]))+' '+fmt(Y(v))).reverse().join('');
    f.components.forEach((arr,j)=>{
      const d=path(arr.map((v,i)=>v+base[i]));
      parts.push('<path d="'+d+tail+'Z" fill="'+colors[j]+'" opacity=".16"/>',line(d,colors[j],1.35));
      labels.push([colors[j],fmt(f.rows[j].e)+' eV']);
    });
  }
  if(narrow && cfg.bg!=='none'){
    labels.push(['#8996a4','背景']);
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
      label(L-8,zero+3,f.normalized?'r/√y':'残差','#627582','end'),line('M'+L+' '+zero+'H'+R,'#a0b1bf',1,'stroke-dasharray="4 4"'),
      line(path(residual,v=>zero-v*19/maxR),'#47677e',1.1),label(R-3,zero-10,'±'+intensityLabel(maxR),'#617989','end',10));
  }
  if(vb){
    for(const [r,color,title] of [[vb.base,'#087e74','基线'],[vb.edge,'#d45039','上升沿']]){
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
  const endTable=candidates.length?'<details class="sensitivity" '+(s.trace.balance?.percent>=10?'open':'')+'><summary>'+(sensitive?'端点敏感 · 查看积分变化':'检查端点敏感性')+'</summary><p class="notice">分别将单侧边界向内移动，重算同类背景。采用端点将重新寻峰、清除已有拟合，原谱保留。负面积减少不能单独证明背景正确。仅测试保留所有自动峰顶的窗口，仍可能截掉峰尾。复核原图后再调整区间。</p>'+
    table(['内移','新下限','新上限','净面积','相对当前','负 / 正 %','试用端点'],candidates.map(a=>'<tr><td>'+(a.side==='low'?'低 BE ':'高 BE ')+fmt(a.fraction*100,0)+'%</td><td>'+fmt(a.low,3)+'</td><td>'+fmt(a.high,3)+'</td><td>'+fmt(a.area)+'</td><td class="'+(Math.abs(a.change)>10?'warn':'')+'">'+fmt(a.change,1)+'%</td><td>'+fmt(a.negPct,1)+'</td><td>'+(a.area>0?'<button data-window-lo="'+a.low+'" data-window-hi="'+a.high+'">设为窗口</button>':'—')+'</td></tr>'))+'</details>':'';
  const editor=rows.map((p,i)=>{
    const check=(k,title)=>'<input type="checkbox" aria-label="'+title+' '+(i+1)+'" data-field="'+k+'" data-index="'+i+'" '+(p[k]?'checked':'')+'>';
    const edit=(k,v)=>inputNum('组分 '+(i+1)+' '+k,neat(v),'data-index="'+i+'" data-field="'+k+'"');
    return '<tr><td>'+marker(i)+' '+(i+1)+'</td><td>'+edit('e',p.e)+'</td><td>'+edit('w',p.w)+'</td>'+(c.free?'<td>'+(p.split?edit('w2',p.w2??p.w):'—')+'</td>':'')+
      '<td>'+edit('split',p.split)+'</td><td>'+(p.split?edit('ratio',p.ratio):'—')+'</td>'+
      '<td>'+check('tail','高 BE 拖尾')+(p.tail?' '+fmt(p.skew??0,2):'')+'</td><td>'+check('fixE','固定峰位')+'</td><td>'+check('fixW','固定宽度')+'</td><td>'+check('locked','锁定全部形状')+'</td>'+
      '<td>'+fmt(p.area,1)+'</td><td>'+fmt(p.pct,1)+'</td><td><button class="remove" data-remove="'+i+'" aria-label="删除组分 '+(i+1)+'">×</button></td></tr>';
  });
  const modelOrb=displayedModelOrb(s);
  const preset=anchors.filter(a=>a[0]===c.orb&&a[2]>0).map(a=>[a[2]+'',(modelOrb?a[3]+' · ':'')+a[2]+' eV']);
  return '<div class="titleRow"><h3>'+(f?'拟合结果':'组分初值')+' · '+rows.length+' 组</h3><div class="inline"><button id="addRow">＋ 添加组分</button><button class="primary" id="solve">运行拟合</button></div></div>'+
    (editor.length?'<div class="fitgrid">'+table(['组分','主峰 / eV','峰宽 / eV',...(c.free?['伴支宽 / eV']:[]),'分裂 Δ / eV','低 / 高面积比','高 BE 拖尾','锁位置','锁宽度','全锁','面积','占比 %',''],editor)+'</div>':'<p class="notice">从图上点选组分，或输入初值后再运行拟合。</p>')+
    (seriesCore(s)?'<div class="inline"><button id="trialModels">试算多种线形</button><small>比较相同数据上的对称、拖尾及双峰独立宽度模型</small></div>'+previewTable(s):'')+
    modelOptions(s)+modelSummary(f)+noisePanel(s)+evidenceBlock(s)+
    (['O 1s','C 1s'].includes(c.orb)?'<div class="inline"><button id="polymer">载入 PMMA 初值</button><small>替换组分 · 仅用于已知聚甲基丙烯酸甲酯样品，P 105</small></div>':'')+
    (preset.length?'<div class="inline"><label for="preset">双峰预设</label><select id="preset" style="width:auto;max-width:100%">'+choices(preset,preset[0][0])+'</select><button id="setPair">设置双峰</button></div>':'')+
    '<div class="inline"><label class="check"><input type="checkbox" id="equalW" '+(c.equalW?'checked':'')+'>同轨主支等宽</label><label class="check"><input type="checkbox" id="counts" '+(c.counts?'checked':'')+'>确认原始独立计数，显示泊松诊断</label></div>'+
    ((preset.length||rows.some(p=>p.split))?'<label class="check"><input type="checkbox" id="freeWidth" '+(c.free?'checked':'')+'>独立优化双峰两支的半高宽（固定面积比）</label>':'')+
    (f?'<div class="readout" id="fitQA"><span>AICc <b>'+fmt(f.aicc,1)+'</b></span><span>χ²ν <b>'+fmt(f.chi2,3)+'</b></span><span>BIC <b>'+fmt(f.bic,1)+'</b></span><span>参数数目 <b>'+f.k+'</b></span><span>残差 DW <b>'+fmt(f.dw)+'</b></span><span>仪器宽度下限 <b>'+(c.resolution?fmt(c.resolution)+' eV':'未设置')+'</b></span></div>':'')+
    (comp.linear!=null?'<p class="notice">同区间净面积　线性 '+fmt(comp.linear)+'　·　Shirley '+fmt(comp.shirley)+'　·　相对线性变化 '+fmt(comp.change,1)+'%</p>':'')+
    endTable+'<p class="notice">分裂量填 0 表示单峰。双峰以低结合能支为主峰，面积为两支之和。锁定峰位和峰宽后仍优化面积。占比为模型面积分数。</p>'+
    (f?'<p class="notice" id="assigns">模型线位仅供拟合复核。主峰归属与等级见独立筛查。</p>':'');
}
function reviewKey(s,p){return fmt(p.e-s.cfg.shift,3);}
function peaksPanel(s){
  if(isBandOnly(s.data.meta))return para('价带或 UPS 数据请转至价带页测量截止边与价带前沿。');
  if(s.data.meta?.auger){
    const m=s.data.meta;
    return '<h3>'+html(s.data.label)+' · 俄歇谱</h3>'+para('图上为 BE 显示坐标。下表反算相应动能。与同组对应芯能级联用的主极大值及修正俄歇参数见系列对比。')+reportTable(['显示坐标 / eV','动能 / eV','半显著度宽 / eV'],s.trace.peaks.map(p=>[fmt(p.e,3),fmt(augerKE(s,p.e),3),fmt(p.width,3)]));
  }
  const rows=references(s);
  const highlights=rows.map((p,i)=>{
    const ranked=rowRanking(s,p);
    const extra=p.lookup.length?'<details><summary>另有 '+p.lookup.length+' 条（'+lookupOrderLabel+'）</summary>'+
      p.lookup.map(h=>'<div>'+html(keyLabel(h))+priorTag(h.orb)+' <small>'+fmt(h.be)+' eV · '+html(h.source)+'</small></div>').join('')+'</details>':'';
    const zoom=s.cfg.mode==='survey'?'<button data-zoom="'+i+'">查看峰区</button>':'';
    const idx=watch.findIndex(f=>f.id===s.id&&f.key===locationKey(s,p));
    const star=s.control||p.manual?'':'<button class="focusButton" '+(idx>=0?'data-watch-edit="'+idx+'"':'data-star="'+i+'"')+'>'+(idx>=0?'★ 已关注':'☆ 关注')+'</button>';
    return '<tr><td>'+fmt(p.e)+'<br><small>'+rowType(p)+'</small><br>'+star+'</td><td>'+fmt(p.width)+'</td>'+      '<td class="wrapCell">'+html(ranked)+extra+'</td><td>'+fmt(p.recommended[0]?.delta)+'</td>'+
      '<td><input class="name" data-review="'+i+'" aria-label="人工归属 '+fmt(p.e)+'" value="'+html(s.reviews[reviewKey(s,p)])+'" placeholder="填写批注"></td><td>'+zoom+
      (p.manual?'<button data-unpick="'+i+'">移除</button>':'')+'</td></tr>';
  });
  const alerts=s.trace.interference;
  const def=augerGroups[s.cfg.orb];
  return para(windowLabel(s),'mini')+evidenceBlock(s)+augerReview(s)+(alerts.length?'<h3>干扰复核 · 实测峰</h3>'+table(['BE / eV','对照峰 / eV','间距 / eV','待核对','来源'],alerts.map(h=>'<tr><td>'+fmt(h.e)+'</td><td>'+fmt(h.parent)+'</td><td>'+fmt(h.parent==null?null:h.e-h.parent)+'</td><td>'+html(h.type)+'</td><td>'+html(h.source)+'</td></tr>'))+'<p class="notice">仅提示相对位置吻合，保留原始强度和所有候选。请核对光源、空白谱和另一支卫星。</p>':'')+
    '<h3>'+(s.result?'实测峰与模型线位':'检出峰位')+' · '+rows.length+' 条</h3><p class="notice">ΔBE 为本表线位与文献值之差。元素提示来自用户资料，不改变排序。推荐仅取该实测主峰的独立筛查排序。实测主峰在前，其余行按结合能升序。折叠项仅供查表。'+(s.result?'拟合双峰的伴支由约束生成，不能作为独立证据。':'峰宽按半显著度估算。')+' 文献缩写见“方法与谱库”。</p>'+
    table(['BE / eV','宽度 / eV','候选与依据','ΔBE / eV','人工批注',''],highlights)+
    '<div class="two"><label>光电子 BE / eV<input id="augBE" type="number" step="any" value="'+(def&&s.trace.area>0?fmt(s.trace.peaks.find(p=>p.e>=def[1]&&p.e<=def[2])?.e,3).replace('—',''):'')+'"></label><label>俄歇电子 KE / eV<input id="augKE" type="number" step="any"></label></div><p class="notice" id="augResult">修正俄歇参数 α′ = BE + KE。先核实同一元素对应主支与指定俄歇跃迁，可自动试配 Cu、Zn、Ag、Sn、In、Cd、Ge。H §6.1.6.1</p>';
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
  return '<div class="titleRow"><h3>'+html(groupLabel(analysisGroup()))+' · 矿物线位</h3><span class="chip">'+list.length+' 个候选</span></div>'+
    '<p class="notice">仅合并待测组独立检出的极大值（取参与谱区中最小的匹配容差），排除手选和约束线位，可能干扰单独标记，按 ±'+fmt(mineralTolerance())+' eV 检查至少两种元素，需包含碳、氧之外的元素。优先显示线位齐全的模板。相似矿相需结合结构表征，平均偏差仅用于排序。</p>'+
    (list.length?list.map(r=>'<div class="mineral"><div class="titleRow"><b>'+r.name+'　'+r.formula+'</b><small>'+mineralRef(r.page)+'　'+r.count+'/'+r.evidence.length+'　平均 |Δ| '+fmt(r.error)+' eV</small></div><p>'+
      r.evidence.map(m=>'<span class="'+(m.found==null?'warn':'')+'">'+m.orb+'　'+(m.found==null?'缺少':fmt(m.found)+(m.overlap?' ⚠ 干扰待核':''))+' <small>参照 '+fmt(m.expected)+'</small></span>').join('　　 ')+'</p></div>').join(''):
      '<p class="notice warn">证据不足。导入同一样品的全谱或互补窄谱，检查能标及轨道设置。</p>');
}
function quantPanel(){
  const chosen=quantRows(),issue=quantIssue(chosen),result=quantify(chosen);
  const anyAP=files.some(s=>groupKey(s)===analysisGroup()&&!s.control&&!isBandOnly(s.data.meta)&&s.cfg.ap&&s.cfg.mode==='narrow');
  let k=0;
  const rows=files.map((s,i)=>{
    const {cfg:c,data:{meta:m}}=s;
    if(groupKey(s)!==analysisGroup()||s.control||s.band||s.data.meta?.auger||isBandOnly(s.data.meta)||c.mode==='survey')return '';
    const cell=(field,label)=>inputNum(label+' '+i,s[field]??'','data-'+field+'="'+i+'" min="0"');
    const detail=m?'<br><small>'+html(m.unit)+' · '+fmt(m.dwell&&m.sweeps?m.dwell*m.sweeps:null,4)+' s · 通能 '+fmt(m.pass,1)+' eV</small>':'';
    const apCell=!anyAP?'':c.ap?'<td>'+cell('trans','气体透过率')+'</td><td><input type="checkbox" data-gas="'+i+'" aria-label="已排除气相峰 '+i+'" '+(s.gasOK?'checked':'')+'></td>':'<td colspan="2">常规</td>';
    return '<tr><td><input type="checkbox" data-q="'+i+'" '+(s.cropped?'disabled':'')+' aria-label="纳入 '+html(s.data.name)+'" '+(s.quant?'checked':'')+'></td><td>'+html(s.data.name)+detail+'</td><td>'+html(displayedModelOrb(s)||(c.guessed?blockedPresetLabel:'待选轨道'))+(s.cropped?' · 全谱截取':c.guessed?' · 待确认':'')+'</td><td>'+fmt(s.trace.area,1)+'</td><td>'+qCell(s,i)+'</td><td>'+cell('scale','归一除数')+'</td>'+apCell+'<td><b>'+((s.quant&&result)?fmt(result[k++]):'—')+'</b></td><td>'+fmt(c.high,1)+'–'+fmt(c.low,1)+'</td></tr>';
  });
  const different=new Set(chosen.map(r=>r.meta?[r.meta.dwell*r.meta.sweeps,r.meta.pass,r.meta.unit,r.meta.photon].join('/'):'?')).size>1;
  return '<h3>'+html(groupLabel(analysisGroup()))+' · 窄谱相对原子分数</h3><p class="notice">同一样品每种元素只选一个区间。RSF 应匹配仪器、光源、单支或双峰口径。K 为归一除数，已校正数据填 1，未归一的累计计数可按有效采集时间折算。请核对传输函数，避免重复校正。</p>'+
    table(['纳入','谱图','轨道','净积分','有效响应与口径','除数 K',...(anyAP?['气体 T','已排除气相峰']:[]),'at.%','区间 / eV'],rows)+
    '<p class="'+(issue?'warnbox':'readout')+'">'+(issue||'已按所选元素归一化。结果仅代表这些谱区的相对组成。')+'</p>'+
    '<details><summary>截面、衰减长度与传输函数</summary>'+para('仪器 RSF 沿用用户系数，核实是否已含传输和衰减。截面法使用 σ × λ × 仪器 T，内置值据 Crist 汇编的 Al Kα Scofield 表，C 1s = 1。手填须共用标度。λ 可填同单位 IMFP 或 EAL，或试算 (KE / 1000 eV)^p。默认 p = 0.7 仅为近似，需复核基体、几何、光电子角分布和仪器响应。')+para('KE 取最强峰。单支检查按最接近的分裂参考和实测窗口推算，重叠或多重态会误导。请检查两支峰尾和卫星。若已逐点除以 T，截面模式中仪器 T 固定为 1。未校正时须填正值。')+'</details>'+
    (different?'<p class="warnbox">各谱区采集时间、通能、光子能量或强度单位不同或未知。请统一响应及采集时间口径后再使用百分比。</p>':'')+
    (anyAP?'<p class="notice">近常压谱需提供各电子能量下实测或经验证的气体透过率 T = I气体 / I真空，范围 (0, 1]。先用空白或独立谱区排除气相峰。未校正气相贡献时请不要勾选。T 116–123</p>':'')+
    '<p class="notice">各谱净积分除以有效响应 × K × 气体 T 后归一化，常规谱 T = 1。重叠、卫星、深度分布与背景会影响面积。H 式 5.4 · P 111</p>';
}
function bandPanel(s){
  const vb=s.band,t=s.trace;
  const field=(i,label)=>inputNum(label,vb?.limits[i]??'','id="vb'+i+'" placeholder="eV"');
  return '<div class="titleRow"><h3>价带顶 · 双直线外推</h3><div class="inline"><button id="bandCSV" '+(vb?'':'disabled')+'>结果 CSV</button><button class="primary" id="runBand">计算交点</button></div></div>'+
    '<p class="notice">导入半导体价带谱，以费米能级为 0 eV。在右侧低结合能端取一段基线，再向左选取近似直线的上升沿。使用输入强度，每段至少 4 点。两个窗口都按小到大填写。</p>'+
    (t.x[0]>10||t.x.at(-1)<0||s.cfg.mode==='survey'?'<p class="warnbox">当前区间可能不是价带边缘。请导入或选取靠近费米能级的高分辨价带谱。</p>':'')+
    '<div class="bandBox"><div>基线窗口 / eV<div class="pair">'+field(0,'基线下限')+' 至 '+field(1,'基线上限')+'</div></div><div>上升沿窗口 / eV<div class="pair">'+field(2,'前沿下限')+' 至 '+field(3,'前沿上限')+'</div></div></div>'+
    '<div id="bandOutput">'+(vb?'<div class="readout"><span>VBM 结合能 <b>'+fmt(vb.be,3)+' eV</b></span><span>统计标准误 '+fmt(vb.se,3)+' eV</span><span>前沿 R² '+fmt(vb.edge.r2,4)+'</span></div>'+
      table(['窗口','点数','斜率','截距','R²'],[vb.base,vb.edge].map((r,i)=>'<tr><td>'+(i?'前沿':'基线')+'</td><td>'+r.n+'</td><td>'+fmt(r.slope,4)+'</td><td>'+fmt(r.intercept,4)+'</td><td>'+fmt(r.r2,4)+'</td></tr>'))+
      vb.notes.map(n=>'<p class="warnbox">'+html(n)+'</p>').join(''):'')+'</div>'+
    '<p class="notice">显示 E<sub>F</sub> − E<sub>VBM</sub>。标准误仅基于两段独立回归，未含能标、窗口选择、充电和带尾等系统误差。请移动窗口复核。金属费米边和带隙不能直接用此法确定。A 91–92、115</p>'+
    '<details><summary>用模拟价带练习</summary><p class="notice">示例设定 VBM 为 1.35 eV。保存当前项目后，将下载的 CSV 作为新样品导入。选择基线 −0.75 至 0.65 eV、上升沿 1.60 至 2.90 eV，计算交点。</p><button id="exampleVB">下载模拟价带 CSV</button></details>'+energyPanel(s);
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
    if(!selected.length||selected.some(a=>a[1]<s.trace.x[0]||a[1]>s.trace.x.at(-1)))throw Error('当前谱区未覆盖 PMMA 示例的全部参考峰位。');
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
      if(p.e+split>s.trace.x.at(-1))throw Error('有伴支超出谱区，请检查初值或逐行设置。');
      const near=rows.filter(q=>q!==p&&!used.has(q)&&!q.split&&Math.abs(q.e-p.e-split)<Math.min(s.cfg.tol,split*0.35,0.65));
      if(near.length>1||near.some(q=>q.locked||q.fixE||q.fixW))throw Error('有多个可能的伴支或已锁定的峰，请逐行核实。');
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
    s.band=null;$('bandOutput').innerHTML='';$('bandCSV').disabled=true;$('metrics').textContent='待计算';renderChart();
  }
  if(d.review!=null){
    const p=references(s)[+d.review];
    s.reviews[reviewKey(s,p)]=el.value;
  }
  if(['augBE','augKE'].includes(el.id)){
    $('augResult').textContent=$('augBE').value&&$('augKE').value?'修正俄歇参数 α′ = '+fmt(number('augBE')+number('augKE'))+' eV':'请填写两个能量值。';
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
    if(el.type!=='checkbox'&&(!Number.isFinite(+el.value)||!el.value.trim())){renderPanel();throw Error('请输入有效组分数值。');}
    previewModels=null;$('trials')?.remove();
    editModel(s);
    const p=s.initial[+d.index];
    p[d.field]=el.type==='checkbox'?el.checked:+el.value;
    if(d.field==='tail'&&!p.tail)delete p.skew;
    if(d.field==='split'&&!p.split)delete p.w2;
    if(d.field==='split'&&p.split>0)p.ratio=spin[s.cfg.orb.at(-1)]?.[2]||2;
    renderChart();
    $('metrics').textContent='初值已修改 · 待拟合';
    if(d.field==='split'||el.type==='checkbox')render();
    else {
      const heading=$('panel').querySelector('h3');
      if(heading)heading.textContent='组分初值 · '+s.initial.length+' 组';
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
  $('tooltip').textContent=Math.abs(t.x[i]-E(px))>2.5*t.step?'缺失能区':fmt(t.x[i],3)+' eV  ·  '+fmt(t.y[i],2);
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
    if(Math.abs(t.x[nearest(t.x,e)]-e)>2.5*t.step)throw Error('此处为缺失能区，无法选峰。');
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
  $('observed').innerHTML=choices([['','手动输入'],...observed],'');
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
      throw Error('实测参照峰应在当前原始能量范围内。');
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
    return [orb,(environment10.includes(row)?'文献已验证的化合物环境（非本样品） · ':'')+state,be,gap?fmt(gap):'—',source];
  });
  for(const [name,formula,page,refs] of minerals)
    for(const [orb,be] of Object.entries(refs)) entries.push([orb,name+' '+formula,be,'—','M '+page]);
  const include=entries.filter(row=>!v||(!isNaN(+v)?Math.abs(row[2]-Number(v))<=1:
    row.join('').toLowerCase().replace(/\s/g,'').includes(v)));
  $('catalog').innerHTML=table(['轨道','环境 / 样品','主线 eV','Δ eV','来源'],include.map(row=>'<tr>'+row.map(x=>'<td>'+html(x)+'</td>').join('')+'</tr>'));
}
$('libraryInfo').textContent=orbitals.length+' 个轨道 · '+minerals.length+' 种矿物模板';
$('search').oninput=catalog;
$('infoBtn').onclick=()=>{catalog();$('infoDialog').showModal();};
$('removeFile').onclick=()=>{
  if(files.length<=1)return;
  if(!current().control&&files.filter(s=>!s.control).length===1){tell('请保留最后一条待测谱，或直接导入新样品。');return;}
  if(!window.confirm('从项目移除 '+current().data.name+' 及其批注？'))return;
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
              data.label=item.name;data.meta={text:true,photon:opts.photon??null,work:opts.work??0,unit:'文本强度',pass:null,dwell:null,sweeps:null,blockName:item.name,kinetic:opts.axis==='ke',ups,auger};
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
    if(append&&files.some(s=>s.data.demo))throw Error('请先将实测数据作为新样品导入，避免与模拟数据混合。');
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
$('pasteBtn').onclick=()=>ingest([{name:'粘贴数据',text:async()=>$('pasted').value}]);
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
      s.cfg.source,s.cfg.ap,s.group,s.data.meta?.auger?augerKE(s,p.e):null,p.localSn,first?.level,p.fitted?modelRowLabel:first?'可推荐排序':'未判',(p.fitted?modelRowLabel:p.screenStatus)+(!sourceAllows(photonEnergy(s),p.e)?' · 当前光源不可达':''),windowLabel(s),lookup.join(' | '),p.fitted?'model_component':'measured_window']);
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
    ...r.rows.map(p=>[d.name,c.guessed||!sourceAllows(photonEnergy(current()),p.e)?'':c.orb,p.e,p.w,p.split,p.split?p.ratio:null,p.area,p.pct,p.locked,c.bg,c.mix,c.shift,r.r2,r.rmse,c.low,c.high,d.demo?'synthetic':'import',p.split?p.w2??p.w:null,c.resolution,c.free,r.bic,r.dw,r.k,current().trace.comparison.linear,current().trace.comparison.shirley,[...current().trace.notes,...r.notes].join(' '),current().group,fitLocks(p),!!p.tail,p.skew,r.symmetric?.bic,r.symmetric?.rmse,r.aicc,r.linked,r.chi2,current().trace.actualBg,c.useTransmission,modelOrb,c.guessed?'位置预设':'模型设置'])]);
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
  let caption='<rect y="'+(-extra)+'" width="100%" height="'+extra+'" fill="white"></rect><text x="18" y="'+(23-extra)+'" font-size="14" fill="#153445">'+html($('title').textContent)+(current().data.demo?' · 模拟谱':'')+'</text>';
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
    doc.active<0||doc.active>=doc.files.length)throw Error('无法识别该项目格式。');
  const nextStudy=normalizeStudy(doc.study||{}),nextWatch=(doc.watch||[]).map(checkFocus);
  const ids=new Set();
  const next=doc.files.map((item,i)=>{
    const {id=i+1,control=false,cal=null,cropped=item.cfg?.mode==='narrow'&&item.data?.x?.at(-1)-item.data?.x?.[0]>90}=item;
    if(!Number.isSafeInteger(id)||id<1||id>=1e9||ids.has(id)||typeof control!=='boolean'||typeof cropped!=='boolean'||
      cal&&(!Number.isFinite(cal.target)||!Number.isFinite(cal.measured)||typeof cal.origin!=='string'))throw Error('谱区标识或参照记录无效。');
    ids.add(id);
    const group=item.group??(control?'对照':'样品 1');
    if(typeof group!=='string'||group.length>500||!group.trim())throw Error('项目样品名无效。');
    const {data,initial,manual,reviews,rsf,quant,fitted,scale=1,trans=null,gasOK=false,windows=null}=item;
    const cfg={...measurement,...item.cfg};
    if((scale!=null&&!Number.isFinite(scale))||(trans!=null&&!Number.isFinite(trans))||typeof gasOK!=='boolean'||
      (windows!=null&&(!Array.isArray(windows)||windows.length!==4))||typeof quant!=='boolean')throw Error('项目定量或价带参数无效。');
    validate(cfg);
    if(typeof data.name!=='string'||!Array.isArray(data.x)||!Array.isArray(data.y)||data.x.length!==data.y.length||
       data.x.length<8||!data.x.every((v,i)=>Number.isFinite(v)&&(!i||v>data.x[i-1]))||
       !data.y.every(Number.isFinite)||!Array.isArray(data.warnings)||!Array.isArray(manual)||!manual.every(p=>Number.isFinite(p.e))||
       !Array.isArray(initial)||initial.length>8||!initial.every(p=>[p.e,p.w,p.split,p.ratio,p.w2??p.w,p.skew??0].every(Number.isFinite)&&[p.tail,p.locked,p.fixE,p.fixW].every(x=>x==null||typeof x==='boolean')&&(p.skew==null||p.skew>=0&&p.skew<=.45))||
       !reviews||typeof reviews!=='object'||(rsf!=null&&!Number.isFinite(rsf)))throw Error('项目数据无效。');
    if(data.importSettings&&(!Number.isInteger(data.importSettings.xcol)||!Number.isInteger(data.importSettings.ycol)))throw Error('导入列号无效。');
    if(!data.warnings.every(w=>typeof w==='string') || (data.sourceShift!=null && !Number.isFinite(data.sourceShift)) ||
       (data.orb!=null && data.orb!=='' && !orbitals.includes(data.orb)))throw Error('项目中的能量信息无效。');
    if(data.meta!=null&&(![data.meta.pass,data.meta.photon,data.meta.dwell,data.meta.sweeps].every(v=>v===null||Number.isFinite(v))||typeof data.meta.unit!=='string'))throw Error('无效采集参数。');
    if(data.meta?.transmissionValues!=null&&(!Array.isArray(data.meta.transmissionValues)||data.meta.transmissionValues.length!==data.x.length||!data.meta.transmissionValues.every(Number.isFinite)))throw Error('传输通道数据无效。');
    if(isBandOnly(data.meta)&&(cfg.orb||quant||fitted))throw Error('价带或 UPS 项目存在芯能级设置。');
    if(cfg.noise!=null&&(!Array.isArray(cfg.noise)||cfg.noise.length!==2||!cfg.noise.every(Number.isFinite)||cfg.mode!=='narrow'))throw Error('项目噪声窗口无效。');
    const trace=analyze(data,cfg),blocked=trace.breaks.size||trace.failed;
    let result=null;
    if(fitted&&!blocked)try{result=fit(trace,initial,cfg.mix/100,cfg.drift);}catch(err){
      if(['XPS-local-5','XPS-local-6','XPS-local-7','XPS-local-8','XPS-local-9'].includes(doc.format))throw err;
      data.warnings.push('原模型需复核。'+err.message);trace.notes.push(data.warnings.at(-1));
    }
    const band=windows?bandEdge(trace,windows):null;
    return {id,group,control,cal,cropped,data,cfg,initial,manual,reviews,rsf,quant:quant&&!control&&!cropped,trace,result,scale,trans,gasOK,band};
  });
  if(!next.some(s=>!s.control))throw Error('项目至少需要一条待测谱。');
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
  catch(err){window.alert('项目未保存。'+err.message);}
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
