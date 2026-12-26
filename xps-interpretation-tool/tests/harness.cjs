const fs=require("node:fs");
const assert=require("node:assert/strict");
const {parseHTML}=require('linkedom');
const page=fs.readFileSync(process.argv[2]||require("node:path").resolve(__dirname,"../../XPS-Interpretation-EN.html"),"utf8");
const {document,window}=parseHTML(page);
// DOM-only exercise. Shims for selection and native dialogs absent in linkedom.
const selected=window.HTMLSelectElement.prototype;
Object.defineProperty(selected,'value',{
 get(){return (Array.from(this.querySelectorAll('option')).find(o=>o.hasAttribute('selected'))||this.firstElementChild)?.getAttribute('value')??'';},
 set(v){for(const o of this.querySelectorAll('option')){if(o.getAttribute('value')===String(v))o.setAttribute('selected','');else o.removeAttribute('selected');}}
});
for(const d of document.querySelectorAll('dialog')){d.showModal=()=>d.open=true;d.close=()=>d.open=false;}
const scripts=[...document.querySelectorAll("script")].map(s=>s.textContent).join('\n');
const saved=[];
const $=id=>document.getElementById(id);
const app=new Function('window','document','saved',scripts+
  '\nsave=(...a)=>saved.push(a);return {fig:XPSFigures,jCompute,fitNow,switchFile,jCreate,jointExport,jointRestore,setJ(p){jointState=p},ingest,create,evidence9,renderReport,restore,projectText,seriesRow,seriesTrack,seriesMeaning,seriesClick,groupKey,files:()=>files,series:()=>series,replace(a){files=a;active=0;series=freshSeries();jointState=null;switchFile(0)},cmp:typeof cmpCompute==="function"?{compute:cmpCompute,defaults:cmpDefaults,render:cmpRender,open:cmpOpen,summary:cmpSummary,state:()=>comparison,validate:cmpRead}:null};')(window,document,saved);
function synth(name,ps,lo=524,hi=540,step=.05){
 const x=Array.from({length:Math.round((hi-lo)/step)+1},(_,i)=>lo+step*i);
 const y=x.map(e=>12+ps.reduce((a,[c,w=1,h=100])=>a+h*Math.exp(-4*Math.log(2)*((e-c)/w)**2),0));
 const s=app.create({x,y,warnings:[],name,orb:'O 1s',demo:false});s.group=name;
 return s;
}
module.exports={app,synth,document,window,$,saved};
