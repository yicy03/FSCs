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
  let out='<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Binding energy and intensity" viewBox="0 0 868 '+height+'"><rect width="868" height="'+height+'" fill="#f8fbfc"/>';
  for(const v of ticks(x[0],x.at(-1),8))out+=line(X(v),31,X(v),end)+text(X(v),end+19,neat(v));
  for(const v of ticks(minimum,maximum,4))out+=line(79,Y(v),844,Y(v))+text(72,Y(v)+4,Number(v.toPrecision(4)),'#506778','end');
  out+=text(8,19,'Intensity / a.u.','#506778','start')+text(460,end+39,'Binding energy BE / eV')+line(79,31,79,214,'#93acba')+line(79,214,844,214,'#93acba');
  if(!raw)out+=curve(t.base,'#9da8af');
  if(fit)fit.components.forEach((c,j)=>{out+=curve(c.map((v,i)=>v+t.base[i]),colors[j],Y,1.1);});
  out+=curve(y,'#193f5e',Y,1.55);
  if(fit){
    out+=curve(full,'#d95338',Y,1.7);
    const residual=fit.normalized??fit.residual,maxR=Math.max(...extent(residual).map(Math.abs))||1;
    out+=line(79,247,844,247,'#98adba')+text(69,251,fit.normalized?'r/√y':'residual','#506778','end')+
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
  return '<figure>'+out+'</svg><figcaption>Navy: input curve'+(fit?'; orange-red: total fit; thin colored lines: components plus background; lower trace: residual':band?'; green and orange: extrapolated lines':raw?'':'; gray: background')+(marks.length?'; dashed gold line: '+(band?'Valence band intersection':'Watched line position'):'')+'. '+(s.data.demo?'Input is synthetic. ':'')+'</figcaption></figure>';
}
function regionReport(s,focus){
  const t=s.trace,c=s.cfg,r=s.result,m=s.data.meta;
  const role=s.control?'Control':s.data.demo?'Simulated':'Sample';
  let out='<section class="region"><h3><span class="role">'+role+'</span> '+html(s.group+' · '+s.data.name)+'</h3>';
  const modelOrb=displayedModelOrb(s);
  const type=m?.valence?'XPS valence band':isBandOnly(m)?'UPS valence band / cutoff':m?.auger?'Auger spectrum · BE coordinates':s.band?'Valence band spectrum':s.cropped?'Survey excerpt':c.mode==='survey'?'survey spectrum':(c.guessed?presetLabel(s,modelOrb):c.orb||'Orbital pending')+' narrow spectrum';
  out+=para([type,t.x.length+' points',fmt(t.x[0],3)+'–'+fmt(t.x.at(-1),3)+' eV','Median step '+fmt(t.step,4)+' eV','Energy shift '+signed(c.shift)+' eV',c.ap?'AP-XPS':'Conventional',
    'Instrument FWHM '+(c.resolution?fmt(c.resolution,3)+' eV':'Not entered'),{none:'Source satellite check off',al:'non-monochromatic Al Kα',mg:'non-monochromatic Mg Kα'}[c.source]].join('　·　'),'mini');
  if(s.cal)out+=para('Reference record '+s.cal.origin+'　'+fmt(s.cal.measured,3)+' → '+fmt(s.cal.target,3)+' eV. ','mini');
  if(m)out+=para((m.xlsx?'XLSX '+m.sheet+'　':m.text?'Text ':'VAMAS　')+'hν '+fmt(m.photon)+' eV, pass energy '+fmt(m.pass,1)+' eV, '+m.unit+', per point '+fmt(m.dwell,5)+' s × '+fmt(m.sweeps,0)+' scans. ','mini');
  if(!m&&s.data.importSettings)out+=para('Column numbers: energy '+s.data.importSettings.xcol+' Intensity '+s.data.importSettings.ycol+'. ','mini');
  if(!m&&c.hv)out+=para('photon energy '+fmt(c.hv)+' eV');
  if(c.calc)out+=bandSummary(c.calc,true);
  out+=reportPlot(s,focus);
  if(s.band){
    const b=s.band;
    out+=para('Valence band maximum BE '+fmt(b.be,3)+' eV, regression standard error '+fmt(b.se,3)+' eV, leading-edge R² '+fmt(b.edge.r2,4)+'. Baseline and rising-edge windows, respectively: '+b.limits.map(v=>fmt(v,3)).join(', ')+' eV. Standard error excludes energy scale, charging and window selection. A 91–92, 115');
    out+=b.notes.map(t=>para(t,'flag')).join('');
  }else if(!isBandOnly(m)){
    if(c.mode==='narrow'){
      out+=para('Background '+c.bg+' → '+t.actualBg+' Net integral '+fmt(t.area,2)+' Linear '+fmt(t.comparison.linear,2)+'　Shirley '+fmt(t.comparison.shirley,2)+' Change relative to linear '+fmt(t.comparison.change,1)+'%. ');
      if(t.balance?.percent!=null)out+=para('Positive net-spectrum area '+fmt(t.balance.pos)+', absolute negative area '+fmt(t.balance.neg)+', negative / positive '+fmt(t.balance.percent,2)+'%. At 10% cross-check; at 25% suspend whole-window quantification. Both are software screening criteria. ',t.balance.percent>=10?'flag':'mini');
      const checks=endpointChecks(t,c.bg);
      if(checks.length)out+=para('Net area change after moving one boundary inward '+checks.map(h=>(h.side==='low'?'lower':'higher')+' BE '+Math.round(h.fraction*100)+'% → '+signed(h.change,1)+'% (negative / positive '+fmt(h.negPct,1)+'%)').join('　'),'mini');
    }
    out+=guidance9(s)+evidenceBlock(s)+augerReview(s)+noiseSummary(s);
    if(r){
      out+=modelSummary(r)+para('Pseudo-Voigt · Lorentzian fraction '+c.mix+'%; permitted center drift ±'+fmt(c.drift)+' eV　R² '+fmt(r.r2,5)+'　RMSE '+fmt(r.rmse,3)+' Equal main-branch widths '+(r.linked?'Yes':'No')+'　AICc '+fmt(r.aicc,1)+'　χ²ν '+fmt(r.chi2,3)+'　BIC '+fmt(r.bic,1)+'　DW '+fmt(r.dw,3));
      out+=reportTable(['Component','Main BE','FWHM','Splitting','Partner width','Area ratio','Model area','Fraction %','Fixed terms'],r.rows.map((p,i)=>[(i+1)+(p.locked?' Locked':''),fmt(p.e,3),fmt(p.w,3),fmt(p.split,3),p.split?fmt(p.w2??p.w,3):'—',p.split?fmt(p.ratio,3):'—',fmt(p.area,2),fmt(p.pct,2),fitLocks(p)]));
    }
    const entries=references(s),selected=entries.filter(p=>p.windowMain||p.fitted||s.reviews[reviewKey(s,p)]||studyTargets().some(orb=>p.hits.some(h=>h.orb===orb)));
    for(const p of entries.slice().sort((a,b)=>(b.prom||0)-(a.prom||0)))if(!selected.includes(p)&&selected.length<24)selected.push(p);
    out+=para('Automatic peak detection '+t.peaks.length+' peaks · prominence '+fmt(c.prom,1)+'% · min peak distance '+fmt(c.distance)+' eV · match tolerance ±'+fmt(c.tol)+' eV. '+(entries.length>selected.length?'Orbitals of interest, annotations and prominent peaks are shown first. See peak CSV for remaining rows. ':'')+(r?'The measured main peak reports window-level screening; the model partner is generated by constraint. ':'Widths are estimated at half prominence. '),'mini');
    selected.sort((a,b)=>entries.indexOf(a)-entries.indexOf(b));
    if(selected.length)out+=reportTable(['Position source','BE / eV','Width','Eligible for ranking',lookupOrderLabel,'Manual annotation'],selected.map(p=>[rowType(p),fmt(p.e,3),fmt(p.width,3),rowRanking(s,p),p.lookup.map(h=>keyLabel(h)+' '+fmt(h.be)+' ['+h.source+']').join(' / ')||'—',s.reviews[reviewKey(s,p)]||'—']));
    if(entries.some(p=>p.hits.some(h=>h.singleMineral)))out+=para('A single mineral line is only an energy index. Check other elements, partners and independent structural evidence. ','mini');
    if(cautions[modelOrb])out+=para(cautionText(s,modelOrb),'mini');
    if(t.interference.length)out+=para('Potential interference '+t.interference.map(a=>fmt(a.e)+' eV, '+a.type+' ('+(a.parent==null?'':'Control peak '+fmt(a.parent)+', ')+a.source+')').join(', '),'flag');
  }
  const notes=s.band?t.notes.filter(n=>!n.toLowerCase().includes('background')&&!n.toLowerCase().includes('local peak')):[...t.notes,...r?.notes||[]];
  if(notes.length)out+=para('Cross-check items '+[...new Set(notes)].join(' '),'flag');
  return out+'</section>';
}
function reportSummary(group=analysisGroup()){
  const quant=quantRows(group),pct=quantify(quant),mineralsTop=candidates(group).slice(0,4);
  let out='<h3>'+html(groupLabel(group))+'</h3>';
  if(pct){
    out+=reportTable(['Region','Orbital','Net integral','Effective response','K','Gas T','Relative at.%'],quant.map((r,i)=>[r.name,r.orb,fmt(r.area),r.rsf,r.scale,r.ap?r.trans:'—',fmt(pct[i],2)]));
    out+=qSummary(quant);
    out+=para('Normalize A / (effective response × K × T) within selected elements only. K is the user divisor; conventional spectra use T = 1. Check response, time, overlap and background. H Eq. 5.4 · P 111 · T 116–123');
    if(new Set(quant.map(r=>JSON.stringify(r.meta))).size>1)out+=para('Acquisition metadata differ. Verify acquisition time, pass energy and response before using percentages. ','flag');
  }else out+=para('No relative atomic fractions reported. '+quantIssue(quant));
  if(mineralsTop.length){
    out+=para('Only independently detected sample peaks are used. Potential interferences are flagged separately. Screening at ±'+fmt(mineralTolerance(group))+' eV. Partial position agreement cannot confirm a phase. Unknown mixtures require structural evidence. ');
    out+=reportTable(['Candidate','Matches','Measured / reference BE (eV)','Source'],mineralsTop.map(v=>[v.name+' '+v.formula,v.count+'/'+v.evidence.length,v.evidence.map(m=>m.orb+' '+fmt(m.found)+' / '+fmt(m.expected)+(m.overlap?' Check interference':'')).join(', '),mineralRef(v.page)]));
  }else out+=para('Independent line positions are insufficient for mineral template matching or fall outside template coverage. ');
  return out;
}
const reportStyle='*{box-sizing:border-box}body{margin:auto;max-width:980px;padding:38px 42px 60px;font:14px/1.7 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;color:#1f2933;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}header{border-top:5px solid #660874;padding-top:14px}h1,h2,h3,h4,p{margin:0 0 9px}h1{font-size:28px;line-height:1.4}h2{font-size:18px;margin-top:27px;padding-bottom:6px;border-bottom:1px solid #e6e1ec;color:#660874}h3{font-size:16px;margin-top:16px}h4{font-size:16px}.mini,figcaption,footer{color:#6b7280;font-size:12px}.role{color:#660874;font-size:12px;padding:4px 9px;border-radius:5px;background:#f3e8ff}.flag{color:#854b0b;border-left:3px solid #d79540;background:#fff7ea;padding:8px 12px}.focusCard{border:1px solid #e6e1ec;border-left:4px solid #660874;border-radius:8px;padding:14px 16px;margin:13px 0}.readout{background:#f3e8ff;color:#660874;display:flex;flex-wrap:wrap;gap:4px 22px;padding:10px;margin:8px 0}table{width:100%;border-collapse:collapse;font-size:12px;text-align:left;margin:10px 0 14px}td,th{border-bottom:1px solid #e6e1ec;vertical-align:top;padding:7px 8px;overflow-wrap:anywhere}th{color:#1f2933;background:#f6f4f9}.scroll{overflow:auto}figure{margin:12px 0 9px}svg{display:block;width:100%;height:auto}section{margin-bottom:26px}footer{margin-top:22px;border-top:1px solid #e6e1ec;padding-top:10px}a{color:#660874}@media(max-width:600px){body{padding:16px}td,th{padding:4px}h1{font-size:22px}}@page{size:A4;margin:15mm}@media print{body{font-size:10pt;padding:0;max-width:none}h2,h3,h4,header{break-after:avoid}figure,.focusCard,tr,.flag{break-inside:avoid}.region{break-before:page}.region:first-of-type{break-before:auto}.comparePlot{break-inside:avoid}table,figcaption,.mini{font-size:8pt}.scroll{overflow:visible}thead{display:table-header-group}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}';
function renderReport(){
  const focus=comparisons(),sample=files.filter(s=>!s.control),controls=files.filter(s=>s.control);
  const title=study.Name||sample[0].data.name||'Unnamed sample';
  const day=new Date().toLocaleDateString('en-US',{timeZone:'Asia/Shanghai'});
  let out='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+html(title)+' · XPS analysis report</title><style>'+reportStyle+'.stackPlot{break-inside:avoid}.track{margin:18px 0}.track .scroll{overflow:auto}.track svg{display:block;max-width:100%}.track p{overflow-wrap:anywhere}.track h3{border-top:2px solid #660874;padding-top:10px}@media print{.track .scroll{overflow:visible}.track table{font-size:9pt}}</style></head><body>';
  out+='<header><p class="mini">XPS Workbench / 12.0 '+html(day)+' · sample: '+sample.length+' regions · control: '+controls.length+' regions</p><h1>'+html(title)+' · XPS analysis report</h1></header>';
  if(files.some(s=>s.data.demo))out+=para('Simulated sample. This report illustrates the workflow; it does not report measurements. ','flag');
  const details=[['Known composition',study.Known],['Possible composition',study.Possible],['Known elements',study.Elements],['Possible elements',study.Likely],['Material',study.Matrix],['Conductivity',study.Electrical],['Treatment',study.Process],['Energy scale and compensation',study.Reference],['Control name',study.Control],['Orbitals of interest',study.Targets],['Research question',study.Question]].filter(([,v])=>v&&v!=='Unspecified'&&v!=='Unknown');
  out+='<h2>01 Sample and interpretation conditions</h2>'+ (details.length?reportTable(['User-provided information','Content'],details):para('No sample background supplied. Analysis uses the spectrum and current settings. '));
  out+=para('Treat supplied composition as information to verify. Screening uses observed energies, partners and same-element lines. Expected elements do not change match scores. ','mini');
  out+=para(screeningLimits,'flag');
  for(const hv of new Set(sample.map(photonEnergy))){
    const advice=contextAdvice(hv);
    if(advice.length)out+=para(sample.filter(s=>photonEnergy(s)===hv).map(windowLabel).join(', '),'mini')+advice.map(n=>para(n)).join('');
  }
  out+=targetList();
  out+='<h2>02 Watched peaks and possible mechanisms</h2>';
  if(focus.length){
    out+=para('Differences are corrected sample minus control. Positive values indicate higher BE or greater width. Model width is FWHM; detected width is measured at half prominence. Observed asymmetry = (high-BE half-width − low-BE half-width) / total width. User thresholds do not replace statistical tests. ','mini');
    const evaluated=focus.filter(r=>r.clear||r.wide);
    if(evaluated.length)out+=para('Items exceeding user cross-check thresholds '+evaluated.map(r=>(r.f.orb||'Orbital pending')+' '+fmt(r.p.e,3)+' eV　'+[r.clear?'ΔBE '+signed(r.de)+' eV':'',r.wide?'Δwidth '+signed(r.dw)+' eV':''].filter(Boolean).join(', ')).join(' / '),'readout');
    out+=focus.map((r,i)=>focusCard(r,i)).join('')+relativeChecks(focus);
  }else out+=para('No individual watched peak specified. See Series comparison for automatic tracking across samples if enabled. ');
  out+=jointReport()+cmpReport()+seriesReport()+'<h2>03 Elemental composition and mineral positions</h2>'+sampleGroups().filter(g=>g.startsWith('S:')).map(g=>reportSummary(g)).join('');
  out+='<h2>04 Input signal and results by region</h2>'+[...sample,...controls].map(s=>regionReport(s,focus)).join('');
  out+='<h2>05 Scope and reference index</h2>'+para('Binding energies and widths are in eV; area is input intensity times eV. Component fractions apply only within the model. Compare like backgrounds, windows and acquisition conditions. High R² can coexist with strongly correlated residuals. Compare BIC only for the same data and noise assumptions. DW near 2 indicates weak adjacent correlation. ')+
    para('H: van der Heide, X-ray Photoelectron Spectroscopy, 2nd ed., Table 4.4, Chapters 5 and 6, §8.1.3 and Appendix C. M: Kloprogge & Wood, Handbook of Mineral Spectroscopy, vol. 1, introduction xx–xxi and printed pages listed in the tables. ')+
    para('P: Haasch, Practical Materials Characterization, Chapter 3. F: Hofmann, Auger- and X-Ray Photoelectron Spectroscopy in Materials Science, Chapters 3, 4 and 8. T: Tao, Application of Ambient Pressure X-ray Photoelectron Spectroscopy to Catalysis, Chapters 3, 8 and 10. ')+
    para('B: Ballu, High resolution electron spectroscopy, pp. 145–147. A: Agrawal (ed.), X-Ray Photoelectron Spectroscopy, pp. 73–74, 91–92, 98–99, 115. ')+
    '<p>R1 <a href="https://www.surfacesciencewestern.com/wp-content/uploads/sia17_biesinger.pdf">Biesinger, copper spectra, Table 1</a>.R2 <a href="https://www.surfacesciencewestern.com/wp-content/uploads/ass11_biesinger.pdf">Biesinger et al., transition-metal multiplets, Table 4</a>.</p>'+
    '<p>Supplementary Table 8 <a href="https://srdata.nist.gov/xps/">NIST XPS</a>, <a href="https://www.thermofisher.com/us/en/home/materials-science/learning-center/periodic-table.html">Thermo Scientific element pages</a> and this edition’s audit table.<a href="https://xpsresearch.institute/scofield-sensitivity-factors/">Scofield cross sections</a>, <a href="https://doi.org/10.1103/PhysRevLett.44.1620">Kraut method</a>.</p>'+
    refIndex+'<footer>Generated locally · Retain the original files and project JSON for cross-checks. For referencing methods, also see <a href="https://www.nature.com/articles/s41578-024-00743-5">Binding energy referencing in X-ray photoelectron spectroscopy</a>.</footer></body></html>';
  return out;
}
