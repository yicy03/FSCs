// Group spectra by specimen before computing any paired quantity.
function freshSeries(){return {enabled:false,orb:'',order:[],notes:{},tracks:{}};}
let series=freshSeries();
const groupKey=s=>(s.control?'C:':'S:')+s.group;
const groupLabel=g=>g?(g.startsWith('C:')?'对照 · ':'')+g.slice(2):'';
function sampleGroups(){
  const keys=[...new Set(files.map(groupKey))];
  return [...new Set([...series.order.filter(g=>keys.includes(g)),...keys])];
}
const analysisGroup=()=>groupKey(current()?.control?files.find(s=>!s.control):current());
const groupTag=g=>'S'+(sampleGroups().indexOf(g)+1);
function importGroup(hint,action,names,groups){
  if(!hint)return action==='control'?'对照':action==='append'?analysisGroup().slice(2):'样品 1';
  if(groups.has(hint))return groups.get(hint);
  let base=hint.trim().slice(0,480)||'样品',key=base,i=2;
  while(names.has(key))key=base+' ('+(i++)+')';
  groups.set(hint,key);names.add(key);return key;
}
function invalidateSeries(){for(const t of Object.values(series.tracks))t.confirmed='';}
function restoreSeries(v){
  const o=freshSeries();if(v==null)return o;
  function bad(){throw Error('项目中的系列设置无效。');}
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
  if(t.failed||t.breaks.size)return '背景失败或能量缺口';
  if(!(t.area>0))return '净积分非正';
  if(!p)return '窗口内未检出峰顶';
  if(p.contrast!=null&&p.contrast<8)return '弱峰，显著度 / 噪声估计 < 8';
  if(!(p.height>0)||p.width<3*t.step||p.loCross<=t.x[0]||p.hiCross>=t.x.at(-1))return '峰形覆盖或采样不足';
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
    (m.kinetic&&!Number.isFinite(m.work))||a.cfg.ap!==s.cfg.ap)return {issue:label+' 重复、质量异常或能标条件不一致，暂停计算 α′'};
  const ke=augerKE(a,q.e);
  if(ke<lo||ke>hi)return {issue:'请复核 '+label+' 动能坐标'};
  return {ke,alpha:ke+p.e};
}
const seriesAnchorNote='该峰可能已用作能标参照，位置受约束';
function seriesRow(g,orb,c){
  const regions=files.filter(s=>groupKey(s)===g&&seriesCore(s)&&s.cfg.orb===orb);
  if(regions.length!==1)return {g,block:regions.length?'同轨道有多个谱区，请分组':'缺独立窄谱'};
  const s=regions[0],t=s.trace;
  if(files.some(b=>b!==s&&!b.cfg.orb&&groupKey(b)===g&&b.cfg.mode==='narrow'&&!b.band&&!b.cropped&&!b.data.meta?.auger&&!isBandOnly(b.data.meta)&&
      b.trace.peaks[0]&&b.trace.x[0]<=t.x.at(-1)&&b.trace.x.at(-1)>=t.x[0]&&matches(b.trace.peaks[0].e,b.trace.peaks,b.cfg.tol,orb).length))
    return {g,block:'同组存在可能为同轨道的未指认窄谱，请先指定轨道或分组。'};
  const queue=t.peaks.filter(p=>c.lo==null||p.e>=c.lo&&p.e<=c.hi);
  const p=queue[0],block=weakReason(s,p);
  if(block)return {g,s,block};
  if(!sourceAllows(photonEnergy(s),p.e))return {g,s,block:'当前光源不可达'};
  const why=quality(s,p,orb);
  if(t.rescued)why.push('自动背景已回退，仅供定位');
  const anchored=s.cal&&Math.abs(p.e-s.cal.target)<=Math.max(.05,t.step);
  if(anchored)why.push(seriesAnchorNote);
  if(s.cfg.resolution&&t.step>s.cfg.resolution/2)why.push('仪器带宽内采样不足');
  const altBg=s.trace.actualBg==='linear'?'shirley':'linear';
  const alt=background(t.x,t.y,altBg);
  const otherNet=t.y.map((v,i)=>v-alt.base[i]);
  const altPeak=!alt.warning&&integral(t.x,otherNet)>0?detect(t.x,otherNet,s.cfg.prom,s.cfg.distance).find(q=>c.lo==null||q.e>=c.lo&&q.e<=c.hi):null;
  if(!altPeak)why.push('替代背景下主峰不可用');
  if(p.localSn!=null&&!t.noise?.warning&&p.localSn<5)why.push('峰显著度相对指定噪声不足 5σ');
  if(s.data.recordedShift!=null&&Math.abs(s.data.recordedShift-s.cfg.shift)>1e-5)why.push('文件参照平移与当前设置不一致');
  if(s.cfg.guessed)why.push('轨道由程序猜测');
  if(queue.length>1&&queue[1].prom>p.prom*.35)why.push('窗内有竞争峰，复核跟踪对象');
  if(t.comparison.change!=null&&Math.abs(t.comparison.change)>20)why.push('积分对背景敏感');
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
    if(!base?.p){r.status='基准不可用，请另选有效样品';continue;}
    if(r===base){r.status='基准';continue;}
    const a=r.s,b=base.s;
    r.de=r.p.e-base.p.e;r.dw=r.p.width-base.p.width;
    if(r.p.width>=5*r.s.trace.step&&base.p.width>=5*base.s.trace.step&&Number.isFinite(r.p.asym)&&Number.isFinite(base.p.asym))r.da=r.p.asym-base.p.asym;
    if(r.aug?.alpha&&base.aug?.alpha)r.dalpha=r.aug.alpha-base.aug.alpha;
    if(!commonPeakWindow(r,base)){
      delete r.de;delete r.dw;delete r.da;delete r.dalpha;r.status='主峰区间不共用，暂停比较';continue;
    }
    r.changes=extraChanges(r,base);
    r.why.push(...base.why.map(n=>'基准'+n));
    const m=a.data.meta,n=b.data.meta;
    if((m||n)&&(!m?.pass||!n?.pass))r.why.push('通能记录不完整');
    if(m?.pass&&n?.pass&&Math.abs(m.pass-n.pass)>.01)r.why.push('通能不同');
    if((photonEnergy(a)>0)!==(photonEnergy(b)>0))r.why.push('一侧缺少光子能量，需核实激发条件');
    else if(Math.abs((photonEnergy(a)??0)-(photonEnergy(b)??0))>.1||a.cfg.source!==b.cfg.source)r.why.push('激发条件不同');
    if(a.cfg.resolution!==b.cfg.resolution||Math.abs(a.trace.step-b.trace.step)>.05*Math.min(a.trace.step,b.trace.step))r.why.push('分辨率或步长不同');
    if(a.trace.actualBg!==b.trace.actualBg||a.cfg.useTransmission!==b.cfg.useTransmission||a.cfg.distance!==b.cfg.distance||a.cfg.prom!==b.cfg.prom)r.why.push('背景或寻峰规则不同');
    if(a.cfg.ap!==b.cfg.ap)r.why.push('压力条件变化，复核气相、散射与电势');
    if(Math.abs(a.cfg.low-b.cfg.low)>1||Math.abs(a.cfg.high-b.cfg.high)>1)r.why.push('背景端点不同');
    if(!!a.data.demo!==!!b.data.demo)r.why.push('模拟与实测不可互证');
    if(r.altPeak&&base.altPeak&&r.altBg===base.altBg){
      r.bgE=(r.altPeak.e-base.altPeak.e)-r.de;r.bgW=(r.altPeak.width-base.altPeak.width)-r.dw;
      if(c.be&&Math.abs(r.bgE)>=c.be||c.w&&Math.abs(r.bgW)>=c.w)r.why.push('更换背景造成的差异达到复核阈值');
    }
    const branches=z=>new Set(matches(z.p.e,z.s.trace.peaks,z.s.cfg.tol,orb).filter(h=>h.branch).map(h=>h.branch));
    const l=branches(r),h=branches(base);
    if(l.size&&h.size&&![...l].some(v=>h.has(v)))r.why.push('可能选中不同自旋分支');
    const ok=confirmed&&!r.why.length;
    r.shapeOK=confirmed&&r.why.every(q=>q===seriesAnchorNote||q==='基准'+seriesAnchorNote);
    r.flagE=ok&&c.be!=null&&Math.abs(r.de)>c.be+1e-9;
    r.flagW=r.shapeOK&&c.w!=null&&Math.abs(r.dw)>c.w+1e-9;
    r.status=!ok&&r.shapeOK?'峰位受约束 · '+(r.flagW?'宽度超过复核阈值':c.w?'宽度未超阈值':'未设宽度阈值'):!ok?'仅描述':(r.flagE||r.flagW)?'超过复核阈值 · '+[r.flagE?'峰位':'',r.flagW?'宽度':''].filter(Boolean).join(' '):
      c.be&&c.w?'均未超阈值':c.be||c.w?'已设项未超阈值':'未设置阈值';
  }
  return {orb,c,rows,base,confirmed};
}
function seriesTracks(){
  return seriesOrbs().filter(o=>new Set(files.filter(s=>seriesCore(s)&&s.cfg.orb===o).map(groupKey)).size>=2||series.tracks[o]).map(seriesTrack);
}
const peakNumbers=a=>a.slice(0,8).map(p=>fmt(p.e)).join('、')+(a.length>8?' 等 '+a.length+' 处':'');
function seriesMeaning(t,r){
  if(!r.changes)return '';
  const {orb,base}=t,change=r.changes;
  const parts=[];
  if(Math.abs(r.bgE)>=.15||Math.abs(r.bgW)>=.3)parts.push('更换背景明显影响'+[Math.abs(r.bgE)>=.15?'峰移':'',Math.abs(r.bgW)>=.3?'宽度差':''].filter(Boolean).join('和')+'，先复查背景端点和能损尾。');
  if(change.added.length)parts.push('新增候选 '+peakNumbers(change.added)+' eV。');
  if(change.lost.length)parts.push('原 '+peakNumbers(change.lost)+' eV 附近未再配对。');
  if(r.anchored||base.anchored)parts.push('参照峰的位移受校正过程约束，勿从中独立推断电荷转移。');
  else if(r.flagE&&Math.abs(r.de)>Math.max(r.s.trace.step,base.s.trace.step)+1e-9){
    parts.push(r.de>0?'主峰向高 BE 侧移动，可能涉及局域电子密度降低、末态屏蔽减弱或正荷电。':'主峰向低 BE 侧移动，可能涉及电子富集、末态屏蔽增强或荷电减轻。');
  }
  else if(Math.abs(r.de)<=Math.max(r.s.trace.step,base.s.trace.step)+1e-9)parts.push('位移不超过较大采样步长，不单凭方向解释机制。');
  else if(t.c.be!=null&&Math.abs(r.de)<=t.c.be)parts.push('峰移未超过设定复核线，不从方向推断化学变化。');
  else if(Math.abs(r.de)>=Math.max(r.s.trace.step,base.s.trace.step))parts.push('峰顶差仅作描述，需先核实能标、同支对应及复核线。');
  if(r.flagW)parts.push(r.dw>0?'包络变宽，可检验多种配位环境叠加、未分辨多重态或差分荷电。':'包络变窄，可检验重叠贡献减少、荷电更均一或仪器分辨率变化。');
  if(r.shapeOK&&Math.abs(r.da)>.12)parts.push('半宽不对称向'+(r.da>0?'高':'低')+' BE 侧变化，复核邻峰、能损尾及背景。');
  const sat=r.extras.filter(q=>q.e-r.p.e>5&&q.e-r.p.e<11.5);
  if(orb==='Cu 2p'&&r.p.e>929&&r.p.e<937){
    if(sat.length)parts.push('高 BE 侧 '+peakNumbers(sat)+' eV 的结构与 Cu(II) 电荷转移振激相容。Cu(0) 与 Cu(II) 的 α′ 可重叠，需联查主线和损失谱。');
    else if(r.dalpha!=null&&Math.abs(r.dalpha)>1)parts.push('α′ 变化明显，提示弛豫或屏蔽不同。约 1849 eV 支持 Cu(I) 氧化物候选，约 1851 eV 仍须区分金属与 Cu(II)。');
    else parts.push('Cu(0) 与 Cu(I) 主峰接近，不能凭小幅峰移区分，振激结构和已有的俄歇线形可提供独立证据。');
  }
  if(['Fe 2p','Ni 2p'].includes(orb)&&r.p.e>=windowsBE[orb][0]&&r.p.e<=windowsBE[orb][1]){
    if(sat.length)parts.push('高 BE 侧距主峰 '+sat.map(q=>fmt(q.e-r.p.e)).join('、')+' eV，核查配体电荷转移卫星与能量损失。');
    parts.push(orb==='Fe 2p'?'Fe 2p 的交换多重态、Fe(II)/Fe(III) 包络重叠均可改变峰顶和宽度。请与整套标准谱对照。':'Ni 2p 的金属能损、不同屏蔽末态和氧化物卫星会重分配谱重。不能按单个峰顶定价态。');
    parts.push(reviewLines11(photonEnergy(r.s),[['O 1s',531]]));
  }
  if(orb==='Mn 2p'){
    parts.push('Mn 2p 重叠多重态可改变包络峰顶。'+(Math.abs(r.de)<Math.max(r.s.trace.step,base.s.trace.step)?'峰移小于一个采样步长，复测前不解释微小方向。':reviewLines11(photonEnergy(r.s),cautionReviews[orb])));
  }
  if(orb==='Co 2p')parts.push('检查氧配位、交换多重态、末态屏蔽和 Ba 3d 干扰。'+(sat.length?'高 BE 侧 '+peakNumbers(sat)+' eV 可能含电荷转移卫星。':'未解析到独立卫星不说明不存在氧化物。'));
  if(orb==='Pd 3d')parts.push('氧配位与金属屏蔽变化均可影响主峰。比较双支间距并检查非对称拖尾和 X 射线诱导还原。');
  if(orb==='O 1s')parts.push('区分晶格氧、羟基、吸附物及气相 O₂，不能由高 BE 肩部单独定量氧空位。');
  if(!parts.length)parts.push('目前仅记录数值差异，需用同条件重复扫描估计可分辨变化。');
  return parts.join('');
}

