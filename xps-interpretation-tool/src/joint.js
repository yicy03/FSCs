// Ascending binding energy. DS(t) = Gamma(1-a)/pi Re[e^(i*pi*a/2)(g+it)^(a-1)].
// Evaluate the Gaussian expectation over the analytic line, never over padded data.
// Recurrence to z >= 12 then Stirling series. Return Gamma(1-a)/pi & its log derivative.
function dsFactor(a){
  let z=1-a,l=0,d=0;
  for(;z<12;z++){l-=Math.log(z);d+=1/z;}
  const v=1/z,t=v*v;
  l+=(z-.5)*Math.log(z)-z+.5*Math.log(2*Math.PI)+v*(1/12-t*(1/360-t*(1/1260-t/1680)));
  d-=Math.log(z)-v/2-t*(1/12-t*(1/120-t*(1/252-t/240)));
  return [Math.exp(l)/Math.PI,d];
}
const jVec=n=>new Float64Array(n);
const jMat=(m,n=m)=>Array.from({length:m},()=>jVec(n));
// Split at the narrow core; geometric panels resolve its tails. GL16 on
// panels no wider than 1.75 sigma. Integrate derivatives at fixed normal z.
const dsGL=[.09501250983763744,.2816035507792589,.4580167776572274,.6178762444026438,.755404408355003,.8656312023878318,.9445750230732326,.9894009349916499];
const dsGW=[.1894506104550685,.1826034150449236,.16915651939500254,.14959598881657673,.12462897125553387,.09515851168249278,.06225352393864789,.027152459411754095];
function dsPanels(g,a,sigma,factor,da,simple){
  const norm=factor/(Math.sqrt(2*Math.PI)*.9999999999974404),sd=Math.sqrt(8*Math.LN2),b=1-a;
  return function(t,out){
    const pole=t/sigma,core=g/sigma;
    let v=0,e=0,r=0,u=0,f=0;
    for(let side=-1;side<=1;side+=2){
      let start=Math.max(-7,Math.min(7,pole));
      while(side*start<7){
        const width=Math.min(7-side*start,1.75,Math.max(core,Math.abs(start-pole)));
        const mid=start+side*width/2;
        for(let j=0;j<8;j++)for(let sign=-1;sign<=1;sign+=2){
          const z=mid+sign*dsGL[j]*width/2,w=norm*dsGW[j]*width/2*Math.exp(-z*z/2);
          const x=t-sigma*z,q=g*g+x*x;
          if(simple){
            const p=w/q,de=2*x*g*p/q;
            v+=p*g;e+=de;r+=p*(x*x-g*g)/q;f+=de*z/sd;
          }else{
            const L=.5*Math.log(q),theta=Math.atan(x/g),phi=a*Math.PI/2-b*theta,
              p=w*Math.exp(-b*L),c=p*Math.cos(phi),s=p*Math.sin(phi),de=b*(x*c-g*s)/q;
            v+=c;e+=de;r-=b*(g*c+x*s)/q;u+=(da+L)*c-(Math.PI/2+theta)*s;f+=de*z/sd;
          }
        }
        start+=side*width;
      }
    }
    out[0]=v;out[1]=e;out[2]=r;out[3]=u;out[4]=f;return v;
  };
}
function dsKernel(g,a,G,fixedAlpha=false){
  const [factor,da]=dsFactor(a),sigma=G/Math.sqrt(8*Math.LN2),b=1-a,half=Math.PI/2;
  // Composite trapezoid on standard normal coordinate, <= gamma/4 in eV.
  const n=G?Math.max(32,Math.ceil(7*4*sigma/g)):0,N=2*n+1;
  if(n>200)return dsPanels(g,a,sigma,factor,da,fixedAlpha&&a===0);
  const w=jVec(N),h=jVec(N);let sum=0;
  for(let i=0;i<N;i++){
    const z=n?(i-n)*7/n:0;
    h[i]=z/Math.sqrt(8*Math.LN2);
    sum+=(w[i]=Math.exp(-z*z/2)*(n&&(!i||i===2*n)?.5:1));
  }
  for(let i=0;i<N;i++)w[i]*=factor/sum;
  // For fixed alpha=0 the integrand is rational. Keep exactly the same
  // Gaussian nodes as for DS and skip transcendental evaluations at each node.
  if(fixedAlpha&&a===0)return function(t,out){
    let v=0,e=0,r=0,f=0;
    for(let i=0;i<N;i++){
      const x=t-G*h[i],q=g*g+x*x,p=w[i]/q,de=2*x*g*p/q;
      v+=p*g;e+=de;r+=p*(x*x-g*g)/q;f+=de*h[i];
    }
    out[0]=v;out[1]=e;out[2]=r;out[3]=0;out[4]=f;
    return v;
  };
  // Order: value, derivative w.r.t. E0, gamma, alpha, Gaussian FWHM.
  return function(t,out){
    let v=0,e=0,r=0,u=0,f=0;
    for(let i=0;i<N;i++){
      const x=t-G*h[i],q=g*g+x*x,L=.5*Math.log(q),theta=Math.atan(x/g),phi=a*half-b*theta,
            p=w[i]*Math.exp(-b*L),c=p*Math.cos(phi),s=p*Math.sin(phi),de=b*(x*c-g*s)/q;
      v+=c;e+=de;r-=b*(g*c+x*s)/q;u+=(da+L)*c-(half+theta)*s;f+=de*h[i];
    }
    out[0]=v;out[1]=e;out[2]=r;out[3]=u;out[4]=f;
    return v;
  };
}
// Measured-intensity Tougaard integral from smaller BE to x_i. Unit B, including
// C derivative. Composite trapezoids use actual x, including the half first bin.
function jLoss(x,y,C,cp,D,extend=0,lossBase='raw',threshold=0){
  const n=x.length,f=jVec(n),dc=jVec(n),edge=y.slice(0,5).reduce((s,v)=>s+v,0)/Math.min(5,n),
    offset=lossBase==='edge'?edge:0,extra=lossBase==='edge'?0:Math.ceil(extend/.2);
  const X=jVec(n+extra),Y=jVec(n+extra);
  for(let j=0;j<extra;j++){X[j]=x[0]-extend*(extra-j)/extra;Y[j]=edge;}
  X.set(x,extra);Y.set(y,extra);
  for(let j=extra;j<Y.length;j++)Y[j]-=offset;
  for(let i=0;i<n;i++){
    let a=0,b=0;
    for(let j=0;j<i+extra;j++){
      const t=x[i]-X[j];
      if(t<=threshold)break;
      const q=C+cp*t*t,den=q*q+D*t*t,dx=X[j+1]-X[j],h=Math.min(dx,t-threshold),
        z= (Y[j]*t/den)*.5*(h+(j?X[j]-X[j-1]:0));
      a+=z;b-=2*q*z/den;
      // One-sided value at threshold, including a partial last interval.
      if(threshold>0&&x[i]-X[j+1]<=threshold){
        const q0=C+cp*threshold**2,d0=q0*q0+D*threshold**2;
        const z0=(Y[j]+(Y[j+1]-Y[j])*h/dx)*threshold/d0*.5*h;
        a+=z0;b-=2*q0*z0/d0;break;
      }
    }
    f[i]=a;dc[i]=b;
  }
  return {f,dc,offset};
}
// Partial-pivot elimination for damped steps and the final normalized information matrix.
function jSolve(m,rhs){
  const n=m.length,cols=rhs[0].length,A=m.map((row,i)=>[...row,...rhs[i]]);
  for(let i=0;i<n;i++){
    let p=i;
    for(let j=i+1;j<n;j++)if(Math.abs(A[j][i])>Math.abs(A[p][i]))p=j;
    [A[p],A[i]]=[A[i],A[p]];
    const a=A[i][i];if(Math.abs(a)<1e-12||!Number.isFinite(a))return null;
    for(let j=i;j<n+cols;j++)A[i][j]/=a;
    for(let k=0;k<n;k++)if(k!==i){
      const f=A[k][i];
      if(f)for(let j=i;j<n+cols;j++)A[k][j]-=f*A[i][j];
    }
  }
  return A.map(row=>row.slice(n));
}
function jNormal(blocks,n,lag=-1){
  const A=jMat(n),v=jVec(n);
  for(const {J,r} of blocks){
    const active=J.map((c,i)=>c?i:-1).filter(i=>i>=0);
    for(const j of active){
      let t=0;
      for(let k=0;k<r.length;k++)t+=J[j][k]*r[k];
      v[j]+=t;
      for(const i of active)if(i<=j){
        let s=0;
        for(let k=0;k<r.length;k++){
          if(lag<0)s+=J[i][k]*J[j][k];
          else{
            s+=J[i][k]*J[j][k]*r[k]*r[k];
            for(let h=1;h<=Math.min(k,lag);h++)s+=(1-h/(lag+1))*r[k]*r[k-h]*(J[i][k]*J[j][k-h]+J[j][k]*J[i][k-h]);
          }
        }
        A[i][j]+=s;A[j][i]=A[i][j];
      }
    }
  }
  const sc=A.map((row,i)=>Math.sqrt(row[i])||1);
  const R=A.map((row,i)=>row.map((a,j)=>a/sc[i]/sc[j]));
  return {A,v,sc,R};
}
function jMultiply(A,B){
  return A.map(row=>row.map((_,j)=>row.reduce((s,v,i)=>s+v*B[i][j],0)));
}
const jModes={e:'local',g:'local',a:'local',G:'shared',split:'fixed',ratio:'fixed',g2:'linked',B:'local',C:'fixed',K:'local'};
const jDefault={...jModes,starts:1,lossBase:'raw',threshold:0,cp:1,D:0,extend:0,drift:.7,dsplit:.25,lag:5,weight:'range',bg:'tougaard'};
const jNames={e:'E₀',g:'γ',a:'α',G:'G',Gi:'Effective G',split:'Splitting',ratio:'Main/partner coefficient ratio',g2:'Partner γ',B:'B',C:'C',K:'k (eV⁻¹)',off:'Constant',amp:'A',slope:'Slope'};
function jShape(x,fn,e,amp){
  const tmp=jVec(5),val=t=>fn(t-e,tmp);
  let l=x[0],h=x.at(-1);
  for(let i=0;i<39;i++){
    const a=l+(h-l)/3,b=h-(h-l)/3;
    if(val(a)<val(b))l=a;else h=b;
  }
  const apex=(l+h)/2,half=val(apex)/2;
  const root=end=>{
    let a=apex,b=end;if(val(end)>half)return NaN;
    for(let i=0;i<31;i++){const m=(a+b)/2;if(val(m)>half)a=m;else b=m;}
    return (a+b)/2;
  };
  const y=Float64Array.from(x,t=>amp*val(t));
  let area=0;
  for(let i=1;i<x.length;i++)area+=(y[i]+y[i-1])*(x[i]-x[i-1])/2;
  return {e,apex,w:root(x.at(-1))-root(x[0]),area,y};
}
function jModesValid(o){
  return Object.keys(jModes).every(k=>k==='g2'&&o[k]==='linked'||k==='split'&&o[k]==='within'||['shared','local','fixed'].includes(o[k]))&&
    ['range','raw','noise'].includes(o.weight)&&['tougaard','linear','constant','active','activeLine'].includes(o.bg)&&[1,3,5,7].includes(o.starts)&&
    ['raw','edge'].includes(o.lossBase);
}
function jointFit(items,options={}){
  const o={...jDefault,...options},params=[],shared=new Map(),warnings=[],finite=Number.isFinite;
  const check=(v,msg)=>{if(!v)throw Error(msg);};
  check(items.length>=1&&items.length<=12,'Select 1–12 narrow spectra. ');
  check(jModesValid(o)&&o.threshold>=0&&o.threshold<=100&&[o.threshold,o.cp,o.D,o.extend,o.drift,o.dsplit,o.lag].every(finite)&&o.cp>0&&o.cp<=50&&o.D>=0&&o.D<=1e6&&o.extend>=0&&o.extend<=250&&
    o.drift>0&&o.drift<=10&&o.dsplit>0&&o.dsplit<=5&&Number.isInteger(o.lag)&&o.lag>=-1&&o.lag<=30,'Check the mode, positive ranges, extension and covariance lag settings. ');
  function make(i,k,j,start,low,high,mode='local'){
    // Within-spectrum splitting: one active column receives all paired derivatives.
    // Each spectrum owns its own parameter; locked doublets are excluded.
    const within=mode==='within',coupled=within||mode==='shared';
    const label=(mode==='shared'?'Shared':'Spectrum'+(i+1))+' '+jNames[k]+(within?'(shared within spectrum)':j>=0?' #'+(j+1):''),key=within?'within_'+i:k+'_'+j;
    check(finite(start)&&start>=low&&start<=high&&low<high,label+' Invalid starting value or range. Check the window, splitting and widths. ');
    if(coupled&&shared.has(key)){
      const p=shared.get(key);
      p.low=Math.max(low,p.low);p.high=Math.min(high,p.high);
      check(p.low<p.high,label+' has no overlapping constraint interval. Use per-spectrum parameters. ');
      p.start=Math.max(p.low,Math.min(p.high,p.start));return p;
    }
    const p={label,k,j,i,start,low,high,mode,index:mode==='fixed'?-1:params.length};
    if(p.index>=0)params.push(p);
    if(coupled)shared.set(key,p);
    return p;
  }
  const datasets=items.map(({x,y,terms,G,B,C,K=.025,noise},i)=>{
    const n=x.length,lo=x[0],hi=x[n-1],tag='Spectrum'+(i+1)+'　';
    check(n>=16&&n<=4096&&y.length===n&&x.every((v,k)=>finite(v)&&(!k||v>x[k-1]))&&y.every(finite),tag+' requires 16–4096 valid, continuous points in ascending order. ');
    const ymin=Math.min(...y),span=Math.max(...y)-ymin;
    check(span>0&&terms.length>0&&terms.length<=8,tag+'The signal must vary. Set 1–8 peak groups. ');
    const scale=o.weight==='noise'?noise:o.weight==='raw'?1:span;
    check(finite(scale)&&scale>0,tag+'Enter a positive noise standard deviation. ');
    const attr=(k,v,l,h)=>make(i,k,-1,v,l,h,o[k]||'local');
    const d={x,y,scale,span,lo,hi,tag,G:attr('G',G,o.G==='fixed'?0:.03,5),
      off:attr('off',y.slice(0,4).reduce((a,b)=>a+b,0)/4,-Infinity,Infinity)};
    if(o.bg==='tougaard'){
      if(o.threshold>=hi-lo+(o.lossBase==='raw'?o.extend:0))throw Error('Loss threshold covers the entire available range. Widen the window or reduce T₀. ');
      if(!i&&o.lossBase==='raw')warnings.push('The raw-intensity integral includes the low-end plateau. Even constant input can produce a slope. Extension is an assumption; compare with plateau subtraction. ');
      d.B=attr('B',B,0,1e5);d.C=attr('C',C,10,1e5);
      if(ymin<0)warnings.push(tag+'Negative intensities present. Check for previous background subtraction. The loss integral uses signed input. ');
    }else{
      if(activeStep(o))d.K=attr('K',K,0,1);
      if(o.bg==='linear'||o.bg==='activeLine')d.slope=attr('slope',d.K?0:(y.at(-1)-y[0])/(hi-lo),-Infinity,Infinity);
    }
    let mainWidth;
    d.terms=terms.map(({e,g,a,split,ratio,g2=g,lockSplit=false,lockAlpha=false,tieG=false,extra=false,Gi=null},j)=>{
      const at=(k,v,l,h)=>make(i,k,j,v,l,h,o[k]||'local');
      check([e,g,a,split,ratio].every(finite)&&split>=0&&ratio>0&&ratio<=20&&e>=lo&&e+split<=hi,tag+'Main and partner must lie inside the window; the ratio must be positive. ');
      const t={e:at('e',e,Math.max(lo,e-o.drift),Math.min(hi-split,e+o.drift)),
        g:tieG&&j?mainWidth:at('g',g,.02,5),a:make(i,'a',j,a,0,.45,lockAlpha?'fixed':o.a),extra:!!extra,tieG:!!(j&&tieG)};
      if(!j)mainWidth=t.g;
      if(Gi!=null){
        check(t.tieG&&o.G!=='fixed',tag+'Independent effective G requires tying this group γ to #1; G cannot be fixed. ');
        t.Gi=make(i,'Gi',j,Gi,.03,5,o.G);
      }
      if(split){
        t.split=make(i,'split',j,split,Math.max(.01,split-o.dsplit),Math.min(hi-e,split+o.dsplit),lockSplit?'fixed':o.split);
        t.ratio=at('ratio',ratio,.1,20);
        t.g2=o.g2==='linked'?t.g:at('g2',g2,.02,5);
      }
      const peak=dsKernel(t.g.start,a,Gi??G)(0,jVec(5));
      const index=x.reduce((best,v,k)=>Math.abs(v-e)<Math.abs(x[best]-e)?k:best,0);
      t.amp=at('amp',Math.max(span*.02,y[index]-ymin)/peak,0,Infinity);
      return t;
    });
    return d;
  });
  const n=params.length,N=datasets.reduce((s,d)=>s+d.x.length,0),df=N-n;
  check(n<=100&&df>2&&N<=18000,'Too many free parameters, insufficient degrees of freedom or more than 18000 points. Simplify the model. ');
  const val=(p,v)=>p.index<0?p.start:v[p.index];
  function evaluate(v){
    let loss=0;
    const blocks=datasets.map(d=>{
      const {x,y,scale,lo}=d,m=x.length,r=jVec(m),J=Array(n).fill(null);
      const col=p=>!p||p.index<0?null:(J[p.index]??=jVec(m));
      const offset=val(d.off,v),b=d.B?val(d.B,v):0,c=d.C?val(d.C,v):0,s=d.slope?val(d.slope,v):0;
      if(d.C&&c!==d.cached){d.kernel=jLoss(x,y,c,o.cp,o.D,o.extend,o.lossBase,o.threshold);d.cached=c;}
      const bg=jVec(m),model=jVec(m),j0=col(d.off),jb=col(d.B),jc=col(d.C),js=col(d.slope);
      for(let k=0;k<m;k++){
        model[k]=bg[k]=offset+(d.B?b*d.kernel.f[k]:s*(x[k]-lo));
        j0[k]=1/scale;
        if(jb)jb[k]=d.kernel.f[k]/scale;
        if(jc)jc[k]=b*d.kernel.dc[k]/scale;
        if(js)js[k]=(x[k]-lo)/scale;
      }
      const tmp=jVec(5);
      for(const t of d.terms){
        const gaussian=t.Gi||d.G,G=val(gaussian,v),jg=col(gaussian);
        const e=val(t.e,v),amp=val(t.amp,v),a=val(t.a,v),
          jq=col(t.ratio),je=col(t.e),ja=col(t.a),jp=col(t.amp),jd=col(t.split);
        for(let q=0;q<(t.split?2:1);q++){
          const width=q?t.g2:t.g,fn=dsKernel(val(width,v),a,G,!ja),jr=col(width);
          const z=q?1/val(t.ratio,v):1,center=e+(q?val(t.split,v):0),w=amp*z/scale;
          for(let k=0;k<m;k++){
            const f=fn(x[k]-center,tmp);
            model[k]+=amp*z*f;
            jp[k]+=z*f/scale;
            if(je)je[k]+=w*tmp[1];
            if(jr)jr[k]+=w*tmp[2];
            if(ja)ja[k]+=w*tmp[3];
            if(jg)jg[k]+=w*tmp[4];
            if(q&&jd)jd[k]+=w*tmp[1];
            if(q&&jq)jq[k]-=w*z*f;
          }
        }
      }
      if(d.K)jStepBackground(x,model,bg,J,j0,js,col(d.K),val(d.K,v),scale);
      for(let k=0;k<m;k++){r[k]=(y[k]-model[k])/scale;loss+=r[k]*r[k];}
      return {J,r,model,bg};
    });
    check(finite(loss),'Numeric overflow. Check units and starting values. ');
    return {blocks,loss};
  }
  // Projected Levenberg–Marquardt. Hold outward-facing active constraints
  // during a step, then re-evaluate the active set at the new iterate.
  function solve(init){
  let v=init,cur=evaluate(v),lambda=.002,converged=false,iter=0;
  const initial=cur.loss;
  for(;iter<100;iter++){
    const {sc,R,v:rhs}=jNormal(cur.blocks,n);
    const free=params.map((p,i)=>i).filter(i=>!(v[i]<=params[i].low&&rhs[i]<=0||v[i]>=params[i].high&&rhs[i]>=0));
    const grad=Math.max(0,...free.map(i=>Math.abs(rhs[i]/sc[i])));
    if(grad<1e-8*Math.max(1e-6,Math.sqrt(cur.loss))||cur.loss<1e-26){converged=true;break;}
    let accepted=false;
    for(let trial=0;trial<14;trial++){
      const step=jSolve(free.map(i=>free.map(j=>R[i][j]+(i===j?lambda:0))),free.map(i=>[rhs[i]/sc[i]]));
      if(!step){lambda*=10;continue;}
      const next=[...v];
      free.forEach((i,k)=>next[i]=Math.min(params[i].high,Math.max(params[i].low,v[i]+step[k][0]/sc[i])));
      const ev=evaluate(next);
      if(ev.loss<cur.loss){
        const rel=(cur.loss-ev.loss)/cur.loss;
        if(rel<1e-10&&grad<1e-5*Math.sqrt(cur.loss))converged=true;
        cur=ev;v=next;lambda=Math.max(1e-10,lambda*.3);accepted=true;break;
      }
      lambda*=6;
    }
    if(converged||!accepted)break;
  }
  return {cur,v,initial,converged,iter};
  }
  const best=jFindMinimum(params,o.starts,solve);
  const {cur,v,initial,converged,iter,trials,range,near}=best;
  const info=jInformation(cur.loss,N,n);
  if(range>.05)warnings.push('Centers of nearly equivalent solutions differ by up to '+range.toFixed(3)+' eV. Check for exchanged peaks or unidentifiable shapes. Intervals apply only to this solution. ');
  if(trials.some(t=>!t.ok&&t.loss<cur.loss*.999))warnings.push('An unconverged trial achieved a lower objective. Check starting values and constraints. ');
  const {R,sc}=jNormal(cur.blocks,n);
  for(const p of params)if(p.mode==='shared'&&datasets.filter(d=>d[p.k]===p||d.terms[p.j]?.[p.k]===p).length===1){
    p.mode='local';p.label=p.label.replace('Shared','Spectrum'+(p.i+1));
  }
  const unit=R.map((r,i)=>r.map((_,j)=>+(i===j))),inv=jSolve(R,unit);
  const norm=m=>Math.max(...m.map(r=>r.reduce((s,z)=>s+Math.abs(z),0)));
  const condition=inv?norm(R)*norm(inv):Infinity;
  const bounds=params.filter((p,i)=>Math.min(v[i]-p.low,p.high-v[i])<=1e-7*Math.max(1,Math.abs(v[i])));
  let cov=null;
  if(!converged)warnings.push('Solver did not converge. Adjust starting values or reduce parameters. ');
  if(bounds.length)warnings.push('Parameter at bound; consider fixing it or simplifying the model '+bounds.map(p=>p.label).join(', '));
  if(condition>1e10)warnings.push('Nearly singular information matrix. Components or background parameters cannot be identified independently. ');
  if(converged&&!bounds.length&&condition<=1e10){
    const bread=inv.map((r,i)=>r.map((x,j)=>x/sc[i]/sc[j]));
    cov=o.lag<0?bread.map(r=>r.map(x=>x*cur.loss/df)):
        jMultiply(jMultiply(bread,jNormal(cur.blocks,n,o.lag).A),bread).map(r=>r.map(x=>x*N/df));
    if(cov.some((r,i)=>!r.every(finite)||r[i]<=0)){cov=null;warnings.push('Degenerate variance. Check for zero residuals, weights and component constraints. ');}
  }
  // Approximate normal Wald intervals; no zero standard errors for fixed parameters.
  const ci=(value,variance)=>variance>0?{value,se:Math.sqrt(variance),lower:value-1.959964*Math.sqrt(variance),upper:value+1.959964*Math.sqrt(variance)}:{value,se:null,lower:null,upper:null};
  const stats=params.map((p,i)=>({...p,start:best.init[i],...ci(v[i],cov?.[i][i]),bound:bounds.includes(p)}));
  const contrasts=[],corr=[];
  if(cov)for(let i=0;i<n;i++)for(let j=0;j<i;j++){
    const rho=cov[i][j]/Math.sqrt(cov[i][i]*cov[j][j]);
    if(Math.abs(rho)>.95)corr.push({a:params[i].label,b:params[j].label,rho});
  }
  if(corr.length)warnings.push('Strong parameter correlation |ρ| > 0.95 '+corr.slice(0,4).map(p=>p.a+' / '+p.b+' ('+p.rho.toFixed(3)+')').join(', '));
  if(!cov)warnings.push('No standard errors or intervals reported for this run. ');
  if(stats.some(p=>p.se&&(p.lower<p.low||p.upper>p.high)))warnings.push('A linearized interval crosses a physical bound. Cross-check with a simpler model or independent replicates. ');
  if(items.length>1&&!params.some(p=>p.mode==='shared'&&datasets.filter(d=>d[p.k]===p||d.terms[p.j]?.[p.k]===p).length>1))
    warnings.push('No free parameters are shared across spectra. Spectra are fitted independently within the same objective. ');
  const spectra=datasets.map((d,i)=>{
    const {x,y,scale,tag}=d,{model,bg,r}=cur.blocks[i],get=p=>val(p,v),G=get(d.G);
    let ss=0,dd=0,total=0,mean=y.reduce((s,z)=>s+z,0)/y.length;
    const residual=r.map((z,k)=>{ss+=z*z;if(k)dd+=(z-r[k-1])**2;total+=(y[k]-mean)**2;return z*scale;});
    const dw=ss?dd/ss:NaN;
    if(dw<1.3||dw>2.7){
      if(dw<.5||dw>3.5)warnings.push(tag+'Strong residual correlation. Even with high R², describe only peak positions and envelopes. Systematic errors in line shape, window or preprocessing may exceed statistical errors. Check different backgrounds and repeat measurements. ');
      warnings.push(tag+'Residuals show serial structure. Check missing peaks, background and line shape. Intervals exclude model bias. ');
      let best=0,lo=0,hi=0,sum=0,start=0;
      for(let k=0;k<x.length;k++){
        if(k&&residual[k]*residual[k-1]<=0){start=k;sum=0;}
        sum+=residual[k];
        if(k-start>=4&&Math.abs(sum)>Math.abs(best)){best=sum;lo=start;hi=k;}
      }
      if(best)warnings.push(tag+x[lo].toFixed(2)+'–'+x[hi].toFixed(2)+' eV: '+(hi-lo+1)+' consecutive same-sign residuals; model biased '+(best>0?'lower':'higher')+'. This region is flagged by cumulative absolute residuals, not assigned to a new chemical state. ');
    }
    if(o.lag>0&&x.some((z,k)=>k>0&&Math.abs((z-x[k-1])*(x.length-1)/(d.hi-d.lo)-1)>.1))
       warnings.push(tag+'Sampling intervals differ from the mean by over 10%. HAC lag counts points rather than eV; cross-check. ');
    if(d.C&&d.hi-d.lo<2*Math.sqrt(get(d.C)/o.cp))warnings.push(tag+'Short window. Tougaard long-range losses depend on endpoints and extension. Do not interpret B or C as material constants. ');
    if(Math.min(...bg)<-d.span*.01)warnings.push(tag+'Background extends into negative intensities. Check baseline, intensity zero and extension. ');
    const components=d.terms.map((t,j)=>{
      const e=get(t.e),a=get(t.a),g=get(t.g),amp=get(t.amp),split=t.split?get(t.split):0;
      const ratio=split?get(t.ratio):null,g2=split?get(t.g2):null;
      const effective=t.Gi?get(t.Gi):G;
      const primary=jShape(x,dsKernel(g,a,effective,true),e,amp),mate=split?jShape(x,dsKernel(g2,a,effective,true),e+split,amp/ratio):null;
      if(!finite(primary.w)||mate&&!finite(mate.w)||e+split>d.hi)warnings.push(tag+'Component '+(j+1)+' is near the window edge; line shape may be truncated. ');
      if(primary.w<4*(d.hi-d.lo)/(x.length-1))warnings.push(tag+'Component '+(j+1)+' has fewer than about 4 sampling intervals across its FWHM. ');
      const ref=datasets[0].terms[j];
      if(i&&ref&&!ref.extra&&!t.extra&&!!ref.split===!!t.split&&ref.e!==t.e){
        const u=t.e.index,w=ref.e.index;
        const variance=cov&&u>=0&&w>=0?cov[u][u]+cov[w][w]-2*cov[u][w]:null;
        contrasts.push({i,j,...ci(e-get(ref.e),variance)});
      }
      return {e,g,a,amp,split,ratio,g2,primary,mate,extra:t.extra,tieG:t.tieG,effective};
    });
    for(let j=1;j<components.length;j++)if((components[j].e-components[j-1].e)*(items[i].terms[j].e-items[i].terms[j-1].e)<0)
       warnings.push(tag+'Fitted peak order changed. Verify component correspondence. ');
    return {x,y,scale,G,K:d.K?get(d.K):null,B:d.B?get(d.B):null,C:d.C?get(d.C):null,off:get(d.off),slope:d.slope?get(d.slope):null,
      components,residual,model,bg,r2:1-ss*scale*scale/total,rmse:scale*Math.sqrt(ss/x.length),dw};
  });
  return {spectra,stats,contrasts,cov,corr,info,trials,selected:best.id,range,near,df,N,n,condition,converged,iter,initial,loss:cur.loss,warnings,o};
}
