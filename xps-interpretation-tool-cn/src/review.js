// Interpretation only sees spectra in the same group. No material name is used as evidence.
const checkWindows={'W 4f':[29,37],'Sn 3d':[483,490],'Ce 3d':[878,902],'B 1s':[188.7,192.2],'Mo 3d':[227,233.7],'Pt 4f':[69,73],'Zr 3d':[177,184],'Rh 3d':[305,310],'Zn 2p':[1019,1024],'Co 2p':[775,785],'Mn 2p':[635,646],'Pd 3d':[333,339]};
function sampleEvidence(s){
  const t=s.trace,orb=displayedModelOrb(s);
  if(!seriesCore(s)||!checkWindows[orb])return [];
  if(s.cfg.guessed&&['W 4f','Sn 3d','Ce 3d'].includes(orb))return ['轨道由程序推测，确认轨道后再进行间距和跨谱区复核。'];
  const [lo,hi]=checkWindows[orb],p=t.peaks.find(q=>q.e>=lo&&q.e<=hi);
  if(!sourceAllows(photonEnergy(s),lo,p?.e))return ['当前光源不可达，请核查该窗光源记录。'];
  if(weakReason(s,p))return ['目标区间 '+lo+'–'+hi+' eV 的包络无法可靠定位，先核对轨道、能标、信号和覆盖范围。'];
  const results=[],line=(l,h)=>t.peaks.find(q=>q.e>=l&&q.e<=h&&!weakReason(s,q));
  const other=(o,l,h)=>{
    const list=files.filter(a=>groupKey(a)===groupKey(s)&&seriesCore(a)&&a.cfg.orb===o);
    if(list.length!==1||list[0].cfg.guessed)return null;
    const a=list[0],q=a.trace.peaks.find(q=>q.e>=l&&q.e<=h);
    if(weakReason(a,q)||!sourceAllows(photonEnergy(a),l,q.e))return null;
    if(Math.abs(a.cfg.shift-s.cfg.shift)>1e-6)results.push('互证谱区的平移量不同，先核实是否共用能标。');
    return q;
  };
  const supported=matches(p.e,t.peaks,s.cfg.tol,orb);
  results.push(orb+' 包络极大值 '+fmt(p.e,3)+' eV。'+(supported.length?'容差内有 '+supported.length+' 条候选，先核对下列证据。':'当前容差内无参考线，不扩大窗口强行归属。'));
  if(orb==='W 4f'){
    const mate=line(p.e+1.92,p.e+2.42),second=other('W 4d',241,250);
    if(mate)results.push('W 4f 两个峰顶间距 '+fmt(mate.e-p.e,3)+' eV。金属参考约 2.17–2.18 eV，需同时复核能量和线形。');
    if(second)results.push('同组 W 4d 极大值 '+fmt(second.e,3)+' eV，提供另一条芯线佐证。');
    results.push(cautionText(s,orb));
  }
  if(orb==='Sn 3d'){
    const mate=line(p.e+8.05,p.e+8.75),q=other('O 1s',528,534);
    if(mate)results.push('Sn 3d 两个独立峰顶相隔 '+fmt(mate.e-p.e,3)+' eV。'+(spacingNotice(t,orb)||'参考分裂约 8.4 eV。'));
    if(q){
      const o=files.find(v=>groupKey(v)===groupKey(s)&&v.trace.peaks.includes(q));
      const valid=o&&o.cfg.shift===s.cfg.shift&&o.cfg.ap===s.cfg.ap&&!o.cfg.ap;
      const d1=p.e-486.65,d2=q.e-530.48;
      results.push('同组 O 1s 为 '+fmt(q.e,3)+' eV，O 1s − Sn 3d₅/₂ 为 '+fmt(q.e-p.e,3)+' eV。R17 中一例 SnO₂ 为 43.83 eV。');
      if(valid&&mate&&Math.abs(d1-d2)<.3&&Math.abs(d1)>.3&&Math.abs(d1)<1.8)
        results.push('相对该例，Sn 与 O 分别偏移 '+signed(d1,3)+' 和 '+signed(d2,3)+' eV，与共同偏移相容。先核查荷电和参照，工具没有自动移轴。');
      if(!valid)results.push('能量平移或压力条件需要核实，暂不推断共同偏移。');
    }
    results.push(cautionText(s,orb));
  }
  if(orb==='Ce 3d'){
    const g=ceriumPattern(t);
    if(g){
      results.push('六处实测极大值按低 / 高 BE 分支配对　'+g.found.slice(0,3).map((p,i)=>fmt(p.e,2)+' / '+fmt(g.found[i+3].e,2)+'（Δ '+fmt(g.gaps[i],2)+'）').join('、')+' eV。');
      results.push('与文献 Ce(IV) 型六线包络相容。相对 R18 示例平均偏移 '+signed(g.shift,3)+' eV，扣除共同偏移的最大偏差 '+fmt(g.spread,3)+' eV。仅用于相对间距复核，未作能量校准。');
      if(g.extra.length)results.push('另有明确极大值，暂停自动建立三组双峰。核对 Ce(III)、混合环境及其他谱线。');
    }else results.push('六线模式未获完整实测支持。复核区间、弱峰和能标，不能据此排除 Ce(IV)。');
    results.push(cautionText(s,orb));
  }
  if(orb==='B 1s'){
    const q=other('N 1s',397.4,399.2);
    results.push(q?'同组 N 1s 在 '+fmt(q.e,3)+' eV，N 1s 与 B 1s 间距 '+fmt(q.e-p.e,3)+' eV。'+(Math.abs(p.e-190.5)<.8?'两区共同支持 B–N 环境，不能单凭 XPS 确定晶型。':'先核查氮化物之外的硼环境。'):'缺少同组互证。'+reviewLines11(photonEnergy(s),[['N 1s',398]]));
  }
  if(orb==='Pt 4f'||orb==='Zr 3d'){
    const pt=orb==='Pt 4f',gap=pt?3.35:2.4,second=line(p.e+gap-.4,p.e+gap+.4);
    if(second)results.push('观测间距 '+fmt(second.e-p.e,3)+' eV。当前参照分裂初值 '+gap+' eV。');
    results.push(cautionText(s,orb));
    if(!pt){
      const ox=other('O 1s',527,533),far=line(p.e+11,p.e+19);
      if(ox)results.push('同组 O 1s 峰顶 '+fmt(ox.e,3)+' eV，与 Zr 3d 主支差 '+fmt(ox.e-p.e,3)+' eV。');
      if(far)results.push('另见 '+fmt(far.e,3)+' eV 的信号，高于主峰 '+fmt(far.e-p.e,3)+' eV。先查背景、损失和重叠，不能据此新增价态或指认晶相。');
    }
  }
  if(orb==='Rh 3d'||orb==='Zn 2p'){
    const rh=orb==='Rh 3d',gap=rh?4.74:23.1,q=line(p.e+gap-.45,p.e+gap+.45);
    results.push(q?'可见第二支，间隔 '+fmt(q.e-p.e,3)+' eV。参考分裂 '+gap+' eV，检查伴支是否需要独立寿命宽度。':'未分辨出预期的第二支，检查能量覆盖和重叠。');
    results.push(rh?'金属尾部可试用 DS 卷积，对照对称线形并核实损失。R9':cautionText(s,orb));
  }
  if(orb==='Mo 3d'&&p.e>=231){
    const q=line(p.e+2.8,p.e+3.5),ox=other('O 1s',528,532.5);
    results.push(q?'另一极大值 '+fmt(q.e,3)+' eV，间隔 '+fmt(q.e-p.e,3)+' eV。相对 MoO₃ 示例 232.5 / 235.6 eV，两支偏差 '+signed(p.e-232.5)+' / '+signed(q.e-235.6)+' eV。R10':'高 BE 支尚未核实，检查低价 Mo 的伴峰重叠。');
    if(q&&Math.abs(p.e-232.5)>.35&&Math.abs(q.e-p.e-3.1)<.2)results.push('双峰间距相符但绝对峰位有共同偏离。核对独立能标、充电补偿和样品化学环境。未自动平移或放宽归属容差。');
    results.push((ox?'同组 O 1s 在 '+fmt(ox.e,3)+' eV。':'未取得唯一可用的 O 1s 佐证。')+'不能仅据分裂和 O 1s 判定 Mo(VI) 纯度或还原程度。');
  }
  if(orb==='Mo 3d'&&p.e<231){
    const q=line(p.e+2.8,p.e+3.5),ss=line(225.4,227.5),sp=other('S 2p',160.5,163.1),ox=line(234.7,236.9);
    results.push(q?'另一极大值 '+fmt(q.e,3)+' eV，间隔 '+fmt(q.e-p.e,3)+' eV，接近 Mo 3d 的 3.15 eV 分裂。':'未检出可复核的第二支。');
    results.push((ss?'低 BE 侧 '+fmt(ss.e,3)+' eV 可能为 S 2s。':'未检出明确的 S 2s。')+(sp?'同组 S 2p 的 '+fmt(sp.e,3)+' eV 支持含硫环境。':'缺少唯一的硫化物 S 2p 窄谱证据。'));
    if(q&&q.e>231.8&&q.e<233.3)results.push('该伴支可与更高价 Mo 的主支重叠。'+(ox?'高 BE 侧另有 '+fmt(ox.e,3)+' eV，距重叠位置 '+fmt(ox.e-q.e,3)+' eV，需独立核查分裂及强度。':'未见独立高 BE 侧伴峰支持。')+'不能将共享极大值重复计作两套双峰的独立证据。');
  }
  if(orb==='Mn 2p'||orb==='Co 2p'){
    const sat=t.peaks.filter(q=>q.e-p.e>=4.6&&q.e-p.e<=(orb==='Co 2p'?11.2:9)&&!weakReason(s,q));
    if(sat.length)results.push('主峰高 BE 侧 '+peakNumbers(sat)+' eV 有附加结构，对照电荷转移卫星、损失与多重态。');
    else results.push('未分辨出独立的高 BE 侧卫星极大值。与主线重叠的弱卫星仍可能存在。');
    if(orb==='Mn 2p')results.push('MnO 与 Mn₂O₃ 有相同的 641.4 eV 参考示例，MnO₂ 示例为 641.8 eV。该峰顶不足以区分三种状态。若偏差大，先复查充电、历史校正与样品制备。');
  }
  if(orb==='Pd 3d'){
    const q=line(p.e+4.85,p.e+5.75);
    if(q)results.push('主支与 '+fmt(q.e,3)+' eV 极大值相隔 '+fmt(q.e-p.e,3)+' eV。比较假设金属拖尾前后的峰位与残差，防止把尾部误指认为氧化态。');
  }
  return results;
}
function evidenceBlock(s){
  const list=sampleEvidence(s);
  return list.length?'<div class="evidence"><h4>同组证据复核</h4>'+list.map(n=>para(n)).join('')+'</div>':'';
}
function noiseSummary(s){
  const n=s.trace.noise;
  if(!n)return '';
  return para('噪声窗口 '+fmt(n.lo,3)+'–'+fmt(n.hi,3)+' eV，'+n.n+' 点。线性去趋势残差标准差 '+fmt(n.sd,4)+'，最强峰显著度 / 标准差 '+fmt(s.trace.peaks[0]?.localSn,2)+'。'+(n.warning||'此比值取决于所选平坦区，不代表检出限。'),n.warning?'flag':'mini');
}
function noisePanel(s){
  const n=s.trace.noise;
  return '<details class="inspect" '+(n?'open':'')+'><summary>实测噪声与显著度'+(n?'　σ '+fmt(n.sd,3):'')+'</summary>'+
   para('选取原始谱中无峰的背景区，至少 10 点。拟合直线后用 n − 2 个自由度估计标准差。此项不平滑原谱，不改变寻峰阈值。')+
   '<div class="inline"><label>下限 eV <input type="number" step="any" id="noiseLow" value="'+(n?.lo??'')+'"></label><label>上限 eV <input id="noiseHigh" type="number" step="any" value="'+(n?.hi??'')+'"></label><button id="noiseRun">估算噪声</button><button id="noiseClear">清除</button></div>'+noiseSummary(s)+
   (n?reportTable(['观测 BE','显著度','显著度 / σ'],s.trace.peaks.slice(0,16).map(p=>[fmt(p.e,3),fmt(p.prom,3),fmt(p.localSn)])):'')+'</details>';
}
const fitLocks=p=>p.locked?'全部形状':([p.fixE?'位置':'',p.fixW?'宽度':''].filter(Boolean).join('、')||'无');
function modelSummary(f){
  if(!f?.symmetric)return '';
  const ref=f.symmetric;
  return '<div class="evidence modelCompare"><h4>同数据线形对照</h4>'+
    reportTable(['模型','参数数','R²','RMSE','DW','BIC','AICc'],[ref,f].map((r,i)=>[i?'高 BE 拖尾':'对称',r.k,fmt(r.r2,5),fmt(r.rmse,3),fmt(r.dw,3),fmt(r.bic,1),fmt(r.aicc,1)]))+
    para('ΔBIC（拖尾减对称） '+(f.bic!=null&&ref.bic!=null?signed(f.bic-ref.bic,1):'—')+'。在相同数据和噪声假设下，较小者更有利。DW 远离 2 时需复核残差相关性。')+
    para('拖尾系数 α 为高、低 BE 半宽之差除以 FWHM，范围 0–0.45，两支共用。'+f.rows.map((p,i)=>p.tail?'组 '+(i+1)+'　α '+fmt(p.skew,3)+'，低 / 高半宽 '+fmt(p.w*(1-p.skew)/2,3)+' / '+fmt(p.w*(1+p.skew)/2,3)+' eV。':'').join(''))+'</div>';
}
function modelOptions(s){
  const others=files.filter(a=>a!==s&&seriesCore(a)&&a.cfg.orb===s.cfg.orb&&a.initial.length&&a.data.demo===s.data.demo);
  return '<details class="inspect"><summary>峰形、约束与同轨道模型复用</summary>'+
    para('勾选高 BE 拖尾后重新拟合。程序用左右半宽不同的分段伪 Voigt 和对称模型比较，保留总面积归一。建议先在金属试样测试。组分全锁定时仅优化面积。')+
    (others.length?'<div class="inline"><select aria-label="来源谱区" id="modelOrigin">'+choices(others.map(a=>[String(a.id),a.group+' · '+a.data.name]),String(others[0].id))+'</select><button id="copyFit">替换当前组分初值</button></div>'+para('仅复制同轨道的峰位、峰宽、分裂、面积比、锁定与线形设置，保留本谱数据和能标。请先核实两谱的化学环境。'):'')+'</details>';
}
function copyFitModel(s){
  const a=files.find(x=>x.id===Number($('modelOrigin').value));
  if(!a||a===s||!seriesCore(s)||!seriesCore(a)||!s.cfg.orb||s.cfg.orb!==a.cfg.orb||s.data.demo!==a.data.demo)throw Error('请选择有相同轨道的独立窄谱。');
  const src=(a.result?.rows||a.initial).map(({area,pct,...p})=>({...p}));
  const cfg={...s.cfg,free:a.cfg.free,mix:a.cfg.mix};
  const trace=analyze(s.data,cfg);
  if(!src.length||src.some(p=>p.e<trace.x[0]||p.e+p.split>trace.x.at(-1)||Math.min(p.w,p.w2??p.w)<Math.max(trace.res,trace.step*1.4,.035)))throw Error('模型超出本谱的范围或分辨能力，未替换。');
  s.cfg=cfg;s.trace=trace;s.initial=src;s.result=null;render();
  tell('已从 '+a.group+' 复制初值和约束。请核对后运行拟合，原始信号保持不变。');
}
const refIndex='<p>R16　<a href="https://doi.org/10.1103/PhysRevB.105.045129">钨的芯线</a>、<a href="https://www.xpsfitting.com/2009/04/tungsten.html">W 4f 与 5p</a>。R17　<a href="https://www.mdpi.com/2306-5729/8/2/37">SnO₂ 的 XPS 数据</a>、<a href="https://www.mdpi.com/2227-9040/10/10/426">锡氧化物及俄歇线</a>。R18　<a href="https://doi.org/10.1002/sia.7254">Ce 3d 末态与还原</a>。</p><p>R3　<a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11912567/">BN 的 B 1s 与 N 1s</a>。R4　<a href="https://www.frontiersin.org/journals/physics/articles/10.3389/fphy.2023.1240731/full">MoS₂ 的双峰</a>。R5　<a href="https://doi.org/10.1021/acsami.3c02192">Mo 3d 与 S 2s 重叠</a>。R6　<a href="https://www.sciencedirect.com/science/article/pii/S0368204898003120">Pd 与 PdO</a>。R7　<a href="https://www.thermofisher.com/tr/en/home/materials-science/learning-center/periodic-table/transition-metal/manganese.html">锰</a>。R8　<a href="https://www.thermofisher.com/kr/ko/home/materials-science/learning-center/periodic-table/transition-metal/cobalt.html">钴</a>。R9　<a href="https://data.bris.ac.uk/datasets/q5hfkppqacnh2wbxkpa5t5r51/Experimental/xps_handbook.pdf#page=112">PHI 手册 Rh</a>。R10　<a href="https://doi.org/10.1016/0169-4332(95)00317-7">Choi 与 Thompson，MoO₃</a>。R11　<a href="https://www.thermofisher.com/us/en/home/materials-science/learning-center/periodic-table/transition-metal/zinc.html">Zn 2p 和 LMM</a>。R12　<a href="https://www.thermofisher.com/ae/en/home/materials-science/learning-center/periodic-table/transition-metal/platinum.html">Pt</a>。R13　<a href="https://www.thermofisher.com/fr/fr/home/materials-science/learning-center/periodic-table/transition-metal/zirconium.html">Zr</a>。R14　<a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC7040612/">PET 的主峰与弱卫星</a>。R15　<a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC10744408/">氧化物损失谱</a>。</p>';

