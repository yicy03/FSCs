// Lawson-Hanson active set on the normalized Gram matrix (<= 8 columns).
// Re-test primal/dual feasibility. Never accept a capped, unresolved iterate.
function areaNNLS(gram,rhs){
  const n=rhs.length,s=gram.map((r,i)=>Math.sqrt(r[i]));
  if(s.some(x=>!(x>0&&Number.isFinite(x))))throw Error('空峰形列，请核对采样和中心。');
  const A=gram.map((r,i)=>r.map((a,j)=>a/s[i]/s[j])),b=rhs.map((a,i)=>a/s[i]);
  const tol=2e-12*Math.max(...b.map(Math.abs)),zero=()=>Array(n).fill(0);
  const grad=(x,i)=>b[i]-A[i].reduce((v,a,j)=>v+a*x[j],0);
  const valid=x=>x&&x.every((v,i)=>v>=0&&Number.isFinite(v)&&(v?Math.abs(grad(x,i))<=tol:grad(x,i)<=tol));
  function reduced(mask){
    const ids=b.map((_,i)=>i).filter(i=>mask&(1<<i)),m=ids.length;
    const R=ids.map(i=>[...ids.map(j=>A[i][j]),b[i]]),z=zero();
    for(let i=0;i<m;i++){
      let k=i;
      for(let j=i+1;j<m;j++)if(Math.abs(R[j][i])>Math.abs(R[k][i]))k=j;
      [R[i],R[k]]=[R[k],R[i]];
      if(Math.abs(R[i][i])<1e-14)return null;
      for(let j=i+1;j<m;j++){
        const t=R[j][i]/R[i][i];
        for(let h=i;h<=m;h++)R[j][h]-=t*R[i][h];
      }
    }
    for(let i=m-1;i>=0;i--){
      let v=R[i][m];
      for(let j=i+1;j<m;j++)v-=R[i][j]*z[ids[j]];
      z[ids[i]]=v/R[i][i];
    }
    return z;
  }
  const unscale=x=>x.map((v,i)=>v/s[i]);
  let x=zero(),mask=0;
  outer:for(let step=0;step<4*n*n;step++){
    let best=tol,k=-1;
    for(let i=0;i<n;i++)if(!(mask&(1<<i))){
      const g=grad(x,i);if(g>best){best=g;k=i;}
    }
    if(k<0){if(valid(x))return unscale(x);break;}
    mask|=1<<k;
    while(mask){
      const z=reduced(mask);
      if(!z)break outer;
      let a=1,hit=-1;
      for(let i=0;i<n;i++)if((mask&(1<<i))&&z[i]<=0){
        const v=x[i]?x[i]/(x[i]-z[i]):0;
        if(v<=a){hit=i;a=v;}
      }
      if(hit<0){x=z;break;}
      x=x.map((v,i)=>Math.max(0,v+a*(z[i]-v)));
      x[hit]=0;mask&=~(1<<hit);
    }
  }
  for(let m=0;m<1<<n;m++){const z=reduced(m);if(valid(z))return unscale(z);}
  throw Error('非负面积解未通过最优性检查，组分可能近乎重合，请减少峰数。');
}
function isAugerName(name){
  return /(?:KLL|KLM|LVV|LMM|MNN|MVV|NOO|Auger|俄歇)/i.test(String(name).replace(/[ _-]/g,''));
}
function countsQA(trace,residual,k,notes){
  if(!trace.counts)return {};
  const y=trace.y;
  if(!y||!y.every(v=>Number.isSafeInteger(v)&&v>=0)||trace.corrected||y.length<=k){
    notes.push('泊松诊断仅用于未校正非负整数计数，本谱停用。');return {};
  }
  const normalized=residual.map((v,i)=>v/Math.sqrt(Math.max(1,y[i])));
  notes.push('χ²ν 使用观测计数作近似方差，背景按给定值处理，未改变拟合权重。低计数、平均、平滑或相关数据不适合据此判定拟合优度。');
  return {normalized,chi2:normalized.reduce((s,r)=>s+r*r,0)/(y.length-k)};
}
