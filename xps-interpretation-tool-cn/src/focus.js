"use strict";
// Project context never changes the underlying energy match or excludes unexpected elements.
let nextId=1,study={},watch=[],editing=-1;
const groups={
  Matrix:['未指定','氧化物 / 陶瓷','金属 / 合金','聚合物 / 有机物','碳材料','硫化物','矿物 / 盐','半导体 / 异质结','负载型催化剂'],
  Electrical:['未知','导体','半导体','绝缘体 / 混合导电性'],
  Process:['未指定','空气暴露 / 吸附','退火 / 加热','氧化处理','还原处理','离子溅射','反应气氛 / 原位','光照 / 长时间采集']
};
const studyFields=['Name','Control','Known','Possible','Elements','Likely','Matrix','Electrical','Process','Reference','Targets','Question'];
const splitTags=v=>v.split(/[\s,，;；、/]+/).filter(Boolean);
const symbol=orb=>orb.split(' ')[0];
const elemList='H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(' ');
// Accept closed-choice labels stored in projects from the other edition.
const originalStudyLabels={"Matrix": ["Unspecified", "Oxide / ceramic", "Metal / alloy", "Polymer / organic material", "Carbon material", "Sulfide", "Mineral / salt", "Semiconductor / heterojunction", "Supported catalyst"], "Electrical": ["Unknown", "Conductor", "Semiconductor", "Insulator / mixed conductivity"], "Process": ["Unspecified", "Air exposure / adsorption", "Annealing / heating", "Oxidation treatment", "Reduction treatment", "Ion sputtering", "Reaction atmosphere / in situ", "Illumination / prolonged acquisition"]};
function normalizeStudy(input={}){
  const obj={};
  for(const field of studyFields){
    let v=input[field]??groups[field]?.[0]??'';
    const originalIndex=originalStudyLabels[field]?.indexOf(v)??-1;
    if(originalIndex>=0)v=groups[field][originalIndex];
    if(typeof v!=='string'||v.length>2000||groups[field]&&!groups[field].includes(v))throw Error('样品字段无效，请检查 '+field);
    obj[field]=v.trim();
  }
  for(const field of ['Elements','Likely']){
    const parts=splitTags(obj[field]).map(p=>p[0].toUpperCase()+p.slice(1).toLowerCase());
    if(parts.some(p=>!elemList.includes(p)))throw Error('元素请用独立符号填写，如 Ti O C。化学式请填在组成栏。');
    obj[field]=[...new Set(parts)].join(' ');
  }
  obj.Likely=splitTags(obj.Likely).filter(e=>!splitTags(obj.Elements).includes(e)).join(' ');
  const wanted=splitTags(obj.Targets.replace(/([a-z])\s+([1-7]\s*[spdf])/gi,'$1$2'));
  const names=wanted.map(t=>orbitals.find(o=>o.replace(' ','').toLowerCase()===t.toLowerCase()));
  if(names.includes(undefined))throw Error('请用谱库中的轨道名，如 C 1s、O 1s、Ti 2p。具体支峰可在关注峰中选择。');
  obj.Targets=[...new Set(names)].join(', ');
  return obj;
}
function studyTargets(){return study.Targets?study.Targets.split(', '):[];}
function prior(orb){
  return [splitTags(study.Elements).includes(symbol(orb))?'已知元素':splitTags(study.Likely).includes(symbol(orb))?'可能元素':'',studyTargets().includes(orb)?'关注轨道':''].filter(Boolean).join(' · ');
}
function priorTag(orb){
  const t=prior(orb);
  return t?' <span class="matchTag '+(t.startsWith('可能')?'maybe':'')+'">'+t+'</span>':'';
}
const isSurveyCrop=s=>!!s.cropped;
function locationKey(s,p){
  return (p.fitted?(p.mate?'b':'f'):p.manual?'m':'o')+'|'+fmt(p.e-s.cfg.shift,4)+'|'+(p.component??'')+'|'+fmt(p.width,4);
}
function focusOptions(s){
  if(isBandOnly(s.data.meta)||s.data.meta?.auger)return [];
  return references(s).filter(p=>!p.manual);
}
const pointType=p=>p.fitted?(p.mate?'拟合伴支':p.split?'拟合主支':'拟合单峰'):'检测峰顶';
const rowType=p=>p.windowMain?'实测主峰':p.manual?'手选':pointType(p);
const signed=(x,n=3)=>Number.isFinite(x)?(x>0?'+':'')+fmt(x,n):'—';
function pointText(p){return pointType(p)+' · '+fmt(p.e,3)+' eV'+(p.recommended?.length?' · '+candidateText11(p.recommended[0]):p.fitted?' · '+modelRowLabel:' · 未判');}
function measured(s,p){
  if(!p.fitted)return p;
  const list=s.trace.peaks.filter(q=>Math.abs(q.e-p.e)<=Math.min(.35,p.width*.35));
  if(list.length!==1)return null;
  if(references(s).some(r=>r.fitted&&r.component!==p.component&&Math.abs(r.e-list[0].e)<=Math.min(.35,r.width*.35)))return null;
  return list[0];
}
function quality(s,p,orb){
  const why=[];
  if(s.cfg.mode==='narrow'&&!(s.trace.area>0))why.push('净积分非正或不可用');
  if(p.contrast!=null&&p.contrast<8)why.push('弱峰，复核重复性');
  if(s.cfg.mode==='survey'||isSurveyCrop(s))why.push('全谱或全谱截取区仅供定位，需独立高分辨扫描');
  if(s.trace.balance?.percent>=10)why.push('负面积较大，先复核背景与窗口');
  if(s.trace.failed||s.trace.breaks.size)why.push('谱区存在缺口或背景失效');
  if(s.band)why.push('此谱已有价带分析，请核实芯能级区间');
  if(s.cfg.orb&&s.cfg.orb!==orb)why.push('所选轨道与谱区标签不一致');
  if(s.trace.interference.some(h=>Math.abs(h.e-p.e)<Math.min(.4,s.cfg.tol)))why.push('可能受卫星、损失、俄歇或气相峰干扰');
  if(s.cfg.ap&&!s.gasOK)why.push('近常压信号尚未确认排除气相重叠');
  if(p.fitted&&s.result?.notes.some(t=>t.includes('到达约束')||t.includes('轮数上限')))why.push('拟合达到边界或轮数上限');
  if(p.fitted&&p.tail&&p.skew>=.4499)why.push('拖尾系数达到上界，极大值受线形约束');
  if(p.fitted&&p.pct<1)why.push('该组模型面积低于 1%');
  if(p.fitted&&s.result.dw!=null&&(s.result.dw<1||s.result.dw>3)&&s.result.r2<.999)why.push('残差具有明显相关性，需核对线形和背景');
  if(p.fitted&&s.result.r2<.97)why.push('拟合仍有明显残差');
  if(p.fitted&&p.locked)why.push('峰位和峰宽由锁定值给出');
  if(p.fitted&&p.fixE)why.push('峰位已锁定，位置变化受参照约束');
  if(s.trace.noise&&!s.trace.noise.warning&&p.localSn!=null&&p.localSn<5)why.push('相对选定噪声区，显著度不足 5 倍标准差');
  if(p.fitted&&s.cfg.drift===0)why.push('中心未参与优化');
  if(p.fitted&&p.mate)why.push('伴支位置受固定分裂量约束，优先比较主支');
  if(p.e-s.trace.x[0]<p.width/2||s.trace.x.at(-1)-p.e<p.width/2)why.push('峰接近窗口边缘');
  if(!p.width||p.width<3*s.trace.step)why.push('峰宽内采样不足');
  return why;
}
function matchControl(f){
  if(f.kind==='none')return null;
  if(f.kind==='library'){
    const legacyRare=f.source==='H 表 C.2'&&f.name==='稀土 4d 包络参照，复核多重态';
    const line=lines.find(v=>v.orb===f.orb&&v.be===f.be&&(v.source===f.source&&v.state===f.name||legacyRare&&v.source==='van der Heide，第 2 版，表 C.2'));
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
  if(!p){r.why.push('原峰已变化、移除或需重新拟合，请重新选择。已停用旧比较。');return r;}
  r.why=quality(s,p,f.orb);
  const allowed=(scan,point)=>!point||sourceAllows(photonEnergy(scan),point.e)&&
    (!f.orb||point.recommended.some(h=>h.orb===f.orb)||lines.some(l=>l.orb===f.orb&&sourceAllows(photonEnergy(scan),l.be)));
  if(!allowed(s,p)||!allowed(base?.s,base?.p)||f.kind==='library'&&!sourceAllows(photonEnergy(s),f.be)){
    r.unreachable=true;r.why.push('当前光源不可达');return r;
  }
  r.obs=measured(s,p);
  if(f.kind==='none')return r;
  if(!base){r.why.push('对照线位失效，请重新选取。');return r;}
  if(Number.isFinite(base.e))r.de=p.e-base.e;
  if(f.kind==='library')return r;
  if(f.signature!==comparisonSettings(s)||base.s&&f.refSignature!==comparisonSettings(base.s))r.why.push('分析或参照设置发生变化，请重新核实比较条件');
  if(!f.confirmed)r.why.push('尚未确认参照、采集条件和峰归属的可比性');
  const anchored=(sample,peak)=>sample.cal&&Math.abs(peak.e-sample.cal.target)<=Math.max(.05,sample.trace.step);
  if(f.anchor||anchored(s,p)||base.s&&anchored(base.s,base.p))r.why.push('该线可能用于能量校正，位置变化受参照约束');
  if(p.fitted&&(p.fixW||base.p?.fixW))r.widthWhy.push('宽度已固定，未独立估计');
  if(base.s){
    const c=base.s,q=base.p;
    if(p.fitted&&q.fitted&&!!p.tail!==!!q.tail)r.why.push('两组拟合线形不同');
    r.baseObs=measured(c,q);
    r.why.push(...quality(c,q,f.orb).map(t=>'对照'+t));
    if(pointType(q)!==pointType(p))r.why.push('两侧峰位定义或自旋分支不同');
    if(!p.fitted&&!q.fitted){
      const branch=v=>[...new Set(v.hits.filter(h=>h.orb===f.orb&&h.branch).map(h=>h.branch))];
      const left=branch(p),right=branch(q);
      if(left.length&&right.length&&!left.some(l=>right.includes(l)))r.why.push('两侧自动峰对应的自旋分支可能不同');
    }
    if(c.cfg.ap!==s.cfg.ap)r.why.push('两组气相条件不同，先核对能量参照');
    if(!!s.data.demo!==!!c.data.demo)r.why.push('实测与模拟数据不可用于差异判断');
    const a=s.data.meta,b=c.data.meta;
    const hv=photonEnergy(s),hv0=photonEnergy(c);
    if(hv>0&&hv0>0&&Math.abs(hv-hv0)>1)r.why.push('激发能量不同，需排查探测深度或俄歇峰干扰');
    else if((hv>0)!==(hv0>0))r.why.push('一侧缺少光子能量，需核实激发条件');
    if(a&&b&&a.pass!==b.pass||s.cfg.resolution!==c.cfg.resolution||s.cfg.source!==c.cfg.source)r.widthWhy.push('通能、光源设置或仪器展宽不同');
    if(s.trace.actualBg!==c.trace.actualBg||s.cfg.useTransmission!==c.cfg.useTransmission||s.cfg.equalW!==c.cfg.equalW||p.fitted&&(s.cfg.mix!==c.cfg.mix||s.cfg.free!==c.cfg.free||s.result.rows.length!==c.result?.rows.length||p.split!==q.split||p.split&&p.ratio!==q.ratio))r.widthWhy.push('背景或分峰模型不同');
    if(Math.max(s.trace.step,c.trace.step)>1.5*Math.min(s.trace.step,c.trace.step))r.widthWhy.push('采样步长差异较大');
    if(p.fitted&&q.fitted&&(p.mate&&!s.cfg.free||q.mate&&!c.cfg.free))r.widthWhy.push('伴支宽度与主支绑定');
  }
  if(p.fitted&&[s,base.s].filter(Boolean).some(z=>z.result?.notes.some(n=>/到达约束|不唯一|轮数上限|到达上限/.test(n))))r.widthWhy.push('拟合边界、峰重叠或优化未收敛');
  if(base.width>0&&p.width>0&&(!base.p||pointType(base.p)===pointType(p)))r.dw=p.width-base.width;
  if(f.orb&&(!p.hits.some(h=>h.orb===f.orb)||base.p&&!base.p.hits.some(h=>h.orb===f.orb)))r.why.push('所选轨道缺少当前容差内的线位支持');
  if(!f.orb)r.why.push('未指定分析轨道');
  r.why=[...new Set(r.why)];
  r.ok=!r.why.length;
  r.shapeOK=r.why.every(t=>t.includes('位置变化受参照约束'))&&!r.widthWhy.length&&r.dw!=null;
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
    if(others.length)r.shared=[...new Set(others.map(q=>q.f.orb))].join('、');
  }
  return list;
}
function orbitalAdvice(orb,s,p){
  if(!orb)return '先核实元素和分支。当前只报告线位与候选，不推断具体键合。';
  let advice=cautionText(s,orb)||'在同组谱中检查该元素的其他芯能级、阴离子或配体谱区，并对照同条件标准样。H 190–201';
  const el=symbol(orb);
  if(orb==='Cu 2p'){
    const satellite=s.trace.interference.some(a=>a.type.startsWith('Cu')&&Math.abs(p.e-a.parent)<.7);
    advice+=(satellite?' 检出与 Cu(II) 振激结构相容的高 BE 侧信号，仍需排除损失峰。':' 未确认对应振激结构，覆盖范围和信噪比可能受限。')+' 铜俄歇线形可辅助区分末态。T 41、44、48 · F 54';
  }
  if(orb==='C 1s'&&p.e>288)advice+=' 金属阳离子线可辅助检验酯、羧酸盐和无机碳酸盐的竞争解释。P 104–105 · M 136。';
  if(orb==='O 1s')advice+=' 对比阳离子价态及温和脱附前后，区分表面吸附与晶格环境。H 267–268';
  if(['Fe','Co','Ni','Mn','Cr'].includes(el))advice+=' 对比完整包络与两支卫星的间距和相对强度，避免将各多重态逐个指派为新价态。T 41–45';
  if(orb==='N 1s')advice+=' 配合金属芯能级，检查有机氮、氮化物和气相背景。P 108 · T 116–118';
  if(orb==='S 2p'&&splitTags(study.Elements+' '+study.Likely).includes('Mo'))advice+=' 用户提及 Mo，S 2s 与 Mo 3d 有重叠可能。';
  if(orb==='Ca 2p'&&splitTags(study.Elements+' '+study.Likely).includes('Mg'))advice+=' 样品信息提示有 Mg，优先检查高结合能伴支的重叠。';
  if(orb==='O 1s'&&splitTags(study.Elements+' '+study.Likely).includes('Sb'))advice+=' 已提示 Sb，Sb 3d₅/₂ 可能贡献强度。';
  return advice;
}
function mechanism(r){
  if(!r.p||r.unreachable)return [];
  const {f,p,s,base}=r;
  const notes=[];
  if(f.orb&&!p.hits.some(h=>h.orb===f.orb))notes.push('当前线位在设定容差内缺少该轨道的参考匹配。先核实能标与元素。');
  if(f.kind==='none')notes.push('没有指定对照，只能描述本谱位置和形状，无法判断处理前后变化。');
  else if(f.kind==='library')notes.push('该差值反映与指定文献线的偏差。不同样品、参照和测量条件会改变位置，不能据此认定发生化学位移。');
  else if(base){
    if(!r.ok)notes.push(r.shapeOK?'能量参照会限制该峰位置的移动，仅比较独立测得的宽度。':'仅列数值差，先排查可比性问题。暂缓将差异归因于化学环境变化。');
    else if(r.de==null)notes.push('未提供对照位置，仅比较宽度。');
    else if(!f.de)notes.push('未给出位置差复核阈值，差值仅供记录。建议用重复扫描、能标漂移和拟合重现性估计阈值。');
    else if(!r.clear)notes.push('位置差未超过所设阈值，当前证据不足以分辨位移，仍可核对组分比例和肩峰。');
    else if(r.shared)notes.push('与 '+r.shared+' 出现近似同向移动。优先检查整体荷电、能量参照或共同电势变化。比较两个芯能级的能量间隔是否保持稳定，再讨论局部作用。F 49、425–426 · A 98–99');
    else{
      notes.push((r.de>0?'向高结合能移动。若初态效应占主导，可检验局部电子密度下降、配体吸电子性增强或氧化程度上升。终态屏蔽减弱也可产生同方向变化。':'向低结合能移动。若初态效应占主导，可检验局部电子密度增加、配位改变或还原。终态屏蔽增强也可能使峰向低结合能移动。')+' 先比较其他元素是否同步移动，并核对修正俄歇参数和同条件标准样。单一位移不能确定电荷转移量。H 190–201、218–219 · F 48–50 · T 36–38');
      if(!p.fitted)notes.push('所比较的是包络峰顶。相邻组分强度比例变化也会移动峰顶，需用相同约束复拟各组分。');
    }
    if(r.dw!=null&&!r.shapeOK)notes.push('宽度差只作记录，尚不具备将其解释为材料展宽或变窄的条件。');
    if(r.dw!=null&&r.shapeOK){
      if(!f.dw)notes.push('宽度差尚无复核阈值，暂不判定展宽或变窄。');
      else if(!r.wide)notes.push('宽度差未超过所设阈值。');
      else notes.push((r.dw>0?'峰变宽，可能存在未分辨组分、更多局部配位环境、差分荷电或寿命展宽。':'峰变窄，可检验环境分布收窄、重叠组分减少或电荷补偿更均匀。')+' 以相同通能、步长和背景重测，改变中和条件并检查两侧残差。B 145–147 · F 426 · H 218');
    }
  }
  const a=r.obs,b=r.baseObs;
  if(a&&Number.isFinite(a.asym)&&a.width>=5*s.trace.step){
    notes.push('观测包络半显著度不对称指数 '+signed(a.asym,2)+(b&&r.shapeOK&&Number.isFinite(b.asym)&&b.width>=5*base.s.trace.step?'，对照 '+signed(b.asym,2)+'，差 '+signed(a.asym-b.asym,2):'')+'。正值表示高 BE 半侧较宽。'+(a.asym>.10?'检查未分辨的高 BE 组分、非弹性损失与金属电子激发拖尾。P 106–108 · F 54':a.asym<-.10?'检查低 BE 侧的额外环境、双峰或非单色光源卫星。F 20、52–54':'仅描述局部轮廓，不能排除重叠。'));
  }
  if(r.shapeOK&&a&&b&&Number.isFinite(a.asym)&&Number.isFinite(b.asym)&&a.width>=5*s.trace.step&&b.width>=5*base.s.trace.step&&Math.abs(a.asym-b.asym)>.1){
    notes.push((a.asym>b.asym?'包络相对偏向高 BE 侧。核对是否出现新的高 BE 组分、能量损失尾或差分荷电。':'包络相对偏向低 BE 侧。核对是否出现新的低 BE 组分，或原有高 BE 肩峰减弱。')+' 更换背景端点与峰距后复核，并检查非单色光源。指数变化只作筛查。');
  }
  if(f.orb&&s.trace.notes.some(t=>t.includes('背景的净面积')))notes.push('背景选择明显影响净面积，需对照两种背景下的中心、宽度和残差。');
  notes.push(orbitalAdvice(f.orb,s,p));
  if(p.fitted&&s.result?.notes.length)notes.push('模型复核　'+s.result.notes.join(' '));
  return notes;
}
function contextAdvice(photon){
  const list=[];
  if(study.Electrical==='绝缘体 / 混合导电性')list.push('绝缘或多相样品需优先检查差分荷电。改变中和条件或测点，观察相对峰距与峰宽是否改变。单一平移不能修正局部电势分布。F 425–426');
  if(study.Electrical==='半导体'||study.Matrix==='半导体 / 异质结')list.push('核对费米能级对齐、带弯曲及界面电势。比较多个芯能级和价带边是否同步移动，控制膜厚、光照与接地。H 50–51 · A 98–99');
  if(study.Matrix==='金属 / 合金')list.push('对金属先检查费米边、表面氧化和高 BE 侧电子激发。对称线形可能把拖尾拟合成额外组分。F 54 · P 106');
  if(study.Matrix==='聚合物 / 有机物'||study.Matrix==='碳材料')list.push('材料本身含碳时，应区分骨架碳与污染碳。固定 C 1s 会掩盖该峰的真实变化，需另找可靠参照。P 104–105 · H 107');
  if(study.Matrix==='氧化物 / 陶瓷')list.push('排查羟基和吸附碳酸盐。高 BE 氧的面积不直接给出空位浓度。H 267–268。'+reviewLines11(photon,[['O 1s',531]]));
  if(study.Matrix==='负载型催化剂'||study.Process==='反应气氛 / 原位')list.push('气相、吸附态和载体可同时贡献信号。用空白与压力序列验证，并控制散射衰减和采样深度。T 116–123、140–141');
  if(study.Matrix==='硫化物')list.push('检查空气氧化导致的高 BE 硫组分，并交叉核对可达的金属芯能级。M 24–54、176。'+reviewLines11(photon,[['O 1s',531]]));
  if(study.Matrix==='矿物 / 盐')list.push('同一组成可能有不同晶相，需结合衍射或振动光谱区分。M 94、100、136、146');
  if(study.Process==='离子溅射')list.push('用未溅射表面和不同溅射剂量检验优先溅射、还原或损伤。F 48');
  if(study.Process==='光照 / 长时间采集')list.push('分段对比首末扫描以检查照射损伤和随时间漂移的荷电。H 147–148');
  if(['氧化处理','还原处理','空气暴露 / 吸附','退火 / 加热'].includes(study.Process))list.push('用处理前后相同测量条件及空白对照，联合检查新肩峰、吸附层变化和元素比例。处理方式本身不能证明价态变化。');
  return list;
}

