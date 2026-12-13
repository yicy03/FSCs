// Anonymous target screening and optional independent, same-sample consistency evidence.
function revise10(t,hits,notes,photon){
  const p=t.peaks[0],qs=t.peaks.slice(1).filter(q=>independentPeak(t,q));
  if(hits.some(h=>h.orb==='Co 2p')){
    const sat=t.peaks.find(q=>q.e-p.e>=5&&q.e-p.e<=11&&q.width>=3*t.step&&q.prom>.03*p.prom&&q.contrast>=5);
    if(sat)notes.push('高结合能侧约 +'+(sat.e-p.e).toFixed(2)+' eV 有疑似伴随结构，先复核信噪比，再检验 Co 2p 多重态与电荷转移卫星，再与 Ba 3d 重叠模型对照。不能从单个卫星面积反推 Co²⁺/Co³⁺。');
  }
  if(!hits.length){
    const weak=interval10(t);
    if(weak){
      hits.push(weak);
      notes.push('两峰未约束拟合的间距为 '+weak.d.toFixed(2)+' eV，面积比 '+weak.ratio.toFixed(2)+'，间距候选 '+weak.orb+'。绝对能量未通过，只列为待证候选。未校正能量或约束分峰。');
    }
  }
  if(Math.abs(p.e-185.3)<8&&p.width>=3&&t.x.at(-1)-t.x[0]>=35&&qs.some(q=>Math.abs(q.e-p.e-14.2)<.9&&q.width>=2)&&!hits.some(h=>h.paired)){
    if(!hits.some(h=>h.orb==='Yb 4d'))hits.unshift({orb:'Yb 4d',gap:0,level:'pending',shapeClue:'双宽结构'});
    notes.push('两组宽结构约隔 14 eV，可查三价镱 4d 的多重态参考谱，不能当作两个简单自旋轨道峰或直接定价。');
  }
  const pair=pair10(t);
  if(pair&&hits.length>1&&!hits.some(h=>h.paired||h.partner||h.broad||h.reason||h.support)){
    const i=hits.findIndex(r=>r.orb===pair.orb);
    if(i>0){
      hits.unshift({...hits.splice(i,1)[0],level:'pending',shapeClue:'间距与强度比'});
      notes.push('两处独立峰顶的间距和粗略强度比也支持 '+pair.orb+'。单一矿物表记录不证明物相，重叠的单线仍须复核。');
    }
  }
  if(Math.abs(p.e-1186)<7&&p.width>2&&qs.some(q=>Math.abs(q.e-p.e-32)<1&&q.width>2&&q.prom>p.prom*.15)){
    if(!hits.some(r=>r.orb==='Gd 3d'))hits.push({orb:'Gd 3d',gap:0,level:'pending'});
    notes.push('检查 Gd 3d 宽双包络。1186 和 1218 eV 是氧化物参照，实际能标可能有偏差。不得把伴峰直接视为不同价态。'+reviewLines11(photon,[['Gd 4d',142.6]]));
  }
  if(hits.some(h=>h.orb==='Al 2p')&&hits.some(h=>h.orb==='Cu 3p')){
    notes.push('Al 2p 与 Cu 3p 有重叠。请用独立谱区互证。未见清晰伴支不能排除铜，也不能区分氮化铝与表面氧化物。');
  }
  if(Math.abs(p.e-1135.3)<7&&p.width>1.3&&qs.some(q=>Math.abs(q.e-p.e-29.2)<1.1&&q.width>1.3)){
    if(!hits.some(r=>r.orb==='Eu 3d'))hits.push({orb:'Eu 3d',gap:0,level:'pending'});
    notes.push('双包络相隔约 29–30 eV，与 Eu 3d 相容。低能侧伴随结构可能来自不同末态，需结合参考谱，不作 Eu(II) 含量判断。');
  }
}
function inspect10(t,others=[],photon,sourceOf=()=>photon){
  const p=t.peaks[0],notes=[],result={notes,shift:null,hits:[]};
  if(!p||t.area==null||t.breaks.size||t.failed||!independentPeak(t,p)||!sourceAllows(photon,p.e))return result;
  if(t.rescued)notes.push('回退背景用于定位。其他谱区若净面积非正，也不作为能量参照。');
  let comparison;
  try{comparison=comparePair10(t,photon);}catch(e){notes.push('双峰敏感性试算不可用，请检查峰宽与采样边界。');}
  if(comparison){
    result.pair=comparison;
    notes.push(comparison.orb+' 双峰敏感性试算（同一背景、固定统计支比）。从表列分裂和等宽改用实测间距与独立峰宽，R² 从 '+comparison.r0.toFixed(4)+' 到 '+comparison.r1.toFixed(4)+'，后者 DW 为 '+comparison.dw.toFixed(2)+'。'+
      (comparison.dw<.5?'残差仍有连续结构，请复查谱尾和背景。':'请复查参数稳定性。')+'不替换主模型，不据此增加价态。');
  }
  // Each companion window supplies its own photon energy in a mixed-source acquisition.
  const availableAt=be=>others.filter(trace=>sourceAllows(sourceOf(trace),be,trace.peaks[0]?.e));
  const pick=(lo,hi,be)=>{
    const list=availableAt(be).filter(a=>a!==t&&a.area>0&&!a.failed&&!a.breaks.size&&a.x.at(-1)-a.x[0]<=32&&
      independentPeak(a,a.peaks[0])&&a.peaks[0].e>=lo&&a.peaks[0].e<=hi);
    return list.length===1?list[0].peaks[0].e:null;
  };
  const c=pick(277,291,284.8),o=pick(521,538,531);
  if(!c&&o&&availableAt(284.8).some(a=>a.peaks[0]?.e>=277&&a.peaks[0].e<=291&&a.area!=null&&a.area<=0))
    notes.push('疑似碳窗口净面积非正，暂停跨窗碳参照试算。建议检查碳谱的背景与能标记录。');
  if(sourceAllows(photon,30,p.e)&&Math.abs(p.e-30)<6&&p.contrast>=12&&t.x.at(-1)-t.x[0]<30){
    const near=availableAt(54.6).filter(a=>!a.failed&&a.area>0&&a.balance?.percent<15&&independentPeak(a,a.peaks[0])&&a.peaks[0].contrast>=12&&Math.abs(a.peaks[0].e-p.e-24)<.5);
    if(near.length===1){
      result.cross='Ge 3d / Se 3d';
      notes.push('相邻谱区有强峰高出 '+(near[0].peaks[0].e-p.e).toFixed(2)+' eV。若样品含 Ge 与 Se，实测间距与 Ge 3d / Se 3d 相容，可对照文献的 约 30 / 54 eV 的相对关系（10.1002/adfm.202106228）。仅为跨窗间距提示，须复核氧化层及其他芯线。');
    }
  }
  if(!c||!o||p.e<10||!(t.area>0))return result;
  const shift=284.8-c;
  if(Math.abs(shift)<.75||Math.abs(shift)>7||o+shift<529||o+shift>533.8)return result;
  const test=p.e+shift;
  if(!sourceAllows(photon,test,p.e))return result;
  result.shift=+shift.toFixed(5);
  const refs=matches(test,[],t.tol).filter(r=>sourceAllows(photon,r.be,p.e)&&!r.singleMineral&&r.gap>=0);
  const broad=p.width>=3&&t.x.at(-1)-t.x[0]>=30?rare9.filter(([el,e])=>sourceAllows(photon,e,p.e)&&Math.abs(e-test)<=2.3).map(([el])=>el+' 4d'):[];
  result.hits=[...new Set([...broad,...refs.map(r=>r.orb)])].slice(0,3);
  notes.push('同组条件试算。若 '+c.toFixed(2)+' eV 来自 284.8 eV 的烃碳，'+o.toFixed(2)+' eV 将落在 '+(o+shift).toFixed(2)+' eV。'+
    (result.hits.length?'目标峰将落在 '+test.toFixed(2)+' eV。峰位候选 '+result.hits.join(' / ')+'。':'无稳妥匹配。')+'这是参照假设，须排查碳、氧物种与差分荷电。未平移能轴。');
  return result;
}

