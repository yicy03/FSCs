// Run once per assembled language edition. No external spectra required.
const assert=require('node:assert/strict');
const {DOMParser}=require('linkedom');
global.DOMParser=DOMParser;
const {app,$,document,synth,window}=require('../xps-interpretation-tool/tests/harness.cjs');
const f=app.fig;
const near=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' vs '+b);
const fire=(elem,type='click')=>elem.dispatchEvent(new window.Event(type,{bubbles:true}));
const plot=(c,list=app.files())=>{
  const result=f.render(c,list);
  assert.doesNotMatch(result.svg,/NaN|undefined|Infinity|<script|javascript:/);
  assert.match(result.svg,/width="[\d.]+mm" height="[\d.]+mm"/);
  return result;
};
async function run(){
  const list=app.files(),s=list[0],before=app.projectText();
  const c=f.newScene('open',list,s);
  for(const [preset,w,h] of [['N1',89,68],['N2',183,108],['S1',57,57],['S2',121,83],['S3',184,110]]){
    const model=plot({...c,preset,w,h,fill:true,letter:'a'});
    near(model.width,w*72/25.4);
    assert.match(model.svg,/SIMULATED/);
    const blob=f.pdf(model.svg);
    const b=Buffer.from(await blob.arrayBuffer()).toString('latin1');
    assert(b.startsWith('%PDF-1.7')&&b.includes('/FontFile2')&&b.includes('/ToUnicode'));
    const dims=b.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
    assert(Math.abs(+dims[1]-model.width)<.00001&&Math.abs(+dims[2]-model.height)<.00001);
    const p=model.panels[0];
    for(let i=0;i<p.x.length;i++){
      near(p.fit.y[i]-p.fit.total[i],p.below.y[i]);
      near(p.parts.reduce((v,l)=>v+l.y[i]-p.base[i],p.base[i]),p.fit.total[i]);
    }
  }
  assert.equal(app.projectText(),before);
  assert.throws(()=>plot({...c,ymin:0,ymax:1}));
  assert.throws(()=>plot({...c,lo:279,hi:294}));
  assert.throws(()=>plot({...c,step:.0001}));
  assert.throws(()=>plot({...c,notes:'500 outside'}));
  assert.throws(()=>plot({...c,colors:{1:'url(garbage)'}}));
  assert.match(plot({...c,title:'<img onerror="1">'}).svg,/&lt;img/);
  assert.throws(()=>f.pdf(plot({...c,title:'\u5149\u8c31'}).svg),/FONT/);
  const chem=plot({...c,title:'Cu₂O   Fe³⁺   O₂⁻   TiOₓ'});
  assert.equal(chem.warnings.size,plot(c).warnings.size);
  const pdfText=Buffer.from(await f.pdf(chem.svg).arrayBuffer()).toString('latin1').toUpperCase();
  for(const ch of '₂³⁺⁻ₓ')assert(pdfText.includes('>'+ ' <'+ch.codePointAt(0).toString(16).toUpperCase().padStart(4,'0')+'>'));
  const a=synth('Before',[[530],[533,1,40]]),b=synth('After',[[530.4],[533.2,1,34]],524,540,.04);
  app.replace([a,b]);
  const cfg=app.cmp.defaults([a,b],a);cfg.mode='diff';
  const diff=f.newScene('compare',[a,b],a,cfg);
  const fig=plot(diff),swap=plot({...diff,ids:diff.ids.slice().reverse()});
  const truth=app.cmp.compute(cfg,[a,b]);
  assert.deepEqual(fig.panels[0].below.y,truth.diff);
  fig.panels[0].below.y.forEach((v,i)=>near(v,-swap.panels[0].below.y[i]));
  assert.equal(f.drawData(fig,diff).length,1+3*truth.grid.length);
  assert(!fig.svg.includes('SIMULATED'));
  for(const mode of ['stack','overlay','panels'])plot({...diff,mode,preset:'N2',w:183,h:107});
  const dozen=Array.from({length:12},(_,i)=>synth('Scan '+i,[[530+i*.05]]));
  const many=f.newScene('compare',dozen,dozen[0],app.cmp.defaults(dozen,dozen[0]));
  for(const palette of ['mono','journal']){
    const lines=plot({...many,palette,patterns:true},dozen).panels[0].lines;
    assert.equal(new Set(lines.map(l=>l.color+' '+l.dash)).size,12);
  }
  a.trace.breaks.add(20);
  assert.throws(()=>plot(diff));
  const raw=f.newScene('open',[a,b],a);
  assert.match(plot(raw).svg,/id="panel-1-measured"><path d="M[^"]*M/);
  a.trace.breaks.clear();
  const jp=app.jCreate('O 1s');jp.o.bg='linear';app.setJ(jp);app.jCompute(jp);
  const joint=plot(f.newScene('joint',app.files(),a));
  assert.equal(joint.panels.length,2);
  for(const p of joint.panels)for(let i=0;i<p.x.length;i++){
    near(p.fit.y[i]-p.fit.total[i],p.below.y[i]);
    near(p.parts.reduce((v,l)=>v+l.y[i]-p.base[i],p.base[i]),p.fit.total[i]);
  }
  app.setJ(null);
  f.open();assert($('xpf-paper').querySelector('svg'));
  $('xpf-mode').value='overlay';fire($('xpf-mode'),'change');
  assert.equal(document.querySelectorAll('#xpf-title').length,1);
  $('xpf-title').value='XPS';fire($('xpf-title'),'input');assert($('xpf-paper').innerHTML.includes('>XPS</text>'));
  $('xpf-w').value='103';fire($('xpf-w'),'input');
  assert.match($('xpf-paper').innerHTML,/103mm/);
  fire($('xpf-remember'));
  const project=app.projectText();
  assert.equal(JSON.parse(project).figure.w,103);
  app.restore(project);assert.equal(f.snapshot().w,103);
  const damaged=JSON.parse(project);
  damaged.figure.ids=[99999];app.restore(JSON.stringify(damaged));
  assert.equal(f.snapshot(),undefined);
  assert.equal(app.files().length,2);
  console.log('PASS figure sizing, PDF, fitted data, comparison parity, joint model, input validation, DOM, project');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
