/* A single, script-free document for preview, download and printing.
   Only the selected results enter this function. Source spectra stay untouched. */
function analysisReport({records, pair, comparisonError, options, tolerance, generated}, cfg) {
  const E=IRFigure.escape, classes=expectedClasses();
  const number=(v,digits=2)=>Number.isFinite(v)?v.toFixed(digits):"—";
  const text=s=>E(s??"");
  const note=s=>s?`<p class="muted">${text(s)}</p>`:"";
  const warning=s=>`<aside class="warn">${text(s)}</aside>`;
  const label=(en,cn)=>`<h3>${L(en,cn)}</h3>`;
  const tag=s=>`<span class="tag">${text(s)}</span>`;
  const name=r=>"S"+(r.index+1);
  const range=x=>{ const [lo,hi]=limits(x); return number(hi,1)+"–"+number(lo,1); };
  const table=(heads,rows,widths=[])=>rows.length?
    `<div class="scroll"><table><thead><tr>${heads.map((s,i)=>`<th${widths[i]?' style="width:'+widths[i]+'%"':""}>${E(s)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(row=>"<tr>"+row.map(cell=>"<td>"+cell+"</td>").join("")+"</tr>").join("")}</tbody></table></div>`:
    note(L("No entries for this selection.","当前选项下无记录。"));
  const group=id=>tr(classes[id]?.label || id);
  const candidateName=c=>chinese && groupNames[c.groupId] || tr(c.name);
  const mainGroups=f=>(f.classes||[]).map(group).join(" / ");
  const yn=on=>on?L("on","开"):L("off","关");
  const red=L("red","红移"), blue=L("blue","蓝移");
  let figureIndex=0;

  function plot(traces,ylabel,caption,diff=false,raman=false) {
    if (!cfg.charts) return "";
    const data=traces.map((t,i)=>({...t,id:"line"+i,color:diff?"#722a84":IRFigure.colors.ocean[i],
      dash:i?"dash":"solid",marks:traces.length===1 && !diff ? t.peaks.filter(p=>p.aboveNoise!==false)
        .sort((a,b)=>b.prominence-a.prominence).map(p=>({wn:p.wavenumber,index:p.index,label:String(Math.round(p.wavenumber))})):[]}));
    const extents=data.map(t=>limits(t.x));
    const config={width:174,height:diff?60:65,font:8.5,weight:.95,style:"custom",stacked:false,diff,
      lo:Math.min(...extents.map(e=>e[0])),hi:Math.max(...extents.map(e=>e[1])),
      legend:data.length>1?"top":"none",frame:true,grid:false,yTicks:true,reverse:true,
      annotate:data[0].marks.length>0,count:7,trace:"line0",trough:data[0].trough,panel:"",
      xlabel:raman?"Raman shift (cm⁻¹)":"Wavenumber (cm⁻¹)",ylabel,description:caption};
    try {
      const {svg}=IRFigure.render(data,config,L,figures.measure,++figureIndex);
      return `<figure>${svg}<figcaption>${text(caption)}${data.some(t=>t.gaps.size)?L(" · Gaps left open"," · 采样缺口已断开"):""}</figcaption></figure>`;
    } catch (error) {
      return warning(L("Plot unavailable. ","绘图失败。")+error.message);
    }
  }

  function findings(result) {
    const rows=result.findings.map(f=>{
      const expected=f.expected===true?tr("[expected]"):f.expected===false?tr("[not expected - review]"):"";
      const topic=[tr(f.topic),mainGroups(f)].filter(Boolean).join(" · ");
      return `<div class="finding"><p><b>${text(topic)}</b> ${tag(tr("("+f.confidence+" confidence)"))} ${text(expected)}</p>
        <div>${text(f.conclusion).replaceAll("cm^-1","cm⁻¹")}</div></div>`;
    });
    return label("Structural findings","结构推断")+(rows.join("") ||
      note(L("No structural conclusions from the detected bands.","当前谱带不足以给出结构推断。")));
  }

  function expectations(result) {
    if (!result.expected_check?.length) return "";
    const statusCN={found:"支持",possible:"仅低置信度支持",missing:"未检出",band:"仅单峰归属，规则未确认",
      overlapped:"仅频率重叠",indeterminate:"证据不足"};
    const bands=list=>list.map(e=>number(e.wavenumber)+" "+tr(e.name)).join(" · ");
    return label("Expected groups vs evidence","预期官能团核对")+table(
      [L("Group","官能团"),L("Evidence status","核对结果"),L("Evidence and criteria (cm⁻¹)","证据与判据（cm⁻¹）")],
      result.expected_check.map(c=>{
        const detail=[bands(c.evidence),c.conclusion,c.needs];
        if (!["found","possible"].includes(c.status)) {
          if(c.overlapped.length) detail.push(L("Frequency only · ","仅频率相符 · ")+bands(c.overlapped));
          if(c.missing.length) detail.push(L("Partner windows to check · ","待核对的伴峰区间 · ")+c.missing.join(", "));
          detail.push(...c.competing);
        }
        return [text(tr(c.label)),text(L(STATUS_TEXT[c.status],statusCN[c.status])||c.status),
          detail.filter(Boolean).map(v=>"<div>"+text(v)+"</div>").join("")];
      }),[17,19]);
  }

  function assignments({result,item}) {
    const all=result.assignments, saved=item.reviews;
    const strong=new Set([...all].sort((a,b)=>b.relative-a.relative).slice(0,10).map(a=>a.wavenumber));
    const selected=all.filter(a=>!cfg.compact || saved.has(a.wavenumber) || strong.has(a.wavenumber));
    const present=new Set(all.map(a=>a.wavenumber));
    const unmatched=[...saved].filter(([wn])=>!present.has(wn));
    function candidate(c) {
      const vibration=tr(c.vibration);
      const info=[vibration && !candidateName(c).includes(vibration) && vibration,c.source].filter(Boolean).join(" · ");
      return `<div>${text(candidateName(c))}${c.ramanConfirmed?" "+tag(L("Raman match","拉曼匹配")):""}
        <small>${text(info)}</small>${c.caution?' <small class="warn">'+text(c.caution)+'</small>':""}</div>`;
    }
    const rows=selected.map(a=>{
      const primary=a.candidates.filter(c=>!c.broad).map(candidate);
      const body=[primary.join("") || text(tr("no reliable assignment"))];
      const patterns=[...new Set(a.structureNotes.map(n=>n.group).filter(Boolean))];
      if (patterns.length) body.push(tag(tr("Band pattern")+" · "+patterns.map(id=>tr(KB.groups.find(g=>g.id===id)?.name||id)).join(" / ")));
      const secondary=cfg.alternatives?a.candidates.filter(c=>c.broad).map(candidate):[];
      if (secondary.length) body.push("<small>"+tr("Also possible")+"</small>"+secondary.join(""));
      if (saved.has(a.wavenumber)) body.push('<aside class="notes">'+tag(tr("Analyst annotation"))+" · "+text(saved.get(a.wavenumber))+"</aside>");
      return [number(a.wavenumber),number(a.relative,3),number(a.shape?.width,1),body.join("")];
    });
    return label("Peak assignments","谱峰归属")+
      note((cfg.compact?L("Ten highest relative peaks plus saved annotations","相对峰高前十及全部已批注峰"):L("All detected peaks","全部检出峰"))+
        " · "+selected.length+" / "+all.length+" · "+(cfg.alternatives?L("With alternatives","含备选归属"):L("Primary only","仅主要归属"))+" · "+
        L("Relative height is scaled within one spectrum. Width is FWHM in cm⁻¹. A dash indicates unavailable data.",
          "相对峰高按单谱计算，半高全宽单位为 cm⁻¹。破折号表示数据不可用。"))+
      table(["cm⁻¹",L("Relative","相对峰高"),"FWHM",L("Candidates, sources and saved notes","候选归属、来源与已保存批注")],rows,[14,13,12])+
      (unmatched.length?warning(L("Saved at peaks no longer detected. Original positions retained.","以下批注对应的峰已不再检出，保留原峰位。")+
        "\n"+unmatched.map(([wn,v])=>number(wn)+" cm⁻¹ · "+v).join("\n")):"");
  }

  function ramanSection(record) {
    const res=record.result.raman;
    if (!res) return "";
    const signal=figures.reportSignal(record.raman,res,true);
    return label("Raman cross-check","拉曼交叉核对")+
      note(record.raman.file.name+" · "+range(signal.x)+" cm⁻¹ · "+res.n_peaks+L(" peaks"," 个峰"))+
      plot([{...signal,name:"Raman"}],signal.unit,L("Paired Raman spectrum","配对拉曼谱"),false,true)+
      (record.result.ramanNotes.map(s=>"<p>"+text(s)+"</p>").join("") ||
        note(L("No additional cross-check findings.","无额外交叉核对结论。")))+
      note(L("Detected Raman shifts (cm⁻¹)","检出的拉曼位移（cm⁻¹）")+" · "+(res.peaks.map(p=>number(p.wavenumber)).join(", ")||"—"));
  }

  function spectrum(record) {
    const {item,result}=record, {raw}=item;
    const signal=figures.reportSignal(item,result);
    const meta=[range(signal.x)+" cm⁻¹",signal.x.length+L(" points"," 个采样点"),
      result.n_peaks+L(" peaks"," 个峰"),L("Input unit","输入单位")+" · "+(raw.yUnits||L("unspecified","未声明")),
      raw.y.state,raw.y.resolution>0?L("Resolution ","分辨率 ")+raw.y.resolution+" cm⁻¹":null].filter(Boolean);
    const regions=cfg.regions?label("Regional overview","分区概览")+table(
      [L("Region","区间"),L("Peaks","峰数"),L("Highest relative peak (cm⁻¹)","相对峰高最大的峰（cm⁻¹）")],
      result.walkthrough.map(r=>{
        const strongest=r.bands.reduce((a,b)=>a && a.relative>=b.relative?a:b,null);
        return [text(r.region).replaceAll("cm^-1","cm⁻¹"),r.bands.length,number(strongest?.wavenumber)];
      }),[31,14]):"";
    return `<article><h2><b>${name(record)}</b>${text(item.file.name)}</h2>
      <div class="intro">${note(meta.join(" · "))}${note(result.prepNotes.join(" · "))}
      ${!raw.y.declaredOrientation && !raw.y.reflectance && !raw.y.dispersion?note(L("Signal direction inferred. Verify the original units.","信号方向由数据推断，请核对原始单位。")):""}</div>
      ${plot([{...signal,name:name(record)}],signal.unit,name(record)+" · "+L("Analyzed IR signal","用于解析的红外信号")+" · "+signal.unit)}
      ${findings(result)}${expectations(result)}${ramanSection(record)}${regions}${assignments(record)}</article>`;
  }

  function comparison() {
    if (!pair) return comparisonError?warning(L("No valid comparison. ","未生成有效对比结果。")+comparisonError):"";
    const {ref,target,data,unit,caution}=pair;
    const {rows,paired,moved,windowSize,floor,diff}=data;
    const one=rows.filter(r=>r.status==="red").length;
    const caption=name(ref)+" → "+name(target);
    const scale=unit?L("individually normalized 0–1","逐谱归一化 0–1"):L("absorbance","吸光度");
    const axis=unit?"Normalized absorbance":"Absorbance";
    const overlay=[ref,target].map(r=>({...r.item.trace,name:name(r)}));
    const flags=cfg.shiftsOnly?rows.filter(shifted):rows;
    const heading=L("Pair comparison","指定谱对对比");
    return `<section><h2><b>${caption}</b>${heading}</h2>
      <p>${L("Reference","参照")} · ${text(ref.item.file.name)}　${L("Target","目标")} · ${text(target.item.file.name)}</p>
      <p>${paired} ${L("candidate pairs","对匹配峰")}　<strong>${moved} ${L("flagged shifts","处候选位移")}</strong>　
      <b class="red">${red} ${one}</b>　<b class="blue">${blue} ${moved-one}</b></p>
      ${note(L("Δ = target − reference","Δ = 目标 − 参照")+" · "+scale+" · "+L("Match window ±","匹配窗口 ±")+windowSize+
        " cm⁻¹ · "+L("Minimum threshold ","最低筛查阈值 ")+floor+" cm⁻¹")}
      ${warning(caution)}
      ${plot(overlay,axis,caption+" · "+L("Overlay","叠加谱")+" · "+scale)}
      ${plot([{...diff,name:"Difference"}],unit?"Δ normalized absorbance":"Δ absorbance",
        name(target)+" − "+name(ref)+" · "+L("Difference over common coverage only","差谱仅覆盖共同区间")+" · "+scale,true)}
      ${note(L("Subtraction uses linear interpolation. Independent normalization can change apparent heights. Do not use scaled differences to quantify concentrations.",
        "差谱使用线性插值。逐谱归一化会改变相对峰高，请勿据此定量。"))}
      ${label("Peak matching and possible mechanisms","配峰与可能的物理机制")}
      ${note((cfg.shiftsOnly?L("Flagged shifts only","仅列候选位移"):L("All matching results","全部配峰结果"))+
        L(" · Positions, Δ and local thresholds in cm⁻¹. Each threshold also accounts for sampling intervals and declared resolution.",
          " · 峰位、位移与局部阈值均以 cm⁻¹ 表示。各峰的阈值还考虑局部采样间隔和标称分辨率。"))}
      ${table([L("Ref.","参照"),L("Target","目标"),"Δ",L("Limit","阈值"),L("Screen / mode","判定与模式"),L("Interpretation and checks","解释与复核建议")],
        flags.map(r=>[number(r.ref?.wn),number(r.target?.wn),(r.delta>0?"+":"")+number(r.delta),number(r.threshold),
          `<b class="${shifted(r)?r.status:""}">${text(tr(r.status))}</b><div>${text(tr(r.mode))}</div>`,
          text(L(r.note,shiftNoteCN(r)))]),[11,11,10,10,19])}</section>`;
  }

  const title=cfg.title||L("IR analysis report","红外光谱分析报告");
  const scope=cfg.scope==="all"?L("All IR samples","整批红外谱"):cfg.scope==="pair"?L("Selected pair","指定谱对"):L("Current spectrum","当前谱图");
  const method=[
    L("Rule tolerance ±","结构判据容差 ±")+tolerance+" cm⁻¹",
    L("IR prominence floor ","红外峰突出度下限 ")+(options.prominence_percent?options.prominence_percent+"%":L("auto","自动")),
    L("Auto %T → A","自动 %T → A")+" "+yn(options.auto_abs),
    L("Baseline","基线校正")+" "+yn(options.baseline),"ATR "+yn(options.atr),
    L("Organometallic library","有机金属库")+" "+yn(options.organometallic)
  ].join(" · ");
  function candidates(result) {
    const seen=new Set(), lines=[];
    for (const level of ["high","medium","low"]) {
      const ids=result.findings.filter(f=>f.confidence===level).flatMap(f=>f.classes||[]);
      const fresh=[...new Set(ids)].filter(id=>!seen.has(id));
      fresh.forEach(id=>seen.add(id));
      if (fresh.length) lines.push(text(fresh.map(group).join(", "))+" "+tag(tr("("+level+" confidence)")));
    }
    return lines.join("<br>") || "—";
  }
  const summary=table([L("ID","编号"),L("IR file","红外谱文件"),L("Peaks","峰数"),L("Notes","批注"),L("Candidate groups by confidence","候选类别与置信度")],
    records.map(r=>[name(r),text(r.item.file.name)+(r.item.demo?" "+tag(L("Demo","示例")):""),r.result.n_peaks,r.item.reviews.size,candidates(r.result)]),[8,27,10,10]);
  return `<!doctype html><html lang="${L("en","zh-CN")}"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
    <title>${text(title)}</title><style>${reportStyle}</style></head><body>
    <header><div class="brand"><span>IR &amp; RAMAN　 /　 IR　 /　 ${scope}</span><time>${text(generated)}</time></div>
      <h1>${text(title)}</h1>${cfg.analyst?note(L("Analyst","分析人")+" · "+cfg.analyst):""}</header>
    ${records.some(r=>r.item.demo)?warning(L("Includes simulated spectra for demonstration. Do not cite them as experimental results.","含模拟示例谱图，不可作为实测结果引用。")):""}
    ${cfg.notes?`<aside class="notes">${tag(L("Analyst notes and conditions","分析备注与实验条件"))}<br>${text(cfg.notes)}</aside>`:""}
    ${records.length>1?summary:""}
    ${cfg.scope==="all" && !pair && !comparisonError?note(L("Pair comparison omitted.","本报告未进行谱对对比。")):""}
    ${label("Analysis settings","解析设置")}${note(method)}
    ${note(L("Check processing details for each spectrum. Assignments, structural hypotheses and mechanisms need experimental verification. Confidence labels describe rule support, not probabilities.",
      "各谱的实际处理步骤见单谱记录。谱带归属、结构推断与位移机制需要实验验证。置信度表示规则支持程度。详细判据及文献保留英文原文。"))}
    ${comparison()}${records.map(spectrum).join("")}
    <footer><b>IR &amp; Raman Interpretation</b><span>${L("Generated locally · Wavenumbers in cm⁻¹","本地生成 · 波数单位 cm⁻¹")}</span></footer>
    </body></html>`;
}
