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
const qModes={empirical:'Instrument RSF',sco:'Al Kα · Scofield',custom:'Manual cross section σ'};
const qBranches={total:'Both branches combined',main:'Main branch only',partner:'Partner branch only'};
const qDefaults={mode:'empirical',branch:'total',path:'power',power:.7,lambda:null,transmission:null,sigma:null};
function validate8(c){
  const q=c.q;
  if(q!=null&&(typeof q!=='object'||!Object.hasOwn(qModes,q.mode)||!Object.hasOwn(qBranches,q.branch)||
    !['power','manual'].includes(q.path)||![q.power,q.lambda,q.transmission,q.sigma].every(n=>n==null||Number.isFinite(n))))throw Error('Invalid cross-section settings. ');
  if(c.calc!=null&&(typeof c.calc!=='object'||Array.isArray(c.calc)||!Object.entries(c.calc).every(([k,v])=>Object.hasOwn(bandNames,k)&&(v==null||Number.isFinite(v)))))throw Error('Invalid band-energy input. ');
}
function qResponse(s){
  const {cfg:c,trace:t}=s,orb=c.orb,q={...qDefaults,...c.q};
  const hv=s.data.meta?.photon??c.hv??({al:1486.6,mg:1253.6})[c.source];
  const e=t.peaks[0]?.e,spinPair=!!spin[orb.at(-1)],branch=spinPair?q.branch:'single';
  const nearest=lines.filter(l=>l.orb===orb&&l.gap).sort((a,b)=>Math.abs(a.be-e)-Math.abs(b.be-e))[0];
  const gap=nearest?.gap,partner=e+gap;
  const edgeGap=gap&&Number.isFinite(e)?Math.min(partner-t.x[0],t.x.at(-1)-partner):null;
  const partial=edgeGap!=null&&edgeGap<0,tip=partial?'Window covers one branch only? Expected partner at '+fmt(partner)+' eV. ':edgeGap!=null&&edgeGap<t.peaks[0].width/2?'Partner may be truncated. Check integration range. ':spinPair&&!gap?'No reliable splitting. Verify both branches manually. ':'';
  const isCross=q.mode!=='empirical',table=sco8[orb];
  let problem='',sigma=null,lambda=null,T=null,ke=null,rsf=s.rsf;
  if(partial&&branch==='total')problem='Expected partner outside window. Widen it or specify a single-branch factor. ';
  else if(partial&&((branch==='main'&&gap<0)||(branch==='partner'&&gap>0)))problem='Selected branch differs from nearest reference branch. Check energy scale and orbital. ';
  else if(spinPair&&branch!=='total'&&edgeGap!=null&&edgeGap>=0)problem='Window contains both centers. Do not correct whole-window area with a single-branch factor. ';
  if(isCross){
    ke=hv-e-(s.data.meta?.kinetic?s.data.meta.work:0);
    T=c.useTransmission?1:q.transmission;
    sigma=q.mode==='custom'?q.sigma:!table?null:branch==='partner'?table[1]:branch==='total'?table[0]+table[1]:table[0];
    lambda=q.path==='manual'?q.lambda:ke>0&&q.power!=null&&q.power>=0&&q.power<=2?(ke/1000)**q.power:null;
    if(q.mode==='sco'&&!(Math.abs(hv-1486.65)<=.16))problem='Built-in cross sections apply only to Al Kα. Verify hν. ';
    else if(!(ke>0))problem='Cross-section method requires known hν and a valid detected apex. ';
    else if(!(sigma>0))problem=q.mode==='sco'?'Orbital absent from library. Enter a cross section on the same scale. ':'Cross section must be positive. ';
    else if(!(lambda>0&&T>0))problem='Enter positive λ and transmission and a valid exponent. Enter 1 if transmission is already corrected. ';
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
      menu('path',{power:'Relative power-law λ',manual:'Manual λ / EAL'})+(q.path==='power'?inp('power','Exponent'):inp('lambda','λ'))+
      (r.pointwise?'<small>Already divided pointwise by T</small>':inp('transmission','Instrument T'))+
      '<small>KE '+fmt(r.ke)+' · λ '+fmt(r.lambda,3)+' · effective response '+fmt(r.rsf,4)+'</small>')+
      [r.tip,r.problem].filter(Boolean).map(a=>'<small class="warn">'+html(a)+'</small>').join('')+'</div>';
}
function qEdit(el){
  const s=files[+el.dataset.spec],key=el.dataset.parameter;
  const q={...qDefaults,...s.cfg.q,[key]:el.tagName==='SELECT'?el.value:el.value.trim()?+el.value:null};
  validate8({...s.cfg,q});s.cfg.q=q;renderPanel();
}
function qSummary(rows){
  return reportTable(['Orbital','Response source','Convention','hν','KE','σ','λ or relative value','Instrument T','Pointwise division by T','Convention check'],rows.map(r=>[r.orb,qModes[r.qMode],qBranches[r.branch]||'Single line',fmt(r.hv),fmt(r.ke),fmt(r.sigma,3),fmt(r.lambda,4)+(r.power!=null?' (p='+r.power+')':''),fmt(r.T,4),r.pointwise?'Yes':'No',r.tip||'—']))+
    (rows.some(r=>r.isCross)?para('Cross-section mode uses σ × λ × instrument T as effective response. The power law uses (KE / 1000 eV)^p with KE at the strongest peak. This single-point approximation omits angular distribution, layering and matrix effects. Semiquantitative only. '):'');
}
const bandNames={hv:'Photon energy hν',cut:'Cutoff BE',fermi:'Fermi edge BE or negative bias V',ca:'Bulk A core level',va:'Bulk A VBM',cb:'Bulk B core level',vb:'Bulk B VBM',ia:'Interface A core level',ib:'Interface B core level'};
function bandNumbers(c){
  const {hv,cut,fermi,ca,va,cb,vb,ia,ib}=c;
  const all=[hv,cut,fermi].every(Number.isFinite),width=cut-fermi;
  const ok=all&&hv>width&&width>0;
  const kraut=[ca,va,cb,vb,ia,ib].every(Number.isFinite);
  return {phi:ok?hv-width:null,width:ok?width:null,dv:kraut?(ca-va)-(cb-vb)-(ia-ib):null,error:all&&!ok?'Require 0 < cutoff − Fermi edge < hν。':''};
}
function bandSummary(c,report=false){
  const r=bandNumbers(c),a=r.phi!=null,b=r.dv!=null;
  const inputs=keys=>keys.map(k=>bandNames[k]+' '+fmt(c[k],4)).join(', ');
  const field=a?'Spectral width '+fmt(r.width,3)+' eV · work function φ = '+fmt(r.phi,3)+' eV':'';
  const step=b?'Kraut valence band offset ΔEᵥ (A − B) = '+signed(r.dv,3)+' eV':'';
  if(report)return (a?para(field+'. '+inputs(['hv','cut','fermi'])+'. '):'')+
    (b?para(step+'. '+inputs(['ca','va','cb','vb','ia','ib'])+'. '):'')+
    (a||b?para('Based on manually entered energies (eV). Work function = hν − (cutoff BE − Fermi edge BE). Valence band offset is electron energy A minus B. Check bias, charging and interface band bending. ','mini'):'');
  return [r.error,field,step].filter(Boolean).join('　·　')||'Complete one input group to display results';
}
function energyPanel(s){
  const c={hv:s.data.meta?.photon??s.cfg.hv??null,fermi:0,...s.cfg.calc};
  const form=keys=>'<div class="trackForm">'+keys.map(k=>'<label>'+bandNames[k]+inputNum(bandNames[k],c[k]??'','data-band="'+k+'"')+'</label>').join('')+'</div>';
  return '<section class="jBox"><h3>Secondary electron cutoff · work function</h3>'+form(['hv','cut','fermi'])+
    para('Use the BE axis throughout. φ = hν − (BEcutoff − BEFermi). Enter 0 if referenced to Fermi zero. Otherwise prefer the measured Fermi edge. If only −5 V bias is applied and fully transferred, enter −5; do not subtract twice. Verify the true low-KE cutoff. ','mini')+
    '<h3>Heterojunction · Kraut valence band offset</h3>'+form(['ca','va','cb','vb','ia','ib'])+
    para('Enter BE in eV. Use the same core level and chemical state for each material in bulk and at the interface. Electron energy A minus B = (CLₐ − VBMₐ)bulk − (CLᵦ − VBMᵦ)bulk − (CLₐ − CLᵦ)interface. Exclude differential charging, interface reactions and band bending. ','mini')+
    '<p class="readout" id="bandAnswers">'+html(bandSummary(c))+'</p>'+para('Manual results are saved with this spectrum and included in reports. Reenter values after changing its energy scale. ','mini')+'</section>';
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
  return para(result.issue||s.cfg.orb+' and '+def[0]+' Trial pair · α′ = '+fmt(p.e,3)+' + '+fmt(result.ke,3)+' = '+fmt(result.alpha,3)+' eV. Verify common location, energy scale and Auger transition. Multiple maxima can originate in different channels. ',result.issue?'flag':'readout');
}