function hasSulfurLine(s){
  return s.cfg.orb==='Mo 3d'&&s.trace.peaks.some(p=>p.e>=225.5&&p.e<=227.3&&!weakReason(s,p));
}
function fitAlternatives(s){
  if(!seriesCore(s)||!s.initial.length)throw Error('请先选定独立窄谱和组分。');
  if(s.trace.x.length>4000)throw Error('多模型试算限 4000 点以内，请选择较窄的分析区间。');
  const pair=s.initial.some(p=>p.split),trials=[];
  for(const free of pair?[false,true]:[false])for(const tail of [false,true]){
    const rows=s.initial.map(({tail:old,skew,w2,...p})=>({...p,...(free&&p.split?{w2:w2??p.w}:{}),...(tail&&(p.split||!pair)?{tail:true,skew:0}:{})}));
    const label=(tail?'高 BE 拖尾':'对称')+(pair?(free?' / 独立宽':' / 同宽'):'');
    try{
      if(rows.some((p,i)=>p.locked&&((s.initial[i].skew||0)>0||p.split&&s.initial[i].w2&&s.initial[i].w2!==p.w)||p.fixW&&!free&&s.initial[i].w2&&s.initial[i].w2!==p.w))throw Error('会改变已锁定参数，请先解除相应约束。');
      const result=fit({...s.trace,free},rows,s.cfg.mix/100,s.cfg.drift);
      trials.push({result,rows,label,free});
    }catch(e){trials.push({label,error:e.message});}
  }
  if(hasSulfurLine(s)&&s.trace.x[0]<226.5&&s.trace.x.at(-1)>235.75&&!s.initial.some(p=>p.locked||p.fixE||p.fixW)){
    // Test chemically motivated alternatives, never assign oxide by goodness of fit.
    for(const count of [2,3])for(const free of [false,true]){
      const rows=[[226.5,1.25,0],[229.2,1,3.15],[232.6,1,3.15]].slice(0,count)
        .map(([e,w,split])=>({e,w:Math.max(w,s.trace.res,1.5*s.trace.step),split,ratio:1.5,locked:false}));
      const label='S 2s + '+(count-1)+' 组 Mo 3d / '+(free?'独立宽':'同宽');
      try{trials.push({result:fit({...s.trace,free},rows,s.cfg.mix/100,s.cfg.drift),rows,label,free,overlap:true});}
      catch(e){trials.push({label,error:e.message});}
    }
  }
  return trials;
}
let previewModels=null;
function previewKey(s){return JSON.stringify([s.id,s.cfg,s.initial]);}
function previewTable(s){
  if(!previewModels||previewModels.key!==previewKey(s))return '';
  return '<div class="evidence" id="trials"><h4>同区间试算 · 当前模型尚未改变</h4>'+
    table(['假设','参数','R²','RMSE','DW','BIC','复核','使用'],previewModels.items.map(({label,result:r,error},i)=>'<tr><td>'+html(label)+'</td>'+(error?'<td colspan="7">'+html(error)+'</td>':'<td>'+r.k+'</td><td>'+fmt(r.r2,5)+'</td><td>'+fmt(r.rmse,3)+'</td><td>'+fmt(r.dw,3)+'</td><td>'+fmt(r.bic,1)+'</td><td>'+html([r.notes.some(n=>/边界|上限/.test(n))?'触限':'',r.notes.some(n=>n.includes('不唯一'))?'重叠':'',r.dw!=null&&(r.dw<1||r.dw>3)?'残差相关':''].filter(Boolean).join('、')||'—')+'</td><td><button data-apply-model="'+i+'">采用</button></td>')+'</tr>'))+
    (previewModels.items.some(a=>a.overlap)?para('另列含硫候选模型。以 226.5 eV 的 S 2s 和 229.2 eV 的 Mo 主支起算，第二组以 232.6 eV 起算，均取 3.15 eV 分裂及 3∶2 面积比。采用后替换组分初值。两组重叠时不能由模型面积直接计算价态含量。R4、R5','flag'):'')+
    para('常规试算沿用当前组分初值、背景、分裂量与面积比。有双峰时仅对双峰试加拖尾。BIC 越小拟合与复杂度折中越好，相关残差会影响解释。若约束或多重态不合适，请保留原模型。')+'</div>';
}
function previewAction(s,i){
  if(i==null)previewModels={key:previewKey(s),items:fitAlternatives(s)};
  else{
    const a=previewModels?.items[i];
    if(!a?.result||previewModels.key!==previewKey(s))throw Error('参数已改变，请重新试算。');
    s.cfg={...s.cfg,free:a.free};s.trace={...s.trace,free:a.free};s.initial=a.rows;s.result=a.result;previewModels=null;
  }
  renderPanel();renderChart();
  if(i!=null)render();
}

