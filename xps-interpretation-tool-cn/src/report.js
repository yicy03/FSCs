// Standalone, script-free HTML. All free text is escaped, plots are inline vectors.
function openReport(){
  const content=renderReport();
  $('reportFrame').srcdoc=content;
  $('reportDialog').showModal();
}
function reportTable(headers,rows){
  return table(headers,rows.map(row=>'<tr>'+row.map(v=>'<td>'+html(v)+'</td>').join('')+'</tr>'));
}
const para=(s,cls='')=>'<p class="'+cls+'">'+html(s)+'</p>';
function reportPlot(s,focus){
  const t=s.trace,x=t.x,y=t.y,band=s.band,fit=band?null:s.result;
  const raw=s.cfg.mode==='survey'||band||isBandOnly(s.data.meta);
  const full=fit?.total.map((v,i)=>v+t.base[i]);
  const [lo,hi]=extent(y),minimum=Math.min(lo,raw?lo:extent(t.base)[0]),maximum=Math.max(hi,full?extent(full)[1]:hi);
  const X=v=>79+765*(x.at(-1)-v)/(x.at(-1)-x[0]),Y=v=>207-(v-minimum)*162/(maximum-minimum||1);
  const round=v=>fmt(v,2);
  const text=(a,b,val,color='#506778',align='middle')=>'<text x="'+round(a)+'" y="'+round(b)+'" fill="'+color+'" text-anchor="'+align+'" font-size="12">'+html(val)+'</text>';
  const line=(x1,y1,x2,y2,color='#dae4e8',dashed=false)=>'<path d="M'+round(x1)+' '+round(y1)+'L'+round(x2)+' '+round(y2)+'" fill="none" stroke="'+color+'" '+(dashed?'stroke-dasharray="4 4"':'')+'/>';
  // Retain local maxima and minima for large data, without bridging discontinuities.
  function curve(data,color,ordinate=Y,weight=1.4){
    const stride=Math.max(1,Math.floor(x.length/1800));
    let d='',i=0;
    while(i<x.length){
      let a=i,b=i,j=i+1;
      for(;j<Math.min(i+stride,x.length)&&!t.breaks.has(j);j++){
        if(data[j]<data[a])a=j;
        if(data[j]>data[b])b=j;
      }
      for(const k of new Set([i,Math.min(a,b),Math.max(a,b),j-1]))
        d+=(k===0||t.breaks.has(k)?'M':'L')+round(X(x[k]))+' '+round(ordinate(data[k]));
      i=j;
    }
    return '<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+weight+'" stroke-linejoin="round"/>';
  }
  const height=fit?316:263,end=fit?270:214;
  let out='<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="结合能与强度" viewBox="0 0 868 '+height+'"><rect width="868" height="'+height+'" fill="#f8fbfc"/>';
  for(const v of ticks(x[0],x.at(-1),8))out+=line(X(v),31,X(v),end)+text(X(v),end+19,neat(v));
  for(const v of ticks(minimum,maximum,4))out+=line(79,Y(v),844,Y(v))+text(72,Y(v)+4,Number(v.toPrecision(4)),'#506778','end');
  out+=text(8,19,'强度 / a.u.','#506778','start')+text(460,end+39,'结合能 BE / eV')+line(79,31,79,214,'#93acba')+line(79,214,844,214,'#93acba');
  if(!raw)out+=curve(t.base,'#9da8af');
  if(fit)fit.components.forEach((c,j)=>{out+=curve(c.map((v,i)=>v+t.base[i]),colors[j],Y,1.1);});
  out+=curve(y,'#193f5e',Y,1.55);
  if(fit){
    out+=curve(full,'#d95338',Y,1.7);
    const residual=fit.normalized??fit.residual,maxR=Math.max(...extent(residual).map(Math.abs))||1;
    out+=line(79,247,844,247,'#98adba')+text(69,251,fit.normalized?'r/√y':'残差','#506778','end')+
      curve(residual,'#496e8c',v=>247-19*v/maxR,1)+text(840,232,'±'+Number(maxR.toPrecision(3)),'#496e8c','end');
  }
  const marks=focus.filter(r=>r.s===s&&r.p).map(r=>r.p.e);
  if(band){
    for(const r of [band.base,band.edge]){
      const ang=z=>Y(r.intercept+z*r.slope);
      const color=r===band.base?'#00857a':'#d95338';
      const from=r===band.base?r.hi:r.lo;
      out+=line(X(r.lo),ang(r.lo),X(r.hi),ang(r.hi),color)+line(X(from),ang(from),X(band.be),ang(band.be),color,true);
    }
    marks.push(band.be);
  }
  const drawn=[];
  for(const v of marks){
    out+=line(X(v),29,X(v),214,'#b27c2d',true);
    if(drawn.every(x=>Math.abs(x-X(v))>59)){drawn.push(X(v));out+=text(X(v),22,fmt(v,2),'#9b630c');}
  }
  return '<figure>'+out+'</svg><figcaption>深蓝为输入曲线'+(fit?'，橙红为拟合总线，彩色细线为各组分加背景，下方为残差':band?'，绿色与橙色为外推线':raw?'':'，灰色为背景')+(marks.length?'，金色虚线标注'+(band?'价带交点':'关注线位'):'')+'。'+(s.data.demo?'输入为合成数据。':'')+'</figcaption></figure>';
}
function regionReport(s,focus){
  const t=s.trace,c=s.cfg,r=s.result,m=s.data.meta;
  const role=s.control?'对照':s.data.demo?'模拟':'待测';
  let out='<section class="region"><h3><span class="role">'+role+'</span> '+html(s.group+' · '+s.data.name)+'</h3>';
  const modelOrb=displayedModelOrb(s);
  const type=m?.valence?'XPS 价带':isBandOnly(m)?'UPS 价带 / 截止边':m?.auger?'俄歇谱 · BE 显示坐标':s.band?'价带谱':s.cropped?'全谱截取区':c.mode==='survey'?'全谱':(c.guessed?presetLabel(s,modelOrb):c.orb||'待定轨道')+' 窄谱';
  out+=para([type,t.x.length+' 点',fmt(t.x[0],3)+'–'+fmt(t.x.at(-1),3)+' eV','步长中位数 '+fmt(t.step,4)+' eV','能量平移 '+signed(c.shift)+' eV',c.ap?'AP-XPS':'常规',
    '仪器 FWHM '+(c.resolution?fmt(c.resolution,3)+' eV':'未填'),{none:'光源卫星检查关闭',al:'非单色 Al Kα',mg:'非单色 Mg Kα'}[c.source]].join('　·　'),'mini');
  if(s.cal)out+=para('参照记录　'+s.cal.origin+'　'+fmt(s.cal.measured,3)+' → '+fmt(s.cal.target,3)+' eV。','mini');
  if(m)out+=para((m.xlsx?'XLSX '+m.sheet+'　':m.text?'文本　':'VAMAS　')+'hν '+fmt(m.photon)+' eV，通能 '+fmt(m.pass,1)+' eV，'+m.unit+'，单点 '+fmt(m.dwell,5)+' s × '+fmt(m.sweeps,0)+' 扫描。','mini');
  if(!m&&s.data.importSettings)out+=para('列号　能量 '+s.data.importSettings.xcol+'　强度 '+s.data.importSettings.ycol+'。','mini');
  if(!m&&c.hv)out+=para('光子能量 '+fmt(c.hv)+' eV');
  if(c.calc)out+=bandSummary(c.calc,true);
  out+=reportPlot(s,focus);
  if(s.band){
    const b=s.band;
    out+=para('价带顶 BE '+fmt(b.be,3)+' eV，回归统计标准误 '+fmt(b.se,3)+' eV，前沿 R² '+fmt(b.edge.r2,4)+'。基线与上升沿窗口依次为 '+b.limits.map(v=>fmt(v,3)).join('、')+' eV。标准误不含能标、充电与窗口选择。A 91–92、115');
    out+=b.notes.map(t=>para(t,'flag')).join('');
  }else if(!isBandOnly(m)){
    if(c.mode==='narrow'){
      out+=para('背景 '+c.bg+' → '+t.actualBg+'　净积分 '+fmt(t.area,2)+'　线性 '+fmt(t.comparison.linear,2)+'　Shirley '+fmt(t.comparison.shirley,2)+'　相对线性变化 '+fmt(t.comparison.change,1)+'%。');
      if(t.balance?.percent!=null)out+=para('净谱正面积 '+fmt(t.balance.pos)+'，负面积绝对值 '+fmt(t.balance.neg)+'，负 / 正 '+fmt(t.balance.percent,2)+'%。10% 提醒复核，25% 暂停整窗定量。两者为软件筛查标准。',t.balance.percent>=10?'flag':'mini');
      const checks=endpointChecks(t,c.bg);
      if(checks.length)out+=para('单侧边界内移的净面积变化　'+checks.map(h=>(h.side==='low'?'低':'高')+' BE '+Math.round(h.fraction*100)+'% → '+signed(h.change,1)+'%（负 / 正 '+fmt(h.negPct,1)+'%）').join('　'),'mini');
    }
    out+=guidance9(s)+evidenceBlock(s)+augerReview(s)+noiseSummary(s);
    if(r){
      out+=modelSummary(r)+para('伪 Voigt　洛伦兹 '+c.mix+'%　允许中心漂移 ±'+fmt(c.drift)+' eV　R² '+fmt(r.r2,5)+'　RMSE '+fmt(r.rmse,3)+'　主支等宽 '+(r.linked?'是':'否')+'　AICc '+fmt(r.aicc,1)+'　χ²ν '+fmt(r.chi2,3)+'　BIC '+fmt(r.bic,1)+'　DW '+fmt(r.dw,3));
      out+=reportTable(['组分','主 BE','FWHM','分裂','伴支宽','面积比','模型面积','占比 %','固定项'],r.rows.map((p,i)=>[(i+1)+(p.locked?' 锁定':''),fmt(p.e,3),fmt(p.w,3),fmt(p.split,3),p.split?fmt(p.w2??p.w,3):'—',p.split?fmt(p.ratio,3):'—',fmt(p.area,2),fmt(p.pct,2),fitLocks(p)]));
    }
    const entries=references(s),selected=entries.filter(p=>p.windowMain||p.fitted||s.reviews[reviewKey(s,p)]||studyTargets().some(orb=>p.hits.some(h=>h.orb===orb)));
    for(const p of entries.slice().sort((a,b)=>(b.prom||0)-(a.prom||0)))if(!selected.includes(p)&&selected.length<24)selected.push(p);
    out+=para('自动寻峰 '+t.peaks.length+' 个　显著度 '+fmt(c.prom,1)+'%　最小峰距 '+fmt(c.distance)+' eV　匹配容差 ±'+fmt(c.tol)+' eV。'+(entries.length>selected.length?'优先列出关注轨道、批注和显著峰，其余见峰表 CSV。':'')+(r?'实测主峰行给出窗级筛查；模型伴支由约束生成。':'宽度按半显著度估计。'),'mini');
    selected.sort((a,b)=>entries.indexOf(a)-entries.indexOf(b));
    if(selected.length)out+=reportTable(['线位来源','BE / eV','宽度','可推荐排序',lookupOrderLabel,'人工批注'],selected.map(p=>[rowType(p),fmt(p.e,3),fmt(p.width,3),rowRanking(s,p),p.lookup.map(h=>keyLabel(h)+' '+fmt(h.be)+' ['+h.source+']').join(' / ')||'—',s.reviews[reviewKey(s,p)]||'—']));
    if(entries.some(p=>p.hits.some(h=>h.singleMineral)))out+=para('单条矿物线只作能量索引。请核对其他元素、伴峰及独立结构证据。','mini');
    if(cautions[modelOrb])out+=para(cautionText(s,modelOrb),'mini');
    if(t.interference.length)out+=para('潜在干扰　'+t.interference.map(a=>fmt(a.e)+' eV，'+a.type+'（'+(a.parent==null?'':'对照峰 '+fmt(a.parent)+'，')+a.source+'）').join('，'),'flag');
  }
  const notes=s.band?t.notes.filter(n=>!n.includes('背景')&&!n.includes('局部峰')):[...t.notes,...r?.notes||[]];
  if(notes.length)out+=para('复核项　'+[...new Set(notes)].join(' '),'flag');
  return out+'</section>';
}
function reportSummary(group=analysisGroup()){ 
  const quant=quantRows(group),pct=quantify(quant),mineralsTop=candidates(group).slice(0,4);
  let out='<h3>'+html(groupLabel(group))+'</h3>';
  if(pct){
    out+=reportTable(['谱区','轨道','净积分','有效响应','K','气体 T','相对 at.%'],quant.map((r,i)=>[r.name,r.orb,fmt(r.area),r.rsf,r.scale,r.ap?r.trans:'—',fmt(pct[i],2)]));
    out+=qSummary(quant);
    out+=para('仅在所选元素内将 A / (有效响应 × K × T) 归一化。K 为用户归一除数，常规谱 T 为 1。请复核响应、时间、重叠和背景。H 式 5.4 · P 111 · T 116–123');
    if(new Set(quant.map(r=>JSON.stringify(r.meta))).size>1)out+=para('采集元数据存在差异，请在使用百分比前核对采集时间、通能与响应。','flag');
  }else out+=para('未输出相对原子分数。'+quantIssue(quant));
  if(mineralsTop.length){
    out+=para('仅用待测谱独立检出的峰，潜在干扰另行标注，按 ±'+fmt(mineralTolerance(group))+' eV 筛选。部分线位相符不能确认物相，未知混合物还需结构证据。');
    out+=reportTable(['候选','命中','实测 / 参考 BE（eV）','来源'],mineralsTop.map(v=>[v.name+' '+v.formula,v.count+'/'+v.evidence.length,v.evidence.map(m=>m.orb+' '+fmt(m.found)+' / '+fmt(m.expected)+(m.overlap?' 干扰待核':'')).join('，'),mineralRef(v.page)]));
  }else out+=para('当前独立线位不足以支持矿物模板匹配，或不在模板覆盖范围内。');
  return out;
}
const reportStyle='*{box-sizing:border-box}body{margin:auto;max-width:980px;padding:38px 42px 60px;font:14px/1.7 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;color:#20394a;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}header{border-top:5px solid #077970;padding-top:14px}h1,h2,h3,h4,p{margin:0 0 9px}h1{font-size:28px;line-height:1.4}h2{font-size:18px;margin-top:27px;padding-bottom:6px;border-bottom:1px solid #cbdcdf;color:#12665e}h3{font-size:16px;margin-top:16px}h4{font-size:16px}.mini,figcaption,footer{color:#526979;font-size:12px}.role{color:#07685d;font-size:12px;padding:4px 9px;border-radius:5px;background:#e0f2ef}.flag{color:#854b0b;border-left:3px solid #d79540;background:#fff7ea;padding:8px 12px}.focusCard{border:1px solid #d6e5e6;border-left:4px solid #08786d;border-radius:8px;padding:14px 16px;margin:13px 0}.readout{background:#eaf6f4;color:#14564f;display:flex;flex-wrap:wrap;gap:4px 22px;padding:10px;margin:8px 0}table{width:100%;border-collapse:collapse;font-size:12px;text-align:left;margin:10px 0 14px}td,th{border-bottom:1px solid #dfe9ed;vertical-align:top;padding:7px 8px;overflow-wrap:anywhere}th{color:#415f70;background:#f0f6f7}.scroll{overflow:auto}figure{margin:12px 0 9px}svg{display:block;width:100%;height:auto}section{margin-bottom:26px}footer{margin-top:22px;border-top:1px solid #cbdcdf;padding-top:10px}a{color:#08746b}@media(max-width:600px){body{padding:16px}td,th{padding:4px}h1{font-size:22px}}@page{size:A4;margin:15mm}@media print{body{font-size:10pt;padding:0;max-width:none}h2,h3,h4,header{break-after:avoid}figure,.focusCard,tr,.flag{break-inside:avoid}.region{break-before:page}.region:first-of-type{break-before:auto}.comparePlot{break-inside:avoid}table,figcaption,.mini{font-size:8pt}.scroll{overflow:visible}thead{display:table-header-group}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}';
function renderReport(){
  const focus=comparisons(),sample=files.filter(s=>!s.control),controls=files.filter(s=>s.control);
  const title=study.Name||sample[0].data.name||'未命名样品';
  const day=new Date().toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'});
  let out='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+html(title)+' · XPS 分析报告</title><style>'+reportStyle+'.stackPlot{break-inside:avoid}.track{margin:18px 0}.track .scroll{overflow:auto}.track svg{display:block;max-width:100%}.track p{overflow-wrap:anywhere}.track h3{border-top:2px solid #158276;padding-top:10px}@media print{.track .scroll{overflow:visible}.track table{font-size:9pt}}</style></head><body>';
  out+='<header><p class="mini">XPS 解析台　 /　13.0　　　'+html(day)+'　·　待测 '+sample.length+' 区　·　对照 '+controls.length+' 区</p><h1>'+html(title)+' · XPS 分析报告</h1></header>';
  if(files.some(s=>s.data.demo))out+=para('模拟样品。报告仅演示分析流程，不作为实测结果。','flag');
  const details=[['已知组成',study.Known],['可能组成',study.Possible],['已知元素',study.Elements],['可能元素',study.Likely],['材料',study.Matrix],['导电性',study.Electrical],['处理',study.Process],['能标和补偿',study.Reference],['对照名称',study.Control],['关注轨道',study.Targets],['研究问题',study.Question]].filter(([,v])=>v&&v!=='未指定'&&v!=='未知');
  out+='<h2>01　样品与判读条件</h2>'+ (details.length?reportTable(['用户提供的信息','内容'],details):para('未补充样品背景，按谱图及当前设置分析。'));
  out+=para('所填组成是待核查信息。候选按观测能量、伴峰和同元素谱线筛查，元素预期不改变匹配得分。','mini');
  out+=para(screeningLimits,'flag');
  for(const hv of new Set(sample.map(photonEnergy))){
    const advice=contextAdvice(hv);
    if(advice.length)out+=para(sample.filter(s=>photonEnergy(s)===hv).map(windowLabel).join('、'),'mini')+advice.map(n=>para(n)).join('');
  }
  out+=targetList();
  out+='<h2>02　关注峰与潜在机制</h2>';
  if(focus.length){
    out+=para('差值为校正后的待测减对照，正值表示结合能升高或峰变宽。模型宽度为 FWHM，观测峰为半显著度宽度。不对称指数取观测峰（高 BE 半宽 − 低 BE 半宽）/ 总宽度。复核阈值由用户提供，不能替代统计检验。','mini');
    const evaluated=focus.filter(r=>r.clear||r.wide);
    if(evaluated.length)out+=para('超过用户复核阈值的项目　'+evaluated.map(r=>(r.f.orb||'待定轨道')+' '+fmt(r.p.e,3)+' eV　'+[r.clear?'ΔBE '+signed(r.de)+' eV':'',r.wide?'Δ宽度 '+signed(r.dw)+' eV':''].filter(Boolean).join('，')).join(' / '),'readout');
    out+=focus.map((r,i)=>focusCard(r,i)).join('')+relativeChecks(focus);
  }else out+=para('未指定单个关注峰。多样品的自动追踪结果另见系列对比（如已启用）。');
  out+=jointReport()+cmpReport()+seriesReport()+'<h2>03　元素组成与矿物线位</h2>'+sampleGroups().filter(g=>g.startsWith('S:')).map(g=>reportSummary(g)).join('');
  out+='<h2>04　各谱区的输入信号与分析结果</h2>'+[...sample,...controls].map(s=>regionReport(s,focus)).join('');
  out+='<h2>05　适用范围与文献索引</h2>'+para('结合能与宽度单位为 eV，面积为输入强度乘 eV，组分比例限于模型内部。建议比较同背景、同区间与同采集条件的数据。高 R² 仍可能伴随强相关残差。BIC 仅在相同数据与噪声假设下比较，DW 接近 2 表示相邻相关性较弱。')+
    para('H　van der Heide，X-ray Photoelectron Spectroscopy，2 版，表 4.4、第 5、6 章、§8.1.3 和附录 C。M　Kloprogge & Wood，Handbook of Mineral Spectroscopy，卷 1，导论 xx–xxi 及表中印刷页。')+
    para('P　Haasch，Practical Materials Characterization，第 3 章。F　Hofmann，Auger- and X-Ray Photoelectron Spectroscopy in Materials Science，第 3、4、8 章。T　Tao，Application of Ambient Pressure X-ray Photoelectron Spectroscopy to Catalysis，第 3、8、10 章。')+
    para('B　Ballu，High resolution electron spectroscopy，145–147 页。A　Agrawal 编，X-Ray Photoelectron Spectroscopy，73–74、91–92、98–99、115 页。')+
    '<p>R1　<a href="https://www.surfacesciencewestern.com/wp-content/uploads/sia17_biesinger.pdf">Biesinger，铜谱，表 1</a>。R2　<a href="https://www.surfacesciencewestern.com/wp-content/uploads/ass11_biesinger.pdf">Biesinger 等，过渡金属多重态，表 4</a>。</p>'+
    '<p>补表 8　<a href="https://srdata.nist.gov/xps/">NIST XPS</a>、<a href="https://www.thermofisher.com/us/en/home/materials-science/learning-center/periodic-table.html">Thermo Scientific 元素页</a>与本版审计表。<a href="https://xpsresearch.institute/scofield-sensitivity-factors/">Scofield 截面</a>，<a href="https://doi.org/10.1103/PhysRevLett.44.1620">Kraut 方法</a>。</p>'+
    refIndex+'<footer>本地生成 · 复核前保留原始文件和项目 JSON。参照方法可另查 <a href="https://www.nature.com/articles/s41578-024-00743-5">Binding energy referencing in X-ray photoelectron spectroscopy</a>。</footer></body></html>';
  return out;
}
