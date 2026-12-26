// Read the current analysis. Plot settings never modify source arrays or fit parameters.
const modes=['single','panels','joint','overlay','stack','difference'];
const palette={
  journal:['#185b99','#c44e23','#008574','#8c55a5','#aa3266','#a77600','#46596f','#408ead'],
  accessible:['#0072b2','#d55e00','#009e73','#cc79a7','#916300','#56b4e9','#373737','#704393'],
  cool:['#153954','#16817e','#7051a1','#a14156','#396dac','#b77626','#33655a','#af5f87'],
  mono:['#191919','#4a4a4a','#727272','#242424','#515151','#767676','#303030','#636363']
};
const presets={N1:[89,68],N2:[183,108],S1:[57,57],S2:[121,83],S3:[184,110]};
const groupMode=c=>['overlay','stack','difference'].includes(c.mode);
const gridMode=c=>['panels','joint'].includes(c.mode);
const clean=s=>String(s??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim();
const fail=key=>{throw Error(tr(key))};
const q=v=>{if(!Number.isFinite(v))fail('badValue');return +v.toFixed(4)};
const ink='#20252a', dash=['','4 2','1.2 1.9','5 1.7 1.2 1.7','6 2.5','2.5 1.5','5 1.5 1 1.5 1 1.5','8 1.4 2 1.4','2 1.5 2 1.5 6 1.5','7 2.2','1 1.5 3 1.5','3 1.5 7 1.5'];
const defaults=()=>({
  mode:'single',ids:[],labels:{},colors:{},partColors:{},preset:'N1',w:89,h:68,font:7,tick:6.3,leg:6.3,lw:1,marker:1.8,
  palette:'journal',signal:'net',norm:'height',lo:null,hi:null,step:null,ymin:null,ymax:null,
  title:'',xlabel:'Binding energy (eV)',ylabel:'',letter:'',notes:'',names:'',columns:2,
  fit:true,parts:true,fill:false,base:true,res:true,legend:true,frame:true,yticks:true,points:true,
  auto:false,patterns:false,fmt:'pdf',dpi:600
});
const limits={w:[45,300],h:[34,300],font:[4,18],tick:[4,18],leg:[4,18],lw:[.3,3],marker:[.5,5],
  step:[.00001,10000],lo:[-1e5,1e5],hi:[-1e5,1e5],ymin:[-1e30,1e30],ymax:[-1e30,1e30]};
const enums={mode:modes,signal:['raw','net'],norm:['none','height','area'],palette:Object.keys(palette),
  preset:[...Object.keys(presets),'custom'],columns:[1,2,3],fmt:['pdf','svg','tiff','png'],dpi:[300,600,1200]};
function validate(c,list){
  for(const [k,v] of Object.entries(defaults())){
    const t=c[k];
    if(enums[k]){if(!enums[k].includes(t))fail('invalid');}
    else if(limits[k]){
      if(v===null&&t===null)continue;
      if(!Number.isFinite(t)||t<limits[k][0]||t>limits[k][1])throw Error(tr(k)+'  ·  '+limits[k].join(' – '));
    }else if(typeof v==='string'){if(typeof t!=='string'||t.length>(['notes','names'].includes(k)?1600:130))fail('invalid');}
    else if(typeof v==='boolean'&&typeof t!=='boolean')fail('invalid');
  }
  if(c.letter&&!/^[a-zA-Z]$/.test(c.letter))fail('badLetter');
  if(!Array.isArray(c.ids)||c.ids.length>12||new Set(c.ids).size!==c.ids.length)fail('count');
  const available=new Set(list.map(a=>a.id));
  if(!c.ids.every(id=>available.has(id)))fail('invalid');
  for(const k of ['colors','labels','partColors']){
    const obj=c[k];
    if(!obj||typeof obj!=='object'||Array.isArray(obj))fail('invalid');
    for(const [id,s] of Object.entries(obj)){
      if(!/^[0-9]+$/.test(id)||typeof s!=='string'||s.length>100||k!=='labels'&&!/^#[0-9a-f]{6}$/i.test(s))fail('invalid');
    }
  }
  if((c.lo===null)!==(c.hi===null)||c.lo!=null&&c.lo>=c.hi)fail('xRange');
  if((c.ymin===null)!==(c.ymax===null)||c.ymin!=null&&c.ymin>=c.ymax)fail('yRange');
}
function fitOf(s,joint){
  if(joint){
    if(!jAvailable()||!jointState.result)return null;
    const i=jointState.rows.filter(r=>r.use).findIndex(r=>r.id===s.id),d=jointState.result.spectra[i];
    if(!d)return null;
    return {x:d.x,y:d.y,base:d.bg,total:d.model,res:d.residual,bg:jointState.result.o.bg,
      parts:d.components.map(p=>({e:p.e,y:p.primary.y.map((v,k)=>v+(p.mate?.y[k]??0))})),
      converged:jointState.result.converged};
  }
  const t=s.trace,f=s.result;
  if(!f||s.cfg.mode!=='narrow'||t.failed||t.breaks.size)return null;
  return {x:t.x,y:t.y,base:t.base,total:f.total.map((v,i)=>v+t.base[i]),res:f.residual,
    bg:t.actualBg,parts:f.components.map((y,i)=>({e:f.rows[i].e,y})),converged:f.converged};
}
function newScene(kind,list,focus,cmp){
  const c=defaults();
  if(kind==='compare'&&cmp){
    c.mode=cmp.mode==='diff'?'difference':cmp.mode;
    c.ids=[...new Set([cmp.ref,cmp.target,...cmp.ids])].filter(id=>id!=null);
    for(const key of ['norm','signal','lo','hi'])c[key]=cmp[key];
  }else if(kind==='joint'){
    c.mode='joint';c.ids=jointState.rows.filter(r=>r.use).map(r=>r.id).slice(0,6);
  }else c.ids=[(focus??list[0]).id];
  if(groupMode(c)&&c.mode!=='difference'&&c.ids.length>4||gridMode(c)&&c.ids.length>1){
    c.preset='N2';c.w=183;c.h=c.ids.length>4?156:108;
  }
  if(c.mode==='difference')c.h=80;
  return c;
}
function alias(c,s,i,allowOrb=true){
  const val=clean(c.labels[s.id]);
  if(val)return val;
  const short=clean(s.group);
  if(allowOrb&&!s.cfg.guessed&&s.cfg.orb)return s.cfg.orb;
  if(short&&short.length<19&&/^[\x20-\x7e]+$/.test(short))return short;
  return 'S'+(i+1);
}
function curve(c,s,i,y,name){
  const pal=palette[c.palette];
  return {y,name,color:c.colors[s.id]||pal[i%pal.length],dash:dash[(c.patterns||c.palette==='mono'?i:Math.floor(i/pal.length))%dash.length]};
}
function prepare(c,list){
  validate(c,list);
  const chosen=c.ids.map(id=>list.find(s=>s.id===id));
  if(!chosen.length||groupMode(c)&&chosen.length<2||gridMode(c)&&chosen.length>6||c.mode==='single'&&chosen.length!==1)fail('count');
  if(chosen.some(s=>!!s.data.demo!==!!chosen[0].data.demo))fail('mix');
  const warnings=new Set(),warn=k=>warnings.add(tr(k)),panels=[];
  const simulated=!!chosen[0].data.demo;
  if(simulated)warn('demo');
  if(c.preset.startsWith('N')&&(c.h>170||Math.min(c.tick,c.leg,c.font)<5||Math.max(c.tick,c.leg,c.font)>7))warn('nature');
  if(c.preset.startsWith('S')&&(c.lw<.5||Math.min(c.font,c.tick,c.leg)<5))warn('science');
  if(chosen.some(s=>s.cfg.shift))warn('shift');
  if(chosen.some(s=>s.cfg.useTransmission))warn('trans');
  if(chosen.some(s=>s.trace.failed||s.trace.rescued))warn('fallback');
  if(chosen.some(s=>s.trace.breaks.size))warn('gaps');
  const data=[];
  if(groupMode(c)){
    const ids=c.mode==='difference'?c.ids.slice(0,2):c.ids.slice();
    // Re-evaluate comparison on the same grid and common domain as the analysis.
    const cfg={...cmpDefaults(chosen,chosen[0]),ids:c.ids.slice(),ref:ids[0],target:ids[1],lo:c.lo,hi:c.hi,signal:c.signal,norm:c.norm};
    const z=cmpCompute(cfg,chosen);
    if(c.mode==='difference'&&chosen.length>2)warn('commonAll');
    if(z.parts.some(p=>p.warnings.length))warn('conditions');
    if(c.norm!=='none')warn('normalized');
    if(c.mode==='difference')warn('differenceNote');
    const visible=z.lines.slice(0,ids.length);
    const names=visible.map((a,i)=>alias(c,a.s,i,false));
    const lines=visible.map((a,i)=>{
      const name=names.indexOf(names[i])!==names.lastIndexOf(names[i])?'S'+(i+1)+' '+names[i]:names[i];
      return {...curve(c,a.s,i,a.y,name),source:a.s,factor:a.factor};
    });
    panels.push({x:z.grid,lines,gaps:new Set(),title:clean(c.title),stack:c.mode==='stack',
      below:c.mode==='difference'?{y:z.diff,label:'Diff.'}:null,lo:z.lo,hi:z.hi,
      ylabel:clean(c.ylabel)||(c.norm==='area'?'Area-normalized intensity (1/eV)':c.norm==='height'?'Normalized intensity':c.signal==='net'?'Net intensity (a.u.)':'Intensity (a.u.)')});
    for(const l of lines)data.push({s:l.source,label:l.name,x:z.grid,y:l.y,factor:l.factor});
  }else{
    if(c.mode==='joint'&&!c.fit)warn('fitOff');
    for(const [i,s] of chosen.entries()){
      const joint=c.mode==='joint', t=s.trace, fit=fitOf(s,joint);
      if(joint&&!fit)fail('jointMissing');
      const f=c.fit?fit:null;
      const x=f?.x??t.x,y=f?.y??t.y;
      const lo=c.lo??x[0],hi=c.hi??x.at(-1);
      if(lo<x[0]-1e-8||hi>x.at(-1)+1e-8||hi-lo<2*t.step-1e-8)fail('xRange');
      if(f?.converged===false)warn('convergence');
      const base=f?.base??(!t.failed&&s.cfg.mode==='narrow'&&s.cfg.bg!=='none'?t.base:null);
      const title=gridMode(c)?alias(c,s,i):clean(c.title);
      const names=c.names.split('\n').map(clean);
      const lines=[curve(c,s,i,y,'Data')];
      const parts=f&&c.parts?f.parts.map((item,k)=>({
        ...curve(c,{id:-1},k,item.y.map((v,n)=>v+base[n]),names[k]||'C'+(k+1)),
        color:c.partColors[k]||palette[c.palette][k%8],e:item.e
      })):[];
      panels.push({x,lo,hi,title,lines,gaps:t.breaks,base,showBase:c.base&&!!base&&(joint||s.cfg.bg!=='none'),
        fit:f,parts,below:f&&c.res?{y:f.res,label:'Res.'}:null,ylabel:clean(c.ylabel)||'Intensity (a.u.)'});
      data.push({s,x,y,factor:1,base,fit:f,label:title||'S'+(i+1)});
    }
  }
  if(c.notes.trim()&&(panels.length>1||c.mode==='stack'))warn('multiLabels');
  if(c.ymin!==null)warn('manualY');
  return {panels,warnings,simulated,data};
}
