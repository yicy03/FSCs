const {app,synth,saved}=require('./harness.cjs'),assert=require('node:assert/strict');
const scans=[530,284.8,102.9].map(v=>synth('X',[[v]],v-6,v+6));
for(const s of scans)s.data.acquisition=7;
app.replace(scans);
const a=scans[0],ev=()=>app.evidence9(a.trace,a,scans);
assert.equal(ev().axisEvidence.rawVotes.length,2);assert(ev().axisSupported);
for(const [obj,k,v] of [[a.cfg,'shift',.3],[a,'control',true],[a,'cropped',true],[a.cfg,'ap',true]]){
 const saved=obj[k];obj[k]=v;assert.equal(ev().axisEvidence.rawVotes.length,0);assert(!ev().axisSupported);obj[k]=saved;
}
const plan=app.jCreate('O 1s');
app.setJ(plan);
const doc=JSON.parse(app.projectText()).joint;
doc.rows[0].noise=null;doc.rows[0].terms[0].Gi=null;
assert(app.jointRestore(doc,scans));
for(const change of [d=>d.o.bg='other',d=>d.o.e='linked',d=>d.o.weight='bad',d=>d.o.drift=null,d=>d.o.starts=2,d=>d.rows[0].terms[0].e=null,d=>d.rows[0].terms[0]=null,d=>d.rows[0].G=null]){
 const bad=JSON.parse(JSON.stringify(doc));change(bad);assert.throws(()=>app.jointRestore(bad,scans),/Joint fit parameters/);
}
plan.rows[0].terms[0].g=null;assert.throws(()=>app.projectText(),/Joint fit parameters/);
plan.rows[0].terms[0].g=.32;assert(app.projectText());
plan.result={o:plan.o,stats:[],info:{},trials:[],warnings:[],contrasts:[],spectra:[],checks:[{name:'failed',i:-1,flag:'test'},{name:'ok',i:0}]};
app.jointExport('jCsv',plan);assert(saved.at(-1)[0].includes('"failed","—",'));assert(saved.at(-1)[0].includes('"ok",1,'));
console.log('PASS raw-axis isolation, joint project validation before save and restore, joint CSV failed variant');
