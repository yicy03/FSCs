/* Positive Stokes spectra. Keep the same descending storage order as IRCompare,
   but render Raman axes in increasing order. No IR preprocessing or IR rules. */
const Raman=(()=>{
  const citation="J. Álvarez-García, V. Izquierdo-Roca & A. Pérez-Rodríguez, Advanced Characterization Techniques for Thin Film Solar Cells (2011), Ch. 14, pp. 365–383.";
  const families=()=>({pv:L("Thin-film PV · all candidates","薄膜光伏 · 全部候选"),
    si:L("Silicon","硅薄膜"),cis:L("Chalcopyrites and alloys","黄铜矿及其合金"),te:"CdTe / Te",mo:"MoS₂",ga:"GaAs:N",
    mol:L("Selected molecular modes","部分分子振动"),none:L("Peaks only","仅寻峰")});
  // Numbers are examples in chapter 14, not universal fingerprints. Intervals
  // below are alloy end members, not tolerance bands or composition fits.
  const library=()=>[
    ["si","cSi",520,"c-Si / μc-Si",381,L("Check a possible crystalline Si substrate.","需排除晶硅衬底贡献。")],
    ["si","aSi",480,"a-Si",381,L("Look for a broad band. A narrow line alone is insufficient.","应为宽带，单一窄峰不足以支持非晶硅。")],
    ["cis","ovc",153,"CuIn₃Se₅ · OVC",375,L("Look for a low-side shoulder of CuInSe₂. Unresolved shoulders may not be detected.","核对 CuInSe₂ 低频侧的有序空位相肩峰，未分辨肩峰可能漏检。")],
    ["cis","se",173,"CuInSe₂ · A₁",375,L("Check secondary phases and alloying.","核对二次相与合金化。")],
    ["cis","gse",183,"CuGaSe₂ · A₁",378,""],
    ["cis","s",290,"CuInS₂ · A₁",374,""],
    ["cis","gs",310,"CuGaS₂ · A₁",378,""],
    ["te","teE",123,"Te · E",376,L("Check the companion near 141 cm⁻¹.","核对 141 cm⁻¹ 附近伴峰。")],
    ["te","teA",141,"Te · A₁",376,L("Overlaps CdTe TO. Check Te E near 123.","与 CdTe TO 重叠，核对 123 附近的 Te E。")],
    ["te","cdTO",141,"CdTe · TO",376,L("Overlaps Te A₁. Check CdTe LO near 167.","与 Te A₁ 重叠，核对 167 附近的 CdTe LO。")],
    ["te","cdLO",167,"CdTe · LO",376,L("Check the shared line near 141 cm⁻¹.","核对 141 cm⁻¹ 附近的重叠峰。")],
    ["mo","mo1",380,"MoS₂ · 1",376,L("Check the pair near 380 and 410.","核对 380 和 410 附近的双峰。")],
    ["mo","mo2",410,"MoS₂ · 2",376,L("Check the pair near 380 and 410.","核对 380 和 410 附近的双峰。")],
    ["ga","nGa",475,"GaAs:N · LVM",377,L("Requires a GaAs host and independent evidence for N.","需明确 GaAs 基体并独立核对氮元素。")]
  ].map(([family,id,wn,name,page,caution])=>({family,id,wn,name,source:"Ch. 14.5 · p. "+page,caution}));
  const num=(v,d=2)=>Number.isFinite(v)?v.toFixed(d):"—";
  const signed=v=>Number.isFinite(v)?(v>0?"+":"")+num(v):"—";
  const unit="Raman intensity (a.u.)";
  function parse(input,name,axis="shift",laser=null) {
    const source=input.replace(/^\uFEFF/,""), dx=/\.(dx|jdx|jcm)$/i.test(name)||/^##XYDATA=/mi.test(source);
    const first=source.split(/\r?\n/).slice(0,40);
    const header=key=>(source.match(new RegExp("^##"+key+"\\s*=\\s*([^\\r\\n$]+)","im"))?.[1]||"").trim();
    const labels=first.filter(line=>/shift|wave|intens|counts|拉曼|强度|波长|nm\b|cm[-⁻^]|%T|transmit|absorb/i.test(line) &&
      !/^\s*[+-]?\d|laser|excitation|激发|激光/i.test(line));
    const xunit=dx?header("XUNITS"):labels.map(s=>s.replace(/^#\s*/,"").split(/[,;\t]/)[0]).join(" ");
    if (/absorbance|%(\s*)T\b|transmit|reflectance|infrared|透过率|吸光度/i.test(dx?[header("YUNITS"),header("YLABEL"),header("DATA TYPE")].join(" "):labels.join(" ")))
      throw Error(L("Expected Raman intensity, not an IR signal.","请输入拉曼强度，检测到红外信号单位。"));
    const nm=/\bnm\b|nanomet|波长|wavelength/i.test(xunit), shift=/cm\s*[-⁻^]|1\/cm|raman\s*shift|拉曼位移/i.test(xunit);
    if ((dx && xunit && !nm && !shift) || /micro|[µμ]m|\bum\b|eV\b|THz\b|pixel/i.test(xunit) ||
        (nm && axis!=="nm") || (shift && axis==="nm"))
      throw Error(L("Check the axis. Choose Raman shift in cm⁻¹ or scattered wavelength in nm.","请核对输入横轴。仅支持拉曼位移 cm⁻¹ 或散射波长 nm。"));
    if (axis==="nm" && !(Number.isFinite(laser) && laser>0)) throw Error(L("Enter the excitation wavelength in nm.","请填写激发波长（nm）。"));
    let raw;
    if (dx) {
      // The shared IR reader automatically inverts a WAVELENGTH label as µm.
      raw=parseSpectrum(source.replace(/^\s*##XUNITS\s*=.*$/im,"##XUNITS=1/CM"),name);
      if (axis==="nm") raw.y.resolution=null;
    } else {
      const rows=[];
      for (const line of source.split(/\r?\n/)) {
        const s=line.trim().replaceAll('"',"");
        if (!s || /^[#%]/.test(s)) continue;
        if (!/^[+-]?(?:\d|\.\d)/.test(s) && !rows.length && !/^(?:[,;]|nan\b|inf)/i.test(s)) continue;
        const parts=s.split(/[,;]/.test(s)?/\s*[,;]\s*/:/\s+/);
        if (parts.length!==2 || parts.some(v=>!v || !Number.isFinite(Number(v)) || !/^[+.\deE-]+$/.test(v)))
          throw Error(L("Use exactly two numeric columns per file. Check missing or extra values.","每个文件须为两列数字，请检查缺失值和多余列。"));
        rows.push(parts.join(","));
      }
      raw=parseSpectrum(rows.join("\n"),name);
    }
    if (axis==="nm") raw.x=raw.x.map(v=>v>0?1e7*(1/laser-1/v):NaN);
    if (raw.x.length<5 || raw.x.some((v,i)=>!Number.isFinite(v)||v<0||(i>0 && raw.x[i-1]<=v))||raw.y.some(v=>!Number.isFinite(v)))
      throw Error(L("Need ≥5 distinct, nonnegative Stokes shifts with finite intensities. Check the laser and duplicates.","需要至少 5 个不重复的非负斯托克斯位移和有效强度。请核对激光波长及重复数据。"));
    return {...raw,yUnits:raw.yUnits||"Intensity (a.u.)",axis,laser:axis==="nm"?laser:null,declared:!!(nm||shift)};
  }

  // Asymmetric least squares on a contiguous segment. Banded LDLᵀ for
  // W + λ D₂ᵀD₂, with a second difference on the sample index. O(n) per pass.
  function baseline(y) {
    const n=y.length, k=1e5;
    if(n<5) return y.map(()=>0);
    const d=new Float64Array(n),l=new Float64Array(n),m=new Float64Array(n);
    const z=new Float64Array(n),w=new Float64Array(n).fill(1);
    for (let pass=0;pass<10;pass++) {
      for (let i=0;i<n;i++) {
        const a=(i===0||i===n-1?1:i===1||i===n-2?5:6)*k+w[i];
        const b=(i===1||i===n-1?-2:-4)*k;
        if(i>1) m[i]=k/d[i-2];
        if(i) l[i]=(b-(i>1?k*l[i-1]:0))/d[i-1];
        d[i]=a-(i?l[i]*l[i]*d[i-1]:0)-m[i]*k;
        z[i]=w[i]*y[i]-(i?l[i]*z[i-1]:0)-(i>1?m[i]*z[i-2]:0);
      }
      for (let i=n-1;i>=0;i--) {
        z[i]=z[i]/d[i]-(i+1<n?l[i+1]*z[i+1]:0)-(i+2<n?m[i+2]*z[i+2]:0);
        w[i]=y[i]>z[i] ? .01 : .99;
      }
    }
    return z;
  }
  function detect(x,raw,opts) {
    const gaps=IRFigure.gapsFor(x), y=raw.slice(), segments=[];
    let start=0;
    for (const end of [...gaps,x.length-1]) {
      if (opts.baseline) {
        const base=baseline(raw.slice(start,end+1));
        for (let j=start;j<=end;j++) y[j]-=base[j-start];
      }
      segments.push([start,end]);
      start=end+1;
    }
    const [bottom,top]=limits(y), span=top-bottom;
    if (!Number.isFinite(span)) throw Error(L("Invalid intensity range.","信号范围无效。"));
    const peaks=[], min=Math.max(1e-9*Math.max(Math.abs(top),Math.abs(bottom)),span*opts.prom/100);
    if (span<=Math.max(...limits(raw).map(Math.abs))*1e-8) return {y,gaps,peaks};
    for (const [lo,hi] of segments) {
      const noise=estimateNoise(y.slice(lo,hi+1)), floor=Math.max(min,4*noise);
      for(let i=lo+1;i<hi;i++) {
        if(y[i]<=y[i-1]) continue;
        let end=i;
        while(end<hi && y[end+1]===y[i]) end++;
        if(end===hi || y[end+1]>y[i]) {i=end; continue;}
        const index=Math.floor((i+end)/2), h=y[i];
        // Prominence bases and half-prominence crossings never bridge gaps.
        function base(j,dir) {
          let low=h;
          for(;j>=lo && j<=hi && y[j]<=h;j+=dir) low=Math.min(low,y[j]);
          return low;
        }
        const prominence=h-Math.max(base(i-1,-1),base(end+1,1));
        if(prominence>=floor && prominence>0) {
          const half=h-prominence/2;
          function cross(j,dir) {
            while(j>=lo && j<=hi && y[j]>half) j+=dir;
            if(j<lo||j>hi) return null;
            return x[j]+(x[j-dir]-x[j])*(half-y[j])/(y[j-dir]-y[j]);
          }
          const left=cross(i,-1),right=cross(end,1),wn=x[index];
          const width=left===null||right===null?null:left-right;
          const step=Math.max(x[index-1]-wn,wn-x[index+1]);
          const spike=width!==null && width<1.6*step;
          peaks.push({index,wavenumber:wn,intensity:h,relative:(h-bottom)/span,prominence,width,step,
            // Flat maxima can be visible and label-worthy while their exact
            // position remains unsuitable for quantitative peak tracking.
            aboveNoise:prominence>=8*noise&&!spike,spike,flat:end!==i});
        }
        i=end;
      }
    }
    const truncated=peaks.length>150;
    if (truncated) {peaks.sort((a,b)=>b.prominence-a.prominence);peaks.length=150;}
    peaks.sort((a,b)=>a.index-b.index);
    return {y,gaps,peaks,truncated};
  }

  function analyze(raw,opts) {
    const {x}=raw, {y,gaps,peaks,truncated}=detect(x,raw.y,opts);
    const lib=library().filter(e=>opts.family==="pv" || opts.family===e.family);
    const resolution=Math.max(opts.resolution,raw.y.resolution||0);
    const notes=[];
    if (raw.axis==="nm") notes.push(L("Converted from nm, laser ","由散射波长换算，激光 ")+raw.laser+" nm");
    if (!raw.declared) notes.push(L("Axis unit selected manually. Verify input.","横轴单位由用户选择，请核对。"));
    if (opts.baseline) notes.push(L("AsLS baseline · index spacing","AsLS 基线 · 按采样序号")+" · λ 10⁵, p 0.01");
    if (gaps.size) notes.push(L("Large gaps excluded","已跳过大采样缺口"));
    if (truncated) notes.push(L("Limited to 150 most prominent peaks","仅保留突出度最高的 150 个峰"));
    for (const p of peaks) {
      const wn=p.wavenumber;
      p.candidates=lib.filter(z=>Math.abs(z.wn-wn)<=opts.tol)
        .map(z=>({...z,delta:wn-z.wn})).sort((a,b)=>Math.abs(a.delta)-Math.abs(b.delta));
      if (opts.family==="mol") {
        // Restrict molecular matches to groups with explicit Raman evidence.
        const ids=new Set();
        for (const {group:g} of lookup(wn,"raman",peaks.map(t=>t.wavenumber))) {
          if (!(g.raman_mode||g.spectrum==="raman") || ids.has(g.id)) continue;
          ids.add(g.id);
          p.candidates.push({id:g.id,name:tr(g.name),source:"Mayo · Ch. 12",family:"mol"});
        }
      }
      if (["pv","cis"].includes(opts.family)) {
        for (const [low,high,id,name] of [[173,183,"cigs","Cu(In,Ga)Se₂"],[290,310,"cigss","Cu(In,Ga)S₂"]]) {
          if (wn>=low && wn<=high) p.candidates.push({name:name+" · A₁",id,family:"cis",source:"p. 378",
            caution:L("Within end-member interval. Composition needs calibration.","落在端元区间，定量组分需要标定。")});
        }
      }
      p.quality=p.spike?L("Under-sampled or isolated spike","采样不足或孤立尖刺"):
        p.flat?L("Flat top. Check saturation.","平顶，检查饱和"):!p.aboveNoise?L("Weak","弱峰"):
        !Number.isFinite(p.width)?L("Width unavailable","峰宽不可用"):
        resolution && p.width<resolution?L("Narrower than resolution","窄于分辨率"):"";
      p.groups=p.candidates.map(c=>c.id);
    }
    const insights=[];
    const has=id=>peaks.some(p=>!p.quality && p.groups.includes(id));
    if (has("teA") || has("cdTO")) insights.push(L("141 cm⁻¹ is shared by Te A₁ and CdTe TO. Check 123 (Te) and 167 (CdTe LO).",
      "141 cm⁻¹ 可来自 Te A₁ 或 CdTe TO，请核对 123（Te）与 167（CdTe LO）附近的峰。")+" · p. 376");
    if (has("mo1") && has("mo2") && peaks.some(a=>!a.quality && a.groups.includes("mo1") && peaks.some(b=>b!==a&&!b.quality&&b.groups.includes("mo2"))))
      insights.push(L("Two bands are consistent with MoS₂. Check the Mo back contact and sample depth.",
        "双峰与 MoS₂ 相符，请结合钼背接触和取样深度复核。")+" · p. 376");
    if (has("se")||has("s")||has("cigs")||has("cigss"))
      insights.push(L("Ga substitution can shift A₁ between end members. In CuIn(S,Se)₂ check distinct Se-like and S-like modes before tracking.",
        "Ga 取代可使 A₁ 在端元频率之间移动。CuIn(S,Se)₂ 需区分类 Se 与类 S 两支模式再追踪。")+" · pp. 378–379");
    if (has("cSi")||has("aSi")) insights.push(L("Check for a crystalline Si substrate near 520 and a broad amorphous contribution near 480. Peak heights do not measure phase fractions.",
      "核对 520 附近的晶硅衬底与 480 附近的非晶宽带。相分数不能直接用峰高计算。")+" · pp. 381–382");
    if (peaks.some(p=>p.quality)) insights.push(L("Check weak, flat or unresolved peaks with a repeat scan. Isolated spikes may be artifacts.",
      "请复测弱峰、平顶峰及分辨不足的窄峰，孤立尖刺可能是伪峰。"));
    if (!peaks.length) insights.push(L("No peak passed the prominence and noise criteria. Check coverage, background and sampling.","没有通过突出度和噪声阈值的峰，请核对区间、背景和采样。"));
    return {spectrumX:x,spectrumY:y,gaps,peaks,n_peaks:peaks.length,prepNotes:notes,insights,resolution,findings:[]};
  }
  function signal(item,scale="processed") {
    const r=item.result, x=r.spectrumX;
    let y=scale==="original"?item.raw.y:r.spectrumY;
    if (scale==="unit") {
      const [lo,hi]=limits(y);
      if (!(hi>lo)) throw Error(L("Constant trace cannot be normalized.","恒定信号无法归一化。"));
      y=y.map(v=>(v-lo)/(hi-lo));
    }
    return {x,y,unit:scale==="unit"?"Normalized intensity":unit,gaps:r.gaps,trough:false,
      peaks:scale==="original"&&item.originalPeaks?item.originalPeaks:r.peaks};
  }
  function trace(item,normalized) {
    const t=signal(item,normalized?"unit":"processed");
    return {...t,resolution:item.result.resolution,step:quantile(steps(t.x),.5),
      peaks:t.peaks.map(p=>({...p,wn:p.wavenumber,weak:!!p.quality}))};
  }
  function explain(r,common) {
    const guard={
      "uncovered":L("Outside common coverage or across a gap.","超出共同覆盖区间或位于采样缺口。"),
      "weak":L("Low confidence or under-resolved. Repeat the scan.","信号弱、平顶或分辨不足，需复测。"),
      "ambiguous":L("Multiple plausible matches. Narrow the window.","配对存在歧义，请缩小窗口并复核。"),
      "check mode":L("Candidate modes conflict or overlap. Check phases and companion peaks.","候选模式冲突或重叠，先核对物相和伴峰。"),
      "within limit":L("Below the local screening limit.","未达到局部筛查阈值。"),
      "ref only":L("No target match. Check overlap, sensitivity and background.","目标谱未配对，先检查重叠、灵敏度与背景。"),
      "target only":L("No reference match. Check the matching window and background.","参照谱未配对，先检查匹配窗口和背景。")
    };
    if(guard[r.status]) return guard[r.status];
    if(common) return L("Similar offset across several lines. Verify the calibration standard first.","多个峰近似同步偏移，请先用标准样品核对波数校准。");
    const red=r.delta<0, ids=r.shared;
    const parts=[];
    if(!ids.length) parts.push(L("Position match only. Verify the same vibration.","仅按位置配对，需核实振动模式相同。"));
    if(ids.some(id=>["se","s","gse","gs","cigs","cigss"].includes(id)))
      parts.push(L("Check alloy composition, local order and stress. Compare other A₁ modes and an independent composition measurement.","检查合金组分、局域有序度与应力，结合其他 A₁ 模式及独立成分测量。"));
    else if(ids.includes("cSi")) parts.push(red?
      L("Si softening may reflect tension, local heating or confinement. Repeat at lower power and check asymmetry.","晶硅软化可能与拉应力、局部升温或声子限域有关。降低功率复测并检查不对称展宽。"):
      L("Check compression, temperature and the strain-free Si reference.","检查压应力、温度及无应力晶硅参考。"));
    else parts.push(red?
      L("Mode softening may reflect heating, tensile strain or a lower effective force constant. Repeat at lower power.","振动软化可能来自升温、拉伸应变或有效力常数降低，可降低激光功率复测。"):
      L("Mode hardening may reflect compression, cooling or stronger restoring forces. Check geometry and composition.","振动硬化可能来自压缩、降温或回复力增大，请核对测量几何与组成。"));
    if(r.target.width && r.ref.width && r.target.width>1.15*r.ref.width)
      parts.push(L("Broader line. Check resolution, overlap, disorder and confinement.","伴随展宽，应排查分辨率差异、峰重叠、无序及限域。"));
    return parts.join(" ");
  }
  function compare(a,b,opts) {
    const diff=IRCompare.difference(a,b);
    if (diff.x.length<2 || diff.gaps.size===diff.x.length-1) throw Error(L("No continuous shared interval.","两张谱没有连续的共同区间。"));
    const rows=IRCompare.pair(a,b,opts.windowSize,opts.floor);
    for(const r of rows) {
      const shared=r.shared||[];
      if (r.ref && r.target && !["ambiguous","weak"].includes(r.status) &&
          ((r.ref.groups.length && r.target.groups.length && !shared.length) ||
          (shared.includes("teA") && shared.includes("cdTO")) ||
          (shared.includes("aSi") && shared.includes("nGa")))) r.status="check mode";
      r.mode=(r.ref||r.target).candidates.filter(c=>shared.includes(c.id)).map(c=>c.name).join(" / ") || "—";
    }
    const moved=rows.filter(shifted), paired=rows.filter(r=>r.ref&&r.target).length;
    const mid=moved.length?quantile(moved.map(r=>r.delta).sort((a,b)=>a-b),.5):0;
    const similar=moved.filter(r=>Math.abs(r.delta-mid)<=Math.max(.15,r.threshold*.5));
    const offset=similar.length>=3 && similar.length>=paired*.65 && similar[0].ref.wn-similar.at(-1).ref.wn>=100?mid:null;
    for(const r of rows) r.note=explain(r,offset!==null&&similar.includes(r));
    const caution=(offset!==null?L("Possible common offset ","可能整体偏移 ")+signed(offset)+" cm⁻¹. ":"")+
      L("Δ = target − reference. No automatic alignment. Verify mode identity, laser power, temperature and calibration. Thresholds include local sampling and any specified resolution.",
        "Δ = 目标 − 参照，未自动对齐。请核对振动模式、激光功率、温度和仪器校准。阈值考虑局部采样与已填分辨率。");
    return {diff,rows,paired,moved:moved.length,offset,caution,windowSize:opts.windowSize,floor:opts.floor};
  }
  function stress(delta) {
    if(!Number.isFinite(delta)) throw Error(L("Enter a measured shift.","请输入实测峰位差。"));
    return -434*delta;
  }
  function fraction(ic,ia,gamma) {
    if(![ic,ia,gamma].every(Number.isFinite)||ic<0||ia<0||gamma<=0||!(ic+ia>0))
      throw Error(L("Enter nonnegative integrated areas with a positive sum and γ > 0.","积分面积须非负且总和为正，γ 须为正。"));
    return ic/(ic+gamma*ia);
  }
  return {citation,families,library,parse,analyze,signal,trace,compare,stress,fraction,num,signed,unit};
})();
