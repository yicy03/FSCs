// One explicit layout can travel with a project. A saved layout contains no computed results.
let stored=null, session=null, writing=false;
const box=$('xpf'), el=k=>$('xpf-'+k), clone=o=>JSON.parse(JSON.stringify(o));
function snapshot(){
  if(!stored||stored.ids.some(id=>!files.some(s=>s.id===id)))return;
  return clone(stored);
}
function restoreLayout(doc,list){
  stored=null;
  if(!doc||doc.version!==1)return;
  // Do not let a broken optional layout discard the underlying measurements.
  try{
    const c=defaults();
    for(const k of Object.keys(c))if(Object.hasOwn(doc,k))c[k]=doc[k];
    validate(c,list);
    if(c.ids.length)stored={version:1,...c};
  }catch{stored=null;}
}
const escapeXml=s=>html(clean(s));
const dims=c=>[Math.round(c.w*c.dpi/25.4),Math.round(c.h*c.dpi/25.4)];
function drawData(fig,c){
  const out=[['panel','source','label','energy_shift_eV','BE_eV','series','intensity','normalization_divisor','background_model','gap_before']];
  for(const [i,d] of fig.data.entries()){
    const source=clean(d.s.group)+' / '+clean(d.s.data.name);
    const p=fig.panels[groupMode(c)?0:i];
    function record(k,name,y,factor=1){
      out.push([groupMode(c)?1:i+1,source,d.label,d.s.cfg.shift,d.x[k],name,y,factor,d.fit?.bg??d.s.trace.actualBg,d.s.trace.breaks.has(k)&&!groupMode(c)?1:0]);
    }
    for(let k=0;k<d.x.length;k++){
      if(d.x[k]<p.lo-1e-9||d.x[k]>p.hi+1e-9)continue;
      record(k,groupMode(c)?'S'+(i+1)+'_'+c.signal:'input',d.y[k],d.factor);
      if(p.showBase)record(k,'background',d.base[k]);
      if(d.fit){
        record(k,'model_with_background',d.fit.total[k]);
        if(c.parts)p.parts.forEach((part,j)=>record(k,'component_'+(j+1)+'_with_background',part.y[k]));
        if(c.res)record(k,'residual',d.fit.res[k]);
      }
      if(c.mode==='difference'&&i===1)record(k,'difference_S2_minus_S1',p.below.y[k]);
    }
  }
  return out;
}
function setError(msg=''){
  el('status').textContent=msg;
  el('status').classList.toggle('xpf-bad',!!msg);
}
function preview(){
  const {cfg:c,list}=session;
  session.figure=null;
  let error='';
  try{
    const fig=render(c,list);
    el('paper').innerHTML=fig.svg;
    el('paper').style.maxWidth=Math.round(Math.min(1250,Math.max(450,5*c.w)))+'px';
    const [w,h]=dims(c),bitmap=['tiff','png'].includes(c.fmt);
    el('size').textContent=c.w+' × '+c.h+' mm  ·  '+(bitmap?w+' × '+h+' px  ·  '+c.dpi+' dpi':tr('vector'));
    el('warnings').innerHTML=[...fig.warnings].map(s=>'<li>'+html(s)+'</li>').join('');
    session.figure=fig;
  }catch(e){
    error=e.message;
    el('paper').innerHTML='<div class="xpf-empty">'+html(error)+'</div>';
    el('size').textContent='';el('warnings').innerHTML='';
  }
  setError(error);
  for(const id of ['send','csv','print','remember'])el(id).disabled=!!error||writing;
  el('dpiRow').hidden=!['png','tiff'].includes(c.fmt);
  el('send').textContent=tr('export')+' '+c.fmt.toUpperCase();
}
function controls(){
  const {cfg:c,list}=session;
  const multi=groupMode(c), grid=gridMode(c), joint=c.mode==='joint';
  const row=(id,markup)=>'<label class="xpf-row"><span>'+tr(id)+'</span>'+markup+'</label>';
  const button=(id,label=tr(id),cls='')=>'<button type="button" class="'+cls+'" id="xpf-'+id+'" data-act="'+id+'">'+html(label)+'</button>';
  const sel=(id,opts,v,attr='')=>'<select id="xpf-'+id+'" '+attr+'>'+choices(opts.map(([key,val])=>[String(key),val]),String(v))+'</select>';
  const select=(id,opts=enums[id].map(k=>[k,tr(k)]))=>row(id,sel(id,opts,c[id],'data-opt="'+id+'"'));
  const num=(id,step='any')=>row(id,'<input id="xpf-'+id+'" type="number" data-opt="'+id+'" min="'+limits[id][0]+'" max="'+limits[id][1]+'" step="'+step+'" value="'+(c[id]??'')+'" placeholder="'+tr('autoText')+'">');
  const input=(id,placeholder='')=>row(id,'<input id="xpf-'+id+'" type="text" data-opt="'+id+'" value="'+html(c[id])+'" maxlength="'+(id==='letter'?1:120)+'" placeholder="'+html(placeholder)+'">');
  const area=(id,example)=>row(id,'<textarea id="xpf-'+id+'" data-opt="'+id+'" rows="2" maxlength="1600" placeholder="'+html(example)+'">'+html(c[id])+'</textarea>');
  const check=keys=>'<div class="xpf-checks">'+keys.map(k=>'<label><input type="checkbox" data-opt="'+k+'" '+(c[k]?'checked':'')+'>'+tr(k)+'</label>').join('')+'</div>';
  const pair=(...v)=>'<div class="xpf-pair">'+v.join('')+'</div>';
  const tip=key=>'<p class="xpf-tip">'+tr(key)+'</p>';
  const sect=(key,body,open=false)=>'<details data-section="'+key+'" '+(open?'open':'')+'><summary>'+tr(key)+'</summary><div>'+body+'</div></details>';
  const itemTitle=s=>s.group+' · '+s.data.name+'  ('+fmt(s.trace.x[0],1)+'–'+fmt(s.trace.x.at(-1),1)+' eV)';
  const allowed=list.filter(s=>!joint||fitOf(s,true));
  const toChoose=allowed.filter(s=>!c.ids.includes(s.id));
  const active=c.ids.map(id=>list.find(s=>s.id===id));
  const color=(s,i)=>'<input type="color" aria-label="'+tr('palette')+' S'+(i+1)+'" data-color="'+s.id+'" value="'+(c.colors[s.id]||(!multi&&c.fit&&fitOf(s,joint)?(c.palette==='mono'?'#111111':'#bd3c2e'):palette[c.palette][i%8]))+'">';
  const move=(action,idx,sym,disabled)=>'<button data-act="'+action+'" title="'+tr(action)+'" aria-label="'+tr(action)+' S'+(idx+1)+'" data-i="'+idx+'" '+(disabled?'disabled':'')+'>'+sym+'</button>';
  let pick='';
  if(c.mode==='single')pick=row('select',sel('select',list.map(s=>[s.id,itemTitle(s)]),c.ids[0],'data-pick="1"'));
  else{
    if(multi)pick+=tip('order');
    pick+=active.map((s,i)=>'<div class="xpf-item"><div><b>S'+(i+1)+'</b><span title="'+escapeXml(itemTitle(s))+'">'+escapeXml(itemTitle(s))+'</span>'+
      move('up',i,'↑',i===0)+move('down',i,'↓',i===active.length-1)+move('remove',i,'×',active.length===1)+'</div>'+
      '<div>'+color(s,i)+'<input type="text" aria-label="'+tr(grid?'panelTitle':'name')+' S'+(i+1)+'" data-name="'+s.id+'" maxlength="65" value="'+html(c.labels[s.id]??'')+'" placeholder="'+escapeXml(alias(c,s,i,grid))+'"></div></div>').join('');
    if(toChoose.length&&active.length<(grid?6:12))pick+=row('add',sel('add',[['',tr('choose')],...toChoose.map(s=>[s.id,itemTitle(s)])],'','data-add="1"'));
  }
  if(grid)pick+=select('columns');
  if(multi)pick+=pair(select('signal'),select('norm'));
  const nParts=Math.max(0,...active.map(s=>fitOf(s,joint)?.parts.length||0));
  const hasFit=nParts>0;
  const partInks='<div class="xpf-line">'+Array.from({length:nParts},(_,i)=>'<label>C'+(i+1)+' <input type="color" data-component="'+i+'" value="'+(c.partColors[i]||palette[c.palette][i%8])+'"></label>').join('')+'</div>';
  const sources=select('mode')+pick;
  const layers=multi?'':sect('model',(hasFit?tip('fitInfo'):tip('noFit'))+
      check(hasFit?['fit','points','parts','fill','base','res']:['base'])+(hasFit?area('names','C1\nC2')+partInks:''));
  const preset=select('preset',[...Object.entries(presets).map(([k,[w]])=>[k,(k[0]==='N'?'Nature':'Science')+' · '+w+' mm']),['custom',tr('custom')]]);
  const previous=[...box.querySelectorAll('details[open]')].map(e=>e.dataset.section);
  const y=el('controls')?.scrollTop||0;
  const singleInk=c.mode==='single'?color(active[0],0):'';
  box.innerHTML='<header class="xpf-head"><h2 id="xpf-heading">'+tr('open')+'</h2><span id="xpf-size"></span>'+
    button('reset')+button('close','×','xpf-x')+'</header>'+
    '<div class="xpf-grid"><div class="xpf-view"><div class="xpf-canvas"><div id="xpf-paper"></div></div><div class="xpf-meta">'+
    '<div id="xpf-status" role="status" aria-live="polite"></div><ul id="xpf-warnings"></ul>'+tip('manual')+
    '<div class="xpf-tip">'+tr('guides')+' <a rel="noopener noreferrer" target="_blank" href="https://research-figure-guide.nature.com/figures/building-and-exporting-figure-panels/">Nature</a> · '+
    '<a rel="noopener noreferrer" target="_blank" href="https://www.science.org/content/page/instructions-preparing-revised-manuscript">Science</a></div></div></div>'+
    '<div id="xpf-controls">'+sect('source',sources,true)+sect('sizeTitle',preset+pair(num('w'),num('h')),true)+layers+
    sect('typeTitle',pair(num('font','.1'),num('tick','.1'),num('leg','.1'),num('lw','.1'),num('marker','.1'),select('palette'))+
      '<div class="xpf-line">'+singleInk+button('resetColor')+'</div>'+check(['legend','frame','yticks','patterns']))+
    sect('textTitle',pair(input('title'),input('letter','a'))+input('xlabel')+input('ylabel',tr('autoText'))+
      pair(num('lo'),num('hi'),num('step'),num('ymin'),num('ymax'))+
      (!multi?check(['auto']):'')+((active.length===1||multi)&&c.mode!=='stack'?area('notes','284.8 C–C\n286.3 C–O'):'')+tip('annotations'))+
    '<div class="xpf-line xpf-actions">'+button('remember')+button('recover')+'</div></div></div>'+
    '<div class="xpf-foot">'+button('csv',tr('plotData'))+button('print')+'<div class="xpf-out">'+row('format',sel('fmt',[['pdf','PDF'],['svg','SVG'],['png','PNG'],['tiff','TIFF']],c.fmt,'data-opt="fmt"'))+
    '<div id="xpf-dpiRow">'+select('dpi',enums.dpi.map(v=>[v,v+' dpi']))+'</div>'+button('send',tr('export'),'primary')+'</div></div>';
  el('close').setAttribute('aria-label',tr('close'));
  if(list!==files){
    el('remember').hidden=true;el('recover').hidden=true;
  }else el('recover').disabled=!snapshot();
  if(previous.length)for(const detail of box.querySelectorAll('details'))detail.open=previous.includes(detail.dataset.section);
  el('controls').scrollTop=y;
  preview();
}
function open(kind='open'){
  if(writing)return;
  if(kind==='export')$('exportDialog').close();
  const ctx=kind==='compare'?cmpContext():{list:files};
  const c=newScene(kind,ctx.list,current(),ctx.cfg);
  session={list:ctx.list,cfg:c,initial:clone(c)};
  box.innerHTML='';
  controls();
  if(!box.open)box.showModal();
}
function changeMode(c,v,list){
  const prev=c.mode;
  c.mode=v;c.lo=c.hi=c.step=c.ymin=c.ymax=null;
  const focus=list.find(s=>s.id===c.ids[0])??list[0];
  if(v==='single')c.ids=[focus.id];
  else if(v==='joint')c.ids=list.filter(s=>fitOf(s,true)).slice(0,6).map(s=>s.id);
  else if(gridMode(c)){
    c.ids=c.ids.slice(0,6);
    if(c.ids.length===1)c.ids=[focus,...list.filter(s=>s!==focus&&s.group===focus.group)].slice(0,4).map(s=>s.id);
  }else if(!['overlay','difference','stack'].includes(prev)||c.ids.length<2){
    const auto=cmpDefaults(list,focus);
    c.ids=auto.ids;c.signal=auto.signal;c.norm=auto.norm;
  }
  if(c.preset!=='custom'&&(gridMode(c)&&c.ids.length>1||v==='stack'&&c.ids.length>4)){
    Object.assign(c,{preset:'N2',w:183,h:c.ids.length>4?165:112});
  }else if(v==='difference'&&c.h<76)c.h=80;
}
function edit(e){
  const target=e.target,d=target.dataset,{cfg:c,list}=session;
  if(writing)return;
  const isField=target.tagName==='TEXTAREA'||target.tagName==='INPUT'&&target.type!=='checkbox';
  if(e.type==='input'&&!isField||e.type==='change'&&isField)return;
  if(d.name)c.labels[d.name]=target.value;
  else if(d.color)c.colors[d.color]=target.value;
  else if(d.component!=null)c.partColors[d.component]=target.value;
  else if(d.pick){c.ids=[+target.value];controls();return;}
  else if(d.add&&target.value){c.ids.push(+target.value);controls();return;}
  else if(d.opt){
    const k=d.opt;
    if(k==='mode'){
      if(target.value==='joint'&&!list.some(s=>fitOf(s,true))){target.value=c.mode;setError(tr('jointMissing'));return;}
      changeMode(c,target.value,list);controls();return;
    }
    if(k==='preset'&&target.value!=='custom'){
      const [w,h]=presets[target.value];
      Object.assign(c,{w,h,preset:target.value});controls();return;
    }
    if(k==='w'){c.preset='custom';el('preset').value='custom';}
    c[k]=target.type==='checkbox'?target.checked:target.type==='number'?
      target.validity?.badInput?NaN:target.value===''?null:Number(target.value):
      ['columns','dpi'].includes(k)?+target.value:target.value;
    if(k==='fit'){controls();return;}
    if(k==='palette'){c.colors={};c.partColors={};controls();return;}
  }
  preview();
}
function printFigure(fig,c){
  const frame=document.createElement('iframe');
  frame.style.cssText='position:fixed;left:-150vw;top:0;border:none;width:'+c.w+'mm;height:'+c.h+'mm';
  frame.title='XPS';
  frame.onload=()=>{
    const w=frame.contentWindow;
    w.onafterprint=()=>setTimeout(()=>frame.remove(),100);
    w.focus();w.print();
  };
  frame.srcdoc='<!doctype html><meta charset="utf-8"><style>@page{size:'+c.w+'mm '+c.h+'mm;margin:0}html,body{margin:0;padding:0}svg{display:block}</style>'+fig.svg;
  box.appendChild(frame);
  setTimeout(()=>frame.remove(),120000);
}
function pdf(svg){
  const root=new DOMParser().parseFromString(svg,'image/svg+xml').documentElement;
  if(root.localName!=='svg')fail('invalid');
  return codec.pdf(root);
}
async function act(e){
  const b=e.target.closest('button[data-act]');
  if(!b||b.disabled||writing)return;
  const op=b.dataset.act,{cfg:c,list,figure:fig}=session;
  try{
    if(op==='close'){box.close();return;}
    if(op==='reset'){session.cfg=clone(session.initial);controls();return;}
    if(op==='recover'){
      if(!snapshot())fail('invalid');
      session.cfg=snapshot();controls();
      if(session.figure)el('status').textContent=tr('stored');
      return;
    }
    if(op==='resetColor'){c.colors={};c.partColors={};controls();return;}
    if(['up','down','remove'].includes(op)){
      const i=+b.dataset.i;
      if(op==='remove')c.ids.splice(i,1);
      else{
        const j=i+(op==='up'?-1:1);
        [c.ids[i],c.ids[j]]=[c.ids[j],c.ids[i]];
      }
      controls();return;
    }
    if(!fig)return;
    if(op==='remember'){
      stored={version:1,...clone(c)};el('recover').disabled=false;
      setError();el('status').textContent=tr('remembered');return;
    }
    const prefix='XPS-'+(fig.simulated?'simulated-':'')+c.mode+'-'+q(c.w)+'mm';
    if(op==='print'){el('status').textContent=tr('printing');printFigure(fig,c);return;}
    if(op==='csv'){csv('data',drawData(fig,c),prefix);return;}
    if(op!=='send')return;
    const format=c.fmt;
    writing=true;el('controls').inert=true;b.disabled=true;
    setError();el('status').textContent=tr('writing');
    let blob;
    if(format==='pdf')blob=pdf(fig.svg);
    else if(format==='svg')blob=new Blob([fig.svg],{type:'image/svg+xml;charset=utf-8'});
    else blob=await codec.raster(fig.svg,c.w,c.h,c.dpi,format);
    save(blob,blob.type,prefix+(['png','tiff'].includes(format)?'-'+c.dpi+'dpi':'')+'.'+format);
    el('status').textContent=tr('done');
  }catch(error){setError(error.message?.startsWith('FONT:')?tr('glyph'):error.message||tr('error'));}
  finally{writing=false;el('controls').inert=false;el('send').disabled=!session.figure;}
}
box.addEventListener('input',edit);
box.addEventListener('change',edit);
box.addEventListener('click',act);
box.addEventListener('cancel',e=>{if(writing)e.preventDefault();});
document.addEventListener('click',e=>{
  const button=e.target.closest?.('button[data-figure]');
  if(button&&!button.disabled){e.stopPropagation();open(button.dataset.figure);}
},true);
return {open,render,prepare,drawData,newScene,pdf,codec,snapshot,restoreLayout};
