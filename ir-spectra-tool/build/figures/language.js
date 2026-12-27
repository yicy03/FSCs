// Translate controls and scientific terms. Keep the source wording of the
// evidence and citations available in both editions. Never alter user files.
let chinese=document.documentElement.lang==="zh-CN";
const L=(en,cn)=>chinese?cn:en;
const dictionary={
  "IR & Raman Interpretation":"IR 和 Raman 解析工具",
  "Infrared spectroscopy":"红外光谱解析","Raman spectroscopy":"拉曼光谱解析",
  "Functional groups, structural evidence and paired Raman":"官能团、结构证据与配对拉曼谱",
  "Vibrational modes, thin films and peak shifts":"振动模式、薄膜材料与峰位偏移",
  "Choose a method to start. Your data stay in this browser tab.":"请选择解析方式。导入数据保存在当前浏览器标签页内。",
  "Infrared & Raman Spectrum Interpreter":"红外与拉曼光谱解析工具",
  "Tsinghua University, Solar Energy Conversion and Storage Lab":"清华大学 · 太阳能转换与储存实验室",
  "Spectrum input":"导入谱图","Drop an IR spectrum here":"点击选择或拖入红外谱图",
  "JCAMP-DX (.dx / .jdx) or two-column CSV / text (wavenumber, intensity)":"支持 JCAMP-DX（.dx / .jdx）或双列 CSV / 文本（波数、强度）",
  "Choose the second-file role below for paired Raman or multiple IR spectra":"可在下方选择配对拉曼谱，或同时导入多张红外谱",
  "second file is":"第二个文件","the Raman spectrum":"配对拉曼谱","compare IR spectra":"多张红外谱对比",
  "structural-rule tolerance":"结构判据容差","Compare IR files":"导入多张红外谱","Comparison demo":"多谱示例",
  "load a demo spectrum":"单谱示例","reset":"重置","Publication figure":"期刊作图",
  "Analysis report":"分析报告","Sample report":"单谱报告","Comparison report":"对比报告",
  "missing C=C stretch":"C=C 伸缩峰缺失","transmission clipping":"透射信号截断","measurement type":"测量方式",
  "asymmetric stretch":"反对称伸缩","symmetric stretch":"对称伸缩","alkyl composition":"烷基组成",
  "alcohol overlap":"醇类谱带重叠","3300 cm^-1 band shape":"3300 cm⁻¹ 谱带形状",
  "Plot comparison":"绘制对比图","Plot this spectrum":"绘制单谱图",
  "Minimum IR peak prominence (% of signal span)":"最小峰突出度（信号全幅的 %）",
  "Auto %T → Absorbance":"自动将透过率转为吸光度","Rubberband baseline":"橡皮筋基线校正",
  "ATR depth correction":"ATR 穿透深度校正","Organometallic groups (Nakamoto)":"有机金属基团（Nakamoto）",
  "Expected functional groups (optional) — what the sample is known to contain":"预期官能团（可选）",
  "Tick what the sample contains. The tool":"勾选样品中预期存在的官能团，程序会","checks":"逐项核对",
  "each tick against the evidence; it never assumes a ticked group is there, and every conclusion outside the ticks is flagged for review.":"光谱证据。勾选不会改变判据，预期外的结论将标记为待复核。",
  "alkane":"烷烃","alcohol / phenol (O-H)":"醇 / 酚（O–H）","ether (C-O-C)":"醚（C–O–C）","ester":"酯","ketone":"酮","aldehyde":"醛",
  "carboxylic acid":"羧酸","amide":"酰胺","amine":"胺","anhydride":"酸酐","acid halide":"酰卤","nitrile (C#N)":"腈（C≡N）",
  "alkyne (C#C)":"炔烃（C≡C）","alkene (C=C)":"烯烃（C=C）","aromatic ring":"芳环","nitro (NO2)":"硝基（NO₂）",
  "carboxylate ion (-COO-)":"羧酸根（–COO⁻）","alkyl halide (C-X)":"卤代烷（C–X）","sulfur group (S-H / C-S / S=O)":"含硫基团",
  "phosphorus group (P=O / P-O-C)":"含磷基团","silicon group (Si-CH3 / Si-O-Si / Si-H)":"含硅基团",
  "IR comparison":"红外多谱对比","Reference":"参照谱","⇄ Swap":"⇄ 互换","Target":"目标谱","+ Add IR":"+ 添加红外谱",
  "View":"视图","Overlay":"叠加","Stacked":"层叠","Difference · target − reference":"差谱 · 目标谱减参照谱",
  "Scale":"强度标度","0–1 per trace":"逐谱归一化 0–1","Processed absorbance":"处理后吸光度","Region":"波数区间",
  "Full range":"全谱","X–H stretches":"X–H 伸缩","Double bonds":"双键区","Fingerprint":"指纹区","Custom":"自定义","Fit view":"恢复全图",
  "Scroll to zoom · drag to pan · double-click to reset · click a peak pair below to focus. Difference uses the two selected spectra only.":"滚轮缩放，拖动平移，双击复位。点击下方峰对可定位。差谱仅使用所选参照谱与目标谱。",
  "Match within ±":"匹配范围 ±","Flag shifts ≥":"位移阈值 ≥","Show":"筛选","All peaks":"全部峰","Red / blue shifts":"红移和蓝移",
  "Needs review":"待复核","Export shift CSV":"导出位移 CSV","Reference → target":"参照 → 目标","Screen":"判定",
  "Possible mode":"可能的振动模式","Physical interpretation & checks":"可能的物理机制与复核建议",
  "How to interpret shifts and difference spectra":"如何理解峰位移动与差谱",
  "Δ = target − reference. A negative value is a red shift. The local oscillator approximation gives ν̃ ∝ √(k/μ). At fixed reduced mass, a smaller effective force constant lowers the frequency. Isotope substitution changes μ. Coupled modes and changes in overlapping intensities can move an apparent maximum.":"位移 Δ = 目标峰位 − 参照峰位，负值为红移。局部振子近似下，ν̃ ∝ √(k/μ)。约化质量不变时，力常数越小，振动频率越低。同位素替换、振动耦合和重叠峰强度变化也会影响峰位。",
  "Peaks are paired once, in order, using proximity, width and shared assignments. The screening limit is at least the larger local sampling step and declared resolution. Check comparable samples, phase, temperature, calibration and replicate precision. Different molecules may have different vibrations in the same region.":"依据峰位、宽度和共同归属，按顺序一对一配峰。筛查阈值考虑两条谱的局部采样间隔和标称分辨率。请核对物相、温度、校准及重复性。不同分子在相近波数处可能对应不同振动。",
  "The difference uses linear interpolation over common data only. Positive means higher target signal at that wavenumber. A shift can give positive and negative lobes. Independent scaling can alter apparent heights. Avoid quantitative conclusions from scaled traces.":"差谱仅在共同覆盖区间做线性插值。正值表示目标谱信号更高。位移可能产生一正一负的差峰。逐谱归一化会影响相对峰高，请勿据此定量。",
  "Inspect IR spectrum":"单谱解析","Absorbance spectrum":"吸光度谱","Transmittance spectrum (%T)":"透过率谱（%T）",
  "Expected functional groups — checked against the evidence":"预期官能团核对","Structural findings":"结构推断","Band assignments":"谱带归属",
  "Review peak":"复核峰位","Analyst annotation":"人工批注","Save annotation":"保存批注","Export peak CSV":"导出峰表 CSV",
  "Primary assignments":"主要归属","Also possible":"其他可能","Region walkthrough (high → low wavenumber)":"分区解析（高波数 → 低波数）",
  "Quick reference — every band range in the knowledge base":"谱带范围速查","Show the table (group · vibration · range · intensity key)":"展开官能团、振动、范围与强度表",
  "Runs entirely in your browser — no data leaves this page.":"全部在本地浏览器中运行，数据不会上传。",
  "Assignment":"归属","assignment":"归属","Group":"基团","Vibration":"振动方式","Range cm-1":"范围 cm⁻¹","Key":"强度","Source":"来源",
  "stretch":"伸缩","bend":"弯曲","shape":"峰形","rel":"相对强度","no reliable assignment":"无可靠归属","unassigned":"未归属",
  "no bands in this region":"本区间无谱带","Band pattern":"多峰证据","(low confidence)":"（低置信度）","(medium confidence)":"（中置信度）",
  "(high confidence)":"（高置信度）","(advisory confidence)":"（提示）","[expected]":"[符合预期]","[not expected - review]":"[预期外，待复核]",
  "carbonyl type":"羰基类型","acyl environment":"酰基环境","aromatic substitution":"芳环取代方式","aromatic ring skeleton":"芳环骨架",
  "organic vs inorganic":"有机与无机特征","hybridisation":"杂化方式","alkene substitution":"烯烃取代方式","alkene":"烯烃","methyl position":"甲基位置",
  "ring mode overlap":"芳环振动重叠","assignment limit":"归属限制","family evidence":"类别证据","overtone check":"倍频复核",
  "within limit":"阈值内","blue":"蓝移","red":"红移","ambiguous":"配对歧义","weak":"弱峰","check mode":"核对振动模式",
  "uncovered":"未覆盖","ref only":"仅参照谱","target only":"仅目标谱","C=O region":"C=O 区","Amide I":"酰胺 I","C≡N region":"C≡N 区",
  "O–H / N–H region":"O–H / N–H 区","C–H region":"C–H 区","C=C / ring":"C=C / 环振动","Ester C–O":"酯 C–O","Unassigned":"未归属"
};
const groupNames={
  ch_sp3:"sp³ C–H 伸缩",ch_sp2:"sp² C–H 伸缩",ch_sp:"sp C–H 伸缩",ch_olefin_terminal:"端烯 C–H",ch_olefin_nonterminal:"非端烯 C–H",
  ch3_deform:"甲基变形",ch2_rock:"亚甲基摇摆",cc_stretch:"C=C 伸缩",oop_vinylidene:"偏二取代烯面外弯曲",oop_vinyl_terminal:"端乙烯基面外弯曲",
  oop_vinyl_trans:"乙烯基反式面外弯曲",oop_trans:"反式面外弯曲",oop_cis:"顺式面外弯曲",oop_cis_arom:"顺式烯或芳环面外弯曲",arom_ring:"芳环骨架伸缩",
  arom_pucker:"芳环翘曲",arom_sumtone:"芳环组合频带",arom_v6b:"芳环 ν6b",cc_triple:"C≡C 伸缩",cc_triple_bend:"炔基弯曲",nitrile:"腈基 C≡N",
  isonitrile:"异腈",thiocyanate:"硫氰酸酯",nitrile_oxide:"腈氧化物",cyanide_ion:"氰离子",allene:"丙二烯基团",ketene:"烯酮",
  oh_stretch:"O–H 伸缩",oh_bend:"O–H 弯曲",oh_oop:"O–H 面外弯曲",acid_oh_oop:"羧酸 O–H 面外弯曲",acid_2600:"羧酸缔合带",
  nh_stretch:"N–H 伸缩",nh2_scissor:"NH₂ 剪式弯曲",nh2_wag:"NH₂ 摇摆",nh_bend_secondary:"仲胺 N–H 弯曲",carbonyl:"羰基 C=O 伸缩",
  amide_I:"酰胺 I 带",amide_II:"酰胺 II 带",carboxylate:"羧酸根反对称伸缩",carboxylate_sym:"羧酸根对称伸缩",ether:"醚 C–O–C",
  epoxide:"环氧基",eo_adduct:"环氧乙烷加成物",ester_co:"酯 C–O",anhydride_co:"酸酐 C–O",peroxide:"过氧化物",nitro_asym:"硝基反对称伸缩",
  nitro_sym:"硝基对称伸缩",nitroso:"亚硝基",nitrite:"亚硝酸酯",nitrosoamine:"亚硝胺",silane:"硅烷",sime_me:"硅甲基",sime_rock:"硅甲基摇摆",
  siloxane:"硅氧烷",ph:"P–H",po:"P=O",po_c:"P–O–C",po_op:"P–O–P",sh:"S–H",cs:"C–S",ss:"S–S",so:"S=O",
  sulfonamide_nh2_bend:"磺酰胺 NH₂ 弯曲",so2_asym:"SO₂ 反对称伸缩",so2_sym:"SO₂ 对称伸缩",cf:"C–F",ccl:"C–Cl",cbr:"C–Br",ci:"C–I",
  aldehyde_CH:"醛基 C–H",co2_background:"二氧化碳背景",imine:"亚胺",heteroaromatic:"杂芳环",methyl_branch:"甲基支链",water_artifact:"水干扰",
  arom_1H:"芳环孤立氢",isocyanate:"异氰酸酯",isothiocyanate:"异硫氰酸酯",azide:"叠氮基",diazo:"重氮基",carbodiimide:"碳二亚胺",
  ketene_imine:"烯酮亚胺",oop_arom_5H:"芳环五邻氢面外弯曲",oop_arom_4H:"芳环四邻氢面外弯曲",oop_arom_2H:"芳环二邻氢面外弯曲",
  bh:"B–H",alcohol_co:"醇 C–O",oop_overtone:"面外弯曲倍频",oop_trisub:"三取代烯面外弯曲",cyclopropyl_ch:"环丙基 C–H",
  bohlmann_ch:"Bohlmann 峰",arom_v12_raman:"芳环 ν12 拉曼",m_co_terminal:"端基金属羰基",m_co_bridging:"桥联金属羰基",m_h_stretch:"金属–氢伸缩",
  m_olefin_pi:"金属与烯烃 π 配位",m_cp_ring:"金属与环戊二烯基",m_c_stretch:"金属–碳伸缩",m_x_stretch:"金属–卤素伸缩"
};
for (const g of KB.groups) if (groupNames[g.id]) dictionary[g.name]=groupNames[g.id];
const tr=s=>chinese && Object.hasOwn(dictionary,s)?dictionary[s]:s;
const staticCopy=[];
function localize(root,remember=false) {
  const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node=walk.currentNode, key=node.data.trim().replace(/\s+/g," ");
    if (!key || !Object.hasOwn(dictionary,key)) continue;
    const original=node.data, translated=original.replace(original.trim(),dictionary[key]);
    if (remember) staticCopy.push({node,original,translated});
    node.data=chinese?translated:original;
  }
}
function changeLanguage(cn) {
  chinese=cn;
  document.documentElement.lang=cn?"zh-CN":"en";
  document.title=tr("IR & Raman Interpretation");
  for (const {node,original,translated} of staticCopy) node.data=cn?translated:original;
  $("langCN").classList.toggle("ghost",!cn);
  $("langEN").classList.toggle("ghost",cn);
  $("langCN").setAttribute("aria-pressed",cn);
  $("langEN").setAttribute("aria-pressed",!cn);
  renderReference();
  localize($("refTable"));
  if (state.result) {
    const selected=$("reviewBand").value, draft=$("reviewText").value;
    render();
    $("reviewBand").value=selected; readReview(); $("reviewText").value=draft;
  }
}

