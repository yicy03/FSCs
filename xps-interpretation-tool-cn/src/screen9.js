// Independent narrow-scan screening. No filenames, project notes or fitted peaks.
function localCheck9(t){
  const p=t.peaks[0];
  if(t.breaks.size||t.failed||!independentPeak(t,p)||t.peaks.length!==1||!(p.width>0)||t.balance?.percent<25||!t.balance)return null;
  const span=Math.max(2,4*p.width,14*t.step);
  if(p.e-span<t.x[0]||p.e+span>t.x.at(-1)||span*2>.8*(t.x.at(-1)-t.x[0]))return null;
  let best;
  for(const k of [.85,1]){
    const low=p.e-k*span,high=p.e+k*span;
    const a=analyze({x:t.x,y:t.y,warnings:[]},{low,high,mode:'narrow',bg:'linear',shift:0,prom:3,distance:.4,tol:t.tol,resolution:t.res});
    const q=a.peaks[0];
    if(!(a.area>0)||!independentPeak(a,q)||!(a.balance?.percent<15)||Math.abs(q.e-p.e)>.15*p.width||
       a.peaks.some(r=>r!==q&&r.prom>.12*q.prom))return null;
    if(best&&Math.abs(q.e-best.e)>Math.max(t.step,.04*p.width))return null;
    best={low,high,e:q.e};
  }
  return best;
}
// Re-rank only physically resolved pairs observed on both branches.
function supportedPair9(t,r){
  if(!r.partner||r.gap<=0||r.singleMineral||!(t.area>0)||t.breaks?.size||!t.x)return false;
  const p=t.peaks.find(s=>Math.abs(s.e-r.be-r.delta)<1e-6),q=t.peaks.find(s=>s.e===r.partner);
  if(!independentPeak(t,p)||!independentPeak(t,q)||Math.abs(q.e-p.e-r.gap)>Math.min(.27,Math.max(.12,1.6*t.step)))return false;
  const scale=(p.prom*p.width)/(q.prom*q.width)/spin[r.orb.at(-1)][2];
  return scale>.43&&scale<2.1&&q.e-p.e>1.05*Math.max(p.width,q.width);
}
// Diagnostic conflict only. A shifted pair must never set the energy scale or trigger quantification.
function displaced9(t){
  if(!t?.x||t.failed||t.breaks?.size||!(t.area>0)||t.peaks.length<2)return null;
  const [p,q,...others]=t.peaks;
  if(!independentPeak(t,p)||!independentPeak(t,q)||others.some(r=>r.prom>.18*q.prom))return null;
  const d=q.e-p.e;
  if(d<Math.max(2.2,1.6*p.width,1.6*q.width)||Math.abs(Math.log(p.width/q.width))>.32)return null;
  const found=new Map();
  for(const [orb,e,g] of anchors){
    if(!g||Math.abs(d-g)>Math.min(.14,Math.max(.085,1.2*t.step)))continue;
    const ratio=p.prom*p.width/(q.prom*q.width)/spin[orb.at(-1)][2];
    const offset=(p.e-e+q.e-e-g)*.5;
    if(ratio<.69||ratio>1.45||Math.abs(offset)>6)continue;
    if(Math.abs(offset)<=t.tol)return null;
    const prev=found.get(orb);
    if(!prev||Math.abs(offset)<Math.abs(prev.offset))found.set(orb,{orb,gap:g,be:e,offset,conflict:true});
  }
  return found.size===1?[...found.values()][0]:null;
}
const rare3d11={La:836,Pr:928.8,Nd:980.4,Sm:1083.4,Eu:1127.5,Gd:1189.6,Tb:1241.1,Dy:1292.6,Ho:1351,Er:1409,Tm:1468,Yb:1528,Lu:1589};
function photonEnergy(s){
  return s?.data?.meta?.photon??s?.cfg?.hv??({al:1486.6,mg:1253.6})[s?.cfg?.source];
}
function sourceAllows(photon,be,observed=be){
  return !(Number.isFinite(photon)&&photon>0&&(be>=photon||observed>=photon));
}
function windowLabel(s){
  const hv=photonEnergy(s);
  return '窗 #'+(files.indexOf(s)+1)+' · '+(hv>0?'hν '+hv+' eV':'hν 未知');
}
function reviewLines11(photon,lines){
  const known=Number.isFinite(photon)&&photon>0;
  if(!known)return '光子能量未知，请先核实 hν 再复核。';
  const available=lines.filter(([,energy])=>sourceAllows(photon,energy));
  if(!available.length)return '当前光源下无可推荐的该组轨道，请核查光源和参比谱。';
  return '当前 hν '+photon+' eV，可复核 '+available.map(([orb,energy])=>orb+'（约 '+energy+' eV）').join('、')+'。';
}
function baselineEvidence10(t,photon){
  const p=t.peaks[0],notes=[],hits=[];
  if(!p||t.failed||t.breaks.size||t.area==null)return {hits,notes};
  const local=localCheck9(t);
  if(local)notes.push('全窗负面积偏大。两次缩窗并换用直线后，主峰在 '+local.e.toFixed(3)+' eV 附近稳定。可试 '+local.low.toFixed(2)+'–'+local.high.toFixed(2)+' eV，仅作峰位复核。原窗口保留。');
  if(!(t.area>0))return {hits,notes,local};
  if(!independentPeak(t,p))return {hits,notes:['主峰过弱、欠采样、触边或可能受干扰，暂停独立筛查。']};
  if(t.rescued&&t.comparison?.shirley!=null&&t.comparison.shirley<=0&&p.width>=3&&broadRare9(t).length){
    notes.push('宽包络位置依赖回退背景，暂不从稀土 4d 区单独指认元素。请核查能轴。');
    return {hits,notes,local};
  }
  const refs=matches(p.e,t.peaks,t.tol).map(r=>({...r,paired:supportedPair9(t,r)}))
    .sort((a,b)=>Number(b.paired)-Number(a.paired)||a.rank-b.rank);
  if(refs[0]?.paired){
    notes.push('实测双峰间隔 '+(refs[0].partner-p.e).toFixed(3)+' eV，同时检验相对强度和峰宽。建议用联合拟合放开分裂复算。');
  }
  if(refs.some(r=>r.orb==='Ru 3d'))notes.push('Ru 3d 高结合能支与 C 1s 可叠加，需排查污染碳。'+reviewLines11(photon,[['Ru 3p',461.4]]));
  if(refs.some(r=>['Cr 2p','V 2p','Sc 2p'].includes(r.orb)))notes.push('金属、氧化层、卫星和多重态均可改变包络。简单双峰仅供定位，核对参考谱。'+reviewLines11(photon,[['O 1s',531]]));
  for(const r of refs)if(!hits.some(h=>h.orb===r.orb))hits.push(r);
  const complex=manifold9(t);
  if(complex){
    notes.push(complex.reason);
    const others=hits.filter(h=>h.orb!==complex.orb);
    hits.splice(0,hits.length,complex,...others);
  }
  const possible=complex?[]:broadRare9(t);
  if(possible.length&&!refs.some(r=>r.paired)){
    const names=new Set(possible.map(a=>a.orb));
    const other=hits.filter(a=>!names.has(a.orb));
    hits.splice(0,hits.length,...possible,...other);
    notes.push('宽峰或多个独立结构与稀土 4d 区域相符。按 H 表 C.2 包络位置初筛，半窗 2.3 eV，极宽峰可扩至 3 eV，非精确匹配。4d–4f 交换与多重态会造成多条末态线，须联查价带和参比谱，不以子峰个数或面积确定价态。');
  }
  if(hits.some(r=>r.orb==='La 3d'))notes.push('La 3d 可含末态卫星。核验两支的伴峰，双峰模型只能初步定位。'+reviewLines11(photon,[['O 1s',531]]));
  if(hits.some(r=>r.orb==='Yb 4f'||r.orb==='Lu 4f'))notes.push('近费米能级的 4f 强度可能混有价带。不能据低结合能峰单独定性。');
  revise10(t,hits,notes,photon);
  const h=hits[0],alt=displaced9(t);
  if(alt&&!refs.some(r=>r.paired)){
    notes.push('能标待查。两条线间距与 '+alt.orb+' 相容，但相对 '+alt.be.toFixed(2)+' eV 参照的平均偏移为 '+(alt.offset>0?'+':'')+alt.offset.toFixed(2)+' eV。请联查同样品其他谱区和荷电记录。仅作冲突提示，未平移或自动改配。');
    if(!hits.some(r=>r.orb===alt.orb)){
      // Prefer a unique resolved interval over a lone absolute match, never over a verified pair.
      if(hits.length&&hits.every(r=>!r.partner&&!r.support&&!r.broad&&!r.reason&&r.level!=='pending')&&
        !t.rescued&&t.balance?.percent<10&&Math.abs(alt.offset)>2*t.tol){
        hits.unshift(alt);
        notes.push('唯一匹配的双峰间距优先于孤立峰位，首项为间距线索。备选仍可能来自叠峰，不能自动确认元素。');
      }else hits.push(alt);
    }
  }
  if(refs.some(h=>h.orb==='Sb 3d'))notes.push('Sb 3d₅/₂ 和 O 1s 可重叠。'+reviewLines11(photon,[['Sb 3d₃/₂',537.5],['Sb 4d',32.1]]));
  if(refs.some(h=>h.orb==='Hg 4f'))notes.push('Hg 4f 与 Si 2p 能区接近，需同时核对分裂和其他芯线。');
  if(h&&Math.abs(h.gap)>0&&!h.partner){
    if(h.be+h.gap<t.x[0]||h.be+h.gap>t.x.at(-1))notes.push('参考伴支在窗口外，不能据此核实分裂或整组强度。');
    else if(Math.abs(h.gap)<=1.3*p.width)notes.push('预期分裂与峰宽相近，伴支没有独立峰顶。单峰拟合的位置代表包络，不能直接当作主支结合能。');
  }
  return {hits,notes,local};
}
function spacing10(t){
  const pair=t.peaks.slice(0,2).sort((left,right)=>left.e-right.e);
  if(pair.length!==2||pair.some(peak=>peak.manual||peak.fitted))return null;
  const [low,high]=pair,measured=high.e-low.e,byOrb=new Map();
  for(const [orb,be,gap,state,source] of screeningAnchors10){
    const shift=be-low.e;
    if(!(gap>0)||Math.abs(measured-gap)>.30||Math.abs(shift)>8)continue;
    if(!byOrb.has(orb)||Math.abs(shift)<Math.abs(byOrb.get(orb).shift))
      byOrb.set(orb,{orb,be,gap,state,source,shift,measured,partner:high.e,rule:'B',witnesses:0});
  }
  const [best,next]=[...byOrb.values()].sort((left,right)=>Math.abs(left.shift)-Math.abs(right.shift));
  return best&&(!next||Math.abs(next.shift)-Math.abs(best.shift)>1||Math.abs(best.shift)<1.5)?best:null;
}
function sameAcquisition109(scan,s){
  return s.data.acquisition&&scan.data.acquisition===s.data.acquisition&&scan.group===s.group&&
    !scan.control&&!scan.cropped&&!scan.band&&!scan.cfg.shift&&!scan.cfg.ap&&!scan.data.meta?.auger&&!isBandOnly(scan.data.meta)&&
    !scan.trace.failed&&!scan.trace.breaks.size;
}
function environmentClass109(state){
  if(/氟化|离子型氟|氯化|溴化|碘化/.test(state))return '卤化物';
  if(/氧化|晶格氧|羟基|碳酸|硅氧|PMMA|吸附物/.test(state))return '含氧环境';
  if(/次级线/.test(state))return '元素次级线定位';
  if(/金属|单质固体/.test(state))return '单质';
  return null;
}
function peerEvidence109(candidate,s,files){
  const element=candidate.orb.split(' ')[0], refs=[...screeningAnchors10,...rareCompanions109];
  const support=[];
  for(const [block,scan] of files.entries()){
    if(scan===s||block===candidate.carbonBlock||!sameAcquisition109(scan,s)||
       !(scan.cfg.mode==='survey'||scan.cfg.mode==='narrow'&&scan.trace.area>0))continue;
    for(const peak of scan.trace.peaks){
      if(peak.manual||peak.fitted)continue;
      const energy=peak.e+candidate.shift;
      const near=refs.filter(([,be])=>sourceAllows(photonEnergy(scan),be,peak.e)&&Math.abs(energy-be)<=Math.min(.7,s.trace.tol));
      if(!near.length||near.some(([orb])=>orb.split(' ')[0]!==element))continue;
      const ref=near.find(([orb])=>orb!==candidate.orb)||near[0];
      if(candidate.rule==='A'&&ref[0]===candidate.orb)continue;
      support.push({block,mode:scan.cfg.mode,energy,orb:ref[0],be:ref[1],source:ref[4]});
    }
  }
  return support;
}
const chargeLimit11=10;
function diverseVotes11(votes){
  const groups=votes.map(vote=>vote.classes).filter(group=>!group.includes(null));
  return groups.some(group=>groups.some(other=>group.every(kind=>!other.includes(kind))));
}
function independentReferences12(votes,excluded=[]){
  const eligible=votes.filter(vote=>vote.refs.every(([orb])=>!excluded.includes(orb)));
  return eligible.some(left=>eligible.some(right=>left.block!==right.block&&
    left.refs.every(([orb])=>right.refs.every(([other])=>other!==orb))));
}
function rawAxisVotes12(t,s,scans){
  // Peers on the original energy scale cannot validate a separately shifted trace.
  if(!s||!sameAcquisition109(s,s))return [];
  return scans.flatMap((scan,block)=>{
    const peak=scan.trace.peaks[0];
    if(scan===s||!sameAcquisition109(scan,s)||scan.cfg.mode!=='narrow'||!(scan.trace.area>0)||
       !independentPeak(scan.trace,peak)||Math.abs(peak.e-t.peaks[0].e)<=2*t.tol)return [];
    const refs=screeningAnchors10.filter(([,be])=>sourceAllows(photonEnergy(scan),be,peak.e)&&Math.abs(be-peak.e)<=Math.min(.7,t.tol));
    return refs.length?[{block,energy:peak.e,refs}]:[];
  });
}
function chargeTrial11(t,s,sampleFiles){
  if(!s||!s.data.acquisition||!sampleFiles.includes(s))return null;
  const windows=sampleFiles.filter(scan=>sameAcquisition109(scan,s)&&scan.cfg.mode==='narrow'&&
    scan.data.x.at(-1)-scan.data.x[0]<=400&&Number.isFinite(scan.trace.peaks[0]?.e)&&!scan.trace.peaks[0].manual&&!scan.trace.peaks[0].fitted);
  if(!windows.includes(s))return null;
  let feasible,diagnostic,conflict;
  for(const carbon of windows){
    if(carbon===s||!(carbon.trace.area>0)||!sourceAllows(photonEnergy(carbon),284.8,carbon.trace.peaks[0].e))continue;
    const shift=284.8-carbon.trace.peaks[0].e;
    const votes=[];
    for(const scan of windows){
      if(scan===carbon||scan===s)continue;
      const energy=scan.trace.peaks[0].e+shift;
      const refs=screeningAnchors10.filter(([,be])=>sourceAllows(photonEnergy(scan),be,scan.trace.peaks[0].e)&&Math.abs(energy-be)<=.7);
      if(refs.length)votes.push({block:sampleFiles.indexOf(scan),energy,refs,classes:[...new Set(refs.map(ref=>environmentClass109(ref[3])))]});
    }
    const witnesses=votes.length;
    if(witnesses<2)continue;
    const trial={shift,witnesses,votes,carbonBlock:sampleFiles.indexOf(carbon),carbonArea:carbon.trace.area,carbonPeak:carbon.trace.peaks[0].e};
    trial.independent=independentReferences12(votes)&&votes.some(vote=>vote.refs.every(([orb])=>!orb.startsWith('C ')));
    trial.correctedTarget=t.peaks[0].e+shift;
    trial.correctedRefs=matches(trial.correctedTarget,[],Math.min(.7,t.tol),'',screeningLines10).filter(ref=>sourceAllows(photonEnergy(s),ref.be,t.peaks[0].e)).map(ref=>ref.orb);
    const overLimit=Math.abs(shift)>chargeLimit11;
    trial.axisConflict=overLimit&&trial.correctedRefs.some(orb=>orb!=='C 1s'&&independentReferences12(votes,['C 1s',orb]));
    if(overLimit&&!trial.axisConflict&&trial.independent){
      const margin=Math.min(.7,t.tol)+(t.peaks[0].width||0)/2;
      trial.envelopeRefs=screeningAnchors10.filter(([orb,be])=>sourceAllows(photonEnergy(s),be,t.peaks[0].e)&&Math.abs(be-trial.correctedTarget)<=margin&&
        votes.some(vote=>vote.refs.every(([other])=>other!==orb&&!other.startsWith('C ')&&other.split(' ')[0]===orb.split(' ')[0]))&&
        independentReferences12(votes,['C 1s',orb])).map(([orb])=>orb);
      trial.axisConflict=trial.envelopeRefs.length>0;
    }
    const best=trial.axisConflict?conflict:overLimit?diagnostic:feasible;
    if(!overLimit&&!trial.independent)continue;
    if(best&&(witnesses<best.witnesses||witnesses===best.witnesses&&Math.abs(shift)>=Math.abs(best.shift)))continue;
    if(trial.axisConflict)conflict=trial;
    else if(overLimit)diagnostic=trial;
    else feasible=trial;
  }
  return {calibration:feasible,alert:conflict??diagnostic};
}
function selfCharge10(t,best,photon){
  if(!best)return null;
  const ref=matches(t.peaks[0].e+best.shift,[],Math.min(.7,t.tol),'',screeningLines10)[0];
  return ref&&sourceAllows(photon,ref.be,t.peaks[0].e)?{...ref,...best,rule:'A'}:null;
}
const evidenceLabels11={confirmed:'确认',pending:'待证',structural:'结构提示',spacing:'仅间距',broad:'宽区'};
function candidateText11(hit){return hit.orb+'（'+evidenceLabels11[hit.level]+'）';}
function checkSource12(result,photon,t){
  const known=Number.isFinite(photon)&&photon>0;
  for(const hit of [...result.hits,...(result.pending?[result.pending]:[])]){
    const energies=screeningAnchors10.filter(([orb])=>orb===hit.orb).map(([,be])=>be);
    const observed=t.peaks[0]?.e;
    const be=hit.be??energies.sort((left,right)=>Math.abs(left-observed)-Math.abs(right-observed))[0]??observed;
    if(!sourceAllows(photon,be,observed)){
      hit.unreachable=true;
      if(hit.level==='confirmed')hit.level='pending';
      result.notes.push(hit.orb+'：当前光源不可达（参照 '+be+' eV，实测峰 '+t.peaks[0].e.toFixed(3)+' eV，hν '+photon+' eV）。');
    }else if(hit.partner!=null&&!sourceAllows(photon,hit.partner)){
      if(hit.level==='confirmed')hit.level='pending';
      result.notes.push(hit.orb+'：当前光源不可达预期伴支，配对不能作为确认依据。');
    }
  }
  if(!known)result.notes.push('hν 未知，采集条件未验证；确认仅指轨道筛查证据。');
}
function arbitrate12(t,result){
  if(!result.hits.length)return;
  const [first,...others]=result.hits;
  const peak=t.peaks[0];
  if(!others.length){
    if(first.level==='confirmed'&&first.gap&&!first.paired&&!first.rule&&!first.support){
      const partnerEnergy=peak.e+first.gap;
      const nearby=lines.some(ref=>ref.orb!==first.orb&&Math.abs(ref.be-peak.e)<=peak.width);
      const crowdedPartner=t.peaks.slice(1).some(partner=>Math.abs(partner.e-partnerEnergy)<=partner.width&&
        lines.some(ref=>ref.orb!==first.orb&&Math.abs(ref.be-partner.e)<=t.tol));
      const missingPartner=!first.partner&&Math.abs(first.gap)>1.3*peak.width&&partnerEnergy-peak.width>t.x[0]&&partnerEnergy+peak.width<t.x.at(-1);
      const separateFeature=t.peaks.slice(1).some(other=>independentPeak(t,other)&&Math.abs(other.e-peak.e)>peak.width);
      if(missingPartner||crowdedPartner||nearby&&!first.partner&&(Math.abs(first.gap)>1.3*peak.width||separateFeature)){
        first.overlap=missingPartner?'窗内应可分辨的伴支未核实':'峰宽范围或预期伴支内还有其他轨道，未验证双峰';
        first.level='pending';result.notes.push(first.overlap+'。');
      }
    }
    return;
  }
  const absentStrongerBranch=hit=>hit.gap< -1.3*peak.width&&peak.e+hit.gap>t.x[0]+peak.width&&
    !t.peaks.slice(1).some(other=>Math.abs(other.e-peak.e-hit.gap)<=Math.max(t.tol,peak.width/2));
  const intervalError=hit=>Math.min(Infinity,...screeningAnchors10.filter(([orb,be,gap])=>orb===hit.orb&&gap>0&&Math.abs(peak.e-be)<=8)
    .flatMap(([, ,gap])=>t.peaks.slice(1).filter(other=>independentPeak(t,other)).map(other=>Math.abs(other.e-peak.e-gap))));
  const pair=spacing10(t),partner=t.peaks[1];
  const distinguishesPair=pair?.orb===first.orb&&independentPeak(t,peak)&&independentPeak(t,partner)&&partner.e>peak.e&&
    pair.measured>1.3*Math.max(peak.width,partner.width)&&others.every(other=>intervalError(other)>.30)&&
    Math.abs(Math.log(peak.prom*peak.width/(partner.prom*partner.width*spin[first.orb.at(-1)][2])))<.4;
  if(first.level==='confirmed'&&first.gap===0&&t.peaks.length===1&&others.every(absentStrongerBranch))first.discriminator='竞争轨道所需的强主支在窗内缺失';
  if(first.level==='confirmed'&&distinguishesPair)first.discriminator='绝对峰位与独立双峰的间距、强度次序共同排除其他候选';
  const verified=result.hits.filter(hit=>hit.level==='confirmed'&&(hit.paired||hit.support||hit.rule||hit.discriminator));
  for(const hit of result.hits){
    if(hit===first&&verified.length===1&&verified[0]===hit)continue;
    hit.overlap='同一主峰存在竞争解释，未独立区分';
    if(hit.level==='confirmed')hit.level='pending';
  }
  const error=intervalError(first);
  const spacingClue=pair?.orb===first.orb||error<=.30&&others.every(other=>intervalError(other)-error>=t.step&&Math.abs(first.delta)<Math.abs(other.delta));
  const unresolvedBranch=t.peaks.length===1&&first.gap<0&&Math.abs(first.gap)<peak.width&&others.every(absentStrongerBranch);
  if(verified.length>1||first.unreachable||!first.axisConflict&&!first.discriminator&&!first.paired&&!first.support&&!first.rule&&!first.reason&&!first.conflict&&!first.shapeClue&&!spacingClue&&!unresolvedBranch){
    result.alternatives=result.hits.splice(0).filter(h=>!h.unreachable);
    if(result.alternatives.length)result.notes.push('同峰竞争：没有足以推荐首项的辨别证据。未排序的解释（不计首项）：'+result.alternatives.map(candidateText11).sort().join('、')+'。');
  }else result.notes.push('同峰竞争：'+(first.discriminator?first.discriminator+'。':'原始峰位不能单独区分候选。')+'未被独立证据区分的解释不确认。');
}
// Separate the absolute energy reference from evidence about a splitting interval.
function branchCheck(t,hit){
  const p=t.peaks[0];
  if(!p||!Number.isFinite(hit.be)||hit.reason||hit.broad||hit.conflict||hit.paired||hit.rule==='B'||hit.support)return '';
  const gap=hit.gap||0,expected=p.e+gap;
  const other=t.peaks.slice(1).filter(q=>independentPeak(t,q));
  if(Math.abs(gap)>1.3*p.width&&expected-p.width>t.x[0]&&expected+p.width<t.x.at(-1)&&
     !other.some(q=>Math.abs(q.e-expected)<=Math.min(t.tol,.35*Math.abs(gap)))){
    return '可分辨的预期伴支在窗内缺失';
  }
  if(!hit.rule&&spacing10(t)?.orb!==hit.orb&&Math.abs(gap)<=1.3*p.width&&other.some(q=>q.prom>=.4*p.prom&&
    Math.abs(q.e-p.e)>1.3*Math.max(p.width,q.width)&&Math.abs(q.e-p.e-gap)>t.tol)){
    return '单线或未分辨分裂不能解释另一处强峰';
  }
  return '';
}
function recordedReference(t,s,scans){
  const cal=s?.cal;
  if(!cal||!t.peaks[0]||Math.abs(cal.target-cal.measured-s.cfg.shift)>1e-6||
     Math.abs(cal.target-t.peaks[0].e)<=2*t.tol)return null;
  const sources=scans.filter(q=>q.group===s.group&&q.control===s.control&&
    (cal.originId!=null?q.id===cal.originId:q.data.name===cal.origin));
  if(sources.length!==1)return null;
  const source=sources[0];
  if(source===s||!sourceAllows(photonEnergy(source),cal.target)||source.trace.failed||source.trace.breaks.size||
     !source.trace.peaks.some(p=>independentPeak(source.trace,p)&&Math.abs(p.e-source.cfg.shift-cal.measured)<=source.trace.step))return null;
  return {block:scans.indexOf(source),measured:cal.measured,target:cal.target};
}
function finishScreen(t,s,result,rawVotes,trial,conflict,manualReference=null){
  const first=result.hits[0],orb=first?.orb;
  const rawIndependent=independentReferences12(rawVotes,[orb]);
  const trialIndependent=trial&&independentReferences12(trial.votes,[orb])&&
    (Math.abs(trial.shift)<=t.tol||trial.correctedRefs.includes(orb));
  result.axisEvidence={manualReference,rawVotes,rawIndependent,trial,trialIndependent:!!trialIndependent};
  result.axisStatus=conflict?'conflict':result.axisDiagnostic?'warning':rawIndependent||trialIndependent||manualReference?'supported':'unverified';
  result.axisSupported=!!(rawIndependent||trialIndependent||manualReference);
  for(const hit of result.hits){
    hit.branchReview=branchCheck(t,hit);
    if(hit.branchReview)result.notes.push(hit.orb+'：'+hit.branchReview+'，请复核原始谱与竞争解释。');
    if(hit.level==='confirmed'&&(conflict||!result.axisSupported||hit.branchReview))hit.level='pending';
  }
  if(first?.branchReview==='单线或未分辨分裂不能解释另一处强峰'&&!first.discriminator){
    if(!manualReference&&!conflict){
      result.axisSupported=false;
      result.axisStatus=result.axisDiagnostic?'warning':'unverified';
      result.notes.push('跨窗线位试配不足以核实这个强峰组合的绝对能标。');
    }
    result.alternatives=result.hits.splice(0).filter(h=>!h.unreachable);
    result.notes.push('无可推荐首项。强峰尚无解释，原轴位置匹配仅供查表。');
  }
  result.priorityReview=result.hits[0]?.level==='confirmed'&&!!result.axisDiagnostic;
  return result;
}
function screenStatus(s,result){
  const states={unverified:'能标未验证',conflict:'独立跨窗证据支持能标冲突',warning:'能标假设告警',supported:result.axisEvidence.manualReference?'独立参照记录已核对':'跨窗异线支持能标试算'};
  const flags=[states[result.axisStatus]];
  if(result.axisStatus==='warning'&&!result.axisSupported)flags.push('能标未验证');
  if(result.priorityReview)flags.push('带警确认 · 需优先复核');
  if(!(photonEnergy(s)>0))flags.push('hν 未知 · 采集条件未验证');
  if(!sourceAllows(photonEnergy(s),s.trace.peaks[0]?.e))flags.push('实测主峰位置在当前光源下不可达');
  if(s.trace.area<0)flags.push('负净面积 · 不可用于定量');
  return flags.join('　｜　');
}
const screeningLimits='限专家整理轨道线索。确认仅指轨道筛查证据；采集可行性、拟合可用性及定量许可须分别核验。hν 未知仍可能给出轨道确认，需补录真实光源。负净面积仍可能有轨道线索，不可用于定量。无首项保留未判，人工签认后方可引用。';
function evidence9(t,s,sampleFiles=[]){
  const photon=photonEnergy(s);
  const valid=t.peaks.length&&!t.failed&&!t.breaks.size&&t.area!=null&&t.x.at(-1)-t.x[0]<=400;
  const trials=valid?chargeTrial11(t,s,sampleFiles):null;
  const alert=trials?.alert;
  const trial=(alert?.axisConflict&&alert)||trials?.calibration||alert;
  const charge=selfCharge10(t,trial,photon);
  const overLimit=trial&&Math.abs(trial.shift)>chargeLimit11;
  if(!sourceAllows(photon,t.peaks[0]?.e)){
    const result={hits:[],notes:['实测主峰在当前光源下不可达。']};
    if(alert)result.axisDiagnostic=alert;
    return finishScreen(t,s,result,s&&valid?rawAxisVotes12(t,s,sampleFiles):[],trials?.calibration,!!trial?.axisConflict,recordedReference(t,s,sampleFiles));
  }
  const result=baselineEvidence10(t,photon);
  result.hits=result.hits.map(hit=>({...hit,level:hit.level??(hit.reason?'structural':hit.conflict?'spacing':hit.broad?'broad':'confirmed')}));
  if(!valid){checkSource12(result,photon,t);arbitrate12(t,result);return finishScreen(t,s,result,[],null,false);}
  const competing=charge&&!overLimit&&Math.abs(charge.shift)>t.tol&&
    result.hits.some(hit=>hit.orb!==charge.orb)&&diverseVotes11(charge.votes)&&
    peerEvidence109(charge,s,sampleFiles).length>0;
  const axisConflict=trial?.axisConflict||competing;
  if(competing){
    result.axisDiagnostic=trial;
    result.notes.push('能标诊断：假设，非测量。将窗 #'+(trial.carbonBlock+1)+' 假设为碳，所需偏移 '+trial.shift+' eV，试算轨道 '+charge.orb+' 与原轴候选冲突。参与试算的窗 '+trial.votes.map(v=>'#'+(v.block+1)).join('、')+'。请核查能标参照。');
  }
  if(alert){
    result.axisDiagnostic=alert;
    result.notes.push('能标诊断：假设，非测量。将窗 #'+(alert.carbonBlock+1)+' 的峰顶 '+alert.carbonPeak.toFixed(2)+' eV 假设为碳，所需偏移 '+(alert.shift>0?'+':'')+alert.shift+' eV 超出荷电常见范围（上限 ±'+chargeLimit11+' eV）。试算目标 '+alert.correctedTarget.toFixed(3)+' eV：'+([...new Set(alert.correctedRefs)].join('/')||'无近邻')+'；票源 '+alert.votes.map(v=>'#'+(v.block+1)+' '+[...new Set(v.refs.map(ref=>ref[0]))].join('/')).join('、')+'；'+(alert.independent?'异线票含非碳参照':'重复或非独立票，不能校准')+'。请核查能标参照或导出错误。未移动能轴。');
    if(alert.envelopeRefs?.length)result.notes.push('试算目标的峰宽范围与 '+[...new Set(alert.envelopeRefs)].join('/')+' 相容，并有同元素异线票；仅用于检出能标冲突，不扩大候选匹配容差。');
  }
  if(!result.hits.length||trial?.axisConflict){
    const candidate=axisConflict?charge:(spacing10(t)||charge);
    if(candidate&&sourceAllows(photon,candidate.be,t.peaks[0].e)){
      const reasons=[];
      if(candidate.rule==='A'){
        if(overLimit)reasons.push('能标偏移超限');
        if(!diverseVotes11(candidate.votes))reasons.push('互证参照环境单一或不明');
      }
      if(s&&sampleFiles.includes(s)&&sampleFiles.some(scan=>scan!==s&&s.data.acquisition&&scan.data.acquisition===s.data.acquisition&&scan.group===s.group)){
        candidate.peerEvidence=peerEvidence109(candidate,s,sampleFiles);
        if(!candidate.peerEvidence.length)reasons.push('其他窗无独立的候选元素一致证据');
      }
      candidate.level=reasons.length?'pending':'confirmed';
      if(reasons.length){result.pending=candidate;result.notes.push('列表外假设：'+candidateText11(candidate)+'；'+reasons.join('；')+'。不列入首选。');}
      else result.hits.push(candidate);
      const basis=candidate.rule==='B'?'规则 B：实测间距 '+candidate.measured.toFixed(2)+' eV，参考 '+candidate.gap.toFixed(2)+' eV。':'规则 A：同文件窄窗按烃碳 284.8 eV 试算。';
      const offset=Math.abs(Math.abs(candidate.shift)-chargeLimit11)<.01?String(candidate.shift):signed(candidate.shift,2);
      result.notes.push(basis+'相对原峰所需偏移 '+offset+' eV；参与试算窗数 '+candidate.witnesses+(candidate.rule==='B'?'（只用本窗间距）':'')+'。未平移能轴，原窗口保留。仅供查谱，不作拟合或定量依据。');
      if(candidate.votes)result.notes.push('碳假设窗 #'+(candidate.carbonBlock+1)+'；参与试算的票：'+candidate.votes.map(vote=>'#'+(vote.block+1)+' '+[...new Set(vote.refs.map(ref=>ref[0]))].join('/')).join('、')+'。');
      if(candidate.peerEvidence?.length)result.notes.push('其他窗的一致线索（不另计偏移票）：'+candidate.peerEvidence.map(peer=>'#'+(peer.block+1)+' '+peer.orb+' '+peer.energy.toFixed(2)+' eV').join('、')+'。');
    }else result.notes.push('当前容差内无可靠主线。先检查能量参照和其他元素的峰间距，绝缘样品可能发生数 eV 的共同偏移。补同次采集的其他谱区可做跨窗复核。');
  }
  const has=orb=>result.hits.some(hit=>hit.orb===orb);
  for(const hit of [...result.hits,...(result.pending?[result.pending]:[])]){
    if(hit.state&&(hit.reason||hit.rule||hit.broad||hit.state.includes('单质固体定位参照')))
      result.notes.push(hit.orb+' 候选参照：'+hit.state+'（'+hit.source+'）。文献环境不等于本样品环境。');
  }
  const covers=orb=>screeningAnchors10.some(([line,be])=>line===orb&&be>=t.x[0]&&be<=t.x.at(-1));
  if(has('Y 3d')||!result.hits.length&&covers('Y 3d')||has('Bi 4f')&&has('S 2p')||result.hits.some(hit=>rare9.some(([element])=>hit.orb===element+' 4d')))
  {
    const named=rare9.filter(([element])=>has(element+' 4d'));
    const near=rare9.filter(([,energy])=>energy>=t.x[0]&&energy<=t.x.at(-1));
    const lines=(named.length&&!result.hits[0]?.broad?named:near).flatMap(([element])=>{
      const energy=rare3d11[element],alt=anchors.find(([orb])=>orb===element+' 4f');
      return [...(!alt||!photon||energy<photon?[[element+' 3d₅/₂',energy]]:[]),...(alt?[alt.slice(0,2)]:[])];
    });
    result.notes.push('稀土 4d 多重态与相邻主线可重叠，需其他谱区互证：'+reviewLines11(photon,lines));
  }
  if(has('Cu 3p')||has('Al 2p'))result.notes.push('Cu 3p / Al 2p 需其他谱区互证：'+reviewLines11(photon,[['Al 2s',117.8],['Cu 2p',932.62]]));
  if(has('Sb 3d')&&has('O 1s'))result.notes.push('Sb 3d / O 1s 重叠，需其他谱区互证；若怀疑 V 2p，'+reviewLines11(photon,[['V 2p（507–527 eV 窗）',512]]));
  if(has('W 4f')||has('Ge 3d')||!result.hits.length&&covers('Ge 3d')&&covers('W 4f'))result.notes.push('Ge 3d / W 4f 需其他谱区互证；若怀疑硒化锗，'+reviewLines11(photon,[['Se 3d',54.6],['W 4d',243.5]]));
  checkSource12(result,photon,t);
  const rawVotes=s&&sampleFiles.includes(s)?rawAxisVotes12(t,s,sampleFiles):[];
  for(const hit of result.hits){
    if(axisConflict&&(overLimit||hit.orb!==charge.orb))hit.axisConflict=true;
    const feasible=trials?.calibration;
    const corroborated=feasible&&(Math.abs(feasible.shift)<=t.tol||feasible.correctedRefs.includes(hit.orb))&&independentReferences12(feasible.votes,[hit.orb]);
    if(alert&&hit.level==='confirmed'&&!hit.axisConflict&&!corroborated){
      hit.rawAxisVotes=rawVotes;
      const localStructure=hit.paired||hit.support||spacing10(t)?.orb===hit.orb;
      const uncontestedScale=feasible&&!competing&&!alert.correctedRefs.length&&!alert.axisConflict;
      if(!independentReferences12(rawVotes,[hit.orb])||!(localStructure||uncontestedScale)){
        hit.axisUnverified=true;
        result.notes.push(hit.orb+'：超限假设不是校准值；原轴缺乏独立谱线、目标结构或限内试算的充分支持，不能确认。');
      }
    }
    if(hit.level==='confirmed'&&(hit.axisConflict||hit.axisUnverified))hit.level='pending';
  }
  arbitrate12(t,result);
  if(result.hits.length&&result.hits.every(hit=>hit.unreachable||hit.axisUnverified||hit.axisConflict&&!hit.paired&&!hit.reason&&!hit.broad&&!hit.conflict&&!hit.rule)){
    result.alternatives=result.hits.splice(0).filter(h=>!h.unreachable);
    if(result.alternatives.length)result.notes.push('无可推荐首项。仅供排查的原轴解释：'+result.alternatives.map(candidateText11).sort().join('、')+'。');
  }
  if(result.hits[0]?.unreachable)result.alternatives=result.hits.splice(0).filter(h=>!h.unreachable);
  else result.hits=result.hits.filter(hit=>!hit.unreachable);
  return finishScreen(t,s,result,rawVotes,trials?.calibration,axisConflict,recordedReference(t,s,sampleFiles));
}
function guidance9(s){
  if(s.cfg.mode!=='narrow'||s.data.meta?.auger||isBandOnly(s.data.meta)||s.band)return '';
  const result=evidence9(s.trace,s,files),{hits,notes}=result;
  const adjacent=files.includes(s)&&!s.cfg.shift&&!s.cfg.ap&&!s.control&&!s.cropped?files.filter(b=>b!==s&&groupKey(b)===groupKey(s)&&!b.band&&!b.cfg.shift&&!b.cfg.ap&&!b.cropped&&b.cfg.mode==='narrow'&&!b.data.meta?.auger&&!isBandOnly(b.data.meta)&&(!b.cfg.orb||b.cfg.guessed||['O 1s','C 1s'].includes(b.cfg.orb))):[];
  const sources=new Map(adjacent.map(scan=>[scan.trace,photonEnergy(scan)]));
  const advisory=inspect10(s.trace,[...sources.keys()],photonEnergy(s),trace=>sources.get(trace));
  const msg=hits.length?'主峰独立筛查（未使用样品标签）　'+hits.slice(0,3).map(candidateText11).join(' / ')+'。候选需用其他谱区验证。':'主峰独立筛查（未使用样品标签）　无首项。';
  return '<p class="'+(result.priorityReview?'warn flag':'notice')+'">'+html(screenStatus(s,result))+'</p>'+[msg,...notes,...saltCheck9(s),...advisory.notes,screeningLimits].filter(Boolean).map(n=>'<p class="mini">'+html(n)+'</p>').join('');
}

