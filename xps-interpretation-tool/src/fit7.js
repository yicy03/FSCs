// Background calculated from the model peaks, on an ascending binding energy axis.
// Integration is linear, so it propagates the scaled peak Jacobian as well.
function jIntegral(x,p){
  const acc=new Float64Array(x.length);
  for(let i=1;i<x.length;i++)acc[i]=acc[i-1]+(p[i]+p[i-1])*(x[i]-x[i-1])/2;
  return acc;
}
function jStepBackground(x,model,bg,J,offset,slope,kColumn,k,scale){
  const acc=jIntegral(x,model.map((v,i)=>v-bg[i]));
  for(const c of J){
    if(!c||c===offset||c===slope||c===kColumn)continue;
    const deriv=jIntegral(x,c);
    for(let i=0;i<c.length;i++)c[i]+=k*deriv[i];
  }
  for(let i=0;i<x.length;i++){
    bg[i]+=k*acc[i];model[i]+=k*acc[i];
    if(kColumn)kColumn[i]=acc[i]/scale;
  }
}
// Compare only within the same dataset and weights. Profiled Gaussian variance
// is counted in k. Parameter-independent constants are omitted.
function jInformation(loss,N,n){
  const k=n+1;
  if(!(loss>0)||!Number.isFinite(loss)||N<=k+1)return {bic:null,aicc:null};
  const dev=N*Math.log(loss/N);
  return {bic:dev+k*Math.log(N),aicc:dev+2*k+2*k*(k+1)/(N-k-1)};
}
// Reproducible starts without moving the feasible region. Shared variables
// are perturbed once, fixed variables never enter the optimization vector.
function jInitialGuess(params,trial){
  return params.map((p,index)=>{
    if(!trial)return p.start;
    const u=2*((.5+trial*.38196601125+(index+1)*.754877666+trial*(index+1)*.2360679775)%1)-1;
    let x=p.start;
    if(p.k==='e'||p.k==='split')x+=.37*(p.high-p.low)*u;
    if(['g','g2','G','Gi','amp','B','C','ratio','K'].includes(p.k))x=(x||.01)*Math.exp(u*.85);
    if(p.k==='a')x=Math.max(.004,Math.min(.4,x+.16*u));
    return Math.max(p.low,Math.min(p.high,x));
  });
}
function jFindMinimum(params,count,solve){
  const trials=[];
  let best=null;
  for(let t=0;t<count;t++){
    const init=jInitialGuess(params,t),sol=solve(init);
    const centers=params.flatMap((p,i)=>p.k==='e'?[sol.v[i]]:[]);
    trials.push({id:t+1,initial:sol.initial,loss:sol.cur.loss,iter:sol.iter,ok:sol.converged,centers});
    if(!best||(sol.converged&&!best.converged)||(sol.converged===best.converged&&sol.cur.loss<best.cur.loss))
      best={...sol,init,id:t+1};
  }
  const similar=trials.filter(t=>t.ok&&t.loss<=best.cur.loss*1.01+1e-20);
  const centers=trials[best.id-1].centers;
  let range=0;
  if(similar.length>1)for(let i=0;i<centers.length;i++){
    const z=similar.map(v=>v.centers[i]);
    range=Math.max(range,Math.max(...z)-Math.min(...z));
  }
  return {...best,trials,range,near:similar.length};
}
const activeStep=o=>['active','activeLine'].includes(o.bg);
const jExposed=(o,k)=>k==='K'?activeStep(o):!['B','C'].includes(k)||o.bg==='tougaard';

// Find a broad positive residual away from fitted maxima. This is a proposal,
// never an automatic assignment. Use measured spacing, robust point noise,
// and a minimum contiguous run to reject high single-point excursions.
function jResidualFeature(s){
  const x=s.x,r=s.residual,N=x.length;
  if(N<20)return null;
  const changes=Array.from(r.slice(1),(v,i)=>Math.abs(v-r[i]));
  changes.sort((a,b)=>a-b);
  const noise=changes[Math.floor(changes.length/2)]/.953873;
  const threshold=Math.max(2*noise,.009*(Math.max(...s.y)-Math.min(...s.y)));
  const away=v=>s.components.every(c=>[c.primary,c.mate].filter(Boolean).every(p=>
    Math.abs(v-p.apex)>Math.max(.8,1.3*(p.w||1))));
  let best=null;
  for(let i=2;i<N-2;i++){
    if(r[i]<=0||x[i]-x[0]<.8||x.at(-1)-x[i]<.8||!away(x[i]))continue;
    let l=i-2,h=i+2;
    while(l>0&&x[i]-x[l-1]<=.25)l--;
    while(h<N-1&&x[h+1]-x[i]<=.25)h++;
    let sum=0,pos=0;
    for(let j=l;j<=h;j++){sum+=r[j];if(r[j]>0)pos++;}
    const height=sum/(h-l+1);
    if(pos<h-l||height<threshold||height<=(best?.height||0))continue;
    while(l>0&&r[l-1]>height*.5)l--;
    while(h<N-1&&r[h+1]>height*.5)h++;
    if(!l||h===N-1)continue;
    best={e:x[i],height,g:Math.min(3,Math.max(.3,(x[h]-x[l])*.46)),noise};
  }
  return best;
}
