// Keep the preview and both output paths tied to the same immutable HTML.
const reports=(()=>{
  const dialog=$("reportDialog");
  let timer, documentHTML="", revision=0;
  const button=(id,label,disabled=false)=>`<button id="${id}" class="${id==="reportSave"?"":"ghost"}" ${disabled?"disabled":""}>${label}</button>`;
  const check=(key,label,on=false)=>`<label><input id="rep${key}" type="checkbox" ${on?"checked":""}>${label}</label>`;
  const value=id=>$("rep"+id).value.trim();
  const checked=id=>$("rep"+id).checked;
  function invalidate() {
    ++revision;
    clearTimeout(timer);
    documentHTML="";
    $("reportSave").disabled=$("reportPrint").disabled=true;
  }
  function reset() {
    if (!dialog.hasChildNodes()) return;
    invalidate();
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
  }
  function open(scope,ra=null) {
    if (!ra && !state.result) return;
    reset();
    const items=ra?.items || (series.length?series:[{file:state.ir,raw:state.rawIr,reviews,demo:true}]);
    const current=ra?.current ?? items.findIndex(item=>item.raw===state.rawIr);
    const multiple=items.length>1;
    const pair=multiple?(ra?ra.pair:pairResult):null;
    const scopes={single:ra?L("Current Raman only","仅当前拉曼谱"):L("Current IR only","仅当前红外谱")};
    if (multiple) scopes.pair=L("Reference and target only","仅参照谱和目标谱");
    if (multiple) scopes.all=L("Whole batch, including hidden traces","整批谱图，含隐藏曲线");
    if (!scopes[scope]) scope=multiple?"all":"single";
    const pending=ra?false:$("reviewText").value.trim()!==(reviews.get(Number($("reviewBand").value))||"");
    const now=new Date(), generated=now.toLocaleString(L("en-GB","zh-CN"),{timeZoneName:"short"});
    const filename=(ra?"Raman":"IR")+"-report-"+[now.getFullYear(),now.getMonth()+1,now.getDate()].map(v=>String(v).padStart(2,"0")).join("-");
    dialog.innerHTML=`<header><b id="reportHeading">${tr("Analysis report")}</b>
        ${button("reportPrint",L("Print / Save PDF","打印 / 存 PDF"),true)}
        ${button("reportSave",L("Download HTML report","下载 HTML 报告"),true)}
        ${button("reportClose",L("Close","关闭"))}</header>
      <div class="report-body"><form id="reportForm">
        <label>${L("Report scope","报告范围")}<select id="repScope">${Object.entries(scopes).map(([v,s])=>
          `<option value="${v}"${scope===v?" selected":""}>${s}</option>`).join("")}</select></label>
        <p id="repSelection"></p>
        <label>${L("Report title","报告标题")}<input type="text" id="repTitle" maxlength="140" placeholder="${ra?L("Raman analysis report","拉曼光谱分析报告"):L("IR analysis report","红外光谱分析报告")}"></label>
        <label>${L("Analyst","分析人")}<input type="text" id="repAnalyst" maxlength="90" autocomplete="off"></label>
        <label>${L("Notes and conditions","分析备注与实验条件")}<textarea id="repNotes" rows="4" maxlength="4000" placeholder="${L("Sample preparation, temperature, instrument…","制样方法、温度、仪器参数等…")}"></textarea></label>
        <fieldset>${check("Charts",L("Include vector spectra","包含矢量谱图"),true)}
        ${check("Compact",L("Top 10 peaks and all annotated peaks","仅保留相对峰高前十及已批注峰"))}
        ${ra?"":check("Alternatives",L("Include alternative assignments","包含其他可能归属"))}
        ${ra?"":check("Regions",L("Include regional overview","包含分区概览"))}
        <div id="repIncludePair">${check("Compare",L("Include selected pair comparison","包含指定谱对的对比分析"),true)}</div>
        <div id="repPair">${check("ShiftsOnly",L("Only flagged shifts in pair table","配峰表仅列候选位移"))}</div></fieldset>
        ${pending?`<p class="warn">${L("A peak annotation is unsaved and excluded. Save the annotation on the main page first.","有一条峰批注尚未保存，未计入报告。如需导出，请先返回主页面保存批注。")}</p>`:""}
        <p>${L("HTML works offline. For PDF use A4 portrait and turn off browser headers and footers. Closing clears the report form.",
          "HTML 可离线查看。存 PDF 时建议选择 A4 纵向并关闭浏览器页眉和页脚。关闭窗口将清空本次报告表单。")}</p>
        <p role="status" id="repStatus"></p>
      </form><iframe id="reportFrame" title="${L("Report preview","报告预览")}" sandbox="allow-same-origin allow-modals"></iframe></div>`;
    const frame=$("reportFrame"), status=$("repStatus");
    const byIndex=new Map();
    function record(i) {
      if (byIndex.has(i)) return byIndex.get(i);
      const item=items[i], result=ra?item.result:i===current?state.result:resultFor(item);
      const r={index:i,item,result,raman:result.raman?{file:state.raman,raw:state.rawRam}:null};
      byIndex.set(i,r);
      return r;
    }
    function preview() {
      const version=revision;
      const cfg={scope:value("Scope"),title:value("Title"),analyst:value("Analyst"),notes:value("Notes"),
        charts:checked("Charts"),regions:!ra&&checked("Regions"),alternatives:!ra&&checked("Alternatives"),
        compact:checked("Compact"),shiftsOnly:checked("ShiftsOnly")};
      const compare=cfg.scope==="pair" || cfg.scope==="all" && checked("Compare");
      // A failed comparison must never silently expand a pair export to all samples.
      const indices=cfg.scope==="all"?items.map((_,i)=>i):compare?
        (ra?[ra.a,ra.b]:[+$("refSample").value,+$("targetSample").value]):[current];
      $("repIncludePair").hidden=cfg.scope!=="all" || !pair;
      $("repPair").hidden=!compare || !pair;
      const sample=i=>(i+1)+" · "+items[i].file.name;
      $("repSelection").textContent=indices.length+L(indices.length===1?" spectrum":" spectra"," 张谱图")+
        (compare && pair?L(" · Only this pair is compared. "," · 仅分析此谱对的位移。")+sample(pair.a)+" → "+sample(pair.b):
        cfg.scope==="single"?" · "+items[current].file.name:L(" · No pair comparison"," · 不含谱对分析"));
      try {
        const records=indices.map(record);
        const snapshot=ra?null:{records,generated,options:getOpts(),tolerance:parseFloat($("tol").value)||6,
          comparisonError:compare&&!pair?$("plotError").textContent || L("Choose a valid pair.","请选择有效谱对。"):"",
          pair:compare&&pair?{ref:record(pair.a),target:record(pair.b),data:pair,
            unit:$("plotScale").value==="unit",caution:$("pairCaution").textContent}:null};
        const html=ra?ra.report(records,compare,cfg,generated):analysisReport(snapshot,cfg);
        frame.onload=()=>{
          if (version!==revision || !frame.contentDocument?.querySelector("footer")) return;
          $("reportPrint").disabled=false;
          status.textContent=L("Preview ready","预览已更新");
        };
        frame.srcdoc=html;
        documentHTML=html;
        $("reportSave").disabled=false;
      } catch (error) {
        frame.onload=null;
        frame.srcdoc="";
        status.className="warn";
        status.textContent=L("Report unavailable. ","生成报告失败。")+error.message;
      }
    }
    $("reportForm").onsubmit=e=>e.preventDefault();
    $("reportForm").oninput=event=>{
      invalidate();
      status.className="";
      status.textContent=L("Updating preview…","正在更新预览…");
      if (["checkbox","select-one"].includes(event.target.type)) preview();
      else timer=setTimeout(preview,220);
    };
    $("reportClose").onclick=reset;
    $("reportSave").onclick=()=>{
      if (!documentHTML) return;
      const url=URL.createObjectURL(new Blob([documentHTML],{type:"text/html;charset=utf-8"}));
      const link=document.createElement("a");
      link.href=url;
      const source=value("Title") || (value("Scope")==="single"?items[current].file.name.replace(/\.[^.]+$/,""):"");
      const slug=source.replace(/[^\p{L}\p{N}._-]+/gu,"-").slice(0,60);
      link.download=filename+"-"+value("Scope")+(slug?"-"+slug:"")+".html";
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    };
    $("reportPrint").onclick=()=>{
      if (!documentHTML) return;
      try { frame.contentWindow.focus(); frame.contentWindow.print(); }
      catch { status.textContent=L("Open the downloaded HTML in a browser and print from there.","请在浏览器中打开已下载的 HTML 报告后打印。"); }
    };
    dialog.showModal();
    preview();
  }
  dialog.addEventListener("close",()=>{ if (!dialog.open) reset(); });
  $("reportBtn").onclick=()=>open("all");
  $("reportCompare").onclick=()=>open("pair");
  $("reportSingle").onclick=()=>open("single");
  return {reset,open};
})();