function shiftNoteCN(r) {
  const notes={
    uncovered:"超出两条谱共同覆盖区间或位于数据缺口。",
    "ref only":"未找到配对峰，请先核对信号、阈值和谱峰重叠情况。",
    "target only":"未找到配对峰，请先核对信号、阈值和谱峰重叠情况。",
    ambiguous:"存在多个可能的配对峰，建议缩小匹配窗口或进一步分辨重叠峰。",
    weak:"信号偏弱，建议通过重复测量核对位移。",
    "check mode":(r.target?.coupled || r.ref?.coupled ? "可能存在振动耦合或峰重叠。" : "两峰归属不同。")+"请确认振动模式相同后再解释位移。",
    "within limit":"未达到筛查阈值，暂不判定位移。"
  };
  if (notes[r.status]) return notes[r.status];
  if (r.note.includes("calibration")) return "多个相距较远的峰同步移动，请先用标准样品核对波数校准。";
  const red=r.status==="red";
  if (r.mode==="O–H / N–H region")
    return (red?"氢键增强可能降低伸缩力常数。":"氢键减弱或游离 X–H 占比升高可能使频率增大。")+
      (r.note.includes("wider")?"展宽可能反映多种氢键环境。":r.note.includes("narrower")?"峰变窄可能反映局部环境更均一。":"")+
      (r.note.includes("C=O")?"羰基峰同向移动，建议通过稀释或升温检验缔合。":"请核对含水量、浓度与温度。");
  if (["Amide I","C=O region"].includes(r.mode))
    return (red?"若归属为 C=O，共轭或羰基氧参与氢键均可能降低有效键级。":"共轭减弱、氢键减弱或环张力增大可能使羰基峰蓝移。")+
      (r.note.includes("parallel")?"X–H 峰同向移动，可通过稀释检验氢键。":"请核对化学类别、溶剂和配位状态。")+
      (r.mode==="Amide I"?"请考虑酰胺耦合及适用时的二级结构变化。":"");
  return {"C≡N region":"局部电场、配位或溶剂化可能改变腈基伸缩频率，请核对三键峰重叠。",
    "C=C / ring":"共轭和取代基效应可能改变键级与振动耦合，请核对其他环振动。",
    "C–H region":"请核对分子堆积、构象及亚甲基与甲基伸缩的相对贡献。",
    "Ester C–O":"C–O 伸缩可能与骨架振动耦合，请核对羰基峰和构象。"}[r.mode] ||
    "重叠峰或振动耦合可能改变表观峰顶，请核对伴随峰或参照标准谱。";
}