// XI ASCII tags may be reordered. Only parse unscaled Data Array nodes.
function parseXI9(text,confirmed=false){
  if(!confirmed)throw Error('请核实 XI 原始数组按高结合能到低结合能排列后，在导入页勾选 MRS 选项。');
  if(text.length>16e6)throw Error('MRS 文件过大，请分区导出。');
  const a=text.trim().split(/\r\n?|\n/).map(q=>q.trim());
  const fail=()=>{throw Error('XI 多区记录不完整，或不是支持的等间距原始 Data Array。拒绝导入缩放、背景和拟合列。');};
  if(!/^file_version=[12]$/.test(a[0]))fail();
  const count=Number(a.slice(0,32).find(q=>q.startsWith('regions='))?.slice(8));
  if(!Number.isInteger(count)||count<1||count>128)fail();
  const number=s=>{if(!s||!Number.isFinite(spectralCell(s)))fail();return +spectralCell(s);};
  const out=[];let start=0;
  for(let i=0;i<a.length;i++){
    if(a[i].startsWith('sub_data_file='))start=i;
    if(a[i]!=='data=Data Array')continue;
    const j=a.indexOf('!',i+1);
    if(j<i||j>i+12||out.length>=count)fail();
    const attr=(k,lo=i-2)=>a.slice(Math.max(0,lo),j).find(q=>q.startsWith(k+'='))?.slice(k.length+1);
    const n=number(attr('array_size')),lo=number(attr('lo_be')),hi=number(attr('up_be'));
    if(!Number.isInteger(n)||n<8||n>1e5||!(hi>lo)||a[j+n+1]!=='!')fail();
    const x=Array.from({length:n},(_,l)=>lo+(hi-lo)*l/(n-1)),y=a.slice(j+1,j+n+1).map(number).reverse();
    const label='XI #'+(out.length+1)+' · '+lo+'–'+hi+' eV';
    const value=k=>{const z=Number(attr(k,start));return Number.isFinite(z)&&z>0?z:null;};
    const fg=value('fgeV'),dwell=value('det_ms');
    const warnings=['XI 多区文件，按已确认的降序结合能和两端点还原等步长横轴。只取原强度。轨道和计数口径需核对。'];
    if(fg)warnings.push('原记录 fgeV 为 '+fg+'。电荷中和设置不能直接换算成样品偏移。能量轴未平移。');
    out.push({x,y,orb:'',label,warnings,meta:{xi:true,blockName:label,unit:'原强度',photon:value('xrays_ev'),pass:value('pass_ev'),sweeps:value('scan_total'),dwell:dwell?dwell/1000:null,fg}});
    i=j+n+1;
  }
  if(out.length!==count)fail();
  return out;
}
function saltCheck9(s){
  const group=files.filter(v=>groupKey(v)===groupKey(s)&&seriesCore(v)&&!v.cfg.guessed&&!v.cfg.ap);
  if(!group.includes(s))return [];
  const notes=[];
  for(const [name,one,be,two,other] of [['KBr','K 2p',292.9,'Br 3d',68.3],['NaCl','Na 1s',1070.8,'Cl 2p',198.5],['LiF','Li 1s',56.1,'F 1s',685],['CsCl','Cs 3d',723.7,'Cl 2p',198.5]]){
    if(![one,two].includes(s.cfg.orb))continue;
    const value=(orb,ref)=>{
      const list=group.filter(b=>b.cfg.orb===orb);
      if(list.length!==1||list[0].cfg.shift!==s.cfg.shift)return null;
      const t=list[0].trace,p=t.peaks[0];
      return !t.failed&&!t.breaks.size&&t.area>0&&independentPeak(t,p)&&sourceAllows(photonEnergy(list[0]),ref,p.e)&&Math.abs(p.e-ref)<=7?p.e-ref:null;
    };
    const a=value(one,be),b=value(two,other);
    if(a==null||b==null)continue;
    notes.push('按 '+name+' 的参照假设，'+one+' 和 '+two+' 峰顶分别偏移 '+signed(a,2)+' 与 '+signed(b,2)+' eV。'+
      (Math.abs(a-b)<.5&&Math.abs(a)>.7?'两处共同偏移，优先核验能标和荷电中和。':Math.abs(a-b)>=.5?'偏移不一致，检查差分荷电、峰重叠和相组成。':'未见明显共同大偏移。')+'未作能量校正，不确定物相。');
  }
  return notes;
}

