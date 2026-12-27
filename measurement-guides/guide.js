const host=document.createElement('div');
host.id='fscs-guide-root';
document.body.append(host);
const root=host.attachShadow({mode:'open'});
root.innerHTML=`<style>${css}</style><dialog aria-labelledby="name">
<header><div><div><b id="name"></b><small>Tsinghua University, Solar Energy Conversion and Storage Lab</small></div>
<button id="back" autofocus></button></div></header>
<main><nav></nav><h1 aria-live="polite"></h1><div class="grid">
<figure><div id="drawing"></div><div class="bar"><button id="toggle"></button>
<input type="range" value="0" min="0" max="600" step="1"><button id="replay"></button></div><figcaption></figcaption></figure>
<article><h2></h2><p></p><h2></h2><p></p></article></div>
<div class="pair"><article class="best"><h2></h2><p></p></article>
<article class="limit"><h2></h2><p></p></article></div>
<footer><h2></h2><p></p></footer></main></dialog>`;
const get=s=>root.querySelector(s), dialog=get('dialog'), slider=get('input'), toggle=get('#toggle');
const narrow=matchMedia('(max-width: 515px)');
function arrange(){
  if(!svg)return;
  svg.setAttribute('viewBox',narrow.matches?'-18 0 306 478':'0 0 550 240');
  get('#profile').setAttribute('transform',narrow.matches?'translate(-276 238)':'translate(0 0)');
}
narrow.addEventListener?.('change',arrange);
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
let labels, rows, selected=0, svg, playing, frame;
const launchers=[];
function addLauncher(parent,after){
  if(!parent)return;
  const b=document.createElement('button');
  b.type='button';
  b.className='fscs-guide';
  b.setAttribute('aria-haspopup','dialog');
  b.style.cssText='display:inline-flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap;cursor:pointer;width:auto;min-height:33px;height:auto;padding:6px 11px;color:#661773;background:#f8f1fc;border:1px solid #dbc5e6;border-radius:8px;font:600 13px/1.45 system-ui,sans-serif';
  if(after){
    b.style.margin='7px auto';
    parent.after(b);
  }else parent.prepend(b);
  b.addEventListener('click',openGuide);
  launchers.push(b);
}
addLauncher(document.querySelector('.header-actions,header .actions,.language-bar'));
addLauncher(document.querySelector('.welcome #startTitle'),true);

function localize(){
  const language=document.documentElement.lang.startsWith('en')?'en':'zh';
  [labels,rows]=db[language]||db[initial];
  dialog.lang=db[language]?language:initial;
  launchers.forEach(b=>b.textContent='▷  '+labels[0]);
  get('#name').textContent=tool+' · '+labels[0];
  get('#back').textContent='← '+labels[1];
  get('nav').setAttribute('aria-label',labels[12]);
  get('nav').replaceChildren(...rows.map((row,i)=>{
    const btn=document.createElement('button');
    btn.textContent=row[1];
    btn.onclick=()=>render(i);
    return btn;
  }));
  root.querySelectorAll('h2').forEach((h,i)=>h.textContent=labels[i+2]);
  get('figcaption').textContent=labels[7];
  get('#replay').textContent='↻ '+labels[10];
  slider.setAttribute('aria-label',labels[11]);
  if(dialog.open)render(selected);
}
function update(){
  slider.value=Math.floor(svg.getCurrentTime()*100)%600;
  frame=requestAnimationFrame(update);
}
function play(value){
  playing=value;
  cancelAnimationFrame(frame);
  toggle.textContent=value?'Ⅱ '+labels[8]:'▷ '+labels[9];
  if(value&&dialog.open&&!document.hidden){
    svg.unpauseAnimations();
    update();
  }else svg?.pauseAnimations();
}
function render(index){
  selected=index;
  const row=rows[index];
  root.querySelectorAll('nav button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
  get('h1').textContent=row[2];
  root.querySelectorAll('p').forEach((p,i)=>p.textContent=row[[3,5,4,6,7][i]]);
  get('#drawing').innerHTML=scene(row);
  svg=get('svg');
  arrange();
  svg.setCurrentTime(0);
  slider.value=0;
  play(playing??!reduce.matches);
}
function openGuide(){
  if(dialog.open)return;
  if(reduce.matches)playing=false;
  dialog.showModal();
  dialog.scrollTop=0;
  render(selected);
}
toggle.onclick=()=>play(!playing);
slider.oninput=()=>{play(false);svg.setCurrentTime(Number(slider.value)/100)};
get('#replay').onclick=()=>{svg.setCurrentTime(0);play(true)};
get('#back').onclick=()=>dialog.close();
dialog.addEventListener('keydown',e=>e.stopPropagation());
dialog.onclose=()=>{
  if(dialog.open)return;
  cancelAnimationFrame(frame);
  svg?.pauseAnimations();
  if(location.hash==='#guide'){
    try{history.replaceState(history.state,'',location.href.split('#')[0])}
    catch{location.hash=''}
  }
};
document.addEventListener('visibilitychange',()=>{if(dialog.open)play(playing)});
reduce.addEventListener?.('change',()=>{if(reduce.matches&&dialog.open)play(false)});
localize();
if(Object.keys(db).length>1)new MutationObserver(localize).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
window.addEventListener('hashchange',()=>{if(location.hash==='#guide')openGuide()});
if(location.hash==='#guide')openGuide();
