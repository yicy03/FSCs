/* The dialog takes a snapshot of the active analysis at open time.
   All visual overrides belong to the figure, never to peak finding. */
const figures = (() => {
  const dlg=$("studio"), E=IRFigure.escape, $f=id=>$("fg"+id);
  const presets={N1:[89,64],N2:[183,104],S1:[57,50],S2:[121,82],S3:[184,108]};
  const measureCanvas=document.createElement("canvas");
  const measure=(s,size)=>{
    const ctx=measureCanvas.getContext("2d");
    ctx.font='100px Arial, "Liberation Sans", sans-serif';
    return (ctx.measureText(s)?.width || Array.from(s).length*60)*size/100;
  };
  let sources=[], current=null, cfg=null, edited=null, busy=false, revision=0, theme="ocean";
  const overrides=new WeakMap();
  let ramanView=null;
  const pairIndices=()=>ramanView?[ramanView.a,ramanView.b]:[+$("refSample").value,+$("targetSample").value];
  const select=(key,dict,initial)=>`<select id="fg${key}">${Object.entries(dict).map(([v,t])=>
    `<option value="${v}"${initial===v?" selected":""}>${E(t)}</option>`).join("")}</select>`;
  const field=(label,control,wide=false)=>`<label class="${wide?"fg-full":""}">${label}${control}</label>`;
  const input=(key,value,min,max,step="any")=>`<input type="number" id="fg${key}" value="${value}" min="${min}" max="${max}" step="${step}">`;
  const str=(key,value="",max=72)=>`<input type="text" id="fg${key}" value="${E(value)}" maxlength="${max}">`;
  const check=(key,label,on=false)=>`<label class="check"><input type="checkbox" id="fg${key}" ${on?"checked":""}>${label}</label>`;
  const group=(label,controls,open=false)=>`<details ${open?"open":""}><summary>${label}</summary><div class="fg-settings">${controls}</div></details>`;
  const btn=(key,label)=>`<button class="ghost" id="fg${key}">${label}</button>`;
  const value=id=>$f(id).value, on=id=>$f(id).checked;
  const nameOf=file=>file.name.replace(/\.(csv|txt|tsv|dx|jdx|jcm)$/i,"");
  function number(id,optional=false) {
    const el=$f(id);
    if (optional && !el.value && !el.validity.badInput) return null;
    if (!el.value || !el.validity.valid || !Number.isFinite(+el.value))
      throw Error(L("Check the numeric ranges in the settings.","请检查设置中的数值范围。"));
    return +el.value;
  }
  function newSource(item,index,id,result) {
    const prior=overrides.get(item.raw) || {};
    return {item,result,id,index,name:prior.name||nameOf(item.file),
      color:prior.color||IRFigure.colors[theme][index%7],dash:prior.dash||"solid",visible:!item.hide,
      marks:new Map(),modeCache:new Map()};
  }
  function init(mode) {
    const pool=ramanView?.items || (series.length?series:[{file:state.ir,raw:state.rawIr,reviews,demo:true}]);
    const m=pool.length>1;
    const inspected=ramanView?.current ?? series.findIndex(s=>s.raw===state.rawIr);
    const active="s"+Math.max(inspected,0);
    sources=pool.map((t,i)=>newSource(t,i,"s"+i,ramanView?t.result:t.raw===state.rawIr?state.result:null));
    if (!ramanView && state.result.raman) sources.push(newSource({file:state.raman,raw:state.rawRam},0,"raman",state.result.raman));
    const modes={single:ramanView?L("Single Raman","单谱 Raman"):L("Single IR","单谱 IR")};
    if (m) Object.assign(modes,{overlay:L("Overlay","多谱叠加"),stack:L("Stacked","多谱层叠"),diff:L("Difference","差谱")});
    if (!ramanView && state.result.raman) modes.raman=L("Raman","拉曼光谱");
    const scale=ramanView?(ramanView.unit?"unit":"processed"):
      mode!=="single" && $("plotScale").value==="unit"?"unit":"processed";
    const preset=mode==="stack" && pool.length>2?"N2":"N1";
    const [width,height]=presets[preset];
    const hasView=ramanView?!!ramanView.view:m && !!viewport;
    const presetNames={N1:L("Nature · 1 column","Nature · 单栏")+" · 89 mm",N2:L("Nature · 2 columns","Nature · 双栏")+" · 183 mm",
      S1:L("Science · 1 column","Science · 单栏")+" · 57 mm",S2:L("Science · 2 columns","Science · 双栏")+" · 121 mm",
      S3:L("Science · 3 columns","Science · 三栏")+" · 184 mm",custom:L("Custom dimensions","自定义尺寸")};
    const pick=Object.fromEntries(sources.filter(s=>s.id!=="raman").map(s=>[s.id,(s.index+1)+" · "+s.item.file.name]));
    const source=L("Spectrum","谱图"), widthTitle=L("Width","宽度"), heightTitle=L("Height","高度");
    dlg.innerHTML=`
      <header><b id="studioTitle">${L("Publication figure","期刊作图")}</b>
      <span class="push">${btn("Restore",L("Reset style","恢复默认"))}</span>${btn("Close",L("Close","关闭"))}</header>
      <div class="fg-body"><div class="fg-stage">
        <div class="fg-mode">
          ${select("Mode",modes,mode)}
          ${select("Scale",{processed:L("Processed signal","处理后信号"),unit:L("Normalize each to 0–1","逐谱归一化 0–1"),original:L("Original signal","原始信号")},scale)}
          <span class="push fg-meta" id="fgSize"></span>
        </div>
        <div class="sheet"><div id="fgPreview"></div></div>
        <div id="fgIssue" role="status"></div>
        <div id="fgPrint" hidden>${L("The embedded font cannot display every character. Use Save as PDF with no margins, 100% scale and headers off, or export SVG.","内嵌字体不含部分字符。请在打印窗口选择存储为 PDF，设为无边距、100% 缩放并关闭页眉页脚，或导出 SVG。")}
          ${btn("PrintBtn",L("Open print dialog","打开打印窗口"))}</div>
        <div class="fg-meta" id="fgNotes"></div>
      </div><aside>
        ${group(L("Size & typography","图幅与排版"),
          field(L("Journal preset","期刊版式"),select("Preset",presetNames,preset),true)+
          field(widthTitle+" (mm)",input("Width",width,45,250))+field(heightTitle+" (mm)",input("Height",height,35,250))+
          field(L("Font (pt)","字号 (pt)"),input("Font",7,4,16))+field(L("Stroke (pt)","线宽 (pt)"),input("Weight",.85,.2,4))+
          field(L("Panel letter","分图编号"),str("Panel","",4))+field(L("Legend","图例"),select("Legend",{top:L("Top","上方"),bottom:L("Bottom","下方"),none:L("Hidden","隐藏")},mode==="single"?"none":"top")),true)}
        ${group(L("Spectra & colors","谱线与配色"),
          `<div id="fgSingleBox" class="fg-full">${field(source,select("Single",pick,active))}</div>
          <div class="fg-full fg-meta" id="fgDiffLabel"></div>`+
          field(L("Palette","配色"),select("Palette",{ocean:L("Journal","期刊配色"),safe:L("Colorblind-friendly","色觉友好"),ink:L("Monochrome · line styles","黑白 · 线型区分")},theme),true)+
          '<div id="fgTraces" class="fg-full"></div>',true)}
        ${group(L("Axes & range","坐标轴与范围"),
          field(ramanView?L("Raman shift (cm⁻¹)","拉曼位移 (cm⁻¹)"):L("Wavenumber range (cm⁻¹)","波数区间 (cm⁻¹)"),select("Region",{
            full:L("Full range","全谱"),...(hasView?{view:L("Comparison zoom","当前对比视窗")}:{ }),
            ...(ramanView?{"100,350":L("Chalcopyrites","黄铜矿"),"400,600":L("Silicon","硅")}:{
            "2700,3800":L("X–H stretches","X–H 伸缩"),"1500,1850":L("Double bonds","双键区"),
            "500,1500":L("Fingerprint","指纹区")}),custom:L("Custom range","自定义范围")},hasView&&(ramanView||mode!=="single")?"view":"full"),true)+
          field(L("Low","低波数"),input("Lo","",-1e6,1e6))+field(L("High","高波数"),input("Hi","",-1e6,1e6))+
          field(L("Y min · blank = auto","Y 下限 · 留空自动"),input("MinY","",-1e10,1e10))+
          field(L("Y max · blank = auto","Y 上限 · 留空自动"),input("MaxY","",-1e10,1e10))+
          field(L("X title","横轴标题"),str("XLabel","Wavenumber (cm⁻¹)"),true)+field(L("Y title","纵轴标题"),str("YLabel"),true)+
          check("Reverse",L("Descending X","波数降序"),!ramanView)+check("Frame",L("Box frame","外边框"),true)+
          check("Ticks",L("Y tick labels","纵轴刻度"),true)+check("Grid",L("Grid","网格")),true)}
        <div id="fgMarkGroup">${group(L("Peak labels","峰标注"),
          check("Annotate",L("Show peaks","标注峰位"))+field(L("Max labels","最多标注"),input("Count",5,1,30,1))+
          field(L("Label this trace","标注谱线"),select("Trace",{}),true)+
          field(L("Peak selection","标注方式"),select("MarkMode",{auto:L("Strongest in view","区间内强峰"),manual:L("Choose peaks & edit text","选择峰位并编辑文字")}),true)+
          '<div class="fg-full fg-peaks" id="fgPeaks"></div>',true)}</div>
        <p class="fg-meta">${L("Verify the target journal’s current specifications before submission.","投稿前请根据目标期刊最新指南复核尺寸、字体和线宽。")}
        <a href="https://research-figure-guide.nature.com/figures/building-and-exporting-figure-panels/" target="_blank" rel="noreferrer">Nature ↗</a> ·
        <a href="https://www.science.org/content/page/instructions-preparing-revised-manuscript" target="_blank" rel="noreferrer">Science ↗</a></p>
      </aside></div>
      <footer>${btn("CSV",L("Plot data CSV","绘图数据 CSV"))}${btn("SVG",L("Quick SVG","快速 SVG"))}
        <span class="push"></span>${select("Format",{pdf:L("PDF · vector","PDF · 矢量"),svg:L("SVG · editable","SVG · 可编辑"),png:L("PNG · RGB","PNG · 无损"),tiff:L("TIFF · RGB","TIFF · 无压缩")})}
        ${select("Dpi",{300:"300 dpi",600:"600 dpi",1200:"1200 dpi"},"600")}
        <button id="fgExport">${L("Export figure","导出图片")}</button>
      </footer>`;
    for (const [id,txt] of Object.entries({Mode:L("Plot type","图形类型"),Scale:L("Signal","信号"),Format:L("File format","文件格式"),Dpi:L("Resolution","分辨率")}))
      $f(id).setAttribute("aria-label",txt);
    edited=newSource({raw:{},file:{name:"Difference"}},0,"diff",null);
    if (m) {
      const [a,b]=pairIndices();
      edited.name=sources[b].name+" − "+sources[a].name;
      $f("DiffLabel").textContent=L("Target minus reference · ","目标谱减参照谱 · ")+edited.name;
    }
    $f("Close").onclick=()=>dlg.close();
    $f("Restore").onclick=()=>{ theme="ocean"; for (const s of sources) overrides.delete(s.item.raw); init(mode); };
    $f("Export").onclick=()=>download(value("Format"));
    $f("SVG").onclick=()=>download("svg");
    $f("CSV").onclick=exportCSV;
    $f("PrintBtn").onclick=printFigure;
    dlg.oninput=changed;
    setup(true);
  }

  function members() {
    switch(value("Mode")) {
      case "diff": return [edited];
      case "raman": return sources.filter(s=>s.id==="raman");
      case "single": return sources.filter(s=>s.id===value("Single"));
      default: return sources.filter(s=>s.id!=="raman");
    }
  }
  function activeSources() {
    return members().filter(t=>!["stack","overlay"].includes(value("Mode")) || t.visible);
  }
  function signal(s,scale) {
    if (s.item.ramanStandalone) return Raman.signal(s.item,scale);
    if (s.modeCache.has(scale)) return s.modeCache.get(scale);
    if (!s.result) s.result=resultFor(s.item);
    const raw=s.item.raw, r=s.result;
    const original=scale==="original" || s.id==="raman";
    const x=original?raw.x:r.spectrumX;
    let y=original?raw.y:r.spectrumY, unit="Absorbance", trough=false;
    if (s.id==="raman") unit="Raman intensity (a.u.)";
    else if (raw.y.reflectance) unit=raw.yUnits || "Reflectance";
    else if (raw.y.dispersion) unit=original?"Dispersion index":"Relative signal (a.u.)";
    else if ((original?detectOrientation(raw.y,x):r.orientation)==="transmittance") {
      trough=true;
      if (!raw.y.percentT && limits(y)[1]<=2) y=y.map(v=>100*v);
      unit="Transmittance (%)";
    } else if (raw.yUnits && !raw.y.declaredOrientation) unit=original?raw.yUnits:"Signal (a.u.)";
    if (scale==="unit") {
      const [a,b]=limits(y);
      if (!(b>a)) throw Error(L("Cannot normalize a constant trace.","无法归一化恒定信号。"));
      y=y.map(v=>(v-a)/(b-a));
      unit="Normalized "+unit.replace(/ \(.+\)$/,"").toLowerCase();
    }
    // ATR correction and baseline removal may move an apex. On a source
    // trace mark its own extrema rather than the processed peak indices.
    const peaks=original && s.id!=="raman" ?
      findPeaks(x,y,detectOrientation(raw.y,x),getOpts().prominence_percent).peaks : r.peaks;
    const result={x,y,unit,trough,gaps:IRFigure.gapsFor(x),peaks};
    s.modeCache.set(scale,result);
    return result;
  }
  function dataset() {
    const scale=value("Scale"), selected=activeSources();
    if (value("Mode")==="diff") {
      const [a,b]=pairIndices().map(i=>sources[i]);
      if (!edited.modeCache.has(scale)) {
        const pair=[a,b].map(s=>{
          if (ramanView) return Raman.trace(s.item,scale==="unit");
          if (!s.result) s.result=resultFor(s.item);
          return IRCompare.trace(s.result,s.item.raw.y,scale==="unit");
        });
        const d=IRCompare.difference(...pair);
        if (d.x.length<2 || d.gaps.size===d.x.length-1) throw Error(L("No continuous shared interval.","两张谱没有连续的共同区间。"));
        edited.modeCache.set(scale,d);
      }
      const unit=ramanView?(scale==="unit"?"Δ normalized intensity":"Δ intensity (a.u.)"):(scale==="unit"?"Δ normalized absorbance":"Δ absorbance");
      return [{...edited,...edited.modeCache.get(scale),unit,peaks:[]}];
    }
    const rows=selected.map(s=>({...s,...signal(s,scale)}));
    if (new Set(rows.map(t=>t.unit)).size>1) throw Error(L("Mixed units. Choose processed absorbance or one trace.","信号单位不一致，请改用处理后吸光度或单谱。"));
    return rows;
  }

  function layerControls() {
    const all=members(), allow=["overlay","stack"].includes(value("Mode"));
    const styles={solid:L("Solid","实线"),dash:L("Dash","虚线"),dot:L("Dot","点线"),mix:L("Mixed","点划线")};
    $f("Traces").innerHTML=all.map(s=>`<div class="fg-trace" data-row="${s.id}">
      <input aria-label="${L("Show","显示")}" type="checkbox" data-prop="visible" ${!allow||s.visible?"checked":""} ${allow?"":"disabled"}>
      <input aria-label="${L("Color","颜色")}" type="color" data-prop="color" value="${s.color}">
      <input aria-label="${L("Legend name","图例名称")}" data-prop="name" type="text" maxlength="96" value="${E(s.name)}">
      <select aria-label="${L("Line style","线型")}" data-prop="dash">${Object.entries(styles).map(([k,v])=>
        `<option value="${k}" ${s.dash===k?"selected":""}>${v}</option>`).join("")}</select></div>`).join("");
  }
  function updateRegion(data) {
    const region=value("Region");
    if (region==="custom" || !data.length) return;
    const bounds=region==="view" ? (ramanView?ramanView.view:viewport) : region==="full"
      ? [Math.min(...data.map(t=>t.x.at(-1))),Math.max(...data.map(t=>t.x[0]))] : region.split(",").map(Number);
    $f("Lo").value=bounds[0]; $f("Hi").value=bounds[1];
  }
  function peakList() {
    const src=activeSources().find(s=>s.id===value("Trace"));
    $f("Peaks").hidden=value("MarkMode")!=="manual";
    if (!src || !src.result || $f("Peaks").hidden) return;
    $f("Peaks").innerHTML=signal(src,value("Scale")).peaks.map(p=>{
      const mark=src.marks.get(p.index);
      return `<label data-peak="${p.index}"><input type="checkbox" ${mark?.enabled?"checked":""}>${p.wavenumber.toFixed(1)}
        <input type="text" aria-label="${L("Label","峰标注")}" maxlength="36" value="${E(mark?.text ?? String(Math.round(p.wavenumber)))}"></label>`;
    }).join("") || L("No peaks detected.","未检测到峰。");
  }
  function setup(resetAxes=false) {
    const mode=value("Mode"), diff=mode==="diff";
    $f("SingleBox").hidden=mode!=="single";
    $f("DiffLabel").hidden=!diff;
    $f("MarkGroup").hidden=diff;
    $f("Scale").querySelector('[value="original"]').disabled=diff;
    if (diff && value("Scale")==="original") $f("Scale").value="processed";
    $f("Scale").disabled=mode==="raman";
    if (mode==="raman") $f("Scale").value="original";
    layerControls();
    try {
      const data=dataset(), old=value("Trace");
      if (!data.length) throw Error(L("Select a trace.","请勾选谱线。"));
      $f("Trace").replaceChildren(...data.map(t=>new Option(t.name,t.id)));
      if (data.some(t=>t.id===old)) $f("Trace").value=old;
      if (resetAxes) {
        $f("XLabel").value=ramanView||mode==="raman"?"Raman shift (cm⁻¹)":"Wavenumber (cm⁻¹)";
        $f("YLabel").value=data[0].unit;
        $f("MinY").value=$f("MaxY").value="";
      }
      updateRegion(data);
      peakList();
      refresh();
    } catch(e) {fail(e);}
  }
  function changed(event) {
    const el=event.target, id=el.id.slice(2);
    if (el.dataset.prop) {
      const src=members().find(t=>t.id===el.closest("[data-row]").dataset.row);
      src[el.dataset.prop]=el.type==="checkbox"?el.checked:el.value;
      if (el.type==="checkbox") return setup(true);
      overrides.set(src.item.raw,{name:src.name,color:src.color,dash:src.dash});
      for (const option of $f("Trace").options) if (option.value===src.id) option.text=src.name;
    }
    if (el.closest("[data-peak]")) {
      const label=el.closest("[data-peak]");
      const src=activeSources().find(s=>s.id===value("Trace"));
      if (el.type==="text") label.children[0].checked=true;
      src.marks.set(+label.dataset.peak,{enabled:label.children[0].checked,text:label.children[1].value});
      $f("Annotate").checked=true;
    }
    if (id==="Mode" || id==="Scale" || id==="Single") {
      if (id==="Scale") for (const s of sources) s.marks.clear();
      if (id==="Mode") {
        $f("Legend").value=["single","raman"].includes(value("Mode"))?"none":"top";
        $f("Region").value="full";
      }
      return setup(true);
    }
    if (id==="Palette") {
      theme=el.value;
      for (const s of [...sources,edited]) {
        s.color=IRFigure.colors[theme][s.index%7];
        s.dash=theme==="ink"?["solid","dash","dot","mix"][s.index%4]:"solid";
        overrides.set(s.item.raw,{name:s.name,color:s.color,dash:s.dash});
      }
      layerControls();
    }
    if (id==="Preset" && presets[el.value]) [$f("Width").value,$f("Height").value]=presets[el.value];
    if (["Width","Height"].includes(id)) $f("Preset").value="custom";
    if (["Lo","Hi"].includes(id)) $f("Region").value="custom";
    if (id==="Region") return setup();
    if (id==="Trace" || id==="MarkMode") { $f("Annotate").checked=true; peakList(); }
    refresh();
  }
  function disable() {
    for (const id of ["Export","CSV","SVG"]) $f(id).disabled=!current || busy;
  }
  function fail(e) {
    current=null; revision++;
    $f("Preview").replaceChildren();
    $f("Size").textContent=$f("Notes").textContent="";
    $f("Issue").textContent=e.message;
    $f("Print").hidden=true;
    disable();
  }
  function refresh() {
    revision++;
    $f("Print").hidden=true;
    $f("Dpi").hidden=!["png","tiff"].includes(value("Format"));
    try {
      const data=dataset(), mode=value("Mode"), scale=value("Scale"), opts=ramanView?.options||getOpts();
      const diff=mode==="diff", original=scale==="original";
      for (const t of data) {
        t.name=t.name.trim();
        if (!t.name && value("Legend")!=="none") throw Error(L("Enter a legend label.","请填写图例名称。"));
        const auto=value("MarkMode")==="auto";
        t.marks=t.peaks.filter(p=>auto?p.aboveNoise!==false:t.marks.get(p.index)?.enabled)
          .sort((a,b)=>b.prominence-a.prominence)
          .map(p=>({index:p.index,wn:p.wavenumber,label:auto?
            ramanView?(p.flat?"~":"")+p.wavenumber.toFixed(1):String(Math.round(p.wavenumber)):t.marks.get(p.index).text.trim()}))
          .filter(p=>p.label);
      }
      const used=diff?pairIndices().map(i=>sources[i]):data;
      const demo=used.some(t=>t.item.demo);
      const description=[demo?"SIMULATED":"",mode,scale,
        diff?"target minus reference, shared coverage":"",
        ...(!original?[...new Set(used.flatMap(t=>t.result.prepNotes))]:[])].filter(Boolean).join(" · ");
      cfg={width:number("Width"),height:number("Height"),font:number("Font"),weight:number("Weight"),style:value("Preset"),
        lo:number("Lo"),hi:number("Hi"),minY:number("MinY",true),maxY:number("MaxY",true),diff,stacked:mode==="stack",
        grid:on("Grid"),reverse:on("Reverse"),yTicks:on("Ticks"),frame:on("Frame"),xlabel:value("XLabel"),ylabel:value("YLabel"),
        panel:value("Panel"),legend:value("Legend"),annotate:!diff && on("Annotate"),trace:value("Trace"),count:number("Count"),
        trough:data.find(s=>s.id===value("Trace"))?.trough,description};
      const result=IRFigure.render(data,cfg,L,measure);
      current={...result,data,config:cfg,base:(demo?"demo-":"")+(ramanView?"Raman-":"IR-")+mode+"-"+cfg.width+"mm"};
      $f("Preview").style.setProperty("--fg-ratio",String(cfg.width/cfg.height));
      $f("Preview").innerHTML=result.svg;
      $f("Preview").firstChild.style.maxWidth=(cfg.width/cfg.height*530)+"px";
      const pixel=mm=>Math.round(mm*Number(value("Dpi"))/25.4);
      $f("Size").textContent=cfg.width+" × "+cfg.height+" mm  ·  "+cfg.font+" pt"+
        ($f("Dpi").hidden?"":"  ·  "+pixel(cfg.width)+" × "+pixel(cfg.height)+" px");
      const notes=[L("All measured points retained. Large gaps break the path.","保留全部采样点，大采样缺口处断线。")];
      if (diff) notes.push(L("Target − reference on their shared range.","目标谱减参照谱，仅计算共同覆盖区间。"));
      if (scale==="unit") notes.push(L("Each full trace scaled to 0–1 before plotting.","每条全谱分别归一化到 0–1 后作图。"));
      if (!original && opts.baseline) notes.push(L("Baseline correction enabled.","已开启基线校正。"));
      if (!original && opts.atr) notes.push(L("ATR correction enabled.","已开启 ATR 校正。"));
      if (cfg.annotate) notes.push(result.marks+L(" labels shown."," 个可见峰标注。"));
      if (ramanView && cfg.annotate && data.some(t=>t.peaks.some(p=>p.flat)))
        notes.push(L("~ indicates a flat top. Check for saturation.","~ 表示平顶峰，请检查饱和。"));
      if (demo) result.warnings.unshift(L("Simulated data for demonstration only.","当前含模拟数据，仅供演示。"));
      if (!ramanView && used.some(s=>s.id!=="raman"&&!s.item.raw.y.declaredOrientation && !s.item.demo))
        result.warnings.push(L("Signal type inferred. Verify the Y title and units.","信号类型由曲线推断，请核对纵轴名称和单位。"));
      if (used.some(s=>s.result.findings.some(f=>f.topic==="transmission clipping")))
        result.warnings.push(L("Transmission clipping detected. Check raw peaks.","检测到透过率截断，请核查原始峰形。"));
      $f("Notes").textContent=notes.join(" ");
      $f("Issue").textContent=result.warnings.join(" ");
      disable();
    } catch(e) { fail(e); }
  }
  function exportCSV() {
    if (!current) return;
    const {config:c,data,base}=current;
    const rows=[["curve",ramanView||value("Mode")==="raman"?"raman_shift_cm-1":"wavenumber_cm-1","signal","signal_unit","segment","plot_description"]];
    for (const t of data) {
      let segment=1, first=true;
      for (let i=0;i<t.x.length;i++) {
        if (t.gaps.has(i-1)) segment++;
        if (t.x[i]<c.lo || t.x[i]>c.hi) continue;
        rows.push([t.name,t.x[i],t.y[i],t.unit,segment,first?c.description:""]);
        first=false;
      }
    }
    saveCSV(base+".csv",rows);
  }
  function printFigure() {
    if (!current) return;
    const {width,height}=current.config;
    const print=$("printFigure");
    print.innerHTML=`<style>@page {size: ${width}mm ${height}mm; margin:0}</style>`+current.svg;
    document.body.classList.add("print-figure");
    dlg.close();
    window.addEventListener("afterprint",()=>{
      print.replaceChildren(); document.body.classList.remove("print-figure");
      if (!dlg.open && (ramanView||state.result)) dlg.showModal();
    },{once:true});
    window.print();
  }
  async function download(format) {
    if (!current || busy) return;
    const {svg,config:c,base}=current, ticket=revision;
    busy=true; disable();
    try {
      let blob;
      if (format==="pdf") {
        const doc=new DOMParser().parseFromString(svg,"image/svg+xml");
        if (doc.querySelector("parsererror")) throw Error(L("Invalid SVG.","SVG 数据无效。"));
        blob=formats.pdf(doc.documentElement);
      } else if (format==="svg") blob=new Blob([svg],{type:"image/svg+xml;charset=utf-8"});
      else blob=await formats.rasterize(svg,c.width,c.height,+value("Dpi"),format);
      if (!dlg.open || ticket!==revision) return;
      const link=document.createElement("a"), url=URL.createObjectURL(blob);
      link.href=url; link.download=base+"."+format; link.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    } catch(e) {
      if (ticket!==revision) return;
      if (/^FONT:/.test(e.message)) $f("Print").hidden=false;
      else $f("Issue").textContent=e.message;
    } finally { busy=false; disable(); }
  }
  function open(compare) {
    if (!state.result) return;
    ramanView=null;
    dlg.showModal();
    init(compare && series.length>1 ? $("plotMode").value : "single");
  }
  $("makeSingle").onclick=()=>open(false);
  $("makeCompare").onclick=()=>open(true);
  $("makeFigure").onclick=()=>open(series.length>1);
  // Use identical processing, units and gap detection in the printed report.
  function reportSignal(item,result,raman=false) {
    return signal({item,result,id:raman?"raman":"ir",modeCache:new Map()},"processed");
  }
  function openRaman(view) {
    ramanView=view;
    dlg.showModal();
    init(view.mode);
  }
  return {open,openRaman,measure,reportSignal};
})();
