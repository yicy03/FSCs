// Al K-alpha relative cross sections, C 1s = 1. Main (larger j) first.
// Selected numerical data checked against the Crist compilation of Scofield.
const sco8={
  'B 1s':[.49],'C 1s':[1],'N 1s':[1.8],'O 1s':[2.93],'F 1s':[4.43],'Na 1s':[8.52],
  'Al 2p':[.36,.18],'Si 2p':[.54,.28],'P 2p':[.79,.40],'S 2p':[1.11,.57],'Cl 2p':[1.51,.78],
  'K 2p':[2.62,1.35],'Ca 2p':[3.35,1.72],'Ti 2p':[5.22,2.69],'V 2p':[6.37,3.29],
  'Cr 2p':[7.69,3.98],'Mn 2p':[9.17,4.74],'Fe 2p':[10.82,5.6],'Co 2p':[12.62,6.54],
  'Ni 2p':[14.61,7.57],'Cu 2p':[16.73,8.66],'Zn 2p':[18.92,9.80],
  'Ag 3d':[10.66,7.38],'In 3d':[13.32,9.22],'Sn 3d':[14.80,10.25],
  'Pt 4f':[8.65,6.81],'Au 4f':[9.58,7.54],'Pb 4f':[12.13,10.01]
};
const qModes={empirical:'仪器 RSF',sco:'Al Kα · Scofield',custom:'手填截面 σ'};
const qBranches={total:'双支合计',main:'仅主支',partner:'仅伴支'};
const qDefaults={mode:'empirical',branch:'total',path:'power',power:.7,lambda:null,transmission:null,sigma:null};
function validate8(c){
  const q=c.q;
  if(q!=null&&(typeof q!=='object'||!Object.hasOwn(qModes,q.mode)||!Object.hasOwn(qBranches,q.branch)||
    !['power','manual'].includes(q.path)||![q.power,q.lambda,q.transmission,q.sigma].every(n=>n==null||Number.isFinite(n))))throw Error('截面设置无效。');
  if(c.calc!=null&&(typeof c.calc!=='object'||Array.isArray(c.calc)||!Object.entries(c.calc).every(([k,v])=>Object.hasOwn(bandNames,k)&&(v==null||Number.isFinite(v)))))throw Error('能带输入无效。');
}
function qResponse(s){
  const {cfg:c,trace:t}=s,orb=c.orb,q={...qDefaults,...c.q};
  const hv=s.data.meta?.photon??c.hv??({al:1486.6,mg:1253.6})[c.source];
  const e=t.peaks[0]?.e,spinPair=!!spin[orb.at(-1)],branch=spinPair?q.branch:'single';
  const nearest=lines.filter(l=>l.orb===orb&&l.gap).sort((a,b)=>Math.abs(a.be-e)-Math.abs(b.be-e))[0];
  const gap=nearest?.gap,partner=e+gap;
  const edgeGap=gap&&Number.isFinite(e)?Math.min(partner-t.x[0],t.x.at(-1)-partner):null;
  const partial=edgeGap!=null&&edgeGap<0,tip=partial?'窗口仅覆盖单支？预计另一支在 '+fmt(partner)+' eV。':edgeGap!=null&&edgeGap<t.peaks[0].width/2?'伴支可能被截断，请核对积分范围。':spinPair&&!gap?'缺可靠分裂值，请人工核实两支。':'';
  const isCross=q.mode!=='empirical',table=sco8[orb];
  let problem='',sigma=null,lambda=null,T=null,ke=null,rsf=s.rsf;
  if(partial&&branch==='total')problem='预计另一支在窗外，请扩窗或指定单支系数。';
  else if(partial&&((branch==='main'&&gap<0)||(branch==='partner'&&gap>0)))problem='所选支别与最近参考支不一致，核对能标与轨道。';
  else if(spinPair&&branch!=='total'&&edgeGap!=null&&edgeGap>=0)problem='窗口含两支中心，不能用单支系数校正整窗面积。';
  if(isCross){
    ke=hv-e-(s.data.meta?.kinetic?s.data.meta.work:0);
    T=c.useTransmission?1:q.transmission;
    sigma=q.mode==='custom'?q.sigma:!table?null:branch==='partner'?table[1]:branch==='total'?table[0]+table[1]:table[0];
    lambda=q.path==='manual'?q.lambda:ke>0&&q.power!=null&&q.power>=0&&q.power<=2?(ke/1000)**q.power:null;
    if(q.mode==='sco'&&!(Math.abs(hv-1486.65)<=.16))problem='内置截面仅适用 Al Kα，请核实 hν。';
    else if(!(ke>0))problem='截面法需已知 hν 与检出的有效峰顶。';
    else if(!(sigma>0))problem=q.mode==='sco'?'库内缺此轨道，请按同一标度手填截面。':'截面须为正。';
    else if(!(lambda>0&&T>0))problem='需正 λ、正传输因子和有效指数。已校正传输填 1。';
    rsf=sigma*lambda*T;
  }
  return {rsf,qMode:q.mode,path:isCross?q.path:null,power:isCross&&q.path==='power'?q.power:null,hv,ke,sigma,lambda,T,branch,gap,tip,problem,isCross,pointwise:c.useTransmission};
}
function qCell(s,i){
  const q={...qDefaults,...s.cfg.q},r=qResponse(s);
  const active=q.mode!=='empirical';
  const attr=k=>'data-parameter="'+k+'" data-spec="'+i+'"';
  const menu=(k,options)=>'<select '+attr(k)+' aria-label="'+k+' '+i+'">'+choices(Object.entries(options),q[k])+'</select>';
  const inp=(k,label)=>'<label>'+label+' '+inputNum(label+' '+i,q[k]??'',attr(k))+'</label>';
  return '<div class="response8">'+menu('mode',qModes)+(r.branch==='single'?'':menu('branch',qBranches))+
    (!active?inputNum('RSF '+i,s.rsf??'','data-rsf="'+i+'" min="0"'):
      (q.mode==='custom'?inp('sigma','σ'):'<small>σ '+fmt(r.sigma,3)+'</small>')+
      menu('path',{power:'λ 相对幂律',manual:'手填 λ / EAL'})+(q.path==='power'?inp('power','指数'):inp('lambda','λ'))+
      (r.pointwise?'<small>已逐点除 T</small>':inp('transmission','仪器 T'))+
      '<small>KE '+fmt(r.ke)+' · λ '+fmt(r.lambda,3)+' · 有效响应 '+fmt(r.rsf,4)+'</small>')+
      [r.tip,r.problem].filter(Boolean).map(a=>'<small class="warn">'+html(a)+'</small>').join('')+'</div>';
}
function qEdit(el){
  const s=files[+el.dataset.spec],key=el.dataset.parameter;
  const q={...qDefaults,...s.cfg.q,[key]:el.tagName==='SELECT'?el.value:el.value.trim()?+el.value:null};
  validate8({...s.cfg,q});s.cfg.q=q;renderPanel();
}
function qSummary(rows){
  return reportTable(['轨道','响应来源','口径','hν','KE','σ','λ 或相对量','仪器 T','逐点除 T','口径提示'],rows.map(r=>[r.orb,qModes[r.qMode],qBranches[r.branch]||'单线',fmt(r.hv),fmt(r.ke),fmt(r.sigma,3),fmt(r.lambda,4)+(r.power!=null?' (p='+r.power+')':''),fmt(r.T,4),r.pointwise?'是':'否',r.tip||'—']))+
    (rows.some(r=>r.isCross)?para('截面模式用 σ × λ × 仪器 T 作为有效响应。幂律按 (KE / 1000 eV)^p 估计，KE 取最强峰，单点近似不含角分布、分层和基体效应。仅作半定量。'):'');
}
const bandNames={hv:'光子能量 hν',cut:'截止边 BE',fermi:'费米边 BE 或负偏压 V',ca:'A 体相芯能级',va:'A 体相 VBM',cb:'B 体相芯能级',vb:'B 体相 VBM',ia:'界面 A 芯能级',ib:'界面 B 芯能级'};
function bandNumbers(c){
  const {hv,cut,fermi,ca,va,cb,vb,ia,ib}=c;
  const all=[hv,cut,fermi].every(Number.isFinite),width=cut-fermi;
  const ok=all&&hv>width&&width>0;
  const kraut=[ca,va,cb,vb,ia,ib].every(Number.isFinite);
  return {phi:ok?hv-width:null,width:ok?width:null,dv:kraut?(ca-va)-(cb-vb)-(ia-ib):null,error:all&&!ok?'需满足 0 < 截止边 − 费米边 < hν。':''};
}
function bandSummary(c,report=false){
  const r=bandNumbers(c),a=r.phi!=null,b=r.dv!=null;
  const inputs=keys=>keys.map(k=>bandNames[k]+' '+fmt(c[k],4)).join('，');
  const field=a?'谱宽 '+fmt(r.width,3)+' eV　功函数 φ = '+fmt(r.phi,3)+' eV':'';
  const step=b?'Kraut 价带阶 ΔEᵥ (A − B) = '+signed(r.dv,3)+' eV':'';
  if(report)return (a?para(field+'。'+inputs(['hv','cut','fermi'])+'。'):'')+
    (b?para(step+'。'+inputs(['ca','va','cb','vb','ia','ib'])+'。'):'')+
    (a||b?para('基于手填能量（eV）。功函数按 hν − (截止边 BE − 费米边 BE) 计算。价带阶为电子能量 A 减 B。须复核偏压、充电和界面带弯曲。','mini'):'');
  return [r.error,field,step].filter(Boolean).join('　·　')||'填完一组输入后显示结果';
}
function energyPanel(s){
  const c={hv:s.data.meta?.photon??s.cfg.hv??null,fermi:0,...s.cfg.calc};
  const form=keys=>'<div class="trackForm">'+keys.map(k=>'<label>'+bandNames[k]+inputNum(bandNames[k],c[k]??'','data-band="'+k+'"')+'</label>').join('')+'</div>';
  return '<section class="jBox"><h3>二次电子截止边 · 功函数</h3>'+form(['hv','cut','fermi'])+
    para('均用 BE 轴。φ = hν − (BE截止 − BE费米)。已校至费米零点填 0。未校正时优先填实测费米边，若仅施加 −5 V 且偏压完整传递可填 −5，勿再扣一次。核实真正的低动能截止边。','mini')+
    '<h3>异质结 · Kraut 价带阶</h3>'+form(['ca','va','cb','vb','ia','ib'])+
    para('输入结合能 eV，各材料在体相和界面采用同一芯能级与化学态。电子能量 A 减 B = (CLₐ − VBMₐ)体 − (CLᵦ − VBMᵦ)体 − (CLₐ − CLᵦ)界面。需排除差分荷电、界面反应和带弯曲。','mini')+
    '<p class="readout" id="bandAnswers">'+html(bandSummary(c))+'</p>'+para('手填结果随当前谱保存并写入报告。改变本谱能标后请重新填写。','mini')+'</section>';
}
function changeBand(s){
  const c={};
  for(const el of $('panel').querySelectorAll('[data-band]'))c[el.dataset.band]=el.value.trim()?+el.value:null;
  validate8({...s.cfg,calc:c});s.cfg.calc=c;$('bandAnswers').textContent=bandSummary(c);
}

function augerKE(s,be){
  const m=s.data.meta,hv=m?.photon??s.cfg.hv;
  if(!hv)return null;
  const ke=hv-(m?.kinetic?m.work:0)-be;
  return Number.isFinite(ke)&&ke>0?ke:null;
}
function augerReview(s){
  const def=augerGroups[s.cfg.orb],p=s.trace.peaks.find(v=>def&&v.e>=def[1]&&v.e<=def[2]);
  if(!p||!seriesCore(s)||s.cfg.guessed)return '';
  const result=augerPair(s,p);
  if(!result)return '';
  return para(result.issue||s.cfg.orb+' 与 '+def[0]+' 试配　α′ = '+fmt(p.e,3)+' + '+fmt(result.ke,3)+' = '+fmt(result.alpha,3)+' eV。核对同点、同能标和俄歇跃迁，多支极大值可能来自不同通道。',result.issue?'flag':'readout');
}
