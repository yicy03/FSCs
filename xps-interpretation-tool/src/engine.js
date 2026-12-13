"use strict";
const mean = values => values.reduce((s,v)=>s+v,0)/values.length;
const clamp = (v,lo,hi)=>Math.max(lo,Math.min(v,hi));
function median(values) {
  const a = [...values].sort((a,b)=>a-b);
  return (a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2;
}
function extent(values) {
  let lo=Infinity, hi=-Infinity;
  for(const n of values) { if(n<lo)lo=n; if(n>hi)hi=n; }
  return [lo,hi];
}
function integral(x,y) {
  let sum=0;
  for(let i=1;i<x.length;i++) sum+=(x[i]-x[i-1])*(y[i]+y[i-1])*0.5;
  return sum;
}
function parseXY(text,options={}) {
  const {xcol=1,ycol=2,axis='auto',photon,work}=options;
  if (xcol===ycol || ![xcol,ycol].every(n=>Number.isInteger(n)&&n>0))
    throw Error('Energy and intensity columns must be distinct positive integers. ');
  if (/\x00/.test(text)) throw Error('Text data required. Export a UTF-8 CSV or TXT file. ');
  const values=[];
  const kineticHeader=/kinetic[ _-]*energy|\u52a8\u80fd|\bE[ _-]?kin\b|\bK\.?E\.?\b/i;
  const bindingHeader=/binding[ _-]*energy|\u7ed3\u5408\u80fd|\bE[ _-]?bind\b|\bB\.?E\.?\b/i;
  let axisLabel='',ambiguous=false;
  function numericCell(token){
    const v=token.trim();
    if(/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?([eE][+-]?\d+)?$/.test(v)){
      if(v.includes('.')||v.split(',').length>2||options.thousands)return v.replace(/,/g,'');
      ambiguous=true;
    }
    return v.replace(',','.');
  }
  let extra=false, skipped=0;
  for(let line of text.replace(/^\uFEFF/,'').split(/\r\n?|\n/)) {
    line=line.replace(/−/g,'-').replace(/["“”]/g,'');
    if (!line.trim()) continue;
    const comment=/^\s*(?:#|\/\/|!|%)/.test(line);
    line=line.replace(/^\s*(?:#|\/\/|!|%)\s*/,'');
    const separated=/[;\t,]/.test(line);
    const cells=line.includes('\t')?line.split('\t').map(numericCell):
      line.includes(';')?line.split(';').map(numericCell):line.includes(',')?line.split(','):line.trim().split(/\s+/);
    const a=cells[xcol-1]?.trim(), b=cells[ycol-1]?.trim();
    if(comment||!a||!b||!Number.isFinite(+a)||!Number.isFinite(+b)){
      const h=separated?a:cells.slice(xcol-1).join(' ');
      const column=h&&/^(?:kinetic[ _-]*energy|binding[ _-]*energy|\u52a8\u80fd|\u7ed3\u5408\u80fd|E[ _-]?(?:kin|bind)\b|[KB]\.?E\.?\b)/i.test(h)&&
        !/[=:]/.test(h)&&(!comment||/intensity|counts|cps|\u5f3a\u5ea6|\u8ba1\u6570|(?:^|\s)I$/i.test(line))&&
        (separated||/intensity|counts|cps|\u5f3a\u5ea6|\u8ba1\u6570|(?:^|\s)I$|^\w+\s+energy\s*(?:[\[(]?eV[\])]?)?$/i.test(line));
      if(!values.length){
        if(column)axisLabel=h;
      }else if(column&&!comment)throw Error('Repeated energy header. Import scans separately. ');
      else if(!comment&&/^\s*[-+.\d]/.test(line))skipped++;
      continue;
    }
    if(cells.length>2) extra=true;
    values.push([+a,+b]);
  }
  if(axis==='auto' && kineticHeader.test(axisLabel)&&!bindingHeader.test(axisLabel))
    throw Error('Kinetic energy header detected. Select kinetic energy at import and verify the photon energy and work function correction. ');
  if(axis==='ke'){
    if(!(photon>0&&Number.isFinite(photon)&&Number.isFinite(work)&&work>=0&&work<photon))
      throw Error('Enter the photon energy and analyzer work function term. ');
    for(const row of values) row[0]=photon-work-row[0];
  }
  const grouped=new Map();
  for(const [x,y] of values){
    const entry=grouped.get(x)||[0,0];
    entry[0]+=y;entry[1]++;
    grouped.set(x,entry);
  }
  const x=[...grouped.keys()].sort((a,b)=>a-b);
  if (x.length<8) throw Error('At least 8 distinct energy points are required. Check delimiter and column numbers. ');
  const y=x.map(v=>grouped.get(v)[0]/grouped.get(v)[1]);
  if(y.some(v=>!Number.isFinite(v))) throw Error('Intensity exceeds the numeric range. ');
  const warnings=[];
  if(ambiguous)warnings.push('A single comma followed by three digits without a decimal point is treated as a decimal comma. If it is a thousands separator, select that option and reimport. ');
  if(extra) warnings.push('Multicolumn data: selected columns '+xcol+', '+ycol+' . ');
  if(values.length>x.length) warnings.push('Duplicate energy points averaged; merged '+(values.length-x.length)+' rows. Verify the file contains only one spectrum. ');
  if(skipped)warnings.push('Skipped '+skipped+' rows with missing or invalid values. ');
  if(axis==='ke') warnings.push('Converted BE = '+photon+' − KE − '+work+' eV. ');
  return {x,y,warnings};
}
// Standard regular-scan subset with explicit eV axis and interleaved ordinates.
// The first channel is retained as recorded. CasaXPS annotations are not reapplied.
function parseVamas(text,options={}){
  const a=text.replace(/^\uFEFF/,'').split(/\r\n?|\n/).map(v=>v.trim());
  const bad=()=>{throw Error('Only NORM / MAP VAMAS with complete XPS / UPS records and an explicit uniform energy axis is supported. Export two-column data instead. ');};
  const num=i=>{
    if(!a[i]||!Number.isFinite(+a[i]))bad();
    return +a[i];
  };
  const count=i=>{
    const v=num(i);
    if(!Number.isInteger(v)||v<0||v>a.length)bad();
    return v;
  };
  const m=6+count(5);
  const map=a[m]==='MAP';
  if((!map&&a[m]!=='NORM')||a[m+1]!=='REGULAR')bad();
  const exp=m+(map?6:3);
  const inclusion=exp+1+2*count(exp);
  if(num(inclusion)!==0||count(inclusion+1)!==0||count(inclusion+2)!==0||count(inclusion+3)!==0)bad();
  const blocks=count(inclusion+4),out=[];
  const declared=a.slice(6,m).filter(v=>/^CasaRowLabel:/i.test(v)).map(v=>v.replace(/^CasaRowLabel:/i,'').trim());
  let start=inclusion+5;
  while(out.length<blocks){
    const technique=start+10+count(start+9),calibrations=new Set();
    const history=a.slice(start+10,technique);
    for(const line of history){
      const record=line.match(/^Calib\s+M\s*=\s*([-+.\d]+)\s+A\s*=\s*([-+.\d]+)\s+BE\s+ADD$/i);
      if(record){
        const shift=Number(record[2])-Number(record[1]);
        if(Number.isFinite(shift)) calibrations.add(shift);
      }
    }
    const ups=a[technique]==='UPS';
    if(!ups&&a[technique]!=='XPS')bad();
    const src=technique+1+(map?2:0)+count(exp);
    const photon=num(src+1);
    const axis=src+(map?21:19);
    const kinetic=/^kinetic energy$/i.test(a[axis]);
    if(!kinetic&&!/^binding energy$/i.test(a[axis]))bad();
    const unitD=a[axis+1].toLowerCase()==='d';
    if(unitD&&!options.allowD)throw Error('Energy unit d is ambiguous. Confirm it means eV before enabling the import compatibility option. ');
    if(a[axis+1].toLowerCase()!=='ev'&&!unitD)bad();
    const begin=num(axis+2),step=num(axis+3),channels=count(axis+4);
    if(step===0||!channels||channels>128||!(photon>0&&photon<1e6))bad();
    const params=axis+12+2*channels;
    const size=params+1+count(params)*3;
    const length=count(size),offset=size+1+channels*2;
    if(length%channels!==0||length/channels<8||length+offset>a.length)bad();
    const work=options.axis==='ke'?options.work:0;
    if(kinetic&&(!Number.isFinite(work)||work<0||work>=photon))bad();
    const x=[],y=[],transmissionValues=[];
    const tr=Array.from({length:channels-1},(_,j)=>a[axis+7+2*j]).findIndex(v=>/transmission/i.test(v))+1;
    for(let i=0;i<length/channels;i++){
      const v=begin+i*step;
      x.push(kinetic?photon-v-work:v);
      y.push(num(offset+channels*i));
      if(tr)transmissionValues.push(num(offset+channels*i+tr));
    }
    if(x[0]>x[1]){x.reverse();y.reverse();transmissionValues.reverse();}
    const label=(a[axis-3]+' '+a[axis-2]).trim().replace(/\s+/g,' ');
    const clean=v=>v.replace(/\s+/g,'').toLowerCase();
    const auger=!ups&&(isAugerName(label)||isAugerName(a[start]));
    const orb=auger||ups?'':orbitals.find(o=>clean(o)===clean(label)||clean(o)===clean(a[start]))||'';
    const sample=a[start+1],blockName=a[start];
    const warnings=['VAMAS · '+a[axis+5]+', using raw intensity from the first channel. Check counting time, transmission function and original software corrections. '];
    if(unitD)warnings.push('Unit d treated as eV following user confirmation. Check instrument export documentation. ');
    if(ups)warnings.push('UPS supports only valence band and cutoff analysis. Core-level attribution, peak fitting and quantification are disabled. ');
    if(history.some(l=>/^PCA Coefs/i.test(l)))warnings.push('PCA coefficients are present in the source. Check preprocessing history; adjacent smoothed points are not independent counts. ');
    if(kinetic)warnings.push('Converted using file photon energy: BE = '+photon+' − KE − '+work+' eV. ');
    const mode=axis+5+2*channels;
    const meta={photon,work,kinetic,auger,transition:label,sample,blockName,pass:num(src+(map?10:8)),unit:a[axis+5],dwell:num(mode+1),sweeps:num(mode+2),
      ups,transmission:!!tr,transmissionValues:tr?transmissionValues:null};
    for(const k of ['pass','dwell','sweeps'])if(meta[k]<=0||meta[k]>=1e30)meta[k]=null;
    const placeholder=!orb&&(!a[start]||/^data_\d+$/i.test(a[start]))&&/^data_\d+/i.test(label);
    if(placeholder)warnings.push('Block '+(out.length+1)+' has no verifiable orbital name. The window is labeled by its first and last energies. Cross-check against other regions. ');
    out.push({x,y,orb,label:orb||(placeholder?'#'+(out.length+1)+' · '+x[0].toFixed(1)+'–'+x.at(-1).toFixed(1)+' eV':a[start]),warnings,meta,calibrations});
    start=offset+length;
  }
  if(!out.length||!/^end of experiment/i.test(a[start]))bad();
  const identified=v=>v&&!/^(not specified|none|unknown|n\/a)$/i.test(v);
  const labels=new Set(out.map(b=>b.meta.sample).filter(identified));
  const multi=labels.size>1||declared.filter(identified).length>1;
  // Never let a charge reference in one experimental state shift another.
  const sets=new Map();
  for(const b of out){
    b.meta.multi=multi;
    const group=multi?(identified(b.meta.sample)?b.meta.sample:'Ungrouped · '+(out.indexOf(b)+1)):'';
    b.meta.group=group;
    if(!sets.has(group))sets.set(group,new Set());
    for(const value of b.calibrations)sets.get(group).add(value);
    delete b.calibrations;
  }
  for(const block of out){
    const calibrations=sets.get(block.meta.group);
    if(calibrations.size===1){
      const [shift]=calibrations;
      block.recordedShift=shift;
      if(options.applyRecorded && !(options.axis==='ke'&&options.work))block.sourceShift=shift;
    } else if(calibrations.size>1)block.warnings.push('Different calibration records for the same sample. Verify each spectrum. ');
  }
  return out;
}

function background(x,y,kind) {
  if(kind==='none')return {base:y.map(()=>0)};
  const n=clamp(Math.floor(x.length*0.03),1,7);
  const lo=mean(y.slice(0,n)), hi=mean(y.slice(-n));
  let base=x.map(v=>lo+(hi-lo)*(v-x[0])/(x.at(-1)-x[0]));
  if(kind==='linear')return {base};
  const notice=hi<lo?'The high-BE endpoint is below the low-BE endpoint. Check for a neighboring tail or sloping background. '+(kind==='smart'?'Reverted to linear background. Check endpoints. ':'Downward Shirley background retained. Try automatic fallback or select different endpoints. '):'';
  if(notice&&kind==='smart')return {base,notice,actual:'linear'};
  const [min,max]=extent(y);
  for(let iter=0;iter<120;iter++){
    let area=0;
    const cum=[0];
    for(let i=1;i<x.length;i++){
      const a=Math.max(0,y[i-1]-base[i-1]), b=Math.max(0,y[i]-base[i]);
      area+=(x[i]-x[i-1])*(a+b)/2;
      cum.push(area);
    }
    if(!(area>0))return {base,notice,warning:'Shirley background gives no positive net area. Change endpoints or background. '};
    let err=0;
    for(let i=0;i<base.length;i++){
      const diff=lo+(hi-lo)*cum[i]/area-base[i];
      base[i]+=0.6*diff;
      err=Math.max(err,Math.abs(diff));
    }
    if(err<=1e-7*(max-min))return {base,notice};
  }
  return {base,notice,warning:'Shirley background did not converge in 120 iterations. Check endpoints. '};
}

// Local maxima on a gently smoothed trace, then a prominence and a noise gate.
// Widths are interpolated at half prominence. Fitting and integration use raw data.
function detect(x,y,percent,distance){
  const n=x.length, [lo,hi]=extent(y);
  if(lo===hi) return [];
  const smooth=y.map((v,i)=>i&&i<n-1?(y[i-1]+2*v+y[i+1])/4:v);
  const diff=y.slice(2).map((v,i)=>Math.abs(v-2*y[i+1]+y[i]));
  const noise=median(diff)/(Math.sqrt(6)*0.67449);
  const cutoff=Math.max((hi-lo)*percent/100,noise*3);
  const peaks=[];
  for(let i=1;i<n-1;i++){
    const top=smooth[i];
    if(top<=smooth[i-1]||top<smooth[i+1])continue;
    let left=top, right=top;
    for(let j=i-1;j>=0&&smooth[j]<=top;j--) left=Math.min(left,smooth[j]);
    for(let j=i+1;j<n&&smooth[j]<=top;j++) right=Math.min(right,smooth[j]);
    const prom=top-Math.max(left,right);
    if(prom<cutoff || prom<=0) continue;
    function crossing(direction){
      let j=i;
      const h=top-prom/2;
      while(j>0&&j<n-1&&smooth[j]>h)j+=direction;
      const k=j-direction;
      if(smooth[j]>h||smooth[k]<=smooth[j])return x[j];
      return x[j]+(x[k]-x[j])*clamp((h-smooth[j])/(smooth[k]-smooth[j]),0,1);
    }
    const a=x[i]-x[i-1],b=x[i+1]-x[i];
    const before=(top-smooth[i-1])/a, after=(smooth[i+1]-top)/b;
    const dx=clamp((before*b+after*a)/(2*(before-after)),-a/2,b/2);
    const e=x[i]+dx,loCross=crossing(-1),hiCross=crossing(1);
    const leftHalf=e-loCross,rightHalf=hiCross-e,width=hiCross-loCross;
    if(!(width>0&&Number.isFinite(e)))continue;
    const asym=leftHalf>0&&rightHalf>0?(rightHalf-leftHalf)/width:null;
    peaks.push({e,prom,contrast:noise>0?prom/noise:null,width,asym,loCross,hiCross,height:y[i],index:i});
  }
  const keep=[];
  for(const p of peaks.sort((a,b)=>b.prom-a.prom)){
    if(keep.every(q=>Math.abs(p.e-q.e)>=distance))keep.push(p);
    if(keep.length===100)break;
  }
  return keep;
}
function matches(e,peaks,tol,orb='',references=lines){
  const hits=[];
  for(const ref of references){
    const delta=e-ref.be;
    if((orb&&ref.orb!==orb)||Math.abs(delta)>tol+1e-8)continue;
    const seen=peaks.find(p=>!p.manual&&!p.fitted&&Math.abs(p.e-e)<=Math.min(tol,0.35,Math.abs(ref.gap)*0.3)&&Math.abs(p.e-ref.be)<=tol+1e-8);
    const partner=seen && ref.gap && Math.abs(ref.gap)>0?peaks.find(p=>
      p!==seen && Math.abs(p.e-seen.e-ref.gap)<=Math.min(tol,Math.abs(ref.gap)*0.35,0.85)&&
      !p.fitted && !p.manual && Math.abs(p.e-ref.be-ref.gap)<=tol+1e-8 &&
      Math.abs(p.e-e)>Math.abs(ref.gap)*0.6 &&
      Math.abs(p.e-e-ref.gap)<=Math.min(tol,Math.abs(ref.gap)*0.35,0.85)):null;
    const element=ref.orb.split(' ')[0];
    // Only use a second observed orbital from the same survey, well outside this feature.
    const support=orb?null:anchors.find(([line,be])=>line!==ref.orb&&line.startsWith(element+' ')&&
      Math.abs(be-e)>5 && peaks.some(q=>!q.manual&&!q.fitted&&Math.abs(q.e-be)<=tol));
    // A single mineral line cannot identify the phase. Keep it as a secondary reference.
    const singleMineral=!!ref.mineral;
    const rank=Math.abs(delta)/tol+(singleMineral?1.4:!ref.environmentEntry&&/example/.test(ref.state)?0.32:0)-(partner?0.55:0)-(support?0.48:0);
    hits.push({...ref,singleMineral,delta,partner:partner?.e,support:support?.[0],rank});
  }
  return hits.sort((a,b)=>a.rank-b.rank);
}
function mineralMatches(peaks,tol){
  const result=[];
  for(const [name,formula,page,refs] of [...alternateMinerals,...minerals]){
    const used=new Set(), evidence=[];
    for(const [orb,e] of Object.entries(refs)){
      const candidates=peaks.filter(p=>!used.has(p) && sourceAllows(p.photon,e,p.e) && (!p.orb || p.orb===orb) && Math.abs(p.e-e)<=tol+1e-8);
      const hit=candidates.sort((a,b)=>Math.abs(a.e-e)-Math.abs(b.e-e))[0];
      if(hit) used.add(hit);
      evidence.push({orb,expected:e,found:hit?.e,overlap:!!hit?.overlap});
    }
    if(used.size<2 || !evidence.some(r=>r.found!=null&&!['O 1s','C 1s'].includes(r.orb)))continue;
    const error=mean(evidence.filter(r=>r.found!=null).map(r=>Math.abs(r.expected-r.found)));
    result.push({name,formula,page,evidence,error,count:used.size,complete:used.size===evidence.length});
  }
  return result.sort((a,b)=>Number(b.complete)-Number(a.complete)||b.count-a.count||a.error-b.error).filter((v,i,a)=>i===a.findIndex(q=>q.name===v.name));
}
// How much positive area is lost to signal below the candidate background?
function areaBalance(x,net){
  let pos=0,neg=0;
  for(let i=1;i<x.length;i++){
    const a=net[i-1],b=net[i],h=(x[i]-x[i-1])*.5;
    if(a*b<0){
      const p=Math.max(a,b),q=-Math.min(a,b);
      pos+=h*p*p/(p+q);neg+=h*q*q/(p+q);
    }else if(a+b>0)pos+=h*(a+b);
    else neg-=h*(a+b);
  }
  return {pos,neg,percent:pos>0?100*neg/pos:null};
}
function analyze(data,cfg) {
  const x=[],y=[];
  const trans=cfg.useTransmission?data.meta?.transmissionValues:null;
  if(cfg.useTransmission&&(!Array.isArray(trans)||trans.length!==data.y.length||!trans.every(v=>Number.isFinite(v)&&v>0)))throw Error('Transmission channel is missing or contains nonpositive values. Correction unavailable. ');
  for(let i=0;i<data.x.length;i++){
    const e=data.x[i]+cfg.shift;
    if(e>=cfg.low-1e-7&&e<=cfg.high+1e-7){x.push(e);y.push(trans?data.y[i]/trans[i]:data.y[i]);}
  }
  if(x.length<8) throw Error('Select at least 8 energy points. ');
  const survey=cfg.mode==='survey';
  const widths=x.slice(1).map((v,i)=>v-x[i]);
  const step=median(widths),notes=[...data.warnings];
  if(!y.every(Number.isFinite))throw Error('Corrected intensity exceeds the numeric range. ');
  if(trans)notes.push('I / T was computed pointwise before background subtraction and peak detection. Raw intensity is preserved in the project. Check instrument conventions; do not apply T again. ');
  const breaks=new Set(),base=[],net=[],found=[];
  const res=cfg.resolution||0,tol=cfg.tol??0.7;
  widths.forEach((d,i)=>{if(d>step*5)breaks.add(i+1);});
  if(breaks.size)notes.push('Found '+breaks.size+' energy gaps (intervals exceeding 5 times the median step). Peaks were detected by segment. Select a continuous region before integration, peak fitting or extrapolation. ');
  if(!breaks.size&&extent(widths)[1]>step*2.1)notes.push('Large local step. Check for missing measurements. ');
  let start=0,failed=false,rescued=false,actualBg=survey?'none':cfg.bg==='smart'?'shirley':cfg.bg;
  for(const end of [...breaks,x.length]){
    const a=x.slice(start,end),b=y.slice(start,end);
    let bg=background(a,b,survey||a.length<3?'none':cfg.bg);
    if(bg.warning&&cfg.bg==='smart'&&!survey&&!breaks.size&&a.at(-1)-a[0]>=30&&a.length>=80){
      const trial=background(a,b,'linear'),v=b.map((z,i)=>z-trial.base[i]);
      if(integral(a,v)>0&&detect(a,v,cfg.prom,cfg.distance).filter(p=>p.width>=3*step&&(p.contrast??0)>10).length>=2){
        bg={...trial,actual:'linear',notice:'Shirley failed. The wide-window multi-peak signal uses a linear fallback for location only. Verify the background manually before quantification. '};
        rescued=true;
      }
    }
    // A converged numerical fixed point need not give a physical net area.
    if(cfg.bg==='smart'&&!survey&&!breaks.size&&!bg.warning&&!bg.actual&&a.length>=80&&a.at(-1)-a[0]>=30){
      const net0=b.map((v,i)=>v-bg.base[i]);
      const nonpositive=integral(a,net0)<=0,negative=areaBalance(a,net0)?.percent;
      // Broad high-BE loss tails can mimic a slope. For an already positive
      // net area on >50 eV scans, preserve Shirley and recommend an endpoint check.
      if(!nonpositive&&negative>=50&&a.at(-1)-a[0]>50.001)notes.push('A long window may include a loss tail. The original background is retained. Move the high-BE endpoint inward and recalculate before flattening the entire region with a line. ');
      if(nonpositive||(negative>=50&&a.at(-1)-a[0]<=50.001)){
        const trial=background(a,b,'linear'),v=b.map((z,i)=>z-trial.base[i]);
        const strong=detect(a,v,cfg.prom,cfg.distance).filter(p=>p.width>=3*step&&p.contrast>=10&&p.loCross>a[0]&&p.hiCross<a.at(-1));
        const oldPeaks=detect(a,net0,cfg.prom,cfg.distance).filter(p=>p.contrast>=10&&p.width>=3*step).sort((p,q)=>q.prom-p.prom);
        const stable=oldPeaks.length>=2&&oldPeaks.slice(0,2).every(p=>strong.some(q=>Math.abs(q.e-p.e)<Math.max(2*step,.2*p.width)));
        if((nonpositive||stable)&&integral(a,v)>0&&areaBalance(a,v)?.percent<20&&strong.length){
          rescued=true;
          bg={...trial,actual:'linear',notice:(nonpositive?'Shirley converged but the net area is nonpositive':'Negative Shirley area is '+negative.toFixed(1)+'% of positive area; the two strong peak positions remain stable with a linear background')+'. The linear background is for wide-window location only. Quantification is suspended. Check both endpoints and the inelastic tail. '};
        }
      }
    }
    if(bg.notice)notes.push(bg.notice);
    if(bg.actual)actualBg=bg.actual;
    if(bg.warning){notes.push(bg.warning);failed=true;}
    const signal=b.map((v,i)=>v-bg.base[i]);
    for(let i=0;i<a.length;i++){base.push(bg.base[i]);net.push(signal[i]);}
    if(a.length>=5)for(const p of detect(a,signal,cfg.prom,cfg.distance)){
      found.push({...p,index:p.index+start});
    }
    start=end;
  }
  const peaks=found.sort((a,b)=>b.prom-a.prom).slice(0,100);
  const area=survey||breaks.size||failed?null:integral(x,net);
  const balance=area==null?null:areaBalance(x,net);
  if(balance?.percent>=10)notes.push('Negative area below background reaches '+balance.percent.toFixed(1)+'% of the positive area. Endpoints affect peak width and area. '+(balance.percent>=25?'Quantification is suspended for this window. ':'')+'Use the endpoint cross-check table to inspect the background and other lines. ');
  if(rescued&&peaks.some(p=>p.contrast>=10)&&peaks.some(p=>p.contrast<6||net[p.index]<=0))notes.push('With a fallback background, isolated peaks below background or with contrast below 6 are excluded from automatic starting values. Inspect them in the peak table. ');
  const comparison={};
  const noise=cfg.noise&&!survey?windowNoise(x,y,cfg.noise,breaks):null;
  if(noise){
    if(noise.sd>0)for(const p of peaks)p.localSn=p.prom/noise.sd;
    const overlaps=peaks.some(p=>p.e>=noise.lo&&p.e<=noise.hi);
    if(overlaps)noise.warning='A peak occurs in the noise window. Select a flat region away from tails. ';
    if(noise.warning)notes.push(noise.warning);
  }
  const weak=peaks.length&&peaks[0].contrast!=null&&peaks[0].contrast<8;
  if(weak)notes.push('The strongest peak is weak relative to second-difference noise. Check a blank and replicate scans. ');
  if(data.meta?.auger)notes.push('The Auger region uses the file energy axis and photon energy for conversion. Verify the kinetic energy definition and transition. No core-level search or quantification. ');
  if(area!=null){
    for(const type of ['linear','shirley']){
      const alt=cfg.bg===type?{base}:background(x,y,type);
      comparison[type]=alt.warning?null:integral(x,y.map((v,i)=>v-alt.base[i]));
    }
    if(comparison.linear>0&&comparison.shirley>0){
      comparison.change=100*(comparison.shirley/comparison.linear-1);
      if(Math.abs(comparison.change)>10)notes.push('The net areas under the two backgrounds differ by more than 10%. Check integration endpoints and overlapping peaks. ');
    }
  }
  if(balance?.percent>=15&&peaks.length){
    const p=peaks[0],margin=Math.min(p.e-x[0],x.at(-1)-p.e);
    if(margin<=1.5*p.width)notes.push('The main peak is only '+(margin/p.width).toFixed(2)+' apparent peak widths from the nearest endpoint, which may still lie on a shoulder. Extend the scan toward '+(p.e-x[0]<x.at(-1)-p.e?'lower':'higher')+' BE to avoid estimating background from a peak tail. ');
    if(comparison.shirley!=null&&comparison.linear!=null&&Math.sign(comparison.shirley)!==Math.sign(comparison.linear))notes.push('Changing the background reverses the sign of the net area. Do not infer species fractions from this window. ');
  }
  if(res&&step>res/2)notes.push('Fewer than two sampling intervals per instrument FWHM. Narrow peaks may be undersampled. ');
  const hv=data.meta?.photon??cfg.hv??({al:1486.6,mg:1253.6})[cfg.source];
  if(survey&&!hv)notes.push('Photon energy is unknown; Auger screening is suspended. Set hν in measurement conditions. ');
  const sourceHv={al:1486.6,mg:1253.6}[cfg.source];
  const conflict=sourceHv&&hv&&Math.abs(hv-sourceHv)>1;
  if(conflict)notes.push('Photon energy does not match the selected non-monochromatic source. Source satellite labels are suspended. ');
  const interference=data.meta?.auger||isBandOnly(data.meta)?[]:screenInterference(peaks,{...cfg,hv,source:conflict?'none':cfg.source});
  if(interference.length)notes.push('Found '+interference.length+' possible satellite, loss, Auger or gas-phase signals. See “Peak attribution”. ');
  if(cfg.ap)notes.push('Gas-phase peaks in AP-XPS have a different energy reference from the sample. Check a gas blank. Quantify only after excluding gas-phase contributions and entering transmission. T 116–123');
  if(Number.isFinite(data.recordedShift)){
    const applied=Math.abs(data.recordedShift-cfg.shift)<1e-6;
    notes.push('File BE ADD = '+data.recordedShift.toFixed(3)+' eV, '+(applied?' applied. ':' differs from the current shift. Verify. '));
  }
  if(area!=null && area<=0)notes.push('Net area is nonpositive. Absolute peak attribution, fitting and quantification are disabled. Screening clues are for cross-checks only. Check intensity direction and background endpoints. ');
  if(!peaks.length)notes.push('No prominent local peak found. Lower the threshold or select peaks manually on the plot. ');
  if(!survey && step>0.35) notes.push('Sparse sampling. Use the fit only to inspect the peak region. ');
  if(!survey && cfg.high-cfg.low>90)notes.push('The window is broad. Select one core level and background on both sides. ');
  const result={x,y,base,net,step,peaks,area,notes,noise,balance,breaks,failed,rescued,comparison,interference,actualBg,equalW:!!cfg.equalW,counts:!!cfg.counts,corrected:!!cfg.useTransmission,res,tol,free:!!cfg.free};
  const notice=!cfg.guessed&&spacingNotice(result,cfg.orb);
  if(!survey&&notice)notes.push(notice);
  if(!survey&&cfg.orb==='Ce 3d')notes.push('Ce 3d has multiple final states; the strongest line does not represent the group. Inspect the whole line shape in Peak attribution. ');
  return result;
}

function windowNoise(x,y,limits,breaks){
  if(!Array.isArray(limits)||limits.length!==2||!limits.every(Number.isFinite)||!(limits[0]<limits[1])||
    limits[0]<x[0]-1e-6||limits[1]>x.at(-1)+1e-6)throw Error('The noise window must be inside the current measured range. ');
  const [lo,hi]=limits,ids=[];
  for(let i=0;i<x.length;i++)if(x[i]>=lo-1e-7&&x[i]<=hi+1e-7){
    if(ids.length&&breaks.has(i))throw Error('The noise window cannot cross a data gap. ');
    ids.push(i);
  }
  const n=ids.length;if(n<10)throw Error('The noise window requires at least 10 measured points. ');
  const mx=mean(ids.map(i=>x[i])),my=mean(ids.map(i=>y[i]));
  const slope=ids.reduce((a,i)=>a+(x[i]-mx)*(y[i]-my),0)/ids.reduce((a,i)=>a+(x[i]-mx)**2,0);
  const sd=Math.sqrt(ids.reduce((a,i)=>a+(y[i]-my-slope*(x[i]-mx))**2,0)/(n-2));
  if(sd<=Number.EPSILON*Math.max(1,Math.abs(my))*20)throw Error('No estimable noise in this window. Select another background region. ');
  return {lo,hi,n,sd,slope};
}
// Unit-area, optionally unequal-FWHM pseudo-Voigt. A coupled pair is one basis column.
function profile(x,center,width,mix){
  const t=(x-center)/width;
  return ((1-mix)*0.9394372787*Math.exp(-4*Math.LN2*t*t)+mix*2/Math.PI/(1+4*t*t))/width;
}
// Two-piece pseudo-Voigt. Positive asymmetry increases the high-BE half width.
function model(x,p,mix) {
  const branch=(c,w)=>{
    if(!p.tail||!p.skew)return profile(x,c,w,mix);
    const scale=x>c?1+p.skew:1-p.skew;
    return profile(x,c,w*scale,mix)*scale;
  };
  const single=branch(p.e,p.w);
  if(!p.split)return single;
  return (p.ratio*single+branch(p.e+p.split,p.w2??p.w))/(p.ratio+1);
}
function seeds(trace,orb,pair,allowSpacing=true){
  const used=new Set(), rows=[],edges=[];
  const tol=trace.tol??0.7;
  if(pair)for(const p of trace.peaks){
    const hits=matches(p.e,trace.peaks,tol,orb);
    let choices=hits;
    if(!orb&&new Set(hits.map(h=>h.orb)).size>1){
      choices=hits.filter(h=>supportedPair9(trace,h));
      if(new Set(choices.map(h=>h.orb)).size!==1)continue;
    }
    for(const ref of choices.filter(h=>h.gap>0&&h.partner!=null)){
      const mate=trace.peaks.find(q=>q.e===ref.partner);
      if(p.e+ref.gap>(trace.x?.at(-1)??Infinity))continue;
      edges.push({p,mate,ref,error:Math.abs(ref.delta)+Math.abs(mate.e-p.e-ref.gap)});
    }
  }
  const alt=pair&&allowSpacing&&!edges.length&&spacingSeed(trace,orb);
  if(alt?.outside)edges.push({p:alt.p,mate:alt.q,ref:{orb,gap:alt.gap},error:Math.abs(alt.d-alt.gap)});
  const width=p=>Math.max(trace.res||0,trace.step*1.5,Math.min(p.width,6));
  const add=(p,ref,mate)=>rows.push({e:p.e,w:width(p),split:ref?.gap||0,
    ratio:ref?spin[ref.orb.at(-1)][2]:2,locked:false,strength:Math.max(p.prom,mate?.prom||0)});
  for(const {p,ref,mate} of edges.sort((a,b)=>a.error-b.error)){
    if(used.has(p)||used.has(mate))continue;
    used.add(p);used.add(mate);add(p,ref,mate);
  }
  for(const p of trace.peaks)if(!used.has(p)){
    if(trace.rescued&&trace.peaks.some(q=>q.contrast>=10)&&(trace.net[p.index]<=0||p.contrast<6))continue;
    add(p);
  }
  return rows.sort((a,b)=>b.strength-a.strength).slice(0,6).sort((a,b)=>a.e-b.e).map(({strength,...row})=>row);
}
function fit(trace,initial,mix,drift) {
  const {x,net,step}=trace;
  if(trace.area!=null&&trace.area<=0)throw Error('Net integral is nonpositive. This window cannot support a positive-area fit. Check background, blank and window. ');
  if(trace.breaks?.size||trace.failed)throw Error('Continuous data and a valid background are required. Narrow the window or change the background. ');
  if(!initial.length || initial.length>8)throw Error('Set 1 to 8 components. ');
  if(x.length<initial.length*4+3)throw Error('Too few data points. Remove components or widen the window. ');
  if(x.length>25000)throw Error('The fit region exceeds 25000 points. Narrow the window. ');
  const maxW=Math.min(12,(x.at(-1)-x[0])*0.9),minW=Math.max(0.035,step*1.4,trace.res||0);
  if(minW>maxW)throw Error('Window too narrow for the resolution or sampling constraints. ');
  const rows=initial.map(p=>{
    const row={...p};delete row.w2;
    if(p.tail){row.skew=p.skew??0;if(!Number.isFinite(row.skew)||row.skew<0||row.skew>.45)throw Error('The high-BE tail parameter must be 0–0.45. ');}
    else delete row.skew;
    if(trace.free&&p.split)row.w2=p.w2??p.w;
    return row;
  });
  for(const p of rows){
    if((p.w2!=null&&(!Number.isFinite(p.w2)||p.w2<minW-1e-8||p.w2>maxW+1e-8))||![p.e,p.w,p.split,p.ratio].every(Number.isFinite)||p.split<0||p.ratio<=0||
        p.e<x[0]||p.e+p.split>x.at(-1)||p.w<minW-1e-8||p.w>maxW+1e-8)
      throw Error('Check that main and partner peaks lie in the window. Width range: '+minW.toFixed(3)+'–'+maxW.toFixed(2)+' eV. ');
  }
  const linked=!!trace.equalW&&rows.length>1,locks=rows.filter(p=>p.locked||p.fixW);
  if(linked){
    const w=locks[0]?.w??median(rows.map(p=>p.w));
    if(locks.some(p=>Math.abs(p.w-w)>1e-8))throw Error('The equal-width constraint conflicts with locked widths. Use consistent locked values. ');
    rows.forEach(p=>p.w=w);
  }
  if(rows.some((p,i)=>rows.slice(i+1).some(q=>Math.abs(p.e-q.e)<step*0.4 && Math.abs(p.split-q.split)<step*0.4)))
    throw Error('Duplicate component centers. Merge them or adjust starting values. ');
  if(rows.some(p=>p.split&&rows.some(q=>q!==p&&!q.split&&Math.abs(q.e-p.e-p.split)<step*0.4)))
    throw Error('A singlet start coincides with a doublet partner. Remove the duplicate or adjust it using independent evidence. ');
  const columns=rows.map(p=>x.map(v=>model(v,p,mix)));
  const dot=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s;};
  const gram=columns.map(a=>columns.map(b=>dot(a,b)));
  const rhs=columns.map(a=>dot(a,net));
  function solve(){
    const areas=areaNNLS(gram,rhs);
    const loss=areas.reduce((s,v,i)=>s+v*(dot(gram[i],areas)-2*rhs[i]),0);
    return {areas,loss};
  }
  function update(j){
    columns[j]=x.map(v=>model(v,rows[j],mix));
    rhs[j]=dot(columns[j],net);
    for(let k=0;k<rows.length;k++) gram[k][j]=gram[j][k]=dot(columns[j],columns[k]);
  }
  function updateWidth(j,key){
    if(linked&&key==='w')rows.forEach((p,i)=>{p.w=rows[j].w;update(i);});
    else update(j);
  }
  let best=solve();
  const shaping=rows.some(p=>p.tail&&!p.locked);
  const stop=shaping?0.00012:0.001;
  let factor=1;
  for(let pass=0;pass<(shaping?156:48) && factor>stop;pass++){
    let improved=false;
    for(const [j,p] of rows.entries()){
      const keys=['e','w',...(p.w2!=null?['w2']:[]),...(p.tail?['skew']:[])];
      for(const key of keys){
        if(linked&&key==='w'&&(j>0||locks.length)||p.locked||key==='e'&&p.fixE||key.startsWith('w')&&p.fixW)continue;
        const val=p[key], origin=initial[j];
        let winner=val;
        const range=key==='skew'?0.12:key==='e'?Math.min(drift,origin.w*0.3):origin.w*0.3;
        for(const dir of [-1,1]){
          p[key]=key==='e'?clamp(val+factor*dir*range,Math.max(x[0],origin.e-drift),Math.min(x.at(-1)-p.split,origin.e+drift)):
            key==='skew'?clamp(val+factor*dir*range,0,.45):clamp(val+factor*dir*range,minW,maxW);
          if(p[key]===val)continue;
          updateWidth(j,key);
          const trial=solve();
          if(trial.loss<best.loss-Math.abs(best.loss)*1e-13){
            best=trial;winner=p[key];improved=true;
          }
        }
        p[key]=winner;
        updateWidth(j,key);
      }
      // Center and tail are correlated. Also try a joint move about the near-apex centroid.
      if(p.tail&&!p.locked&&!p.fixE&&drift>0){
        const e=p.e,skew=p.skew;
        let eWin=e,sWin=skew;
        for(const sign of [-1,1]){
          p.skew=clamp(skew+sign*.16*factor,0,.45);
          p.e=clamp(e-.48*p.w*(p.skew-skew),Math.max(x[0],initial[j].e-drift),Math.min(x.at(-1)-p.split,initial[j].e+drift));
          update(j);const trial=solve();
          if(trial.loss<best.loss-Math.abs(best.loss)*1e-13){
            best=trial;eWin=p.e;sWin=p.skew;improved=true;
          }
        }
        p.e=eWin;p.skew=sWin;update(j);
      }
    }
    if(!improved||(pass+1)%(shaping?12:6)===0)factor*=0.5;
  }
  const components=columns.map((c,j)=>c.map(v=>v*best.areas[j]));
  const total=net.map((_,i)=>components.reduce((s,c)=>s+c[i],0));
  const residual=net.map((v,i)=>v-total[i]);
  const average=mean(net);
  const variance=net.reduce((s,v)=>s+(v-average)**2,0);
  const rss=dot(residual,residual);
  const notes=[];
  if(variance<=0||best.loss>=0||!Number.isFinite(rss))throw Error('Insufficient net signal for a positive-area fit. Check the background. ');
  if(rows.some((p,j)=>!p.locked&&(
    !p.fixE&&drift>0&&(Math.abs(p.e-initial[j].e)>=drift-1e-4||p.e<=x[0]+1e-4||p.e+p.split>=x.at(-1)-1e-4)||
    !p.fixW&&(!(linked&&locks.length)&&(p.w<=minW+1e-4||p.w>=maxW-1e-4)||p.w2<=minW+1e-4||p.w2>=maxW-1e-4))))
    notes.push('A parameter reached a constraint boundary. Check starting values, step and background. ');
  const branches=rows.flatMap(p=>p.split?[p,{e:p.e+p.split,w:p.w2??p.w}]:[p]);
  const widths=rows.map(p=>p.w);
  if(Math.max(...widths)>1.8*Math.min(...widths))notes.push('The main-branch width ratio exceeds 1.8. Check for overfit or different broadening mechanisms among same-orbital components. ');
  if(branches.some(p=>Math.min(p.e-x[0],x.at(-1)-p.e)<p.w/2))notes.push('The window truncates the half-height region of at least one branch. Extrapolated area is unstable. ');
  if(branches.some((p,i)=>branches.slice(i+1).some(q=>Math.abs(q.e-p.e)<Math.max(trace.res||0,Math.min(p.w,q.w)))))
    notes.push('Branch separation is smaller than the narrower FWHM. Area allocation may be non-unique. Compare a simpler model. B 145–147');
  if(factor>stop)notes.push('Search iteration limit reached. Try different starting values. ');
  const areaSum=best.areas.reduce((s,v)=>s+v,0);
  rows.forEach((p,j)=>{p.area=best.areas[j];p.pct=100*p.area/areaSum;});
  if(rows.some(p=>p.pct<1))notes.push('A component contributes less than 1%. Check noise or try a simpler model. ');
  const r2=1-rss/variance;
  if(initial.length===1&&initial[0].split&&!initial[0].locked&&!initial[0].tail&&trace.peaks?.length===2&&r2<.97&&
      trace.peaks.every(q=>independentPeak(trace,q))){
    const pair=[...trace.peaks].sort((a,b)=>a.e-b.e);
    if(Math.abs(pair[1].e-pair[0].e-initial[0].split)<.3){
      const trial=pair.map(p=>({e:p.e,w:clamp(p.width,.1,6),split:0,ratio:2,locked:false}));
      try{
        const freePair=fit(trace,trial,mix,drift);
        if(freePair.r2>r2+.005)notes.push('Independent trial fit of the two measured peaks: R² = '+freePair.r2.toFixed(4)+', exceeding the current constrained fit by '+(freePair.r2-r2).toFixed(4)+'. Check partner width, asymmetry and background in Joint fit. Retain the original constraint; this does not justify adding a chemical state. ');
      }catch(err){notes.push('The independent doublet comparison could not be solved. Check widths and bounds. ');}
    }
  }
  if(r2<.97&&rss>0&&x.length>=20){
    // Maximum integrated residual energy on a sliding one-eV interval (or >= 5 points).
    const span=Math.max(1,4*step);
    let i=0,totalSq=0,sum=0,bestSq=0,region=null;
    for(let j=0;j<x.length;j++){
      sum+=residual[j];totalSq+=residual[j]**2;
      while(x[j]-x[i]>span+1e-8){sum-=residual[i];totalSq-=residual[i++]**2;}
      if(j-i>=3&&totalSq>bestSq){region={low:x[i],high:x[j],sum};bestSq=totalSq;}
    }
    if(region)notes.push('Squared residuals are most concentrated in '+region.low.toFixed(2)+'–'+region.high.toFixed(2)+' eV, accounting for about '+(100*bestSq/rss).toFixed(1)+'% of the total residual sum of squares. The model in this segment is on average '+(region.sum>0?'too low':'too high')+'. Check the shoulder, tail and noise. ');
  }
  if(r2<0.97)notes.push('Substantial residuals remain. Check endpoints, line shape and doublet constraints. Do not add peaks solely to reduce residuals. ');
  const nFreeW=rows.length-locks.length;
  const k=rows.reduce((n,p)=>n+1+(p.locked?0:(drift>0&&!p.fixE?1:0)+(p.fixW?0:1+(p.w2!=null?1:0))+(p.tail?1:0)),0)-(linked?nFreeW-(locks.length?0:1):0);
  const K=k+1,N=x.length,dev=rss>0&&N>K+1?N*Math.log(rss/N):null;
  const bic=dev==null?null:dev+K*Math.log(N),aicc=dev==null?null:dev+2*K+2*K*(K+1)/(N-K-1);
  const diagnostics=countsQA(trace,residual,k,notes);
  const dw=rss>0?residual.slice(1).reduce((sum,v,i)=>sum+(v-residual[i])**2,0)/rss:null;
  if(dw!=null&&(dw<1||dw>3))notes.push('Adjacent residuals are strongly correlated. Check background, line shape and smoothing. ');
  let symmetric=null;
  if(rows.some(p=>p.tail)){
    const ref=fit(trace,initial.map(({tail,skew,...p})=>p),mix,drift);
    symmetric={r2:ref.r2,aicc:ref.aicc,bic:ref.bic,dw:ref.dw,rmse:ref.rmse,k:ref.k};
    if(rows.some(p=>p.tail&&p.skew>=.4499))notes.push('The high-BE tail parameter reached the limit. Check multiplets, loss structure and background. ');
    notes.push('The piecewise pseudo-Voigt is empirical. Peak position denotes the maximum; the tail may absorb neighboring intensity. Better fit does not prove metallic character. ');
  }
  return {rows,components,total,residual,notes,r2,k,bic,aicc,linked,...diagnostics,dw,symmetric,rmse:Math.sqrt(rss/x.length)};
}
function quantIssue(rows){
  if(new Set(rows.map(r=>r.group??'')).size>1)return 'Do not normalize across samples. ';
  if(rows.some(r=>r.rescued))return 'Automatic background failed to converge, yielded nonpositive net area or excessive negative area. Linear fallback is for location only. Reset and cross-check the background. ';
  if(rows.some(r=>r.negPct>=25))return 'Negative area reaches 25% of positive area. The whole-window integral is unstable. Cross-check background endpoints consistently first. ';
  if(rows.some(r=>r.overlap))return 'S 2s is a candidate in the Mo 3d region. Do not assign the total mixed-window area to Mo. Separate contributions or use another independent region. ';
  if(rows.some(r=>r.meta?.xlsx&&/Raw Data/i.test(r.meta.unit))&&rows.some(r=>r.meta?.xlsx&&/Corrected Data/i.test(r.meta.unit)))return 'Do not mix Raw Data with Corrected Data. Use a consistent intensity basis before quantification. ';
  if(rows.some(r=>isBandOnly(r.meta)))return 'Valence band and UPS spectra are excluded from core-level quantification. ';
  if(rows.some(r=>r.meta?.auger))return 'Auger regions are excluded from this core-level quantification. ';
  if(rows.some(r=>r.control||r.cropped))return 'Controls and survey excerpts are excluded from narrow-spectrum quantification for the current sample. ';
  if(rows.length<2)return 'Select narrow spectra for at least two elements. ';
  if(rows.some(r=>r.guessed))return 'Confirm the suggested target orbital before quantification. ';
  if(rows.some(r=>!orbitals.includes(r.orb)))return 'Specify a valid elemental orbital for each selected spectrum. ';
  if(rows.some(r=>!(Number.isFinite(r.area)&&r.area>0)))return 'No valid positive net area. Check gaps and background. ';
  if(new Set(rows.map(r=>r.orb.split(' ')[0])).size!==rows.length)return 'Select only one region per element. ';
  const bad=rows.find(r=>r.problem);
  if(bad)return bad.orb+' · '+bad.problem;
  if(new Set(rows.map(r=>!!r.isCross)).size>1)return 'Do not mix empirical RSFs with theoretical cross sections. ';
  if(rows[0].isCross&&(new Set(rows.map(r=>r.path)).size>1||new Set(rows.map(r=>r.power)).size>1||Math.max(...rows.map(r=>r.hv))-Math.min(...rows.map(r=>r.hv))>.2))return 'Use the same source and a consistent λ calculation. ';
  if(rows.some(r=>!Number.isFinite(r.rsf)||r.rsf<=0))return 'Enter a positive RSF matching each region. ';
  if(rows.some(r=>r.ap!==rows[0].ap))return 'Do not mix conventional and near-ambient-pressure spectra. ';
  if(rows.some(r=>r.ap&&(!r.gasOK||!Number.isFinite(r.trans)||r.trans<=0||r.trans>1)))return 'AP-XPS requires confirmation for each spectrum that gas-phase peaks are excluded, with valid gas transmission in (0, 1]. ';
  if(rows.some(r=>r.scale!==undefined&&(!Number.isFinite(r.scale)||r.scale<=0)))return 'Normalization divisor K must be positive. ';
  if(rows.some(r=>!(correctedArea(r)>0)))return 'Corrected value exceeds the calculation range. ';
  const total=rows.reduce((s,r)=>s+correctedArea(r),0);
  return total>0&&Number.isFinite(total)?'':'Corrected value exceeds the calculation range. ';
}
const correctedArea=r=>r.area/r.rsf/(r.scale??1)/(r.ap?r.trans:1);
function quantify(rows){
  if(quantIssue(rows))return null;
  const corrected=rows.map(correctedArea),sum=corrected.reduce((a,b)=>a+b,0);
  return corrected.map(v=>v/sum*100);
}
function demoData(){
  let seed=135;
  function spectrum(name,orb,low,high,dx,components){
    const x=[],y=[];
    for(let i=0;i<=Math.round((high-low)/dx);i++){
      const e=low+i*dx;
      const t=(e-low)/(high-low);
      seed=(seed*16807)%2147483647;
      let h=1100+260*t+110*(seed/2147483647-0.5)+40*Math.sin(i*0.64);
      for(const [center,w,area,split=0,ratio=2] of components)
        h+=area*model(e,{e:center,w,split,ratio},0.30);
      x.push(+e.toFixed(5));y.push(h);
    }
    return {name,orb,x,y,warnings:[],demo:true,components};
  }
  return [
    spectrum('C 1s','C 1s',280,295,0.05,[[284.8,1.10,11200],[286.28,1.28,3650],[289.5,1.16,7300]]),
    spectrum('Ca 2p','Ca 2p',341,358,0.05,[[347,1.3,15600,3.5]]),
    spectrum('O 1s','O 1s',526,539,0.05,[[531.2,1.26,13500],[532.55,1.35,4100]]),
    spectrum('survey spectrum','',0,1200,0.25,[[347,1.8,17500,3.5],[438.4,2.2,4600],[531.2,2.2,23600],[284.8,1.9,4700],[289.5,2,6600],[44.3,2.1,2500]])
  ];
}

// All flags are hypotheses on independently detected maxima. They never remove data.
function screenInterference(peaks,cfg){
  const hits=[],tol=Math.min(cfg.tol??0.7,1);
  const ratios={al:[.064,.032,.004,.003,.0055],mg:[.08,.041,.0055,.0045,.005]}[cfg.source];
  const source={al:[9.8,11.8,20.1,23.4,69.7],mg:[8.4,10.2,17.5,20,48.5]}[cfg.source];
  for(const p of peaks){
    if(source)for(const q of peaks){
      if(p.prom>=q.prom||q.e<=p.e)continue;
      const i=source.findIndex(d=>Math.abs(q.e-p.e-d)<=tol);
      if(i>=0&&p.prom/q.prom<=ratios[i]*1.5)hits.push({e:p.e,parent:q.e,type:(cfg.source==='al'?'Al':'Mg')+' K'+['α₃','α₄','α₅','α₆','β'][i]+' Source satellite?',source:'T Table 3.2 · prominence ratio '+(100*p.prom/q.prom).toFixed(2)+'%, reference intensity '+(ratios[i]*100).toFixed(2)+'%'});
    }
    for(const [orb,main,sat,label,src] of [
      ['Cu 2p',933.7,943.7,'Cu 2p energy loss / shake-up satellite?','F 54 · T 41, 44'],
      ['La 3d',833.36,837.5,'La 3d shake-up satellite?','A 73'],
      ['La 3d',850.15,855.6,'La 3d shake-up satellite?','A 73']]){
      if(cfg.orb&&cfg.orb!==orb)continue;
      const q=peaks.find(v=>Math.abs(v.e-main)<=tol);
      const match=orb==='Cu 2p'?q&&p.e-q.e>=7-tol&&p.e-q.e<=10+tol:q&&Math.abs(p.e-q.e-(sat-main))<=tol;
      if(match)hits.push({e:p.e,parent:q.e,type:label,source:src});
    }
    if(cfg.mode==='survey'&&cfg.hv>0)for(const [line,ke,span] of augerLines){
      if(cfg.hv>(augerOnsets[line]??ke)&&Math.abs(p.e-(cfg.hv-ke))<=span+tol)hits.push({e:p.e,parent:null,type:line+' Auger overlap?',source:'PHI · hν '+cfg.hv+' − KE approx. '+ke+' eV; verify energy scale and line shape'});
    }
    for(const [orb,lo,hi,offset,name] of lossLines){
      if(cfg.orb&&orb!==cfg.orb)continue;
      const q=peaks.find(v=>v.e>=lo&&v.e<=hi&&v.prom>p.prom&&Math.abs(p.e-v.e-offset)<=tol+.25);
      if(q)hits.push({e:p.e,parent:q.e,type:orb+' '+name+'?',source:'Mechanism screen · approx. +'+offset+' eV · T §3.3.2'});
    }
    if(cfg.ap&&(!cfg.orb||['C 1s','N 1s','O 1s'].includes(cfg.orb))){
      const q=peaks.find(v=>[285,399,531].some(x=>Math.abs(v.e-x)<3)&&p.e-v.e>=2&&p.e-v.e<=8);
      if(q)hits.push({e:p.e,parent:q.e,type:'High-BE signal; check gas blank and pressure series',source:'T 116–118'});
    }
  }
  return hits;
}

// Two independent least-squares windows, ascending binding energy, raw intensity.
function bandEdge(t,limits){
  if(t.breaks.size)throw Error('Energy gap present. Select a continuous valence band spectrum first. ');
  const [a,b,c,d]=limits;
  if(!limits.every(Number.isFinite)||!(a<b&&b<c&&c<d&&a>=t.x[0]-1e-6&&d<=t.x.at(-1)+1e-6))
    throw Error('Enter baseline and rising-edge windows in order within the current range, lower value first. The windows must not overlap. ');
  function regression(lo,hi){
    const x=[],y=[];
    t.x.forEach((e,i)=>{if(e>=lo-1e-7&&e<=hi+1e-7){x.push(e);y.push(t.y[i]);}});
    if(x.length<4)throw Error('Each window needs at least 4 measured points. ');
    const n=x.length,center=mean(x),avg=mean(y);
    const xx=x.reduce((s,e)=>s+(e-center)**2,0);
    const slope=x.reduce((s,e,i)=>s+(e-center)*(y[i]-avg),0)/xx;
    const intercept=avg-slope*center;
    const rss=x.reduce((s,e,i)=>s+(y[i]-avg-slope*(e-center))**2,0);
    const variance=y.reduce((s,v)=>s+(v-avg)**2,0);
    return {slope,intercept,center,n,xx,lo,hi,s2:rss/(n-2),r2:variance?1-rss/variance:null};
  }
  const base=regression(a,b),edge=regression(c,d);
  const delta=edge.slope-base.slope;
  if(!(edge.slope>0&&delta>Math.max(Math.abs(base.slope),Math.abs(edge.slope))*1e-8))
    throw Error('No clear rise relative to baseline. Check intensity direction and windows. ');
  const be=(base.intercept-edge.intercept)/delta;
  if(!Number.isFinite(be)||be<b-1e-6||be>c+1e-6)throw Error('Intersection lies outside the gap between fit windows. Reselect baseline and leading edge. ');
  const v=r=>r.s2*(1/r.n+(be-r.center)**2/r.xx);
  const se=Math.sqrt(v(base)+v(edge))/delta;
  const notes=[];
  if(edge.r2==null||edge.r2<0.98)notes.push('Poor edge linearity. Check tail states or narrow the window. ');
  if(delta<=3*Math.sqrt(base.s2/base.xx+edge.s2/edge.xx))notes.push('Slope difference is small relative to noise; intersection is unstable. ');
  if(se>t.step)notes.push('Intersection standard error exceeds the step size. ');
  if(be<0)notes.push('Negative intersection. Check the Fermi level reference and sample charging. ');
  return {be,se,edge,base,notes,limits};
}

// Only test inward shifts that keep every independently detected maximum.
function endpointChecks(t,kind){
  if(!t.area||t.area<=0||t.breaks.size||t.failed)return [];
  const out=[],n=t.x.length,span=t.x.at(-1)-t.x[0];
  for(const side of ['low','high'])for(const fraction of (t.balance?.percent>=10?[0.05,0.10,.2,.3,.4]:[.05,.10])){
    let i=0,j=n-1;
    if(side==='low')while(i<j&&t.x[i]<t.x[0]+fraction*span)i++;
    else while(j>i&&t.x[j]>t.x.at(-1)-fraction*span)j--;
    if(j-i<7||t.peaks.some(p=>p.index<=i||p.index>=j))continue;
    const x=t.x.slice(i,j+1),y=t.y.slice(i,j+1);
    const b=background(x,y,kind);
    const net=y.map((v,k)=>v-b.base[k]);
    const area=b.warning?null:integral(x,net);
    const negPct=b.warning?null:areaBalance(x,net).percent;
    out.push({side,fraction,negPct,low:x[0],high:x.at(-1),area,change:area==null?null:100*(area/t.area-1)});
  }
  return out;
}
