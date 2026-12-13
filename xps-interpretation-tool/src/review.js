// Interpretation only sees spectra in the same group. No material name is used as evidence.
const checkWindows={'W 4f':[29,37],'Sn 3d':[483,490],'Ce 3d':[878,902],'B 1s':[188.7,192.2],'Mo 3d':[227,233.7],'Pt 4f':[69,73],'Zr 3d':[177,184],'Rh 3d':[305,310],'Zn 2p':[1019,1024],'Co 2p':[775,785],'Mn 2p':[635,646],'Pd 3d':[333,339]};
function sampleEvidence(s){
  const t=s.trace,orb=displayedModelOrb(s);
  if(!seriesCore(s)||!checkWindows[orb])return [];
  if(s.cfg.guessed&&['W 4f','Sn 3d','Ce 3d'].includes(orb))return ['The orbital was inferred by the program. Confirm it before checking spacing or other regions. '];
  const [lo,hi]=checkWindows[orb],p=t.peaks.find(q=>q.e>=lo&&q.e<=hi);
  if(!sourceAllows(photonEnergy(s),lo,p?.e))return ['Inaccessible under the current source. Check the source record for this window. '];
  if(weakReason(s,p))return ['Target region '+lo+'–'+hi+' eV: envelope cannot be located reliably. Check orbital, energy scale, signal and coverage. '];
  const results=[],line=(l,h)=>t.peaks.find(q=>q.e>=l&&q.e<=h&&!weakReason(s,q));
  const other=(o,l,h)=>{
    const list=files.filter(a=>groupKey(a)===groupKey(s)&&seriesCore(a)&&a.cfg.orb===o);
    if(list.length!==1||list[0].cfg.guessed)return null;
    const a=list[0],q=a.trace.peaks.find(q=>q.e>=l&&q.e<=h);
    if(weakReason(a,q)||!sourceAllows(photonEnergy(a),l,q.e))return null;
    if(Math.abs(a.cfg.shift-s.cfg.shift)>1e-6)results.push('Corroborating regions use different shifts. Verify a common energy scale first. ');
    return q;
  };
  const supported=matches(p.e,t.peaks,s.cfg.tol,orb);
  results.push(orb+' Envelope maximum '+fmt(p.e,3)+' eV. '+(supported.length?'Candidates within tolerance: '+supported.length+' . Check the following evidence first. ':'No reference line within tolerance. The window is not widened to force an assignment. '));
  if(orb==='W 4f'){
    const mate=line(p.e+1.92,p.e+2.42),second=other('W 4d',241,250);
    if(mate)results.push('W 4f apex spacing '+fmt(mate.e-p.e,3)+' eV. Metallic reference: approx. 2.17–2.18 eV. Check both energies and line shape. ');
    if(second)results.push('Same-group W 4d maximum '+fmt(second.e,3)+' eV provides supporting evidence from another core line. ');
    results.push(cautionText(s,orb));
  }
  if(orb==='Sn 3d'){
    const mate=line(p.e+8.05,p.e+8.75),q=other('O 1s',528,534);
    if(mate)results.push('Two independent Sn 3d apices separated by '+fmt(mate.e-p.e,3)+' eV. '+(spacingNotice(t,orb)||'Reference splitting approx. 8.4 eV. '));
    if(q){
      const o=files.find(v=>groupKey(v)===groupKey(s)&&v.trace.peaks.includes(q));
      const valid=o&&o.cfg.shift===s.cfg.shift&&o.cfg.ap===s.cfg.ap&&!o.cfg.ap;
      const d1=p.e-486.65,d2=q.e-530.48;
      results.push('Same-group O 1s: '+fmt(q.e,3)+' eV; O 1s − Sn 3d₅/₂ = '+fmt(q.e-p.e,3)+' eV. One SnO₂ example in R17 gives 43.83 eV. ');
      if(valid&&mate&&Math.abs(d1-d2)<.3&&Math.abs(d1)>.3&&Math.abs(d1)<1.8)
        results.push('Relative to that example, Sn and O offsets are '+signed(d1,3)+' and '+signed(d2,3)+' eV, consistent with a common shift. Check charging and referencing first. No automatic axis shift was applied. ');
      if(!valid)results.push('Verify shifts or pressure conditions before inferring a common offset. ');
    }
    results.push(cautionText(s,orb));
  }
  if(orb==='Ce 3d'){
    const g=ceriumPattern(t);
    if(g){
      results.push('Six measured maxima paired by low/high BE branches: '+g.found.slice(0,3).map((p,i)=>fmt(p.e,2)+' / '+fmt(g.found[i+3].e,2)+' (Δ '+fmt(g.gaps[i],2)+')').join(', ')+' eV. ');
      results.push('. Consistent with the reference Ce(IV)-type six-line envelope. Mean offset from R18 example: '+signed(g.shift,3)+' eV; maximum deviation after subtracting common offset: '+fmt(g.spread,3)+' eV. Relative spacing check only; no energy calibration was applied. ');
      if(g.extra.length)results.push('Additional distinct maxima present. Automatic setup of three doublets is suspended. Check Ce(III), mixed environments and other lines. ');
    }else results.push('Six-line pattern not fully supported by measurements. Check window, weak peaks and energy scale; this does not rule out Ce(IV). ');
    results.push(cautionText(s,orb));
  }
  if(orb==='B 1s'){
    const q=other('N 1s',397.4,399.2);
    results.push(q?'Same-group N 1s at '+fmt(q.e,3)+' eV; N 1s to B 1s spacing '+fmt(q.e-p.e,3)+' eV. '+(Math.abs(p.e-190.5)<.8?'Both regions support a B–N environment. XPS alone cannot establish crystal structure. ':'Check boron environments other than nitrides first. '):'No same-group corroboration. '+reviewLines11(photonEnergy(s),[['N 1s',398]]));
  }
  if(orb==='Pt 4f'||orb==='Zr 3d'){
    const pt=orb==='Pt 4f',gap=pt?3.35:2.4,second=line(p.e+gap-.4,p.e+gap+.4);
    if(second)results.push('Observed spacing '+fmt(second.e-p.e,3)+' eV. Current reference splitting start: '+gap+' eV. ');
    results.push(cautionText(s,orb));
    if(!pt){
      const ox=other('O 1s',527,533),far=line(p.e+11,p.e+19);
      if(ox)results.push('Same-group O 1s apex '+fmt(ox.e,3)+' eV; difference from Zr 3d main branch '+fmt(ox.e-p.e,3)+' eV. ');
      if(far)results.push('Additional signal at '+fmt(far.e,3)+' eV, above the main peak by '+fmt(far.e-p.e,3)+' eV. First check background, losses and overlap. Do not infer another oxidation state or crystal phase. ');
    }
  }
  if(orb==='Rh 3d'||orb==='Zn 2p'){
    const rh=orb==='Rh 3d',gap=rh?4.74:23.1,q=line(p.e+gap-.45,p.e+gap+.45);
    results.push(q?'A second branch is visible, separated by '+fmt(q.e-p.e,3)+' eV. Reference splitting '+gap+' eV. Check whether the partner needs an independent lifetime width. ':'Expected second branch not resolved. Check energy coverage and overlap. ');
    results.push(rh?'Try a DS convolution for a metal tail; compare a symmetric shape and verify losses. R9':cautionText(s,orb));
  }
  if(orb==='Mo 3d'&&p.e>=231){
    const q=line(p.e+2.8,p.e+3.5),ox=other('O 1s',528,532.5);
    results.push(q?'Another maximum at '+fmt(q.e,3)+' eV, spacing '+fmt(q.e-p.e,3)+' eV. Relative to the MoO₃ example at 232.5 / 235.6 eV, branch offsets: '+signed(p.e-232.5)+' / '+signed(q.e-235.6)+' eV.R10':'High-BE branch not yet verified. Check overlap with a lower-valent Mo partner. ');
    if(q&&Math.abs(p.e-232.5)>.35&&Math.abs(q.e-p.e-3.1)<.2)results.push('Doublet spacing agrees but both absolute positions show a common offset. Check independent energy referencing, charge compensation and sample chemistry. The axis and assignment tolerance are unchanged. ');
    results.push((ox?'Same-group O 1s at '+fmt(ox.e,3)+' eV. ':'No unique O 1s supporting evidence available. ')+'Splitting and O 1s alone cannot establish Mo(VI) purity or extent of reduction. ');
  }
  if(orb==='Mo 3d'&&p.e<231){
    const q=line(p.e+2.8,p.e+3.5),ss=line(225.4,227.5),sp=other('S 2p',160.5,163.1),ox=line(234.7,236.9);
    results.push(q?'Another maximum at '+fmt(q.e,3)+' eV, spacing '+fmt(q.e-p.e,3)+' eV, near the 3.15 eV Mo 3d splitting. ':'No verifiable second branch detected. ');
    results.push((ss?'Low-BE signal at '+fmt(ss.e,3)+' eV may be S 2s. ':'No clear S 2s detected. ')+(sp?'Same-group S 2p at '+fmt(sp.e,3)+' eV supports a sulfur-containing environment. ':'No unique narrow-spectrum sulfide S 2p evidence. '));
    if(q&&q.e>231.8&&q.e<233.3)results.push('This partner can overlap the main branch of higher-valent Mo. '+(ox?'Additional high-BE signal at '+fmt(ox.e,3)+' eV, separated from the overlap by '+fmt(ox.e-q.e,3)+' eV. Independently verify splitting and intensity. ':'No independent high-BE partner support. ')+'Do not count a shared maximum twice as independent evidence for two doublets. ');
  }
  if(orb==='Mn 2p'||orb==='Co 2p'){
    const sat=t.peaks.filter(q=>q.e-p.e>=4.6&&q.e-p.e<=(orb==='Co 2p'?11.2:9)&&!weakReason(s,q));
    if(sat.length)results.push('Above the main peak by '+peakNumbers(sat)+' eV: additional structure. Compare charge-transfer satellites, losses and multiplets. ');
    else results.push('No separate high-BE satellite maximum resolved. Weak satellites overlapping the main line may still be present. ');
    if(orb==='Mn 2p')results.push('MnO and Mn₂O₃ share a 641.4 eV reference example; the MnO₂ example is 641.8 eV. This apex cannot distinguish the three states. For large deviations, check charging, previous calibration and preparation first. ');
  }
  if(orb==='Pd 3d'){
    const q=line(p.e+4.85,p.e+5.75);
    if(q)results.push('The main branch and the '+fmt(q.e,3)+' eV maximum are separated by '+fmt(q.e-p.e,3)+' eV. Compare positions and residuals with and without a metallic tail to avoid assigning the tail to an oxide state. ');
  }
  return results;
}
function evidenceBlock(s){
  const list=sampleEvidence(s);
  return list.length?'<div class="evidence"><h4>Same-group evidence cross-check</h4>'+list.map(n=>para(n)).join('')+'</div>':'';
}
function noiseSummary(s){
  const n=s.trace.noise;
  if(!n)return '';
  return para('Noise window '+fmt(n.lo,3)+'–'+fmt(n.hi,3)+' eV, '+n.n+' points. Standard deviation of linearly detrended residuals: '+fmt(n.sd,4)+'; strongest peak prominence / standard deviation: '+fmt(s.trace.peaks[0]?.localSn,2)+'. '+(n.warning||'This ratio depends on the chosen flat region; it is not a detection limit. '),n.warning?'flag':'mini');
}
function noisePanel(s){
  const n=s.trace.noise;
  return '<details class="inspect" '+(n?'open':'')+'><summary>Measured noise and prominence'+(n?'　σ '+fmt(n.sd,3):'')+'</summary>'+
   para('Select a peak-free background region with at least 10 raw points. Estimate standard deviation after linear regression with n − 2 degrees of freedom. This does not smooth the spectrum or change the detection threshold. ')+
   '<div class="inline"><label>Lower bound eV <input type="number" step="any" id="noiseLow" value="'+(n?.lo??'')+'"></label><label>Upper bound eV <input id="noiseHigh" type="number" step="any" value="'+(n?.hi??'')+'"></label><button id="noiseRun">Estimate noise</button><button id="noiseClear">Clear</button></div>'+noiseSummary(s)+
   (n?reportTable(['Observed BE','Prominence','Prominence / σ'],s.trace.peaks.slice(0,16).map(p=>[fmt(p.e,3),fmt(p.prom,3),fmt(p.localSn)])):'')+'</details>';
}
const fitLocks=p=>p.locked?'All shape parameters':([p.fixE?'Position':'',p.fixW?'Width':''].filter(Boolean).join(', ')||'None');
function modelSummary(f){
  if(!f?.symmetric)return '';
  const ref=f.symmetric;
  return '<div class="evidence modelCompare"><h4>Line shapes on identical data</h4>'+
    reportTable(['Model','Parameters','R²','RMSE','DW','BIC','AICc'],[ref,f].map((r,i)=>[i?'High-BE tail':'Symmetric',r.k,fmt(r.r2,5),fmt(r.rmse,3),fmt(r.dw,3),fmt(r.bic,1),fmt(r.aicc,1)]))+
    para('ΔBIC (tailed minus symmetric) '+(f.bic!=null&&ref.bic!=null?signed(f.bic-ref.bic,1):'—')+'. Lower values are favored for identical data and noise assumptions. Check residual correlation if DW differs substantially from 2. ')+
    para('Tail coefficient α is the high-minus-low BE half-width difference divided by FWHM, range 0–0.45, shared by both branches. '+f.rows.map((p,i)=>p.tail?'Group '+(i+1)+'　α '+fmt(p.skew,3)+'; low / high half-width '+fmt(p.w*(1-p.skew)/2,3)+' / '+fmt(p.w*(1+p.skew)/2,3)+' eV. ':'').join(''))+'</div>';
}
function modelOptions(s){
  const others=files.filter(a=>a!==s&&seriesCore(a)&&a.cfg.orb===s.cfg.orb&&a.initial.length&&a.data.demo===s.data.demo);
  return '<details class="inspect"><summary>Line shape, constraints and same-orbital model reuse</summary>'+
    para('Select the high-BE tail and refit. The piecewise pseudo-Voigt uses different half-widths while retaining total area normalization. Compare against a symmetric model; try a metal sample first. Fully locked components still have adjustable area. ')+
    (others.length?'<div class="inline"><select aria-label="Source region" id="modelOrigin">'+choices(others.map(a=>[String(a.id),a.group+' · '+a.data.name]),String(others[0].id))+'</select><button id="copyFit">Replace current component starts</button></div>'+para('Copy only positions, widths, splitting, area ratio, locks and shape settings for the same orbital. This spectrum retains its data and energy scale. Verify the chemical environments first. '):'')+'</details>';
}
function copyFitModel(s){
  const a=files.find(x=>x.id===Number($('modelOrigin').value));
  if(!a||a===s||!seriesCore(s)||!seriesCore(a)||!s.cfg.orb||s.cfg.orb!==a.cfg.orb||s.data.demo!==a.data.demo)throw Error('Select an independent narrow spectrum of the same orbital. ');
  const src=(a.result?.rows||a.initial).map(({area,pct,...p})=>({...p}));
  const cfg={...s.cfg,free:a.cfg.free,mix:a.cfg.mix};
  const trace=analyze(s.data,cfg);
  if(!src.length||src.some(p=>p.e<trace.x[0]||p.e+p.split>trace.x.at(-1)||Math.min(p.w,p.w2??p.w)<Math.max(trace.res,trace.step*1.4,.035)))throw Error('Model exceeds this spectrum range or resolution. No replacement made. ');
  s.cfg=cfg;s.trace=trace;s.initial=src;s.result=null;render();
  tell('Copied from '+a.group+' : starting values and constraints. Verify before fitting. Original signal unchanged. ');
}
const refIndex='<p>R16 <a href="https://doi.org/10.1103/PhysRevB.105.045129">Tungsten core lines</a>, <a href="https://www.xpsfitting.com/2009/04/tungsten.html">W 4f and 5p</a>.R17 <a href="https://www.mdpi.com/2306-5729/8/2/37">XPS data for SnO₂</a>, <a href="https://www.mdpi.com/2227-9040/10/10/426">Tin oxides and Auger lines</a>.R18 <a href="https://doi.org/10.1002/sia.7254">Ce 3d final states and reduction</a>.</p><p>R3 <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11912567/">B 1s and N 1s in BN</a>.R4 <a href="https://www.frontiersin.org/journals/physics/articles/10.3389/fphy.2023.1240731/full">MoS₂ doublets</a>.R5 <a href="https://doi.org/10.1021/acsami.3c02192">Mo 3d and S 2s overlap</a>.R6 <a href="https://www.sciencedirect.com/science/article/pii/S0368204898003120">Pd and PdO</a>.R7 <a href="https://www.thermofisher.com/tr/en/home/materials-science/learning-center/periodic-table/transition-metal/manganese.html">Manganese</a>.R8 <a href="https://www.thermofisher.com/kr/ko/home/materials-science/learning-center/periodic-table/transition-metal/cobalt.html">Cobalt</a>.R9 <a href="https://data.bris.ac.uk/datasets/q5hfkppqacnh2wbxkpa5t5r51/Experimental/xps_handbook.pdf#page=112">PHI handbook: Rh</a>.R10 <a href="https://doi.org/10.1016/0169-4332(95)00317-7">Choi and Thompson, MoO₃</a>.R11 <a href="https://www.thermofisher.com/us/en/home/materials-science/learning-center/periodic-table/transition-metal/zinc.html">Zn 2p and LMM</a>.R12 <a href="https://www.thermofisher.com/ae/en/home/materials-science/learning-center/periodic-table/transition-metal/platinum.html">Pt</a>.R13 <a href="https://www.thermofisher.com/fr/fr/home/materials-science/learning-center/periodic-table/transition-metal/zirconium.html">Zr</a>.R14 <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC7040612/">PET main peaks and weak satellite</a>.R15 <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC10744408/">Oxide loss spectra</a>.</p>';

