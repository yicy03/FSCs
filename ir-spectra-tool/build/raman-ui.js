const ramanDesk=(()=>{
  const desk=$("raWorkspace"), E=IRFigure.escape, R=Raman, {num,signed}=R;
  const el=id=>$("ra"+id), val=id=>el(id).value;
  const btn=(id,label,ghost=true)=>`<button id="ra${id}" class="${ghost?"ghost":""}">${label}</button>`;
  const select=(id,dict,selected,caption)=>`<label>${caption}<select id="ra${id}">${Object.entries(dict).map(([k,v])=>
    `<option value="${k}" ${selected===k?"selected":""}>${E(v)}</option>`).join("")}</select></label>`;
  const input=(id,label,v,min,max,step="any")=>`<label>${label}<input type="number" id="ra${id}" value="${v}" min="${min}" max="${max}" step="${step}"></label>`;
  const check=(id,label,on=false)=>`<label><input id="ra${id}" type="checkbox" ${on?"checked":""}>${label}</label>`;
  const small=s=>`<small>${E(s)}</small>`;
  const chartModes=()=>({single:L("Single","单谱"),overlay:L("Overlay","叠加"),stack:L("Stacked","层叠"),diff:L("Difference","差谱")});
  const range=x=>num(x.at(-1),1)+"–"+num(x[0],1)+" cm⁻¹";
  let items=[],current=0,a=0,b=1,pair=null,error="",view=null,ticket=0,opts,serial=0;
  function settings() {
    return {family:val("Family"),baseline:el("Base").checked,prom:+val("Prom"),tol:+val("Tol"),
      resolution:+val("Resolution"),windowSize:+val("Window"),floor:+val("Floor")};
  }
  function setup() {
    desk.innerHTML=`<div class="card">
      <div class="ra-head"><h2>${L("Raman spectra","拉曼光谱")}</h2><div>
        ${btn("Figure",tr("Publication figure"),false)} ${btn("Report",tr("Analysis report"))}</div></div>
      <div class="row">${select("Axis",{shift:L("Raman shift (cm⁻¹)","拉曼位移 (cm⁻¹)"),nm:L("Scattered wavelength (nm)","散射波长 (nm)")},"shift",L("Next import","下次导入横轴"))}
        <span id="raExcite" hidden>${input("Laser",L("Excitation (nm)","激发波长 (nm)"),"",1,100000)}</span>
        ${btn("Demo",L("Si shift demo","硅峰移示例"))} ${btn("Film",L("Thin-film demo","薄膜示例"))} ${btn("Reset",tr("reset"))}</div>
      <p class="ra-help">${L("Use separate files with two columns each. Supply positive Stokes shifts or the scattered wavelengths, and intensity. Choose axis before import.",
        "每张谱一个文件，两列分别为非负斯托克斯位移或散射波长、拉曼强度。请在导入前选择横轴。")}</p>
      <input id="raFiles" type="file" multiple accept=".csv,.tsv,.txt,.dat,.dx,.jdx,.jcm">
      <button id="raDrop" class="drop"><b>${L("Choose or drop one or more Raman spectra","选择或拖入一张或多张拉曼谱")}</b>CSV · TXT · TSV · DAT · JCAMP-DX</button>
      <div id="raError" class="ra-bad" role="alert"></div>
      <div class="row" id="raSettings">${select("Family",R.families(),"pv",L("Reference library","参考库"))}
        ${input("Tol",L("Match ± cm⁻¹","参考容差 ± cm⁻¹"),3,0,12)}
        ${input("Prom",L("Prominence floor (%)","突出度下限 (%)"),1,0,100)}
        ${input("Resolution",L("Resolution (cm⁻¹)","分辨率 (cm⁻¹)"),0,0,100)}
        ${check("Base",L("AsLS fluorescence baseline","AsLS 荧光基线校正"))}</div>
      <div class="ra-help">${L("0 for unknown resolution. Peak widths use local half prominence. With fluorescent backgrounds compare both baseline settings before interpreting broad bands.",
        "分辨率未知可填 0。峰宽按局部半突出度计算。荧光背景较强时，请对照校正前后的宽带。")}</div>
    </div>
    <div class="card" id="raData" hidden>
      <div class="ra-head"><h2>${L("Spectra and peak shifts","谱图与峰位偏移")}</h2><div>${btn("Add",L("Add spectra","追加谱图"))} ${btn("Remove",L("Remove current","移除当前谱"))}</div></div>
      <div class="row">${select("Inspect",{},null,L("Inspect","当前谱"))} ${select("Mode",chartModes(),"single",L("View","视图"))}
        ${check("Unit",L("Normalize each to 0–1","逐谱归一化 0–1"),true)}
        ${btn("Fit",L("Full range","恢复全谱"))}</div>
      <div id="raPairOpts" class="row">
        ${select("A",{},null,tr("Reference"))} ${btn("Swap",L("⇄ Swap","⇄ 互换"))} ${select("B",{},null,tr("Target"))}
        ${input("Window",L("Pair ± cm⁻¹","配对 ± cm⁻¹"),12,.01,200)}
        ${input("Floor",L("Flag ≥ cm⁻¹","位移阈值 ≥ cm⁻¹"),1,.01,100)}
      </div>
      <div id="raChart" class="ra-chart"></div>
      <div id="raLegend" class="ra-help"></div>
      <div id="raPairBox">
        <div id="raInfo" class="ra-meta"></div>
        <div class="row">${check("Flagged",L("Only flagged shifts","仅候选位移"))} ${btn("SaveShifts",tr("Export shift CSV"))} ${btn("PairReport",tr("Comparison report"))}</div>
        <div id="raPairs" class="ra-grid"></div>
      </div>
    </div>
    <div class="card" id="raSample" hidden>
      <div class="ra-head"><h2 id="raName"></h2><div>${btn("SavePeaks",tr("Export peak CSV"))} ${btn("SingleReport",tr("Sample report"))}</div></div>
      <div class="ra-meta" id="raMeta"></div>
      <div class="ra-help">${L("Select a position to zoom. Annotations are kept in this tab until removal or reset. Reference differences are observed minus nominal values, not evidence of a change between samples.",
        "点击峰位放大。批注自动保存在当前标签页，移除或重置将清除。参考差值为实测减标称值，不能据此认定样品间位移。")}</div>
      <div class="ra-grid" id="raPeaks"></div><div class="ra-help" id="raUnmatched"></div>
    </div>
    <div class="card">
      <details><summary>${L("Silicon calculations · calibrated inputs only","硅薄膜计算 · 需独立标定")}</summary>
      <h3>${L("Stress in crystalline Si","晶硅应力")} · Eq. 14.10</h3>
      <p>${L("Use only for a validated crystal orientation and uniaxial or biaxial geometry. Supply a strain-free reference measured under identical conditions. Tension positive. Local heating of 20 K may mimic about 210 MPa. No automatic temperature correction.",
        "仅用于方向及单轴或双轴应力模型适用的晶硅。请提供同条件下无应力参考，拉应力为正。局部升温 20 K 可造成约 210 MPa 表观偏差，未自动温度校正。")}</p>
      <div class="row">${input("Si0",L("Reference (cm⁻¹)","无应力参考 (cm⁻¹)"),"",500,540)} ${input("Si1",L("Measured (cm⁻¹)","实测 (cm⁻¹)"),"",500,540)}
        <output id="raStress"></output></div>
      <h3>${L("Crystalline fraction of Si","硅晶相比例")} · Eq. 14.9</h3>
      <p>${L("Enter independently separated, baseline-corrected integrated areas and a calibrated scattering factor. Never substitute peak heights.",
        "输入独立分峰、扣除基线后的积分面积和已标定的散射系数。不能用峰高代替面积。")}</p>
      <div class="row">${input("Ic","Ic · ~520","",0,1e20)} ${input("Ia","Ia · ~480","",0,1e20)} ${input("Gamma","γ","",0,1e9)}
        <output id="raFraction"></output></div>
      <p>${L("These manual calculations are independent of automatic assignments. Record validated results in the report notes.","独立手动计算，不计入自动归属。经核实后可填入报告备注。")}</p></details>
      <details><summary>${L("Raman reference and method","拉曼参考与方法")}</summary>
      <p>${L("Compare measured standards first. Frequency alone cannot identify a phase. Power, resonance, sampling depth, polarization, orientation and temperature can change the spectrum. Loss of order can broaden bands. A width change alone cannot quantify crystallinity.",
        "请优先比较同条件标准谱。单凭峰位不能确认物相。功率、共振、采样深度、偏振、取向和温度都会影响光谱。无序可能引起展宽，仅凭峰宽变化无法定量结晶度。")}</p>
      <p>${L("AsLS uses λ = 10⁵, asymmetry 0.01, ten iterations on sample indices in each segment. Strongly irregular grids can bias the baseline. Positions are observed sample maxima. No peak fitting or gap filling. Molecular mode references are limited to explicit Raman entries in the existing Mayo library.",
        "AsLS 按各段采样序号拟合，λ = 10⁵，非对称参数 0.01，迭代 10 次。非均匀采样可能影响基线。峰位取实测极大点，不做分峰拟合或跨缺口补点。分子模式仅查现有 Mayo 库中的拉曼条目。")}</p>
      ${table(["cm⁻¹",L("Mode","模式"),L("Source","来源"),L("Check","核对")],R.library().map(c=>[c.wn,E(c.name),c.source,E(c.caution)]))}</details>
      <div class="ra-help">${R.citation}<br>${tr("Runs entirely in your browser — no data leaves this page.")}</div>
    </div>`;
    bind();
  }
  function table(heads,rows) {
    return rows.length?`<div class="scroll"><table><thead><tr>${heads.map(h=>"<th>"+E(h)+"</th>").join("")}</tr></thead>
    <tbody>${rows.map(row=>"<tr>"+row.map(v=>"<td>"+v+"</td>").join("")+"</tr>").join("")}</tbody></table></div>`:
      `<p class="muted">${L("No entries for this selection.","当前条件下无记录。")}</p>`;
  }
  function compute(item) {
    item.result=R.analyze(item.raw,opts);
    item.originalPeaks=opts.baseline?R.analyze(item.raw,{...opts,baseline:false}).peaks:null;
  }
  function newItem(file,raw,demo=false) {return {file,raw,demo,ramanStandalone:true,reviews:new Map()};}
  function demo(film) {
    ++ticket;
    el("Axis").value="shift";
    el("Laser").value="";
    el("Excite").hidden=true;
    el("Unit").checked=true;
    el("Base").checked=false;
    for (const [id,value] of Object.entries({Family:film?"pv":"si",Prom:1,Resolution:.5,Floor:1,Tol:3,Window:12})) el(id).value=value;
    const files=[0,1].map(i=>{
      const x=[],y=[];
      for(let t=0;t<=1600;t++) {
        const wn=(film?480:600)-t*(film ? .25 : .15);
        const peak=(c,w)=>Math.exp(-.5*((wn-c)/w)**2);
        x.push(wn);
        y.push(30+(film?720*peak(290-3*i,3)+310*peak(380,2)+465*peak(410,2):
          1000*peak(520.05-2.1*i,1.6+i*.65)+210*peak(480,15)));
      }
      return newItem({name:(film?"CuInS2-MoS2":"Si")+" · "+(i?"B":"A")},{x,y,yUnits:"a.u.",declared:true,axis:"shift"},true);
    });
    install(files);
  }
  async function load(list,append) {
    const files=Array.from(list);
    if(!files.length) return;
    const version=++ticket,axis=val("Axis"),laser=+val("Laser");
    el("Error").textContent=L("Reading…","正在读取…");
    try {
      const added=await Promise.all(files.map(async file=>{
        try {return newItem(file,R.parse(await file.text(),file.name,axis,laser));}
        catch(e){throw Error(file.name+" · "+e.message);}
      }));
      if(version===ticket) install(append?items.concat(added):added,append);
    } catch(e) {if(version===ticket) el("Error").textContent=e.message;}
  }
  function install(next,append=false) {
    opts=settings();
    next.forEach(compute);
    items=next; current=append?current:0; a=append?a:0; b=append?items.length-1:1;
    el("Error").textContent=""; view=null;
    el("Mode").value=items.length>1?"overlay":"single";
    el("Flagged").checked=false;
    reports.reset();
    refresh();
  }

  function plot(ids,mode,normalized,bounds=null,print=false) {
    const diff=mode==="diff",single=mode==="single",stacked=mode==="stack";
    const colors=IRFigure.colors.ocean;
    const data=diff?[{...pair.diff,name:"Δ",unit:normalized?"Δ normalized intensity":"Δ intensity (a.u.)",peaks:[]}]:
      ids.map(i=>({...R.signal(items[i],normalized?"unit":"processed"),name:"S"+(i+1)}));
    data.forEach((t,j)=>{
      t.color=colors[j%colors.length]; t.dash=j%2?"dash":"solid"; t.id="r"+j;
      t.marks=t.peaks.filter(p=>p.aboveNoise).sort((p,q)=>q.prominence-p.prominence)
        .map(p=>({wn:p.wavenumber,label:(p.flat?"~":"")+num(p.wavenumber,1),index:p.index}));
    });
    const [lo,hi]=bounds||[Math.min(...data.map(t=>t.x.at(-1))),Math.max(...data.map(t=>t.x[0]))];
    const config={width:print?174:215,height:stacked?Math.max(85,35*data.length):print?68:82,font:print?8.5:10,
      lo,hi,weight:1,reverse:false,style:"custom",diff,stacked,legend:data.length>1?"top":"none",frame:true,
      grid:false,yTicks:true,annotate:single,count:8,trace:"r0",xlabel:"Raman shift (cm⁻¹)",ylabel:data[0].unit,
      description:chartModes()[mode]+" · "+data[0].unit};
    return IRFigure.render(data,config,L,figures.measure,++serial).svg;
  }
  const name=i=>"S"+(i+1)+" · "+items[i].file.name;
  const flag=r=>shifted(r)?`<b class="${r.status}">${tr(r.status)}</b>`:E(tr(r.status));
  const position=(x,print)=>print||!Number.isFinite(x)?num(x):`<button class="ra-link" data-at="${x}">${num(x)}</button>`;
  const hint=item=>[range(item.raw.x),item.raw.x.length+L(" points"," 个采样点"),item.result.n_peaks+L(" peaks"," 个峰"),
    item.demo?L("SIMULATED","模拟数据"):"",item.result.resolution?L("Resolution ","分辨率 ")+item.result.resolution+" cm⁻¹":"",
    ...item.result.prepNotes].filter(Boolean).join(" · ");
  function peaks(item,print=false,compact=false) {
    const {peaks}=item.result, notes=item.reviews;
    const strong=new Set([...peaks].sort((p,q)=>q.relative-p.relative).slice(0,10));
    const rows=peaks.filter(p=>!compact||strong.has(p)||notes.has(p.wavenumber)).map(p=>{
      const candidates=p.candidates.map(c=>`<div><b>${E(c.name)}</b> ${c.wn?" · "+c.wn+" ("+signed(c.delta)+")":""}
        ${small(c.source)}${c.caution?"<br>"+small(c.caution):""}</div>`);
      const label=notes.get(p.wavenumber)||"";
      return [position(p.wavenumber,print),num(p.intensity,3),num(p.relative,3),num(p.width),
        (p.quality?`<div class="ra-warn">${E(p.quality)}</div>`:"")+(candidates.join("")||"—"),
        print?E(label):`<input class="ra-note" data-wn="${p.wavenumber}" maxlength="400" value="${E(label)}" aria-label="${tr("Analyst annotation")} ${num(p.wavenumber)}">`];
    });
    return table(["cm⁻¹",L("Signal","强度"),L("Relative","相对峰高"),L("Width","峰宽"),
      L("Candidates · nominal (Δ cm⁻¹)","候选 · 标称值（差值 cm⁻¹）"),tr("Analyst annotation")],rows);
  }
  function unmatched(item) {
    const seen=new Set(item.result.peaks.map(p=>p.wavenumber));
    const missing=[...item.reviews].filter(([wn])=>!seen.has(wn));
    return missing.length?L("Notes at previously detected peaks · ","当前未检出峰的原批注 · ")+missing.map(([wn,v])=>num(wn)+" · "+v).join(" / "):"";
  }
  function summary() {
    return name(a)+" → "+name(b)+" · "+pair.paired+L(" pairs"," 对匹配峰")+" · "+pair.moved+
      L(" flagged shifts. "," 处候选位移。")+pair.caution;
  }
  function shifts(print=false,only=false) {
    if(!pair) return "";
    const rows=pair.rows.filter(r=>!only||shifted(r)).map(r=>[position(r.ref?.wn,print),position(r.target?.wn,print),
      signed(r.delta),num(r.threshold),num(r.ref?.width)+" → "+num(r.target?.width),flag(r)+"<br>"+small(r.mode),E(r.note)]);
    return table([tr("Reference"),tr("Target"),"Δ",L("Limit","阈值"),L("Width","峰宽"),L("Screen / mode","判定与模式"),
      L("Possible mechanism and checks","可能机制与复核")],rows);
  }
  function draw() {
    if(!items.length) return;
    const mode=val("Mode"), ids=mode==="single"?[current]:mode==="diff"?[a,b]:items.map((_,i)=>i);
    try {
      if(mode==="diff"&&!pair) throw Error(error);
      el("Chart").innerHTML=plot(ids,mode,el("Unit").checked,view);
      el("Legend").textContent=(mode==="diff"?"S"+(b+1)+" − S"+(a+1)+" · ":"")+ids.map(name).join("　")+
        (ids.some(i=>items[i].demo)?L(" · Simulated data included"," · 含模拟数据"):"")+
        (el("Unit").checked?L(" · Normalized independently, unsuitable for quantitative intensity comparisons."," · 各谱独立归一化，不能定量比较强度。"):"");
    } catch(e) {el("Chart").textContent=e.message;el("Legend").textContent="";}
  }
  function refresh() {
    const multi=items.length>1;
    el("Data").hidden=el("Sample").hidden=el("Report").disabled=el("Figure").disabled=!items.length;
    el("PairOpts").hidden=el("PairBox").hidden=!multi;
    el("Mode").disabled=!multi;
    pair=null;error="";
    if(!items.length) {
      for(const id of ["Chart","Pairs","Name","Peaks","Unmatched","Meta","Legend","Info","A","B","Inspect"]) el(id).replaceChildren();
      return;
    }
    for (const [id,v] of [["Inspect",current],["A",a],["B",b]]) {
      el(id).replaceChildren(...items.map((_,i)=>new Option(name(i),i)));
      el(id).value=v;
    }
    if (multi) {
      try {
        const unit=el("Unit").checked;
        pair={...R.compare(R.trace(items[a],unit),R.trace(items[b],unit),opts),a,b};
      } catch(e){error=e.message;}
      el("Info").textContent=pair?summary()+" "+L("All positions, limits and widths in cm⁻¹.","位置、阈值和峰宽单位均为 cm⁻¹。"):error;
      el("Pairs").innerHTML=shifts(false,el("Flagged").checked);
      el("SaveShifts").disabled=!pair?.rows.length;
    }
    const item=items[current];
    el("Name").textContent=name(current);
    el("Meta").innerHTML=[hint(item),...item.result.insights].map(s=>E(s)).join("<br>");
    el("Peaks").innerHTML=peaks(item);
    el("Unmatched").textContent=unmatched(item);
    draw();
  }
  function exportPeaks() {
    const item=items[current], r=item.result;
    const rows=[["raman_file","shift_cm-1","processed_intensity","relative_height","prominence","half_prominence_width_cm-1",
      "candidates_and_nominal_offsets_cm-1","quality","note","baseline_asls","resolution_cm-1","excitation_nm","simulated"]];
    for(const p of r.peaks) rows.push([item.file.name,p.wavenumber,p.intensity,p.relative,p.prominence,p.width,
      p.candidates.map(c=>c.name+(c.wn?" "+c.wn+" ("+signed(c.delta)+")":"")+" · "+c.source).join(" / "),
      p.quality,item.reviews.get(p.wavenumber),opts.baseline,r.resolution,item.raw.laser||"",!!item.demo]);
    for (const [wn,v] of item.reviews) if (!r.peaks.some(p=>p.wavenumber===wn)) rows.push([item.file.name,wn,"","","","","","not detected",v,opts.baseline,r.resolution,item.raw.laser||"",!!item.demo]);
    saveCSV("Raman-S"+(current+1)+"-peaks.csv",rows);
  }
  function exportShifts() {
    if(!pair) return;
    saveCSV("Raman-shifts.csv",[["reference","target","ref_cm-1","target_cm-1","target_minus_ref_cm-1","threshold_cm-1",
      "ref_width_cm-1","target_width_cm-1","status","shared_candidates","interpretation","window_cm-1","minimum_cm-1","baseline_asls","caution","includes_simulation"],
      ...pair.rows.map(r=>[name(a),name(b),r.ref?.wn,r.target?.wn,r.delta,r.threshold,r.ref?.width,r.target?.width,r.status,r.mode,r.note,
        opts.windowSize,opts.floor,opts.baseline,pair.caution,!!(items[a].demo||items[b].demo)])]);
  }
  function report(records,compare,cfg,generated) {
    const title=cfg.title||L("Raman analysis report","拉曼光谱分析报告");
    const normalized=el("Unit").checked;
    const caption=normalized?L("Independently normalized 0–1. Do not quantify from relative heights.","逐谱归一化 0–1，不适合定量比较。"):
      L("Processed intensity","处理后强度");
    function chart(indices,mode,label) {
      if(!cfg.charts) return "";
      try {return `<figure>${plot(indices,mode,mode!=="single"&&normalized,null,true)}<figcaption>${E(label)}</figcaption></figure>`;}
      catch(e) {return `<aside class="warn">${E(e.message)}</aside>`;}
    }
    const comparison=!compare?"":!pair?`<aside class="warn">${E(error)}</aside>`:
      `<section><h2>${tr("Comparison report")}</h2><p>${E(summary())}</p>
      <p>${L("Window ±","匹配窗口 ±")}${opts.windowSize} cm⁻¹ · ${L("Minimum limit","位移下限")} ${opts.floor} cm⁻¹ · ${caption}</p>
      ${chart([a,b],"overlay",tr("Overlay"))}${chart([a,b],"diff","S"+(b+1)+" − S"+(a+1)+" · "+L("Common coverage","共同区间"))}
      <h3>${L("Peak shifts and possible mechanisms","峰位偏移与可能机制")} · cm⁻¹</h3>
      ${cfg.shiftsOnly?small(L("Flagged shifts only","仅列候选位移")):""}${shifts(true,cfg.shiftsOnly)}</section>`;
    return `<!doctype html><html lang="${L("en","zh-CN")}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
      <title>${E(title)}</title><style>${reportStyle}</style></head><body>
      <header><div class="brand">IR &amp; RAMAN　/　RAMAN <time>${E(generated)}</time></div><h1>${E(title)}</h1>
      ${cfg.analyst?E(L("Analyst · ","分析人 · ")+cfg.analyst):""}</header>
      ${records.some(r=>r.item.demo)?`<aside class="warn">${L("Includes simulated data for demonstration only.","含模拟谱，仅用于演示。")}</aside>`:""}
      ${cfg.notes?`<aside class="notes">${E(cfg.notes)}</aside>`:""}
      <h3>${L("Method","方法")}</h3><p>${R.families()[opts.family]} · ±${opts.tol} cm⁻¹ · ${L("Prominence","峰突出度")} ≥ ${opts.prom}% · AsLS ${opts.baseline?L("on","开"):L("off","关")}</p>
      <p class="muted">${L("Observed maxima. Width at half prominence in cm⁻¹. Nominal offsets are not inter-sample changes. Check phase identity, laser heating, resolution and calibration before assigning causes.",
        "报告使用实测极大值，峰宽按半突出度计算，单位 cm⁻¹。标称差值不代表样品间变化。分析原因前请核对物相、激光加热、分辨率和校准。")}</p>
      ${comparison}
      ${records.map(({item,index})=>`<article><h2>${E(name(index))}</h2><p>${E(hint(item))}</p>
        ${chart([index],"single",name(index))}${item.result.insights.map(s=>"<p>"+E(s)+"</p>").join("")}
        <h3>${L("Peaks and candidate assignments","谱峰与候选归属")}</h3>
        ${cfg.compact?small(L("Top 10 by relative height plus annotated peaks","相对峰高前十及已批注峰")):""}
        ${peaks(item,true,cfg.compact)}<p>${E(unmatched(item))}</p></article>`).join("")}
      <footer>${E(opts.family==="mol"?"Mayo, Miller & Hannah (2004), Ch. 12 · "+R.citation:R.citation)}</footer></body></html>`;
  }

  function bind() {
    let append=false;
    el("Drop").onclick=()=>{append=false;el("Files").click();};
    el("Add").onclick=()=>{append=true;el("Files").click();};
    el("Files").onchange=e=>{load(e.target.files,append);e.target.value="";};
    el("Drop").ondragover=e=>{e.preventDefault();e.currentTarget.classList.add("over");};
    el("Drop").ondragleave=e=>e.currentTarget.classList.remove("over");
    el("Drop").ondrop=e=>{e.preventDefault();e.currentTarget.classList.remove("over");load(e.dataTransfer.files,false);};
    el("Axis").onchange=()=>el("Excite").hidden=val("Axis")!=="nm";
    el("Demo").onclick=()=>demo(false);
    el("Film").onclick=()=>demo(true);
    el("Remove").onclick=()=>{++ticket;install(items.filter((_,i)=>i!==current));};
    el("Reset").onclick=()=>{++ticket;setup();install([]);};
    el("Fit").onclick=()=>{view=null;draw();};
    el("SavePeaks").onclick=exportPeaks;
    el("SaveShifts").onclick=exportShifts;
    const snapshot=()=>({items,current,a,b,pair,options:opts,view,mode:val("Mode"),unit:el("Unit").checked,report});
    el("Figure").onclick=()=>figures.openRaman(snapshot());
    for(const [id,scope] of [["Report","all"],["PairReport","pair"],["SingleReport","single"]])
      el(id).onclick=()=>reports.open(scope,snapshot());
    el("Swap").onclick=()=>{[a,b]=[b,a];view=null;refresh();};
    el("Flagged").onchange=()=>el("Pairs").innerHTML=shifts(false,el("Flagged").checked);
    for(const id of ["A","B","Mode","Inspect","Unit","Family","Tol","Prom","Resolution","Base","Window","Floor"]) {
      el(id).onchange=()=>{
        const field=el(id);
        if(field.type==="number" && (!field.value||!field.validity.valid)) field.value=field.defaultValue;
        current=+val("Inspect");a=+val("A");b=items.length>1?+val("B"):1;
        if(a===b) {if(id==="A") b=a?0:1;else a=b?0:1;}
        opts=settings();
        if(["Base","Prom","Family","Tol","Resolution"].includes(id)) items.forEach(compute);
        view=null;refresh();
      };
    }
    el("Peaks").oninput=e=>{
      if(e.target.dataset.wn===undefined) return;
      const notes=items[current].reviews,wn=+e.target.dataset.wn,note=e.target.value.trim();
      if(note) notes.set(wn,note);else notes.delete(wn);
    };
    for(const id of ["Pairs","Peaks"]) el(id).onclick=e=>{
      const v=e.target.dataset.at;
      if(v===undefined) return;
      el("Mode").value=id==="Pairs"?"overlay":"single";
      const margin=id==="Pairs"?Math.max(20,opts.windowSize*2):25;
      view=[Math.max(0,+v-margin),+v+margin];
      draw();el("Chart").scrollIntoView?.({behavior:"smooth",block:"center"});
    };
    function calculate() {
      for(const [id,fields,fn] of [
        ["Stress",["Si0","Si1"],()=> "σ = −434 Δω = "+num(R.stress(+val("Si1")-val("Si0")),1)+" MPa"],
        ["Fraction",["Ic","Ia","Gamma"],()=> "Ic / (Ic + γ Ia) = "+num(100*R.fraction(+val("Ic"),+val("Ia"),+val("Gamma")))+"%"]
      ]) {
        try {el(id).textContent=fields.every(k=>val(k)&&el(k).validity.valid)?fn():"";}
        catch(e){el(id).textContent=e.message;}
      }
    }
    for(const id of ["Si0","Si1","Ic","Ia","Gamma"]) el(id).oninput=calculate;
  }
  function choose(ra) {
    $("methodIntro").hidden=true;
    $("methodPicker").classList.remove("pick-method");
    $("chooseRa").setAttribute("aria-pressed",ra);
    $("chooseIR").setAttribute("aria-pressed",!ra);
    $("irWorkspace").hidden=ra;
    desk.hidden=!ra;
    if (ra) draw();
    else if (state.result) {
      renderPlot();drawChart({x:state.result.spectrumX,y:state.result.spectrumY},state.result.peaks);
    }
  }
  function translate() {
    const fields=Array.from(desk.querySelectorAll("select,input[id]:not([type=file])")).map(e=>[e.id,e.value,e.checked]);
    setup();
    for(const [id,value,checked] of fields){$(id).value=value;$(id).checked=checked;}
    el("Axis").onchange(); el("Si0").oninput();
    items.forEach(compute);refresh();
  }
  $("chooseIR").onclick=()=>choose(false);
  $("chooseRa").onclick=()=>choose(true);
  setup();opts=settings();refresh();
  return {translate};
})();