function seriesPlot(t){
  const live=t.rows.filter(r=>r.p);
  if(live.length<2)return para('有效谱不足两条，未绘制叠图。','flag');
  const low=Math.max(...live.map(r=>r.s.trace.x[0])),high=Math.min(...live.map(r=>r.s.trace.x.at(-1)));
  if(!(high>low)||live.some(r=>r.p.e<low||r.p.e>high))return para('共同能量范围未覆盖所有有效峰，未绘制叠图。','flag');
  const X=e=>(58+662*(high-e)/(high-low)).toFixed(2);
  const Y=v=>(222-185*v).toFixed(2);
  const label=(x,y,text,fill='#405568',anchor='middle')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" font-family="sans-serif" font-size="13" fill="'+fill+'">'+html(text)+'</text>';
  let graph='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 762 296" width="762" height="296" style="width:100%;height:auto" role="img" aria-label="'+html(t.orb)+' 共同区间净谱叠图"><defs><clipPath id="clip'+orbitals.indexOf(t.orb)+'"><rect x="57" y="24" width="664" height="220"/></clipPath></defs><rect width="762" height="296" rx="9" fill="#f6fafb"/>';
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
  return '<div class="stackPlot">'+graph+'</svg><div>'+legend+'</div></div>'+para('共同区间内各净谱按自身最大值归一，圆点为跟踪峰。未按峰顶平移。负值低于 −0.12 的部分截去，强度不能用于比较含量。','mini');
}
function seriesSection(t){
  const {orb,c,rows,base}=t;
  let out='<section class="track"><h3>'+html(orb)+'　·　'+(c.lo==null?'全区显著度最高峰':fmt(c.lo)+' – '+fmt(c.hi)+' eV')+'</h3>';
  const flagged=rows.filter(r=>r.flagE||r.flagW).map(r=>groupTag(r.g));
  out+=para('以 '+(base?groupTag(base.g):'已移除样品')+' 为基准。'+(t.confirmed?'已确认同支及采集可比性，仍检查各谱。':c.confirmed?'设置已变更，需重新确认。':'可比性尚未确认，差值仅作描述。')+' ΔBE / Δ宽度复核阈值分别为 '+fmt(c.be)+' / '+fmt(c.w)+' eV。'+(flagged.length?' 超阈值样品 '+flagged.join('、')+'。':''),'readout');
  out+=seriesPlot(t);
  out+=reportTable(['编号','峰顶 BE','ΔBE','宽度 W','ΔW','Δ不对称','较前 ΔBE / ΔW','判读'],rows.map((r,i)=>['S'+(i+1),fmt(r.p?.e,3),signed(r.de),fmt(r.p?.width,3),signed(r.dw),signed(r.da),signed(r.stepE)+' / '+signed(r.stepW),r.status]));
  const hist=rows.map((r,j)=>Number.isFinite(r.historyStep)?'S'+j+' → S'+(j+1)+' 的 ΔBE 从 '+signed(r.stepE)+' 变为 '+signed(r.historyStep)+' eV'+(r.historyStep*r.stepE<0?'（方向反转）':''):'').filter(Boolean);
  if(hist.length)out+=para('能标敏感性　若以文件记录的 BE ADD 替换相应平移，且仍跟踪同一个峰顶，'+hist.join('，')+'。只作假设复核，不修改数据。确认历史处理是否已应用后再判断方向。','flag');
  const sens=rows.filter(r=>Number.isFinite(r.bgE));
  if(sens.length)out+=para('背景敏感性　改用 '+sens[0].altBg+' 并重新寻峰后，ΔBE 和 ΔW 分别改变 '+sens.map(r=>groupTag(r.g)+'（'+signed(r.bgE)+'，'+signed(r.bgW)+'）').join('、')+' eV。这是两种处理的差值，不代表全部测量不确定度。','mini');
  if(rows.some(r=>r.aug)){
    out+='<h4>'+html(orb)+' 与 '+html(augerGroups[orb][0])+' 联合复核</h4>'+reportTable(['样品','俄歇动能','α′ / eV','Δα′ / eV','俄歇复核'],rows.map((r,i)=>['S'+(i+1),fmt(r.aug?.ke,3),fmt(r.aug?.alpha,3),signed(r.dalpha),r.aug?.issue||(r.aug?'核实同点、同能标':'未配对')]));
    out+=para('α′ = BE(主支) + KE(对应俄歇线)，按同一组谱的主极大值估计。多通道须人工核实跃迁，特别是 Ag MNN。均匀、稳定荷电的相反位移可抵消，差分荷电、不同采样深度及错选俄歇线仍会干扰。H 218 · F 54 · T 48 · R1 表 1。','mini');
  }
  for(const [i,r] of rows.entries()){
    if(!r.p){out+=para('S'+(i+1)+'　'+r.block+'，未作为有效谱参与本轨道比较。','flag');continue;}
    if(r.why.length)out+=para('S'+(i+1)+'　'+r.why.join('，')+'。','flag');
    if(!r.changes)continue;
    out+=para('S'+(i+1)+' 对 '+groupTag(base.g)+'　'+seriesMeaning(t,r));
    const moved=r.changes.matched.filter(({p,q})=>Math.abs(p.e-q.e)>=.5||Math.abs(p.width-q.width)>=.3);
    if(moved.length)out+=para('同主峰相对间距配对的次峰　'+moved.slice(0,6).map(({p,q})=>fmt(q.e)+' → '+fmt(p.e)+' eV，ΔW '+signed(p.width-q.width)).join('。')+'。','mini');
  }
  const first=base?.p?base:rows.find(r=>r.p);
  if(first)out+=para('复核路径　'+(orb==='Cu 2p'?'对照两支卫星形状，排查金属等离激元损失及差分荷电。T 41–48 · F 54':orbitalAdvice(orb,first.s,first.p)),'mini');
  if(['Cu 2p','Fe 2p','Ni 2p','Co 2p','Mn 2p','Cr 2p'].includes(orb))out+=para('金属拖尾、卫星和多重态会偏离对称伪 Voigt 模型。检查整段残差和标准谱，切勿把每个拟合分量当作独立价态或按其面积报告价态分数。P 106 · B 145–147 · T 41–45','flag');
  return out+'</section>';
}
function seriesIntro(){
  return para('按所列顺序比较。差值为本样品减基准或前一样品，单位 eV。W 为观测包络的半显著度宽度，不等于分峰 FWHM。不对称为（高 BE 半宽 − 低 BE 半宽）/ W。窗口内按显著度选峰，重叠组分占比改变也能移动峰顶。')+
    para('机制均为待验证假设。先排除能标、荷电、仪器分辨率与背景差异。0.50 eV 峰移、0.30 eV 宽度差及 0.12 不对称变化仅用于展开提示。两种背景下的峰移差达到 0.15 eV 或宽度差达到 0.30 eV 时另作提醒。次峰按相对主峰的间距在共有范围内配对，容差取 0.50 eV 和两倍较大步长的较大值。未配对可能来自位移、合并或低于阈值，不能据此断定生成或消失。','mini');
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
      const note=!same?'分区平移或参照约束，先复核零点':!verified||!limit?'仅描述，需复核共同参照':Math.abs(delta)>limit?'超过两项复核线之和，检查局域变化':'未超两项复核线之和';
      rows.push([groupTag(a.g)+' → '+groupTag(b.g),u.orb+' − '+v.orb,signed(b.stepE),signed(d.stepE),signed(delta),note]);
    }
  }
  if(!rows.length)return '';
  return '<h3>相邻样品的跨元素峰间距</h3>'+reportTable(['顺序','轨道 A − B','ΔA','ΔB','ΔA − ΔB / eV','复核'],rows)+
    para('若同一样品的两个谱区共用稳定零点，共同的刚性荷电位移在间距差中抵消。两条线反向移动时，仅靠共同平移无法解释。请先排查分时采集漂移、差分荷电、峰顶切换及气相重叠，再考虑配位与局域电势变化。H 218 · F 426 · T 116–123','mini');
}
function seriesReport(){
  if(!series.enabled||sampleGroups().length<2)return '';
  const tracks=seriesTracks();
  return '<h2>系列对比　·　变化与物理解释</h2>'+reportTable(['编号','样品或状态','条件与先验信息','谱区数'],sampleGroups().map((g,i)=>['S'+(i+1),groupLabel(g),series.notes[g]||'—',files.filter(s=>groupKey(s)===g).length]))+
    seriesIntro()+pairedSpacing(tracks)+(tracks.length?tracks.map(seriesSection).join(''):para('暂无可比较的共同轨道，请补充独立窄谱并核实轨道。'));
}
function seriesCSV(){
  const tracks=seriesTracks();if(!tracks.length)throw Error('请先导入至少两个样品的同轨道窄谱。');
  const rows=[['编号','样品','条件','轨道','基准样品','跟踪下界','跟踪上界','峰顶BE_eV','宽度_eV','不对称','相对基准ΔBE','Δ宽度','Δ不对称','较前ΔBE','较前Δ宽度','Auger_KE','修正俄歇参数','Δα','BE阈值','宽度阈值','可比性确认','判读','复核项','新增候选','未再配对','次峰配对原→现BE与ΔW','可能机制','原始谱区','能轴平移','背景','通能','步长','替代背景','更换背景引起的ΔBE改变','更换背景引起的ΔW改变','采用文件平移假设下较前ΔBE','负面积占正面积百分比']];
  for(const t of tracks)for(const r of t.rows)rows.push([groupTag(r.g),groupLabel(r.g),series.notes[r.g],t.orb,groupLabel(t.c.ref),t.c.lo,t.c.hi,r.p?.e,r.p?.width,r.p?.asym,r.de,r.dw,r.da,r.stepE,r.stepW,r.aug?.ke,r.aug?.alpha,r.dalpha,t.c.be,t.c.w,t.confirmed?'是':'否',r.status,r.why?.join('，'),r.changes&&peakNumbers(r.changes.added),r.changes&&peakNumbers(r.changes.lost),r.changes?.matched.map(({p,q})=>fmt(q.e)+'→'+fmt(p.e)+' ΔW '+signed(p.width-q.width)).join('，'),seriesMeaning(t,r),r.s?.data.name,r.s?.cfg.shift,r.s?.trace.actualBg,r.s?.data.meta?.pass,r.s?.trace.step,r.altBg,r.bgE,r.bgW,r.historyStep,r.s?.trace.balance?.percent]);
  csv('series',rows);
}
function seriesPanel(s){
  const keys=sampleGroups(),orbs=seriesOrbs();
  const orb=orbs.includes(series.orb)?series.orb:seriesTracks()[0]?.orb||orbs[0];
  let out='<div class="titleRow"><h3>系列对比 · '+keys.length+' 个样品</h3><div class="inline"><button id="showComparison" class="primary">多谱图对比与差谱</button><button id="seriesExport">导出差异 CSV</button><button id="seriesReport">预览报告</button></div></div>'+
    para('导入时选“新建系列”或“向系列添加新样品”。同一样品的多条窄谱可用“添加到当前样品”。核实下表的分组与顺序，报告会列出所有共有轨道。','mini');
  out+=table(['顺序','名称与条件','已导入谱区'],keys.map((g,i)=>'<tr><td>S'+(i+1)+' <button data-up="'+i+'" '+(!i?'disabled':'')+' aria-label="向前移">↑</button> <button data-down="'+i+'" '+(i===keys.length-1?'disabled':'')+' aria-label="向后移">↓</button></td><td><b>'+html(groupLabel(g))+'</b><br><input class="stateNote" maxlength="1000" id="state'+i+'" placeholder="条件、组成或处理步骤" value="'+html(series.notes[g]||'')+'"></td><td>'+files.filter(f=>groupKey(f)===g).map(f=>'<button data-pick="'+files.indexOf(f)+'">'+html(f.data.meta?.auger?f.data.label:f.cfg.mode==='survey'?'全谱':displayedModelOrb(f)||(f.cfg.guessed?blockedPresetLabel:'未定'))+'</button>').join(' ')+'</td></tr>'));
  out+='<div class="inline"><button id="saveStates">保存条件</button><button id="useForSeries">将当前谱区移至</button><input id="moveName" maxlength="480" list="knownGroups" value="'+html(s.group)+'"><datalist id="knownGroups">'+keys.filter(g=>g.slice(0,2)===groupKey(s).slice(0,2)).map(g=>'<option value="'+html(g.slice(2))+'"></option>').join('')+'</datalist></div>'+para('单击谱区按钮选择当前谱。填写已有名称可合并分组，填写新名称则拆出一组。移组后复核原有定量和关注峰。','mini');
  if(!orb||keys.length<2)return out+para('再导入同轨道的独立窄谱，并确认各谱区的轨道标签。全谱、截取区及俄歇谱不参与芯能级追踪。','flag');
  const t=seriesTrack(orb),c=t.c;
  const num=(id,label,v)=>'<label>'+label+'<input type="number" id="'+id+'" step="any" placeholder="未设" value="'+html(v??'')+'"></label>';
  out+='<div class="trackForm"><label>跟踪轨道<select id="trackOrb">'+choices(orbs.map(o=>[o,o]),orb)+'</select></label><label>基准样品<select id="trackRef">'+choices([...(!keys.includes(c.ref)?[['','请重新选择']]:[]),...keys.map((g,i)=>[g,'S'+(i+1)+'　'+groupLabel(g)])],c.ref)+'</select></label>'+
    num('trackLo','下界 / eV',c.lo)+num('trackHi','上界 / eV',c.hi)+num('trackE','峰移复核线 / eV',c.be)+num('trackW','宽度复核线 / eV',c.w)+'</div>'+
    '<div class="inline"><label><input type="checkbox" id="trackOK" '+(t.confirmed?'checked':'')+'> 已核实同一分支、共同能标及采集可比性</label><button id="trackSave" class="primary">保存并比较</button><button id="trackReset">恢复默认窗口</button></div>'+
    para('上下界同时留空可跟踪全区最显著峰。阈值请依据重复性及能标误差填写。切换轨道前先保存。','mini')+
    seriesSection(t)+pairedSpacing(seriesTracks())+'<details><summary>比较方法与限制</summary>'+seriesIntro()+'</details>';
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
    if(!name)throw Error('请输入目标样品名称。');
    if(name!==s.group){s.group=name;s.quant=false;s.rsf=null;invalidateSeries();}
  }
  if(el.id==='showComparison')return cmpOpen();
  if(el.id==='seriesExport')return seriesCSV();
  if(el.id==='seriesReport')return openReport();
  if(el.id==='trackReset')delete series.tracks[$('trackOrb').value];
  if(el.id==='trackSave'){
    const orb=$('trackOrb').value,ref=$('trackRef').value,n=id=>$(id).value.trim()?number(id):null;
    const lo=n('trackLo'),hi=n('trackHi'),be=n('trackE'),w=n('trackW');
    if(!keys.includes(ref)||(lo==null)!==(hi==null)||lo!=null&&lo>=hi||[be,w].some(v=>v!=null&&v<=0))throw Error('请核对基准、窗口上下界及正的复核阈值。');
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