// Sensitivity comparison: same measured interval, same energy grid and baseline.
// Never used to set a binding energy, RSF or chemical state.
function pair10(t){
  if(t.peaks.length!==2||!(t.area>0)||t.rescued||t.failed||t.breaks.size)return null;
  const [p,q]=t.peaks,d=q.e-p.e;
  if(![p,q].every(a=>independentPeak(t,a))||d<Math.max(2,1.6*p.width,1.6*q.width)||Math.abs(Math.log(p.width/q.width))>.4)return null;
  const options=new Map();
  for(const [orb,e,gap] of anchors){
    if(!gap||!spin[orb.at(-1)]||Math.abs(p.e-e)>5||Math.abs(d-gap)>Math.min(.17,Math.max(.09,.12*Math.min(p.width,q.width),1.2*t.step)))continue;
    const ratio=spin[orb.at(-1)][2],v=p.prom*p.width/(q.prom*q.width*ratio);
    if(v<.65||v>1.5)continue;
    const old=options.get(orb);
    if(!old||Math.abs(old.gap-d)>Math.abs(gap-d))options.set(orb,{orb,be:e,gap,d,ratio});
  }
  return options.size===1?[...options.values()][0]:null;
}
const pairedCache10=new WeakMap();
function comparePair10(t,photon){
  const pair=pair10(t);
  if(!pair||!sourceAllows(photon,pair.be,t.peaks[0].e)||
     !sourceAllows(photon,pair.be+pair.gap,t.peaks[1].e))return null;
  if(pairedCache10.has(t))return pairedCache10.get(t);
  pairedCache10.set(t,null);
  if(t.x.length>2500||t.balance?.percent>=25)return null;
  const {orb,gap,d,ratio}=pair,[p,q]=t.peaks;
  const row={e:p.e,w:p.width,ratio,split:gap};
  if(p.e+gap>=t.x.at(-1)||Math.min(q.width,p.width)<t.res||Math.max(q.width,p.width)>12)return null;
  const a=fit({...t,free:false},[row],.30,.6);
  const b=fit({...t,free:true},[{...row,split:d,w2:q.width}],.30,.6);
  if(![a.r2,b.r2,b.dw].every(Number.isFinite))return null;
  const val={orb,gap,d,ratio,r0:a.r2,r1:b.r2,dw:b.dw,w:b.rows[0].w,w2:b.rows[0].w2};
  pairedCache10.set(t,val);
  return val;
}