function hasSulfurLine(s){
  return s.cfg.orb==='Mo 3d'&&s.trace.peaks.some(p=>p.e>=225.5&&p.e<=227.3&&!weakReason(s,p));
}
function fitAlternatives(s){
  if(!seriesCore(s)||!s.initial.length)throw Error('Select an independent narrow spectrum and components first. ');
  if(s.trace.x.length>4000)throw Error('Model trials are limited to 4000 points. Select a narrower region. ');
  const pair=s.initial.some(p=>p.split),trials=[];
  for(const free of pair?[false,true]:[false])for(const tail of [false,true]){
    const rows=s.initial.map(({tail:old,skew,w2,...p})=>({...p,...(free&&p.split?{w2:w2??p.w}:{}),...(tail&&(p.split||!pair)?{tail:true,skew:0}:{})}));
    const label=(tail?'High-BE tail':'Symmetric')+(pair?(free?' / independent widths':' / equal widths'):'');
    try{
      if(rows.some((p,i)=>p.locked&&((s.initial[i].skew||0)>0||p.split&&s.initial[i].w2&&s.initial[i].w2!==p.w)||p.fixW&&!free&&s.initial[i].w2&&s.initial[i].w2!==p.w))throw Error(' would change locked parameters. Release the relevant constraints first. ');
      const result=fit({...s.trace,free},rows,s.cfg.mix/100,s.cfg.drift);
      trials.push({result,rows,label,free});
    }catch(e){trials.push({label,error:e.message});}
  }
  if(hasSulfurLine(s)&&s.trace.x[0]<226.5&&s.trace.x.at(-1)>235.75&&!s.initial.some(p=>p.locked||p.fixE||p.fixW)){
    // Test chemically motivated alternatives, never assign oxide by goodness of fit.
    for(const count of [2,3])for(const free of [false,true]){
      const rows=[[226.5,1.25,0],[229.2,1,3.15],[232.6,1,3.15]].slice(0,count)
        .map(([e,w,split])=>({e,w:Math.max(w,s.trace.res,1.5*s.trace.step),split,ratio:1.5,locked:false}));
      const label='S 2s + '+(count-1)+' Mo 3d groups / '+(free?'Independent widths':'Equal widths');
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
  return '<div class="evidence" id="trials"><h4>Same-window trials · current model unchanged</h4>'+
    table(['Hypothesis','Parameter','R²','RMSE','DW','BIC','cross-check','Use'],previewModels.items.map(({label,result:r,error},i)=>'<tr><td>'+html(label)+'</td>'+(error?'<td colspan="7">'+html(error)+'</td>':'<td>'+r.k+'</td><td>'+fmt(r.r2,5)+'</td><td>'+fmt(r.rmse,3)+'</td><td>'+fmt(r.dw,3)+'</td><td>'+fmt(r.bic,1)+'</td><td>'+html([r.notes.some(n=>/boundary|limit/.test(n))?'At limit':'',r.notes.some(n=>n.includes('non-unique'))?'Overlap':'',r.dw!=null&&(r.dw<1||r.dw>3)?'Correlated residuals':''].filter(Boolean).join(', ')||'—')+'</td><td><button data-apply-model="'+i+'">Apply</button></td>')+'</tr>'))+
    (previewModels.items.some(a=>a.overlap)?para('A sulfur-containing model is also listed. Starts: S 2s at 226.5 eV, Mo main branch at 229.2 eV, second Mo group at 232.6 eV. Mo doublets use 3.15 eV splitting and a 3:2 area ratio. Applying replaces component starts. Do not infer oxidation-state fractions directly from overlapping model areas. R4, R5','flag'):'')+
    para('Standard trials retain current component starts, background, splitting and area ratio. When doublets are present, tails are tested only on doublets. Lower BIC favors a fit–complexity tradeoff; correlated residuals affect interpretation. Retain the original model if constraints or multiplets are inappropriate. ')+'</div>';
}
function previewAction(s,i){
  if(i==null)previewModels={key:previewKey(s),items:fitAlternatives(s)};
  else{
    const a=previewModels?.items[i];
    if(!a?.result||previewModels.key!==previewKey(s))throw Error('Parameters changed. Rerun the trials. ');
    s.cfg={...s.cfg,free:a.free};s.trace={...s.trace,free:a.free};s.initial=a.rows;s.result=a.result;previewModels=null;
  }
  renderPanel();renderChart();
  if(i!=null)render();
}