function renderStudy(){
  $('studyStrip').innerHTML='<b>'+html(study.Name||(current().data.demo?'模拟样品':'待测样品'))+'</b>　'+html([study.Known,study.Elements?'已知 '+study.Elements:'',study.Likely?'可能 '+study.Likely:'',study.Targets?'关注 '+study.Targets:''].filter(Boolean).join(' · ')||'可补充组成、处理条件和关注轨道');
  $('watchBtn').textContent='关注峰 · '+watch.length;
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
  $('focusBase').innerHTML=choices([['',options.length?'请选择对照峰':'无匹配对照，请先导入对照谱'],...options],f?.ref?f.ref+'@'+f.refKey:'');
  const entries=lines.map((l,i)=>[String(i),l]).filter(([,l])=>l.orb===orb&&sourceAllows(photonEnergy(current()),l.be));
  $('focusLine').innerHTML=choices([['','请选择同支文献线'],...entries.map(([i,l])=>[i,fmt(l.be)+' eV · '+keyLabel(l)+' · '+l.source])],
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
  const options=top?[[automatic,'系统推荐 · '+top+'（用户未指定）']]:[];
  if(legacy)options.push([selected,'历史选择 · '+f.orb+'（来源未记录）']);
  const windowChoices=pool.find(point=>point.windowMain)?.recommended||[];
  const orbitChoices=[...new Set([...orbitals,...windowChoices.map(h=>h.orb),f?.orb].filter(Boolean))].sort();
  $('focusOrb').innerHTML=choices([...options,['','未指定，保留不确定性'],
    ...orbitChoices.map(o=>[o,'用户指定 · '+o])],selected);
  $('focusOrigin').textContent=s.data.name+'　·　'+(p?pointText(p)+'　'+(p.fitted?'FWHM':'半显著度宽度')+' '+fmt(p.width,3)+' eV':'需重新选择线位');
  $('focusWidthLabel').firstChild.textContent=p?.fitted?'对照 FWHM / eV':'对照半显著度宽度 / eV';
  showKind(f);
}
function openFocus(p=null,index=-1){
  const f=watch[index];
  if(f){
    const ix=files.findIndex(s=>s.id===f.id&&!s.control);
    if(ix<0)throw Error('待测谱已移除，请删除失效记录后重新添加。');
    if(ix!==active){active=ix;tab='focus';render();}
  }
  const s=current(),pool=focusOptions(s);
  if(isBandOnly(s.data.meta)||s.data.meta?.auger)throw Error('俄歇线请在系列对比中与对应的芯能级联合核查。');
  if(s.control)throw Error('请先切换到待测谱，随后在比较依据中选择对照谱。');
  if(!pool.length)throw Error('尚无可用的自动峰或拟合峰，请先核对区间与寻峰设置。');
  editing=index;
  $('focusError').textContent='';
  $('focusDialog').showModal();
  const key=f?.key||(p?locationKey(s,p):'');
  $('focusPeak').innerHTML=choices([['','请选择要分析的实测或模型峰'],...pool.map(x=>[locationKey(s,x),pointText(x)])],key);
  $('focusKind').value=f?.kind||'none';
  for(const [k,v] of Object.entries({Label:f?.label,OriginText:f?.name,BE:f?.be,Width:f?.width,DE:f?.de,DW:f?.dw}))$('focus'+k).value=v??'';
  $('focusAnchor').checked=!!f?.anchor;
  choosePeak(f);
}
function checkFocus(f){
  if(!f||!Number.isInteger(f.id)||f.id<1||f.id>=1e9||f.ref!=null&&(!Number.isInteger(f.ref)||f.ref<1||f.ref>=1e9)||!['none','manual','library','control'].includes(f.kind)||
    !['key','label','orb','refKey','name','source'].every(k=>typeof f[k]==='string'&&f[k].length<=600)||
    f.orb&&!focusOrbitals.includes(f.orb)||f.orbSource!=null&&!['system','user','unspecified','legacy'].includes(f.orbSource)||![f.dw,f.de,f.width].every(v=>v===null||Number.isFinite(v)&&v>0)||
    typeof f.confirmed!=='boolean'||typeof f.anchor!=='boolean')throw Error('关注峰资料无效，阈值、宽度需为正数或留空。');
  if(f.kind==='control'&&(!Number.isInteger(f.ref)||!f.refKey))throw Error('请明确选择对照谱的一个峰。');
  if(f.kind==='manual'&&(!f.name||!Number.isFinite(f.be)&&!f.width))throw Error('请输入对照来源，并至少填写峰位或宽度其中一项。');
  if(f.be!==null&&!Number.isFinite(f.be))throw Error('对照结合能无效。');
  if(f.kind==='library'&&(!f.orb||!Number.isFinite(f.be)))throw Error('请选择轨道与文献线。');
  return f;
}
function commitFocus(){
  try{
    const s=current(),key=$('focusPeak').value;
    if(!focusOptions(s).some(q=>locationKey(s,q)===key))throw Error('请选择待测峰。');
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
    if(watch.some((v,i)=>i!==editing&&v.id===s.id&&v.key===key))throw Error('已关注此峰，请编辑已有记录。');
    if(editing<0)watch.push(f);else watch[editing]=f;
    $('focusDialog').close();tab='focus';render();
  }catch(err){$('focusError').textContent=err.message;}
}
const kindName={none:'当前谱',library:'文献线',manual:'手填对照',control:'实测对照'};
function focusCard(r,i,interactive=false){
  const {f,s,p,base}=r;
  const unit=v=>Number.isFinite(v)?fmt(v,3)+' eV':'—';
  const warnings=[...r.why,...r.widthWhy];
  const basis=f.kind==='library'?'与文献差':'ΔBE';
  const property=p?.fitted?'FWHM':'半显著度宽度';
  const title=(r.unreachable?'当前光源不可达':f.orb?(f.orbSource==='system'?'系统推荐':f.orbSource==='user'?'用户指定':'历史选择，来源未记录')+' · '+f.orb:'轨道待核')+(f.label?' · '+f.label:'');
  return '<article class="focusCard"><h4>'+html(title)+'</h4>'+
    '<div class="mini">'+html(s?s.group+' · '+s.data.name:'谱已移除')+(p?' · '+pointType(p):'')+'　/　'+(base?.s?.data.demo?'模拟对照':kindName[f.kind])+' '+html(base?.name||'')+'</div>'+
    (p?'<div class="readout"><span>BE <b>'+unit(p.e)+'</b></span><span>'+property+' <b>'+unit(p.width)+'</b></span>'+
      (r.de!=null?'<span>'+basis+' <b>'+signed(r.de)+' eV</b></span>':'')+(r.dw!=null?'<span>Δ宽度 <b>'+signed(r.dw)+' eV</b></span>':'')+'</div>':'')+
    (p&&base?'<p class="mini">参照 BE '+unit(base.e)+'　参照宽度 '+unit(base.width)+(base.p?' · '+pointType(base.p):'')+
      (f.kind==='library'?'':'　位置 / 宽度复核阈值 '+unit(f.de)+' / '+unit(f.dw)+'　'+(f.confirmed?'用户确认可比':'可比性未确认'))+'</p>':'')+
    (warnings.length?'<p class="flag">复核项　'+html(warnings.join('。'))+'</p>':'')+
    comparisonFigure(r)+mechanism(r).map(t=>'<p>'+html(t)+'</p>').join('')+
    (interactive?'<div class="inline"><button data-watch-edit="'+i+'">编辑</button><button data-watch-remove="'+i+'">取消关注</button></div>':'')+'</article>';
}
function targetList(){
  const requests=studyTargets();
  if(!requests.length)return '';
  const scans=files.filter(s=>!s.control&&!s.band&&!s.data.meta?.auger&&!isBandOnly(s.data.meta));
  const windows=scans.map(s=>({s,points:references(s)}));
  return '<h3>指定轨道核对</h3>'+table(['轨道','窗与光源','线位 / eV','核对状态'],requests.flatMap(orb=>{
    const refs=lines.filter(l=>l.orb===orb);
    return windows.map(({s,points})=>{
      const hv=photonEnergy(s),covered=refs.filter(l=>l.be>=s.trace.x[0]-s.cfg.tol&&l.be<=s.trace.x.at(-1)+s.cfg.tol);
      const observed=points.filter(p=>!p.manual&&p.hits.some(h=>h.orb===orb));
      const blocked=(covered.length?covered:refs).every(l=>!sourceAllows(hv,l.be))||
        (covered.length&&points.some(p=>!sourceAllows(hv,p.e)&&covered.some(l=>Math.abs(l.be-p.e)<=s.cfg.tol))&&!observed.length);
      const status=blocked?'当前光源不可达':!(hv>0)?'光源未知，采集条件未验证'+(covered.length?'':' · 参考区间未覆盖'):covered.length?'光源可达':'参考区间未覆盖';
      const text=observed.map(p=>fmt(p.e,2)+(p.fitted?' 模型':' 峰顶')+'（'+
        (p.recommended[0]?.orb===orb?candidateText11(p.recommended[0]):'仅位置匹配')+'）').join('、');
      return '<tr><td>'+html(orb)+'</td><td>'+html(windowLabel(s))+'</td><td>'+html(blocked?'—':text||'—')+'</td><td>'+status+'</td></tr>';
    });
  }));
}
function focusPanel(s){
  const rows=comparisons();
  return '<div class="titleRow"><h3>关注峰 · '+rows.length+'</h3><div class="inline"><button id="editContext">样品信息</button><button id="focusReport">报告预览</button><button class="primary" id="addFocus" '+(s.control?'disabled':'')+'>＋ 选择当前峰</button></div></div>'+
    '<p class="notice">'+(s.control?'当前为对照。切换到待测谱后选择关注峰。':'在「峰位归属」中点关注，或在这里选择峰顶、拟合组分或双峰分支。')+' 差值统一为待测减对照。对照可由导入窗口另加。</p>'+
    targetList()+contextAdvice(photonEnergy(s)).map(a=>'<p class="notice">'+html(a)+'</p>').join('')+
    (rows.length?rows.map((r,i)=>focusCard(r,i,true)).join(''):'<div class="readout">尚未选定单个峰。可只记录线位，也可比较对照谱、手填数据或文献值。</div>')+
    relativeChecks(rows)+'<p class="notice">不对称指数 =（高 BE 半宽 − 低 BE 半宽）/ 两者之和，取自动峰的半显著度交点。这里只报告观测包络，不用拟合拖尾参数代替。资料索引见「方法与谱库」。</p>';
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
        [...r.why,...r.widthWhy].join(' '),mechanism(r).join(' '),r.f.orbSource==='user'?r.f.orb:'',first?.level,r.p?.fitted?modelRowLabel:first?'可推荐排序':'未判',r.f.orbSource||(r.f.orb?'legacy':'unspecified'),r.f.orb];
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
  let out='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 660 192" role="img" aria-label="待测与对照的同轴归一化净谱"><rect x="0" y="0" width="660" height="192" rx="6" fill="#f5f9fa"/>';
  for(let j=0;j<=4;j++){
    const e=low+j*(high-low)/4;
    out+=path('M'+fmt(X(e))+' 35V149','#dce7e8',1)+label(X(e),164,fmt(e));
  }
  out+=path('M46 '+fmt(Y(0))+'H620','#8ea8b0',1)+label(25,46,'1')+label(25,Y(0)+4,'0')+label(332,184,'结合能 BE / eV');
  for(const [s,pos,color,name,x0] of [[b,w,'#a15b19','对照',370],[a,v,'#00796f','待测',127]]){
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
  return '<div class="comparePlot">'+out+'</svg><div class="mini">同一校正 BE 轴上的净信号，按各自显示区内最高值归一。竖线为所选位置。仅比较轮廓，不能据此比较绝对强度。</div></div>';
}
function relativeChecks(list){
  const rows=[];
  const eligible=list.filter(r=>r.ok&&r.base?.s&&Number.isFinite(r.de));
  for(const [i,r] of eligible.entries())for(const q of eligible.slice(i+1)){
    if(groupKey(q.s)!==groupKey(r.s)||groupKey(q.base.s)!==groupKey(r.base.s)||r.s===q.s||r.base.s===q.base.s||symbol(r.f.orb)===symbol(q.f.orb))continue;
    const before=r.base.e-q.base.e,after=r.p.e-q.p.e,delta=after-before;
    const limit=r.f.de&&q.f.de?r.f.de+q.f.de:null;
    rows.push([r.f.orb+' ('+fmt(r.p.e)+') − '+q.f.orb+' ('+fmt(q.p.e)+')',signed(before),signed(after),signed(delta),limit?(Math.abs(delta)>limit?'超出两阈值之和，复查相对移动':'未超过两阈值之和'):'未设置复核阈值']);
  }
  return rows.length?'<h3>跨元素峰间距复核</h3>'+reportTable(['谱线顺序','对照间距','待测间距','间距差 / eV','判读'],rows)+
    '<p class="mini">同组各区共用可靠能标时，一致的整体平移会在峰间距内抵消。两项阈值之和仅作保守复核线。差分荷电、单独校正或局部电势差仍会影响间距。</p>':'';
}