// Non-binding consistency check on independent carbon and oxygen windows.
// No data, analysis state, assigned line or sensitivity factor is changed.
function offsetPreview9(s){
  if(!files.includes(s)||s.cfg.ap||s.cfg.shift||s.cropped||s.control||s.trace.breaks.size||s.trace.failed||!(s.trace.area>0))return [];
  const p=s.trace.peaks[0];
  if(!independentPeak(s.trace,p))return [];
  function pick(lo,hi,orb,ref){
    const hits=files.filter(a=>a!==s&&groupKey(a)===groupKey(s)&&a.cfg.mode==='narrow'&&
      !a.cfg.ap&&!a.cfg.shift&&!a.cropped&&!a.band&&!a.data.meta?.auger&&!isBandOnly(a.data.meta)&&
      (!a.cfg.orb||a.cfg.guessed||a.cfg.orb===orb)&&!a.trace.breaks.size&&!a.trace.failed&&a.trace.area>0&&
      a.trace.x.at(-1)-a.trace.x[0]<=32&&independentPeak(a.trace,a.trace.peaks[0])&&
      sourceAllows(photonEnergy(a),ref,a.trace.peaks[0].e)&&a.trace.peaks[0].e>=lo&&a.trace.peaks[0].e<=hi);
    return hits.length===1?hits[0].trace.peaks[0].e:null;
  }
  const c=pick(278,291,'C 1s',284.8),o=pick(523,538,'O 1s',531.4);
  if(c==null||o==null||Math.abs(c-284.8)<1.2||Math.abs(c-284.8-(o-531.4))>1.25)return [];
  if(p.e<12)return [];
  const trial=p.e+284.8-c;
  const photon=photonEnergy(s);
  if(!sourceAllows(photon,trial,p.e))return [];
  const cand=[...new Set(matches(trial,[],s.trace.tol).filter(a=>sourceAllows(photon,a.be,p.e)&&!a.singleMineral&&a.gap>=0).map(a=>a.orb))].slice(0,3);
  if(!cand.length)return [];
  return ['共同偏移试算。同组另两区峰顶为 '+c.toFixed(2)+'、'+o.toFixed(2)+' eV。仅假设它们是 284.8 的烃碳和约 531.4 的氧，主峰会落在 '+trial.toFixed(2)+' eV'+(cand.length?'（峰位候选 '+cand.join(' / ')+'）':'')+'。碳、氧的化学态及差分荷电必须另证。未改能轴、候选排序或定量。'];
}
function broadRare9(t){
  const p=t.peaks[0];
  if(!independentPeak(t,p)||!t.x||t.x.at(-1)-t.x[0]<25||t.breaks.size||t.failed||!(t.area>0))return [];
  if(p.width<3&&t.peaks.filter(q=>independentPeak(t,q)&&q.prom>p.prom*.1).length<3)return [];
  return rare9.map(([e,be])=>({orb:e+' 4d',be,state:'单质固体定位参照；多重态，非精确匹配',source:'van der Heide，第 2 版，表 C.2，pp. 293–294',delta:p.e-be,broad:true,gap:0}))
    .filter(q=>Math.abs(q.delta)<=clamp(.35*p.width,2.3,3)).sort((a,b)=>Math.abs(a.delta)-Math.abs(b.delta)).slice(0,2);
}

