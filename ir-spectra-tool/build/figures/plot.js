/* Geometry is expressed in printer points. The very same SVG is used for
   preview, editable paths, the PDF writer and the two raster formats. */
const IRFigure = (() => {
  const pt = 72 / 25.4;
  const num = n => String(+n.toFixed(4));
  const escape = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"")
    .replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[ch]));
  const dashes = {solid:"",dash:"4 2",dot:"0.55 2.2",mix:"5 2 0.7 2"};
  const colors = {
    ocean:["#185988","#B54720","#00796E","#744799","#97621B","#A83265","#394859"],
    safe:["#0072B2","#D55E00","#009E73","#AA4499","#332288","#997000","#222222"],
    ink:["#141414","#353535","#505050","#141414","#353535","#505050"]
  };
  function ticks(lo,hi,count) {
    const unit = (hi-lo)/count, power = 10**Math.floor(Math.log10(unit));
    if (!Number.isFinite(power) || !power) return [];
    const step = [1,2,2.5,5,10].find(v => v*power >= unit*(1-1e-9))*power;
    const result = [], start = Math.ceil(lo/step-1e-9);
    for (let i=0; i<=count+1; i++) {
      const x = (start+i)*step;
      if (x>hi+step*1e-8) break;
      const value = Number(x.toPrecision(11));
      const label = Math.abs(value)>=1e5 || (value && Math.abs(value)<.001)
        ? value.toExponential(2) : String(value);
      result.push({value,label:label.replace(/-/g,"−")});
    }
    return result;
  }

  // A gap splits a path. Never smooth, decimate or bridge missing data.
  function gapsFor(x) {
    const steps = [];
    for (let i=1;i<x.length;i++) {
      const step = x[i-1]-x[i];
      if (step>0) steps.push(step);
    }
    const limit = 5*quantile(steps.sort((a,b)=>a-b),.5);
    const gaps = new Set();
    for (let i=1;i<x.length;i++) if (x[i-1]-x[i]>limit) gaps.add(i-1);
    return gaps;
  }

  function render(data,c,L,measure,figureIndex) {
    // Several inline SVGs can share a document. Scope path and clip references.
    const prefix=Number.isSafeInteger(figureIndex) ? "fig"+figureIndex+"-" : "";
    const {width,height,font,weight,lo,hi,stacked} = c;
    const W = width*pt, H = height*pt, ink = "#15191e", small = font*.93;
    if (![W,H,font,weight,lo,hi].every(Number.isFinite) || !(hi>lo))
      throw Error(L("Check the wavenumber limits and dimensions.","请检查波数范围和图幅。"));
    if (!data.length) throw Error(L("Select at least one spectrum.","请至少勾选一条谱线。"));
    const warnings = [], parts = [], put = s => parts.push(s);
    const text = (x,y,s,size=small,anchor="middle",attr="") =>
      put('<text x="'+num(x)+'" y="'+num(y)+'" text-anchor="'+anchor+'" font-size="'+num(size)+'" fill="'+ink+'" '+attr+'>'+escape(s)+'</text>');
    const line = (x1,y1,x2,y2,color=ink,lw=.55,dash="") =>
      put('<line x1="'+num(x1)+'" y1="'+num(y1)+'" x2="'+num(x2)+'" y2="'+num(y2)+'" stroke="'+color+'" stroke-width="'+num(lw)+'"'+(dash?' stroke-dasharray="'+dash+'"':'')+'/>');
    const minmax = [];
    for (const t of data) {
      let a=Infinity,b=-Infinity, n=0, connected=false;
      for (let i=0;i<t.x.length;i++) {
        if (t.x[i]<lo || t.x[i]>hi) continue;
        const v=t.y[i];
        if (!Number.isFinite(v)) throw Error(L("Invalid intensity.","强度值无效。"));
        if (n && !t.gaps.has(i-1)) connected=true;
        a=Math.min(a,v); b=Math.max(b,v); n++;
      }
      if (!connected) throw Error(t.name+" · "+L("Choose a region with at least two adjacent points.","请选择至少含两个相邻数据点的范围。"));
      minmax.push([a,b]);
    }
    const nRows = stacked ? data.length : 1;
    const low=Math.min(...minmax.map(r=>r[0])), high=Math.max(...minmax.map(r=>r[1]));
    const extra = (high-low || Math.abs(high) || 1)*.055;
    const extent = Math.max(Math.abs(low),Math.abs(high)) || 1;
    const ymin = c.minY ?? (c.diff ? -extent*1.09 : low-extra);
    const ymax = c.maxY ?? (c.diff ? extent*1.09 : high+extra);
    if (!(ymax>ymin) || !Number.isFinite(ymax-ymin)) throw Error(L("Y maximum must exceed minimum.","纵轴最大值必须高于最小值。"));
    if (low<ymin || high>ymax) warnings.push(L("Custom Y limits clip part of the signal.","自定义纵轴范围裁切了部分信号。"));
    if (data.some(t=>t.gaps.size)) warnings.push(L("Large sampling gaps split the curve.","已在大采样缺口处断开曲线。"));
    if (new Set(data.map(t=>t.name)).size<data.length)
      warnings.push(L("Duplicate labels. Rename the curves to distinguish samples.","图例重名，请重命名以区分样品。"));
    if (c.style.startsWith("N") && (font>7 || small<5 || height>170))
      warnings.push(L("Check Nature lettering (5–7 pt) and height.","请核对 Nature 的字号（5–7 pt）与高度要求。"));
    if (weight<.5) warnings.push(L("Lines below 0.5 pt may be hard to read.","小于 0.5 pt 的线条印刷后可能过细。"));
    if (data.length>1 && c.legend==="none")
      warnings.push(L("Identify the curves in the caption.","请在图注中说明各条曲线的含义。"));
    const Yticks = c.yTicks ? ticks(ymin,ymax,stacked?2:5) : [];
    const margin = Math.max(4,font*.75);
    const left = margin + font*1.6 + Math.max(0,...Yticks.map(t=>measure(t.label,small))) + 3;
    const right = W-margin-Math.max(font*1.9,measure(String(Math.round(hi)),small)/2);
    const pw = right-left;
    const X = x => left+(c.reverse ? (hi-x) : (x-lo))/(hi-lo)*pw;
    const head = c.panel ? Math.max(16,measure(c.panel,font+1)+6) : 0;
    const entries = [];
    let cursor=margin+head, row=0;
    if (c.legend!=="none") for (const t of data) {
      const len=measure(t.name,small)+font*3.1;
      if (len>W-2*margin) throw Error(L("Shorten the legend label or increase the width.","请缩短图例文字或增加图宽。"));
      if (cursor+len>W-margin && cursor>margin) { row++; cursor=margin; }
      entries.push({t,x:cursor,row});
      cursor+=len;
    }
    const lh=font*1.6, legendH=entries.length?(row+1)*lh:0;
    const top=margin+font*.6+(c.legend==="top"?Math.max(legendH,head?lh:0):head?lh:0);
    const bottom=H-margin-font*3.35-(c.legend==="bottom"?legendH:0);
    const gap=stacked?font*1.2:0, cell=(bottom-top+gap)/nRows-gap;
    if (!(cell>=font*3.8 && pw>font*10)) throw Error(L("Too many layers or labels. Increase the figure size or reduce the font.","图层或图例过多，请增大图幅或缩小字号。"));
    if (measure(c.ylabel,font)>bottom-top+font*.3 || measure(c.xlabel,font)>pw)
      throw Error(L("Axis title is too long. Shorten it or enlarge the figure.","轴标题过长，请缩短标题或增大图幅。"));
    const xticks=ticks(lo,hi,Math.max(2,Math.floor(pw/(font*5.1))));
    const labels = [];
    let hidden=0;
    if (c.annotate) {
      const t = data.find(t=>t.id===c.trace);
      const selected = (t?.marks || []).filter(p=>p.wn>=lo && p.wn<=hi && t.y[p.index]>=ymin && t.y[p.index]<=ymax);
      for (const p of selected) {
        if (labels.length>=c.count) break;
        const width=measure(p.label,small), x=X(t.x[p.index]);
        const cx=Math.max(left+width/2,Math.min(right-width/2,x));
        if (width>pw || labels.some(a=>Math.abs(cx-a.cx)<(a.width+width)/2+3)) { hidden++; continue; }
        labels.push({t,p,x,cx,width});
      }
      if (hidden || (t && !labels.length)) warnings.push(L("Some labels are outside the range or overlap. Zoom in or edit the selection.","部分标注超出范围或相互遮挡。可放大局部或修改峰选择。"));
    }
    const rail=labels.length?font*1.8:0;
    const rowTop=i=>top+(stacked?i:0)*(cell+gap);
    // Identical lanes preserve the vertical scale between stacked traces.
    const labeled=()=>labels.length;
    const area=i=>cell-(labeled(i)?rail:0);
    const chartTop=i=>rowTop(i)+(labeled(i)&&!c.trough?rail:0);
    const Y=(v,i)=>chartTop(i)+area(i)*(ymax-v)/(ymax-ymin);
    if (data.some((_,i)=>area(i)<font*3.5)) throw Error(L("Increase the height for peak labels.","请增大图高以容纳峰标注。"));
    put('<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'mm" height="'+height+'mm" viewBox="0 0 '+num(W)+' '+num(H)+'" font-family="Arial, Liberation Sans, Helvetica, sans-serif" role="img">');
    put('<title>'+escape(c.xlabel+' · '+c.ylabel)+'</title><desc>'+escape(c.description)+'</desc>');
    put('<rect width="'+num(W)+'" height="'+num(H)+'" fill="#ffffff"/>');
    if (c.panel) text(margin,margin+font,c.panel,font+1,"start",'font-weight="bold"');
    for (const {t,x,row} of entries) {
      const y=(c.legend==="bottom"?H-margin-legendH:margin)+row*lh+small;
      line(x,y-small*.33,x+font*1.9,y-small*.33,t.color,weight,dashes[t.dash]);
      text(x+font*2.35,y,t.name,small,"start");
    }
    put('<defs>');
    for (let i=0;i<nRows;i++) put('<clipPath id="'+prefix+'ir-row-'+i+'"><rect x="'+num(left)+'" y="'+num(chartTop(i))+
      '" width="'+num(pw)+'" height="'+num(area(i))+'"/></clipPath>');
    put('</defs>');
    for (let i=0;i<nRows;i++) {
      const a=rowTop(i), b=a+cell;
      if (c.grid) {
        for (const t of xticks) line(X(t.value),a,X(t.value),b,"#dbe0e5",.35);
        for (const t of Yticks) line(left,Y(t.value,i),right,Y(t.value,i),"#dbe0e5",.35);
      }
      if (c.diff && ymin<0 && ymax>0) line(left,Y(0,i),right,Y(0,i),"#757b82",.5,"3 2");
      line(left,a,left,b); line(left,b,right,b);
      if (c.frame) {line(left,a,right,a); line(right,a,right,b);}
      for (const t of Yticks) {
        const y=Y(t.value,i);
        line(left,y,left+2.6,y); text(left-3,y+small*.32,t.label,small,"end");
      }
      for (const t of xticks) {
        const x=X(t.value);
        line(x,b,x,b-2.6);
        if (i===nRows-1) text(x,b+font*1.23,t.label);
      }
    }
    for (const [i,t] of data.entries()) {
      const path=[];
      let pen=false;
      for (let j=0;j<t.x.length;j++) {
        // Keep one neighbour on each side so clipping is exact at a custom boundary.
        if (j+1<t.x.length && t.x[j+1]>hi) continue;
        if (j && t.x[j-1]<lo) break;
        const move=!pen || t.gaps.has(j-1);
        path.push((move?"M":"L")+num(X(t.x[j]))+" "+num(Y(t.y[j],i)));
        pen=true;
      }
      put('<g clip-path="url(#'+prefix+'ir-row-'+(stacked?i:0)+')"><path id="'+prefix+'spectrum-'+i+'" fill="none" stroke="'+t.color+
        '" stroke-width="'+num(weight)+'" stroke-linejoin="round" stroke-linecap="round"'+
        (dashes[t.dash]?' stroke-dasharray="'+dashes[t.dash]+'"':'')+' d="'+path.join("")+'"/></g>');
    }
    for (const {t,p,x,cx} of labels) {
      const i=data.indexOf(t), v=Y(t.y[p.index],i), s=c.trough?-1:1;
      const y=rowTop(i)+(c.trough?cell-font*.45:font*1.1);
      line(cx,y+(c.trough?-font*.9:font*.3),x,v-s*1.3,"#656b72",.38);
      text(cx,y,p.label);
    }
    text((left+right)/2,bottom+font*2.95,c.xlabel,font);
    const mid=(top+bottom)/2, tx=margin+font*.82;
    text(tx,mid,c.ylabel,font,"middle",'transform="rotate(-90 '+num(tx)+' '+num(mid)+')"');
    put('</svg>');
    return {svg:parts.join(""),warnings,marks:labels.length};
  }
  return {render,gapsFor,colors,escape};
})();
