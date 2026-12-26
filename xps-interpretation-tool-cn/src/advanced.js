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
  if(sources.some(s=>!s||!jEligible(s)||s.cfg.orb!==plan.orb))throw Error('请重新选择同轨道窄谱。');
  const res=jointFit(rows.map((r,i)=>({...r,x:sources[i].trace.x,y:sources[i].trace.y})),plan.o);
  if(sources.some(s=>s.cfg.useTransmission))res.warnings.push('逐点传输校正已用于 '+sources.filter(s=>s.cfg.useTransmission).map(s=>s.data.name).join('、')+'。比较多谱时核对强度口径。');
  if(rows.some(r=>r.terms.some(t=>t.Gi!=null)))res.warnings.push('有效 G 包含仪器、环境分布等展宽，不能直接视作仪器分辨率。绑定 γ 是待检验假设。');
  if(rows.some(r=>r.terms.some(t=>t.extra)))res.warnings.push('附加结构仅描述未解释信号。活动 Shirley 积分包含它，不将其列为独立化学态或用于位移比较。');
  for(const [i,source] of sources.entries()){
    const s=res.spectra[i];
    const evidence=!source.cfg.guessed&&spacingNotice(source.trace,source.cfg.orb);
    if(evidence)res.warnings.push(evidence);
    if(displayedModelOrb(source)==='Ce 3d'){
      const complete=ceriumPattern(source.trace);
      if(!complete||complete.extra.length||s.components.reduce((n,p)=>n+(p.split?2:1),0)<6)
        res.warnings.push('Ce 3d 的六线证据或模型覆盖不足，需复核其他末态贡献和测量范围。');
      res.warnings.push('Ce 3d 组分是不同屏蔽末态的候选。峰面积占比不能直接作为 Ce³⁺ / Ce⁴⁺ 价态比例。');
    }
    s.feature=jResidualFeature(s);
    const fixedA=rows.filter(r=>r.use)[i].terms.flatMap((p,j)=>p.lockAlpha?['#'+(j+1)+' = '+p.a]:[]);
    if(fixedA.length)res.warnings.push('谱'+(i+1)+' 单独固定 α　'+fixedA.join('，')+'。请与放开约束的拟合比较。');
    if(displayedModelOrb(source)==='W 4f'&&s.components.some(c=>c.extra&&c.e>35&&c.e<40))
      res.warnings.push('W 4f 的高 BE 附加结构与 W 5p₃/₂、损失或部分氧化钨信号可能重叠。单个附加峰无法确定氧化态，也不能据此定量。');
    if(s.feature)res.warnings.push('谱'+(i+1)+'　'+fmt(s.feature.e,2)+' eV 附近有连续正残差。先核对背景和邻近谱线，再试算附加结构。');
    for(const note of source.data.warnings)if(note.includes('逐点相同'))res.warnings.push(note);
    if(sources.slice(0,i).some(b=>b.data.x.length===source.data.x.length&&b.data.x.every((x,j)=>x===source.data.x[j]&&b.data.y[j]===source.data.y[j]))){
      res.warnings.push('检测到跨谱原始数值完全相同，独立性无法成立。仅展示拟合值，暂停区间。');
      res.cov=null;
      for(const p of [...res.stats,...res.contrasts])p.se=p.lower=p.upper=null;
    }
  }
  if(sources.some(s=>s.cfg.guessed))res.warnings.push('存在自动建议的轨道，先人工核实谱区。');
  if(sources.some(s=>s.trace.failed))res.warnings.push('基础背景未求解，联合模型使用输入强度，请核实初值。');
  if(rows.length>1){
    const conditions=sources.map(s=>[s.data.meta?.pass,s.data.meta?.photon]);
    if(conditions.some(a=>a.some(z=>!Number.isFinite(z)))||new Set(conditions.map(String)).size>1)
      res.warnings.push('通能或光源不同或未知，确认仪器响应后再共享高斯宽度。');
    if(new Set(sources.map(s=>s.cfg.shift)).size>1)res.warnings.push('各谱平移量不一致，核查能标。');
    if(rows.some(r=>r.terms.length!==rows[0].terms.length||r.terms.some((t,j)=>!!t.split!==!!rows[0].terms[j]?.split)))
      res.warnings.push('组分数量或分支不同，核对相同编号是否代表可比较的峰。');
    if(new Set(sources.map(groupKey)).size<rows.length)res.warnings.push('包含同组谱区，不能视作相互独立的样品。');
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
  const bad=()=>{throw Error('项目中的联合拟合参数不完整或无效。');};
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
const jModeText={local:'逐谱',shared:'共享',fixed:'固定',linked:'同主支',within:'同谱共用 Δ'};
const jModeLabel={e:'中心 E₀',g:'主支 γ',g2:'伴支 γ',a:'不对称 α',G:'高斯 G',split:'双峰分裂',ratio:'主伴系数比',B:'损失强度 B',C:'损失尺度 C',K:'阶跃系数 k'};
const jBgText={tougaard:'Tougaard',active:'活动 Shirley',activeLine:'活动 Shirley + 直线',linear:'线性',constant:'常量'};
const jWeightText={range:'按各谱极差缩放',raw:'各点等权',noise:'按各谱噪声 σ 缩放'};
function jointPanel(){
  const orbs=[...new Set(files.filter(jEligible).map(s=>s.cfg.orb))];
  if(!orbs.length)return '<h3>联合拟合</h3>'+para('请先在基础页指定轨道。需要至少 16 点、无缺口的独立窄谱，请排除全谱截取、俄歇和价带。');
  if(!jAvailable())jointState=jCreate(orbs.includes(current().cfg.orb)?current().cfg.orb:orbs[0]);
  const {rows,o,orb,result}=jointState;
  const pick=(k,label,items)=>'<label>'+label+'<select data-jo="'+k+'">'+choices(Object.entries(items),String(o[k]))+'</select></label>';
  const field=(k,v,i=-1,j=-1)=>'<input type="number" step="any" aria-label="'+html(jModeLabel[k]||k)+'" data-jn="'+k+'" data-ri="'+i+'" data-tj="'+j+'" value="'+html(v)+'">';
  const tg=o.bg==='tougaard',noise=o.weight==='noise';
  let out='<div class="titleRow"><h3>联合拟合　·　DS ⊗ Gaussian</h3><div class="inline"><select id="jointOrb" aria-label="联合轨道">'+choices(orbs.map(v=>[v,jointOrbLabel(v)]),orb)+'</select><button id="jReset">重置初值</button></div></div>'+
    para('选择一条或多条同轨道窄谱。各谱沿用当前能窗、平移和输入强度，直接拟合峰与背景。独立于基础分峰和定量。切换轨道会重置本页，请先保存项目。','mini')+
    '<div class="jBox"><h4>01　数据与初值</h4>'+table(['参与','样品与谱区','BE 范围 / eV','高斯 G',...(tg?['B','C']:activeStep(o)?['k / eV⁻¹']:[]),...(noise?['噪声 σ']:[])],rows.map((r,i)=>{
      const s=files.find(v=>v.id===r.id);
      return '<tr><td><input type="checkbox" aria-label="参与拟合" data-ju="'+i+'" '+(r.use?'checked':'')+'></td><td>'+html(jLabel(s))+'</td><td>'+fmt(s.trace.x[0])+' – '+fmt(s.trace.x.at(-1))+'</td>'+
      ['G',...(tg?['B','C']:activeStep(o)?['K']:[]),...(noise?['noise']:[])].map(k=>'<td>'+field(k,r[k],i)+'</td>').join('')+'</tr>';
    }))+
    para('表中第一条勾选谱为差值参照。要联合约束多谱，请将至少一项可比参数设为共享。共享参数使用首个参与者的初值，各谱同编号组分相互对应。通常从最强峰开始。Ce 3d 六线独立吻合时提议三组双峰。仅据间距生成的初值需核对能标。','mini');
  if(jointOrbLabel(orb,rows)==='Ce 3d')out+=para('Ce 3d 的三组双峰以 18.6 eV 和主伴比 1.5 为试算约束。可用「从基础峰表重建初值」对照独立峰，不从拟合优度推算价态比例。','flag');
  if(jointOrbLabel(orb,rows)==='W 4f')out+=para('若已知是金属，试用「金属双峰初值」。高 BE 侧另有 W 5p₃/₂、损失或氧化物的可能。可对附加结构单独锁定 α 为零后比较。','mini');
  let seq=0;
  const widthMenu=(p,i,j)=>!j?'主组':'<select data-jwidth="'+i+'" data-tj="'+j+'" aria-label="组内峰宽约束">'+choices([['local','独立 γ'],['tie','同 γ'],['eff','同 γ · 分设 G']],p.Gi!=null?'eff':p.tieG?'tie':'local')+'</select>';
  const terms=rows.flatMap((r,i)=>{
    if(!r.use)return [];
    seq++;
    return r.terms.map((p,j)=>'<tr><td>谱 '+seq+' · #'+(j+1)+'</td>'+['e','g','a','split','ratio',...(o.g2!=='linked'?['g2']:[])].map(k=>'<td>'+(k==='g'&&p.tieG?'同 #1':field(k,p[k],i,j))+'</td>').join('')+
      '<td>'+widthMenu(p,i,j)+'</td><td>'+(p.Gi!=null?field('Gi',p.Gi,i,j):'同谱')+'</td>'+
      '<td>'+(j?'<input type="checkbox" aria-label="附加结构" data-jextra="'+i+'" data-tj="'+j+'" '+(p.extra?'checked':'')+'>':'—')+'</td>'+
      '<td><input type="checkbox" aria-label="锁定该组分 α" data-jalpha="'+i+'" data-tj="'+j+'" '+(p.lockAlpha?'checked':'')+'></td>'+
      '<td><input type="checkbox" aria-label="锁定该组分分裂" data-jlock="'+i+'" data-tj="'+j+'" '+(p.lockSplit?'checked':'')+'></td><td>'+(j===0?'<button data-jadd="'+i+'">＋ 组分</button>':'<button data-jdel="'+i+'" data-tj="'+j+'">移除</button>')+'</td></tr>');
  });
  out+=table(['谱 · 组','E₀','γ 半宽','α','分裂','主 / 伴',...(o.g2!=='linked'?['伴支 γ']:[]),'同谱宽度','有效 G','附加','锁 α','锁分裂',''],terms)+
    '<div class="inline"><button id="jBasis">从基础峰表重建初值</button><span class="mini">将替换参与谱的当前组分，请先核对基础峰表。</span></div>'+
    para('同 γ 将主支寿命半宽绑定到同谱 #1。分设 G 可在此约束下拟合不同的有效高斯展宽。附加结构用于检验损失峰或重叠，排除出峰位差。','mini')+
    para('分裂 0 表示单峰，勾选锁分裂可单独固定该组。双峰分裂设「同谱共用 Δ」时，每条谱的未锁双峰共用一个分裂，边界取交集。仅在物理上可比较时使用。γ、G、能量及分裂单位均为 eV。γ 是寿命半宽，G 为高斯 FWHM。α 默认固定为 0（Voigt），金属可尝试放开。逐组「锁 α」沿用该组数值，优先于全谱共享或自由设置。','mini')+'</div>'+
    '<div class="jBox"><h4>02　物理约束与背景</h4><div class="trackForm">'+pick('bg','背景',jBgText)+(tg?pick('lossBase','损失积分输入',{edge:'扣低 BE 平台',raw:'原强度 · 含平台'}):'')+
    Object.keys(jModeLabel).filter(k=>jExposed(o,k)).map(k=>pick(k,jModeLabel[k],Object.fromEntries(Object.entries(jModeText).filter(([v])=>(v!=='linked'||k==='g2')&&(v!=='within'||k==='split'))))).join('')+
    pick('weight','权重',jWeightText)+pick('starts','初值搜索',{1:'单次',3:'3 组初值',5:'5 组初值',7:'7 组初值'})+'</div>'+
    '<div class="trackForm">'+[['drift','中心 ± eV'],['dsplit','分裂 ± eV'],...(tg?[['cp','C′ 固定'],['D','D 固定 / eV²'],['threshold','损失阈值 T₀ / eV'],...(o.lossBase==='raw'?[['extend','低 BE 延拓 / eV']]:[])]:[]),['lag','协方差滞后 / 点']].map(([k,t])=>'<label>'+t+field(k,o[k])+'</label>').join('')+'</div>'+
    (tg?para((o.lossBase==='edge'?'先减低 BE 端前 5 点均值。需平坦无峰，平台延拓净贡献为零。':'包含低端平台，延拓可引入额外斜坡。')+' T₀ 默认 0，只有独立损失谱证据时再设非零值。','mini'):'')+
    '<details class="inspect"><summary>模型定义、范围与不确定度</summary>'+jMethod(o)+para('γ 为 0.02–5，G 为 0.03–5（固定可取 0），α 为 0–0.45，B 为 0–100000，C 为 10–100000 eV²。延拓 0–250 eV。滞后 −1 为经典协方差，0–30 为谱内 HAC。1–12 条谱，每条 16–4096 点、最多 8 组峰。')+'</details></div>'+
    '<div class="inline jRun"><button class="primary" id="jRun">开始联合拟合</button><button id="jMetal">金属双峰初值</button><button id="jSym">固定 α 为 0</button><span id="jMsg" class="mini">'+(result?'已计算':'待拟合')+'</span></div><div id="jOutput">'+(result?jResults(jointState):'')+'</div>';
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
  if($('jMsg'))$('jMsg').textContent='参数已变更，请重新拟合';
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
    if(!f||r.terms.length>=8)throw Error('无可用候选或本谱组分已满。');
    r.terms.push({e:+f.e.toFixed(6),g:+f.g.toFixed(4),g2:.32,split:0,ratio:2,a:0,extra:true});
    P.result=null;renderPanel();$('jBasis')?.scrollIntoView?.({block:'center'});return;
  }
  if(el.id==='jBasis'){
    const changes=P.rows.filter(r=>r.use).map(r=>{
      const s=files.find(f=>f.id===r.id),main=jNewLine(s);
      if(!s.initial.length)throw Error('基础峰表为空，请先寻峰或手动添加初值。');
      const data=s.initial.map(t=>({...main,e:+t.e.toFixed(6),split:t.split,ratio:t.ratio||2}));
      data.sort((a,b)=>Number(Math.abs(b.e-main.e)<.15)-Number(Math.abs(a.e-main.e)<.15));
      return {r,data};
    });
    for(const {r,data} of changes)r.terms=data;
  }
  if(d.jadd!=null&&P.rows[+d.jadd].terms.length>=8)throw Error('每条谱最多 8 组峰。');
  P.result=null;
  if(el.id==='jRun'){
    $('jOutput').innerHTML='';$('jMsg').textContent='待核对输入';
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
  let plot='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 792 367" width="792" height="367" role="img" aria-label="联合拟合与残差" style="width:100%;height:auto;display:block;background:white"><rect width="792" height="367" fill="white"/><g font-family="Arial,sans-serif" font-size="12" fill="#415663">';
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
const jCI=p=>p.se?jSig(p.lower)+' 至 '+jSig(p.upper):'—';
function jMethod(o){
  return para('DS(t) = Γ(1−α) Re[exp(iπα/2) (γ + it)^(α−1)] / π，t = BE − E₀。与单位面积高斯作卷积，数值积分至 ±7σ。正 α 向高 BE 拖尾，E₀ 与峰顶不同。α > 0 时全域积分发散，A 为系数，主伴之比是系数比。仅列分支窗内积分，不用于 RSF 定量。')+
    (o.bg==='tougaard'?para('背景 = 常数 + ∫ J(E′) B T / [(C + C′T²)² + D T²] dE′，T = BE − E′ > T₀。按真实步长积分。'+(o.lossBase==='edge'?'J 为各点强度减首 5 点均值。':'J 为原强度，延拓取首 5 点均值。')+'常数与峰同时求解。C′、D 指定，窄窗建议固定 C。'):'')+
    (activeStep(o)?para('活动 Shirley 背景随拟合峰同步更新。常数加 k 乘以从低结合能端到当前点的总峰积分，k 取 0–1 eV⁻¹。含直线时再加独立基线斜率。积分限于当前能窗。'):'')+
    para('多初值在同一边界内扰动自由参数，优先选择收敛且加权残差平方和最小的结果。各试算沿用相同初值组数。多峰和长谱会增加计算时间。')+
    para('参数区间为局部近似 95% Wald 区间。'+(o.lag<0?'经典协方差使用加权残差平方和 / 自由度。':'按谱分段的 Newey–West 协方差，Bartlett 权重，滞后 '+o.lag+' 点。')+'仅对自由参数和可比的 ΔE₀ 估计误差，峰顶、卷积宽度、积分及固定参数不另列区间。谱间假设独立，未包括能标漂移、样品重复性、背景选择等系统误差。残差成串时勿据此判定显著性。');
}
function jResults(plan,report=false){
  const {result:r,rows,orb}=plan,{o}=r,sel=rows.filter(v=>v.use),tg=o.bg==='tougaard';
  let out='<section class="jResults"><h3>联合拟合结果　·　'+html(jointOrbLabel(orb,rows))+'　·　'+r.spectra.length+' 条谱</h3>'+
    para((r.converged?'数值收敛':'未收敛')+'　'+r.N+' 点　'+r.n+' 个独立自由参数　自由度 '+r.df+'　加权残差平方和 '+jSig(r.initial)+' → '+jSig(r.loss)+'　归一化信息矩阵条件数 '+jSig(r.condition),'readout')+
    para(jBgText[o.bg]+' · '+jWeightText[o.weight]+(tg?' · C′ '+o.cp+' · D '+o.D+' eV² · T₀ '+o.threshold+' eV · '+(o.lossBase==='edge'?'扣低端平台':'原强度，延拓 '+o.extend+' eV'):'')+' · E₀ ±'+o.drift+' eV · 分裂 ±'+o.dsplit+' eV','mini')+
    para(Object.keys(jModes).filter(k=>jExposed(o,k)).map(k=>jModeLabel[k]+' '+jModeText[o[k]]).join('　·　'),'mini');
  if(!report)out+='<div class="inline"><button id="jTests">复核模型敏感性</button><button id="jCsv">参数与区间 CSV</button><button id="jCurve">分支曲线 CSV</button><button id="jCov" '+(r.cov?'':'disabled')+'>协方差 CSV</button><button id="jReport">分析报告</button></div>';
  if(r.warnings.length)out+='<div class="warnbox">'+r.warnings.map(v=>para(v,'flag')).join('')+'</div>';
  out+=para('表中中心 E₀ 与曲线峰顶分列。不确定度针对自由参数及其中心差。α > 0 时窗内面积依赖能量范围，勿直接用于定量。','mini');
  out+=jTrialTable(r)+jChecks(r)+jWindowText(r.windowTest);
  if(r.contrasts.length)out+='<h4>谱间差值　·　按组分编号对应</h4>'+reportTable(['谱 − 参照','组分','ΔE₀ / eV','标准误','约 95% 区间'],r.contrasts.map(p=>['谱 '+(p.i+1)+' − 谱 1','#'+(p.j+1),fmt(p.value,5),jSig(p.se),jCI(p)]))+
    para('差值方差含 −2 Cov(Eᵢ, E₁)。正值为向高结合能方向移动。先排除整体充电、能标及组分错配，再结合其他芯能级、屏蔽、配位与化学态分析。共享 E₀ 时不另行估算位移。','mini');
  for(const [i,s] of r.spectra.entries()){
    const source=files.find(f=>f.id===sel[i].id);
    out+='<div class="track"><h3>谱 '+(i+1)+'　'+html(jLabel(source))+'</h3>'+
      para(fmt(s.x[0],3)+' – '+fmt(s.x.at(-1),3)+' eV　平移 '+fmt(source.cfg.shift,3)+' eV　R² '+fmt(s.r2,6)+'　RMSE '+jSig(s.rmse)+'　DW '+fmt(s.dw,3)+'　G '+fmt(s.G,4)+' eV　常数 '+jSig(s.off)+(s.K!=null?'　k '+jSig(s.K)+' eV⁻¹':'')+(tg?'　B '+jSig(s.B)+'　C '+jSig(s.C):s.slope!=null?'　斜率 '+jSig(s.slope):''))+
      '<div class="jLegend">深蓝　输入　　青绿　联合模型　　橙色　背景　　紫虚线　各支加背景　　红色　残差</div>'+jPlot(s)+
      (report?'':'<div class="inline"><button data-jsvg="'+i+'">导出该谱 SVG</button>'+(s.feature&&s.components.length<8?'<button data-jfeature="'+i+'">将 '+fmt(s.feature.e,2)+' eV 残差候选加入初值</button>':'')+'</div>')+
      reportTable(['组分','E₀ / eV','峰顶 / eV','FWHM','γ','有效 G','α','A','窗内面积'],s.components.flatMap((c,j)=>[c.primary,c.mate].filter(Boolean).map((p,k)=>['#'+(j+1)+(k?' 伴':' 主')+(c.extra?' · 附加':'')+(c.tieG?' · 同 γ':''),fmt(p.e,4),fmt(p.apex,4),fmt(p.w,4),fmt(k?c.g2:c.g,4),fmt(c.effective,4),fmt(c.a,4),jSig(k?c.amp/c.ratio:c.amp),jSig(p.area)])))+
      para(s.components.map((c,j)=>c.split?'#'+(j+1)+' 分裂 '+fmt(c.split,4)+(sel[i].terms[j].lockSplit?' eV 固定':' eV')+' · 主伴系数比 '+fmt(c.ratio,4):'#'+(j+1)+' 单峰').join('　'),'mini')+
      sampleEvidence(source).map(v=>para(v,'mini')).join('')+jChemicalContext(source,s)+'</div>';
  }
  out+='<h4>自由参数与不确定度</h4>'+reportTable(['参数','初值','估计','标准误','约 95% 区间'],r.stats.map(p=>[p.label+(p.bound?' · 触边':''),jSig(p.start),jSig(p.value),jSig(p.se),jCI(p)]))+jMethod(o);
  if(report)out+=para('本节各峰为独立联合模型结果。其余关注峰、系列与面积结果沿用基础模型。','flag');
  return out+'</section>';
}
function jointReport(){
  return jAvailable()&&jointState.result?'<h2>联合拟合与参数不确定度</h2>'+jResults(jointState,true):'';
}
function jointExport(key,plan){
  const r=plan.result;if(!r)return;
  const names=r.stats.map(p=>p.label),sel=plan.rows.filter(v=>v.use);
  if(key==='jCov'&&r.cov)return csv('联合协方差',[['协方差',...names],...r.cov.map((row,i)=>[names[i],...row])]);
  if(key==='jCsv')return csv('联合参数',[
    ['轨道',jointOrbLabel(plan.orb,plan.rows),'背景',jBgText[r.o.bg],'权重',jWeightText[r.o.weight],'滞后',r.o.lag,'收敛',r.converged?'是':'否'],
    ...(r.o.bg==='tougaard'?[['积分输入',r.o.lossBase,'T0/eV',r.o.threshold,'延拓/eV',r.o.lossBase==='raw'?r.o.extend:0,"C'",r.o.cp,'D',r.o.D]]:[]),
    ['加权残差平方和',r.loss,'BIC',r.info.bic,'AICc',r.info.aicc,'选用初值',r.selected],
    ['初值序号','收敛','初始目标','最终目标','迭代','自由中心值'],
    ...r.trials.map(t=>[t.id,t.ok?'是':'否',t.initial,t.loss,t.iter,...t.centers]),
    ...sel.map((v,i)=>['谱 '+(i+1),jLabel(files.find(f=>f.id===v.id))]),...r.warnings.map(t=>['注意',t]),
    ...(r.checks?[['对照模型','谱','ΔE₀','新峰顶','新谱间差','R2','DW','ΔBIC','ΔAICc','检查'],...r.checks.map(p=>[p.name,p.i<0?'—':p.i+1,p.delta,p.apex,p.shift,p.r2,p.dw,p.bic,p.aicc,p.flag])]:[]),
    ...(r.windowTest&&!r.windowTest.error?[['局部窗口下限','上限','点数','中心','中心差','分裂差','DW','收敛'],[r.windowTest.low,r.windowTest.high,r.windowTest.n,r.windowTest.e,r.windowTest.delta,r.windowTest.dsplit,r.windowTest.dw,r.windowTest.ok?'是':'否']]:[]),
    ['参数','初值','估计','标准误','95%下限','95%上限','状态'],
    ...r.stats.map(p=>[p.label,p.start,p.value,p.se,p.lower,p.upper,p.bound?'触边':jModeText[p.mode]]),
    ...r.contrasts.map(p=>['ΔE₀ 谱'+(p.i+1)+'−1 #'+(p.j+1),null,p.value,p.se,p.lower,p.upper]),
    ['谱','组分','E0','峰顶','FWHM','γ','α','A','窗口积分','G','B','C','分裂','主伴系数比','k_eV^-1','常数','斜率','角色','同组γ','有效G'],
    ...r.spectra.flatMap((s,i)=>s.components.flatMap((c,j)=>[c.primary,c.mate].filter(Boolean).map((p,k)=>[i+1,(j+1)+(k?'伴':'主'),p.e,p.apex,p.w,k?c.g2:c.g,c.a,k?c.amp/c.ratio:c.amp,p.area,s.G,s.B,s.C,c.split,c.ratio,s.K,s.off,s.slope,c.extra?'附加':'主模型',c.tieG?'是':'否',c.effective])))]);
  if(key==='jCurve')csv('联合曲线',[['谱','名称','BE_eV','输入','背景','模型','残差',...Array.from({length:Math.max(...r.spectra.map(s=>s.components.length))},(_,i)=>['主'+(i+1),'伴'+(i+1)]).flat()],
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
          flag:!f.converged?'未收敛':!f.cov?'区间暂停':s.dw<1.3||s.dw>2.7?'残差相关':'检查残差'});
      }
    }catch(e){checks.push({name,i:-1,flag:e.message});}
  };
  if(o.bg!=='linear')variant('线性背景',{bg:'linear'});
  if(o.bg!=='active')variant('活动 Shirley',{bg:'active'});
  if(o.bg!=='activeLine')variant('活动 Shirley + 直线',{bg:'activeLine'});
  if(o.bg==='tougaard'){
    variant(o.lossBase==='edge'?'原强度 · 无延拓':'扣低端平台',{lossBase:o.lossBase==='edge'?'raw':'edge',extend:0});
    if(o.threshold)variant('无损失阈值',{threshold:0});
    if(o.lossBase==='raw')variant(o.extend?'无延拓':'延拓 30 eV',{extend:o.extend?0:30});
  }else variant('Tougaard',{bg:'tougaard'});
  if(o.a!=='fixed'||rows.some(r=>r.use&&r.terms.some(t=>t.a)))variant('对称 Voigt',{a:'fixed'},t=>t.a=0);
  else variant('α 逐谱自由',{a:'local'},t=>{if(!t.lockAlpha)t.a=.06;});
  if(rows.some(r=>r.use&&r.terms.some(t=>t.split)))variant(o.g2==='linked'?'伴支独立 γ':'伴支同 γ',{g2:o.g2==='linked'?'local':'linked'});
  if(result.spectra.length>1&&result.stats.some(p=>p.mode==='shared'))
    variant('解除共享',Object.fromEntries(Object.keys(jModes).filter(k=>o[k]==='shared').map(k=>[k,'local'])));
  if(o.split==='within'){
    variant('各组分裂独立',{split:'local'});
    variant('分裂固定初值',{split:'fixed'});
  }
  if(o.a!=='fixed'&&rows.some(r=>r.use&&r.terms.some(t=>t.lockAlpha)))variant('解除逐组 α 锁定',{},t=>t.lockAlpha=false);
  if(rows.some(r=>r.use&&r.terms.some(t=>t.split))&&o.ratio==='fixed')variant('主伴系数比自由',{ratio:'local'});
  if(rows.some(r=>r.use&&r.terms.some(t=>t.tieG)))variant('同谱共 G、各组 γ 独立',{},t=>{t.tieG=false;t.Gi=null;});
  if(rows.filter(r=>r.use).every(r=>r.terms.length>1))
    variant('移除各谱末组峰',{},null,rr=>{for(const row of rr)if(row.use)row.terms.pop();});
  result.checks=checks;result.windowTest=jWindowStress(plan);
}
function jChecks(r){
  if(!r.checks)return '';
  return '<h4>模型敏感性　·　每次只改一项</h4>'+reportTable(['对照模型','谱','ΔE₀','新峰顶','新谱间差','R²','DW','ΔBIC','ΔAICc','检查'],r.checks.map(p=>[p.name,p.i<0?'—':p.i+1,fmt(p.delta,5),fmt(p.apex,4),fmt(p.shift,5),fmt(p.r2,6),fmt(p.dw,3),fmt(p.bic,1),fmt(p.aicc,1),p.flag]))+
    para('Δ 为对照减当前。两项信息准则越低，拟合与复杂度的折中越好。仅在同数据同权重下比较。多谱共用一个总分。残差相关、参数触边或背景取自含噪观测时，仅作探索，不能证明某化学态存在。','mini')+
    para('仅列 #1 主支，ΔE₀ 是对照模型减当前模型，谱间差为对照模型下相对谱 1 的 E₀ 差，单位 eV。若模型选择引起的变化大于标准误，应优先报告模型依赖性。试算不替换当前模型。','mini');
}
function jTrialTable(r){
  let out=para('全局 BIC '+fmt(r.info.bic,2)+'　AICc '+fmt(r.info.aicc,2)+'　自由参数以外另计残差方差。','mini');
  if(r.trials.length<2)return out;
  out+='<h4>多初值检查</h4>'+para(r.trials.length+' 组中选用第 '+r.selected+' 组。'+r.near+' 组收敛且目标值在最优值的 1% 内，自由中心最大跨度 '+fmt(r.range,5)+' eV。','mini');
  out+=reportTable(['组','初始目标','最终目标','迭代','各自由 E₀ / eV','状态'],r.trials.map(t=>[t.id,jSig(t.initial),jSig(t.loss),t.iter,t.centers.map(v=>fmt(v,4)).join(' / ')||'固定',t.ok?(t.id===r.selected?'选用':'收敛'):'未收敛']));
  return out;
}
// Check spacings against independent observations in the same sample only.
function jChemicalContext(source,s){
  if(!displayedModelOrb(source))return '';
  if(source.cfg.orb==='Ce 3d'){
    const pairs=s.components.filter(c=>!c.extra&&c.split);
    const widths=pairs.map(c=>fmt(c.primary.w,2));
    return para('Ce 3d 的 5/2、3/2 两支分别含多个终态。'+(pairs.length===3?'三组主支宽度 '+widths.join('、')+' eV。固定分裂和系数比属于模型假设，需与独立组分对照。':'请与成对末态模型比较。')+'光束诱导还原、背景与电荷转移会共同影响峰形。','mini');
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
  const notes=['三组主峰的相对间距为 '+fmt(ether.e-aromatic.e,3)+'、'+fmt(ester.e-aromatic.e,3)+' eV。可检查 C–C/C–H、C–O 与 O–C=O 等环境，不能由此唯一识别聚合物。'];
  if(ox.length===1){
    const t=ox[0],peaks=t.trace.peaks.filter(p=>!weakReason(t,p)&&p.e>=529&&p.e<=536).slice(0,2);
    if(peaks.length===2)notes.push('同组 O 1s 可见 '+peaks.map(p=>fmt(p.e,3)).join(' 和 ')+' eV 两个峰顶，结合样品组成核对含氧环境。');
  }
  if(extra)notes.push('高出主峰 '+fmt(extra.e-aromatic.e,3)+' eV 的附加结构可检验芳香体系的 π→π* 激发，也可能混有损失背景。与 PET 示例 R14 对照，不能据此新增含氧碳价态。');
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
  if(v.error)return para('局部窗口复算未完成。'+v.error,'flag');
  return para('主双峰局部复算　'+v.low+'–'+v.high+' eV，'+v.n+' 点'+(v.extra?'，排除远端附加结构':'')+'。'+
    (v.ok?'E₀ 为 '+fmt(v.e,4)+' eV，比完整窗口变化 '+signed(v.delta,4)+' eV，分裂变化 '+signed(v.dsplit,4)+' eV，DW '+fmt(v.dw,3)+'。'+(v.ci?'':'复算区间暂停。'):'未收敛。')+
    '样本点不同，不比较两窗口的信息准则。此项沿用原背景类型和参数约束。','mini');
}