// Check both ends of a rare-earth manifold before inferring an isolated line.
// These are shape flags, never hard constraints on component areas.
function manifoldReference11(orb,be){
  const line=anchors.find(ref=>ref[0]===orb&&ref[1]===be);
  return {orb,state:line[3],source:line[4]};
}
function manifold9(t){
  const p=t.peaks[0];
  if(!t.x||t.failed||t.breaks?.size||!(t.area>0)||!independentPeak(t,p))return null;
  const second=t.peaks.slice(1).filter(q=>independentPeak(t,q)&&q.prom>.08*p.prom);
  if(p.width>=2.5&&Math.abs(p.e-196.3)<7&&second.some(q=>q.width>=2.5&&Math.abs(q.e-p.e-9.8)<.45&&Math.abs(Math.log(q.width/p.width))<.45))
    return {...manifoldReference11('Lu 4d',196.3),be:196.3,gap:0,reason:'宽峰间距与 Lu 4d 参照 196.3 / 206.1 eV 相符（H 表 C.2）。核查低能端是否叠加 B 1s 及能标偏移。'};
  if(p.width>=3&&Math.abs(p.e-191.5)<=2&&second.some(q=>Math.abs(q.e-182.4)<=2&&Math.abs(p.e-q.e-9.1)<.7))
    return {...manifoldReference11('Yb 4d',182.4),be:191.5,gap:0,reason:'高结合能宽峰与低结合能结构符合 Yb 4d 的两处参照（H 表 C.2）。该能区可能存在 B 1s 重叠。不得单凭高能端归为硼。'};
  if(Math.abs(p.e-834.8)<=6&&p.width>1&&t.x.at(-1)-t.x[0]>30){
    const q=second.find(v=>Math.abs(v.e-p.e-16.8)<.35&&v.prom>.25*p.prom&&Math.abs(Math.log(v.width/p.width))<.6);
    if(q)return {...manifoldReference11('La 3d',834.8),be:834.8,gap:0,reason:'两组包络相隔 '+(q.e-p.e).toFixed(2)+' eV，与 La 3d 间距相符。相对 834.8 eV 参照偏移 '+(p.e-834.8).toFixed(2)+' eV。需先核实能标与卫星结构，未自动定性或移轴。'};
  }
  return null;
}