const intervalCache10=new WeakMap();
function interval10(t){
  if(intervalCache10.has(t))return intervalCache10.get(t);
  intervalCache10.set(t,null);
  if(t.peaks.length!==2||t.rescued||!(t.balance?.percent<10)||t.x.length>2500)return null;
  const [p,q]=t.peaks;
  if(!independentPeak(t,q)||q.e-p.e<Math.max(2,1.8*p.width,1.8*q.width)||Math.min(p.contrast,q.contrast)<12)return null;
  let trial;
  try{trial=fit({...t,equalW:false},[p,q].map(a=>({e:a.e,w:a.width,ratio:1,split:0})),.30,.4);}
  catch(err){return null;}
  const [a,b]=trial.rows,d=b.e-a.e,ratio=a.area/b.area;
  if(!(trial.r2>=.97)||!(ratio>0)||Math.abs(Math.log(a.w/b.w))>.25||Math.abs(d-(q.e-p.e))>.15)return null;
  const possible=new Map();
  for(const [orb,e,g] of anchors){
    if(!g||!spin[orb.at(-1)]||Math.abs(d-g)>.10||Math.abs(q.e-p.e-g)>.16||Math.abs(a.e-e)>8)continue;
    if(Math.abs(Math.log(ratio/spin[orb.at(-1)][2]))>.28)continue;
    possible.set(orb,{orb,gap:0,d,ratio,level:'pending'});
  }
  const hit=possible.size===1?[...possible.values()][0]:null;
  intervalCache10.set(t,hit);
  return hit;
}
