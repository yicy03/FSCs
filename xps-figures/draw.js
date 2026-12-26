// Page coordinates are PostScript points. Both vector and raster exports use this scene.
const PT=72/25.4;
const measure=(s,f,b)=>codec.measure(s,f,b)*1.045;
const labelNumber=x=>Math.abs(x)<1e-12?'0':Math.abs(x)>=1e5||Math.abs(x)<.0001?x.toExponential(2).replace('e+','e'):String(+x.toPrecision(9));
function tickValues(low,high,target,manual){
  const rough=(high-low)/target,pow=10**Math.floor(Math.log10(rough));
  const step=manual||[1,2,2.5,5,10].map(n=>n*pow).find(n=>n>=rough*(1-1e-10));
  if(!(step>0)||!Number.isFinite(step)||(high-low)/step>100)fail('crowded');
  const start=Math.ceil(low/step-1e-9),last=Math.floor(high/step+1e-9);
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(last))fail('badValue');
  const ts=[];
  for(let i=start;i<=last;i++)ts.push(i*step);
  if(ts.length<2){
    if(manual)fail('crowded');
    return [low,high];
  }
  return ts;
}
const lighten=color=>'#'+color.slice(1).match(/../g).map(h=>Math.round(255*.86+parseInt(h,16)*.14).toString(16).padStart(2,'0')).join('');
function render(c,list){
  const info=prepare(c,list),{panels,simulated,warnings}=info;
  const W=c.w*PT,H=c.h*PT,F=c.font,T=c.tick,G=c.leg,pen=c.lw,black=c.palette==='mono';
  const cols=panels.length===1?1:Math.min(panels.length,c.columns),rows=Math.ceil(panels.length/cols);
  const gap=F*1.45, outer=Math.max(5,F*.78);
  const pw=(W-outer*2-gap*(cols-1))/cols,ph=(H-outer*2-gap*(rows-1))/rows;
  const xml=[],put=s=>xml.push(s);
  const stroke=(color,w,d='')=>'stroke="'+color+'" stroke-width="'+q(w)+'" stroke-linejoin="round" stroke-linecap="round"'+(d?' stroke-dasharray="'+d+'"':'');
  const line=(x,y,u,v,col=ink,lw=.55,d='')=>put('<line x1="'+q(x)+'" y1="'+q(y)+'" x2="'+q(u)+'" y2="'+q(v)+'" '+stroke(col,lw,d)+'/>');
  const dot=(x,y,r,color)=>put('<circle cx="'+q(x)+'" cy="'+q(y)+'" r="'+q(r)+'" fill="white" '+stroke(color,Math.max(.4,Math.min(.8,r*.6)))+'/>');
  const text=(s,x,y,sz,anchor='middle',color=ink,bold=false,rot=0)=>{
    if(!s)return;
    if(c.fmt==='pdf'&&!codec.canPrint(clean(s),bold))warnings.add(tr('glyph'));
    put('<text x="'+q(x)+'" y="'+q(y)+'" fill="'+color+'" font-size="'+q(sz)+'" text-anchor="'+anchor+'"'+
      (rot?' transform="rotate('+rot+' '+q(x)+' '+q(y)+')"':'')+(bold?' font-weight="bold"':'')+'>'+html(clean(s))+'</text>');
  };
  const start=id=>put('<g id="'+id+'">'),stop=()=>put('</g>');
  function clip(id,x,y,w,h){
    if(!(h>0&&w>0))fail('size');
    const name='xps-'+id;
    put('<defs><clipPath id="'+name+'"><rect x="'+q(x)+'" y="'+q(y)+'" width="'+q(w)+'" height="'+q(h)+'"/></clipPath></defs><g clip-path="url(#'+name+')">');
  }
  const strokePath=(d,col,w,dash='')=>put('<path d="'+d+'" fill="none" '+stroke(col,w,dash)+'/>');
  const bgColor=black?'#666666':'#6f737e';
  put('<svg xmlns="http://www.w3.org/2000/svg" width="'+q(c.w)+'mm" height="'+q(c.h)+'mm" viewBox="0 0 '+W+' '+H+'" font-family="Arial, Liberation Sans, Helvetica, sans-serif" role="img">');
  put('<title>'+html((simulated?'Simulated ':'')+'XPS '+c.mode+' · '+(clean(c.title)||'Binding energy'))+'</title>');
  put('<rect x="0" y="0" width="'+q(W)+'" height="'+q(H)+'" fill="#ffffff"/>');
  function draw(p,i){
    const px=outer+(i%cols)*(pw+gap),py=outer+Math.floor(i/cols)*(ph+gap),key='panel-'+(i+1);
    const {x,lo,hi,lines,fit,below,parts=[],gaps}=p;
    const marker=fit&&c.points;
    const fitColor=c.colors[info.data[i].s.id]||(black?'#111111':'#bd3c2e');
    const indices=[];
    for(let j=0;j<x.length;j++)if(x[j]>=lo-1e-9&&x[j]<=hi+1e-9)indices.push(j);
    if(indices.length<2)fail('xRange');
    const first=indices[0],last=indices.at(-1);
    const scan=(arr,range)=>{
      if(arr.length!==x.length)fail('badValue');
      for(const j of indices){
        if(!Number.isFinite(arr[j]))fail('badValue');
        range[0]=Math.min(arr[j],range[0]);range[1]=Math.max(arr[j],range[1]);
      }
    };
    let domain=[Infinity,-Infinity];
    for(const arr of [...lines.map(l=>l.y),...(fit?[fit.total]:[]),...parts.map(l=>l.y),...((p.showBase||parts.length&&c.fill)?[p.base]:[])])scan(arr,domain);
    const span=domain[1]-domain[0]||Math.abs(domain[0])*.1||1;
    let ymin=c.ymin??(domain[0]-span*.055),ymax=c.ymax??(domain[1]+span*.07);
    if(c.ymin!=null&&(domain[0]<ymin||domain[1]>ymax))fail('croppedY');
    const residual=[0,0];if(below)scan(below.y,residual);
    const amp=(Math.max(-residual[0],residual[1])||1)*1.08;
    let yt=c.yticks&&!p.stack?tickValues(ymin,ymax,4,null):[];
    if(yt.length===2)yt=tickValues(ymin,ymax,6,null);
    const gutter=p.stack?measure('S12',T):Math.max(panels.length>1&&c.yticks?measure('-00000',T):0,...yt.map(s=>measure(labelNumber(s),T)),below&&c.yticks?measure(labelNumber(+(-amp/1.08).toPrecision(3)),T):0);
    const L=px+F+gutter+(gutter?9:4),R=px+pw-Math.max(4,measure(labelNumber(lo),T)/2+1);
    const width=R-L;
    if(width<72)fail('size');
    const X=e=>L+(hi-e)/(hi-lo)*width;
    const xname=clean(c.xlabel)||'Binding energy (eV)';
    if(measure(xname,F)>width+10)fail('shortAxis');
    let cursor=py;
    start(key);
    const tag=c.letter|| (panels.length>1?'a':'');
    const letter=tag?String.fromCharCode(tag.charCodeAt(0)+i):'';
    if(letter&&!/[a-zA-Z]/.test(letter))fail('badLetter');
    const title=[gridMode(c)&&i===0?clean(c.title):'',p.title].filter(Boolean).join(' · ');
    const emblem=simulated?'SIMULATED':'';
    const headH=Math.max(F,letter?8:0,T);
    if(letter||title||emblem){
      const at=px+(letter?headH*1.55:0);
      if(measure(title,F,true)+measure(emblem,T,true)+(emblem?6:0)>px+pw-at)fail('shortTitle');
      text(letter,px,py+headH*.86,Math.max(8,F),'start',ink,true);
      text(title,at,py+headH*.86,F,'start',ink,true);
      text(emblem,px+pw,py+headH*.86,T,'end','#775333',true);
      cursor+=headH+3;
    }
    const entries=[];
    const dataCol=fit?ink:lines[0].color;
    if(fit||p.showBase||groupMode(c)){
      if(groupMode(c)){
        lines.forEach((l,n)=>entries.push({...l,name:p.stack?'S'+(n+1)+' '+l.name:l.name}));
      }else entries.push({name:'Data',color:dataCol,point:marker,dash:fit?'':lines[0].dash});
      if(fit)entries.push({name:'Fit',color:fitColor,dash:black?'5 1.7':''});
      if(p.showBase)entries.push({name:'Background',color:bgColor,dash:'3 2'});
      if(p.fit)entries.push(...parts);
    }
    if(c.legend&&entries.length){
      const legend=[];let used=0;
      for(const l of entries){
        const item=measure(l.name,G)+G*2.35;
        if(item>pw+1)fail('shortLegend');
        if(!legend.length||used+item>pw){legend.push([]);used=0;}
        legend.at(-1).push({...l,offset:used});used+=item+G*1.4;
      }
      start(key+'-keys');
      for(const row of legend){
        const y=cursor+.53*G;
        for(const item of row){
          const cx=px+item.offset;
          if(item.point)dot(cx+G*.79,y,c.marker/2,item.color);
          else line(cx,y,cx+G*1.62,y,item.color,pen,item.dash);
          text(item.name,cx+G*2.1,y+G*.33,G,'start');
        }
        cursor+=G*1.36;
      }
      stop();cursor+=2;
    }
    if(c.mode==='difference'){
      const description='Difference = '+lines[1].name+' − '+lines[0].name;
      const name=measure(description,T)<pw?description:'Difference = target − reference';
      if(measure(name,T)>pw)fail('shortLegend');
      text(name,px,cursor+T*.86,T,'start');
      cursor+=T*1.4+1;
    }
    const annotations=[];
    if(c.auto&&!groupMode(c)){
      const s=info.data[i].s;
      const peaks=fit?fit.parts:s.trace.peaks.filter(a=>!a.manual&&!a.fitted);
      for(const a of peaks.filter(a=>a.e>=lo&&a.e<=hi).slice(0,6))annotations.push([a.e,a.e.toFixed(2)]);
    }
    if(panels.length===1&&!p.stack&&c.notes.trim()){
      for(const raw of c.notes.trim().split('\n').filter(v=>v.trim())){
        const m=raw.trim().match(/^([+-]?(?:\d+\.?\d*|\.\d+))\s+(.+)$/);
        if(!m||+m[1]<lo||+m[1]>hi||p.stack)fail('badNotes');
        annotations.push([+m[1],clean(m[2])]);
      }
    }
    const endRows=[];
    const marked=annotations.sort((a,b)=>b[0]-a[0]).map(([e,s])=>{
      const w=measure(s,T);
      if(w>width)fail('shortTitle');
      const mid=clamp(X(e),L+w/2+1,R-w/2-1);
      let level=endRows.findIndex(v=>v+4<=mid-w/2);
      if(level<0)level=endRows.length;
      if(level>2)fail('overlap');
      endRows[level]=mid+w/2;
      return {e,s,mid,level};
    });
    const A=cursor+Math.max(T*.66,4);
    const B=py+ph-F*1.55-T*1.32-4;
    const lowH=below?Math.max(28,Math.min(52,(B-A)*.24)):0;
    const U=below?B-lowH-Math.max(T*1.3,8):B;
    const reserve=endRows.length*(T*1.26+1)+(marked.length?5:0);
    const h=U-A-reserve;
    if(h<Math.max(42,4*T,p.stack?lines.length*22:0))fail('size');
    if(yt.length>2&&h*(yt[1]-yt[0])/(ymax-ymin)<1.23*T)yt=yt.filter((v,k)=>k%2===0);
    if(below&&lowH<2.7*T)fail('size');
    const Y=(v,j=0)=>A+reserve+(p.stack?(j+(ymax-v)/(ymax-ymin)*.91)*h/lines.length:(ymax-v)/(ymax-ymin)*h);
    const Y2=v=>B-lowH/2-v/amp*lowH*.5;
    const titleY=px+F*.82;
    if(measure(p.ylabel,F)>U-A+2)fail('shortAxis');
    function trace(arr,fn=Y){
      const d=[];
      for(let j=first;j<=last;j++)d.push((j===first||gaps.has(j)?'M':'L')+q(X(x[j]))+' '+q(fn(arr[j])));
      return d.join('');
    }
    clip(key+'-clip',L,A,width,U-A);
    if(c.fill&&parts.length){
      const tail=indices.slice().reverse().map(j=>'L'+q(X(x[j]))+' '+q(Y(p.base[j]))).join('')+'Z';
      start(key+'-component-fills');
      for(const part of parts)put('<path d="'+trace(part.y)+tail+'" fill="'+lighten(part.color)+'"/>');
      stop();
    }
    if(p.showBase)strokePath(trace(p.base),bgColor,Math.max(.5,.78*pen),'3 2');
    start(key+'-components');
    for(const part of parts)strokePath(trace(part.y),part.color,Math.max(.5,.84*pen),part.dash);
    stop();
    start(key+'-measured');
    for(const [j,l] of lines.entries()){
      if(marker){
        for(const k of indices)dot(X(x[k]),Y(l.y[k]),c.marker/2,ink);
      }else strokePath(trace(l.y,v=>Y(v,j)),fit?ink:l.color,fit?Math.max(.5,pen*.66):pen,l.dash);
    }
    stop();
    if(fit){start(key+'-fit');strokePath(trace(fit.total),fitColor,pen,black?'5 1.7':'');stop();}
    if(p.stack)for(let j=1;j<lines.length;j++)line(L,A+h*j/lines.length,R,A+h*j/lines.length,'#e1e3e5',.45);
    if(marked.length)for(const {e,s,mid,level} of marked){
      let k=first;
      for(const j of indices)if(Math.abs(x[j]-e)<Math.abs(x[k]-e))k=j;
      if(Math.abs(x[k]-e)>info.data[i].s.trace.step*2&&!groupMode(c))fail('badNotes');
      const top=A+(T*1.26+1)*(endRows.length-level);
      const topY=Y(Math.max(...lines.map(a=>a.y[k]),fit?.total[k]??-Infinity));
      line(mid,top+1.6,X(e),topY-2,'#72777c',.45,'1 1.6');
      text(s,mid,top,T);
    }
    stop();
    function axes(a,b){
      line(L,a,L,b);line(L,b,R,b);
      if(c.frame){line(L,a,R,a);line(R,a,R,b);}
    }
    start(key+'-axes');
    axes(A,U);
    text(p.ylabel,titleY,(A+U)/2,F,'middle',ink,false,-90);
    if(p.stack)for(let j=0;j<lines.length;j++)text('S'+(j+1),L-4,A+h*(j+.5)/lines.length+T*.32,T,'end');
    for(const v of yt){
      line(L-2.6,Y(v),L,Y(v));
      text(labelNumber(v),L-4.2,Y(v)+T*.32,T,'end');
    }
    if(below){
      const zero=Y2(0);
      axes(B-lowH,B);
      line(L,zero,R,zero,'#848990',.5,'2 2');
      if(c.yticks)for(const v of [-amp/1.08,0,amp/1.08]){
        line(L-2,Y2(v),L,Y2(v));
        text(labelNumber(+v.toPrecision(3)),L-4.2,Y2(v)+.3*T,T,'end');
      }
      text(below.label,titleY,zero,Math.min(F,lowH*.28),'middle',ink,false,-90);
      const d=trace(below.y,Y2);
      for(const sign of [1,-1]){
        clip(key+(sign===1?'-positive':'-negative'),L,sign===1?B-lowH:zero,width,lowH/2);
        strokePath(d,black?'#272727':p.fit?'#335970':sign===1?'#146398':'#cc5623',Math.max(.5,pen*.72));
        stop();
      }
    }
    let ticks;
    for(let target=Math.max(2,Math.min(7,Math.floor(width/(4*T))));target>0;target--){
      ticks=tickValues(lo,hi,target,c.step);
      const fits=ticks.every((v,j)=>{
        const half=measure(labelNumber(v),T)/2;
        return X(v)-half>=px&&X(v)+half<=px+pw+.1&&(!j||X(ticks[j-1])-X(v)>half+measure(labelNumber(ticks[j-1]),T)/2+3);
      });
      if(fits)break;
      if(c.step||target===1)fail('crowded');
    }
    for(const v of ticks){line(X(v),B,X(v),B+2.6);text(labelNumber(v),X(v),B+T+3,T);}
    text(xname,(L+R)/2,py+ph-F*.12,F);
    stop();stop();
  }
  panels.forEach(draw);
  put('</svg>');
  return {...info,svg:xml.join(''),width:W,height:H};
}
