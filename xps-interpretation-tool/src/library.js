// Local line-position index for screening. The main line is the lower-BE branch; splitting is a starting value only.
// H = van der Heide (2026), M = Kloprogge & Wood, vol. 1, printed pages.
// [orbital, main reference BE, optional doublet splitting, reference environment, reference location]
const H = 'H Table C.1';
// Approximate 4d manifold locations, not a list of oxidation states. Heide C.2.
const rare9=[['La',102.5],['Pr',115.1],['Nd',120.5],['Sm',129],['Eu',127.7],['Gd',142.6],['Tb',150.5],['Dy',153.6],['Ho',160],['Er',167.6],['Tm',175.5],['Yb',182.4],['Lu',196.3]];
const anchors = [
  ['Nb 3d',203.7,0,'Nb–C overlaps low-valent oxide energies; location only, carbon coordination pending','J Mater Sci · 10.1007/s10853-017-1039-0'],
  ['Eu 3d',1135.3,0,'Eu(III) final-state example; partner near 1164.5 eV','Eindhoven 692937 p107'],
  ['Ga 3d',19.1,.46,'III–V compound candidate; check P, As or N','TF Ga'],
  ['Ga 3d',20.4,.46,'Oxygen-containing gallium; possible O 2s interference','JJAPS 17S1.327'],
  ['Ca 2p',347.9,3.5,'Near CaF₂; fluorine coordination pending','RSC C4RA12006J'],
  ...rare9.map(([element,be])=>[element+' 4d',be,0,'Elemental solid location reference; 4d multiplet envelope, not an exact match or verification of compound or oxidation state','van der Heide, 2nd ed., Appendix C, Table C.2, pp. 293–294']),
  ['Lu 4f',7.2,0,'Lu metal near the valence band; other core lines needed','XPS Library Lu'],
  ['Yb 4f',1.3,0,'Low-BE state; beware valence band interference','DESY SR-84-031'],
  ['Pr 3d',928.8,0,'Multiplet and satellites; do not quantify as a single peak',H],
  ['Nd 3d',980.4,0,'Cross-check final state and oxidation environment',H],
  ['Sm 3d',1083.4,0,'Cross-check final state and oxidation environment',H],
  ['La 3d',834.8,16.8,'Near La₂O₃; check accompanying final-state structure','PHI La · H'],
  ['P 2p',129.9,.84,'Elemental phosphorus; check oxidized components','PHI P'],
  ['Rb 3d',110.1,0,'RbCl example; note multiple branches','NIST Rb'],
  ['Cs 3d',724.0,13.9,'CsCl reference example, near the Fe 2p partner region','NBS TN 1289 · H'],
  ['Cs 3d',723.7,13.9,'CsCl reference, chloride environment','XPS Library Cs · H'],
  ['Li 1s',55.4,0,'Near lithium carbonate','TF Li'],['Li 1s',56.1,0,'Near lithium fluoride','TF Li'],
  ['K 2p',292.9,2.7,'KBr example','NIST 2585 · H'],
  ['Br 3d',68.3,1,'KBr example','NIST 2585 · H'],
  ['F 1s',685,0,'Inorganic fluoride candidate','Near NIST fluoride values'],
  ['Ba 3d',780.2,15.2,'Barium-containing environment; overlaps Co 2p','M 176 · H'],
  ['Bi 4f',159.0,5.31,'Oxygen-containing bismuth candidate; oxygen coordination pending','PHI Bi · starting value'],
  ['In 3d',444.3,7.5,'In–O example; InP surface signals can overlap','PSSR 202500226 · H'],
  ['Te 3d',576.3,10.4,'Te oxide; check partner','TF Te · H'],
  ['Sb 3d',530.4,9.3,'Antimony oxide overlaps O 1s','XI Sb · H'],
  ['Tl 4f',117.7,4.42,'Metallic thallium reference','NIST R-53 · PHI Tl'],
  ['Hg 4f',99.82,4.0,'Mercury reference; overlaps Si 2p','NIST Recommend · PMC11163980'],
  ['Sc 2p',401.8,0,'Near scandium oxide; verify the whole group','TF Sc'],
  ['Sc 2p',402.7,0,'Hydroxyl-containing scandium; hydroxyl assignment pending','TF Sc'],
  ['Nb 3d',207.7,2.7,'Nb(V) oxide example; check energy scale','JPCC jp4c08535 SI S1'],
  ['Re 4f',40.6,2.42,'Metallic rhenium; note asymmetry and oxide layer','TF Re · JPCC 2c02018'],
  ['Y 3d',156.4,1.9,'Near yttrium oxide; overlaps metal','TF Y · H splitting starting value'],
  ['Ga 2p',1116.4,26.8,'Ga main branch; a narrow window may miss the partner',H],
  ['Ar 2p',241.82,2.1,'Ar implanted in graphite; not a gas-phase energy reference','NIST DataDef · approximate Δ'],
  ['Kr 3d',87,1.23,'Implanted Kr; check substrate and reference','PHI Kr · cross-check 9.1'],
  ['C 1s',285,0,'PMMA example · carbon environment 1','P 105'],['C 1s',285.7,0,'PMMA example · carbon environment 2','P 105'],
  ['C 1s',286.8,0,'PMMA example · carbon environment 3','P 105'],['C 1s',289.1,0,'PMMA example · ester carbon','P 105'],
  ['O 1s',532.1,0,'PMMA example · low-BE oxygen','P 105'],['O 1s',533.6,0,'PMMA example · high-BE oxygen','P 105'],
  ['La 3d',833.36,16.79,'La-doped BaTiO₃ example','A 73'],
  ['Pd 3d',335.8,0,'Pd(111) surface oxide example · 5/2','T 140–141'],
  ['Pd 3d',336.2,0,'Pd₅O₄ environment example · 5/2','T 140'],
  ['O 1s',529.1,0,'Pd₅O₄ three-coordinate oxygen example','T 140'],['O 1s',529.8,0,'Pd₅O₄ four-coordinate oxygen example','T 140'],
  ['B 1s',190.5,0,'B–N environment; nitrogen coordination pending','R3 Fig. 2'],
  ['N 1s',398.4,0,'N–B candidate; boron coordination pending','R3 Fig. 2'],
  ['Mo 3d',229.2,3.15,'Mo–S main doublet candidate','R4 Table 1'],
  ['S 2s',226.5,0,'Sulfide S 2s may fall in the Mo 3d window','R5'],
  ['Pd 3d',336.8,5.3,'PdO-like environment; cross-check oxygen and satellites','R6 main branch · H Table C.1 splitting starting value'],
  ['Mn 2p',641.4,0,'Manganese oxide envelopes overlap; cannot distinguish Mn(II/III/IV)','R7 · R2 Table 2'],
  ['Mn 2p',641.8,0,'Near high-valent manganese oxide; inspect the full spectrum','R7 · R2 Table 2'],
  ['Co 2p',779.7,0,'Cobalt oxide envelope; use satellites to cross-check CoO / Co₃O₄','R8 · R2'],
  ['Li 1s',54.7,0,'Li reference',H],['Be 1s',111.5,0,'Be reference',H],['B 1s',188,0,'Elemental boron',H],
  ['C 1s',284.4,0,'Graphite / sp² carbon','M 20'],['C 1s',284.8,0,'Surface hydrocarbon reference','M xx · H Table 8.7'],
  ['C 1s',285.3,0,'Diamond / sp³ carbon','M 18'],['C 1s',286.3,0,'C–O','M 20, 138'],
  ['C 1s',287.8,0,'Carbonyl C=O','M 20, 136'],['C 1s',289.2,0,'Carboxyl / carboxylate','M 18'],
  ['C 1s',289.6,0,'Carbonate','M 136, 146'],['C 1s',290.9,0,'π → π* loss peak','M 20'],
  ['N 1s',399,0,'Nitrogen-containing solid reference value',H],['O 1s',529.8,0,'Lattice oxygen in metal oxides','M 88, 94, 100'],
  ['O 1s',531.4,0,'Hydroxyl / surface oxygen','M 82, 120, 130'],['O 1s',531.5,0,'Carbonate oxygen','M 136, 154'],
  ['O 1s',532.4,0,'Si–O network / oxygen-containing organics','M 20, 434'],['O 1s',533.3,0,'Adsorbate / C–O','M 136, 434'],
  ['F 1s',686,0,'Ionic fluorine',H],['Na 1s',1070.8,0,'Na reference',H],['Na 2s',63.5,0,'Na secondary line',H],
  ['Mg 1s',1303,0,'Mg reference',H],['Mg 2p',49.5,0.28,'Mg reference','H Table C.1 · M xx'],
  ['Al 2p',72.55,0.41,'Metallic aluminum','H Table C.1 · M xx'],['Al 2p',74.4,0.41,'Oxides / silicates','M 86, 364'],
  ['Al 2s',117.8,0,'Al secondary line',H],['Si 2p',99.42,0.61,'Elemental silicon · splitting from M','H Table C.1 main branch · M xx'],
  ['Si 2p',102.4,0.61,'Silicate','M 238, 364'],['Si 2p',102.9,0.61,'SiO₂ reference','M 434'],
  ['Si 2s',149.7,0,'Si secondary line',H],['P 2p',133.2,0.9,'Phosphate main branch','M 204, 206, 208, 218'],
  ['S 2p',161.5,1.18,'Metal sulfide','M 24, 42'],['S 2p',162.6,1.18,'Disulfide / sulfide','M 52, 54'],
  ['S 2p',164,1.18,'Near elemental sulfur','M 16'],['S 2p',168.9,1.18,'Sulfate','M 176, 184'],
  ['S 2s',230.9,0,'S secondary line; note overlap with Mo 3d',H],['Cl 2p',200,1.60,'Chlorine-containing solid',H+' · Δ TF Cl'],['Cl 2p',198.5,1.60,'Ionic chloride','NIST NaCl · Δ TF Cl'],
  ['K 2p',294.6,2.7,'K reference',H],['Ca 2p',346.2,3.5,'Ca reference',H],
  ['Ca 2p',347.1,3.5,'Calcium salts / Ca²⁺','M 136, 146'],['Ca 2s',438.4,0,'Ca secondary line',H],
  ['Ca 3s',44.3,0,'Ca secondary line',H],['Sc 2p',398.7,4.9,'Sc reference',H],['Ti 2p',453.8,6.10,'Metallic titanium',H+' · Δ TF Ti'],
  ['Ti 2p',458.5,5.7,'Ti(IV) oxide','M 94, 100'],['V 2p',512.1,7.7,'Metallic vanadium',H],
  ['Cr 3s',74.1,0,'Cr secondary line; overlaps Al 2p',H],['Cr 3p',42.2,0,'Cr secondary line; overlaps As 3d',H],
  ['Cr 2p',574.1,9.25,'Metallic chromium · approximate',H+' · Δ≈9.3 TF Cr'],['Cr 2p',576.8,9.8,'Cr₂O₃ envelope · check multiplet','H Table 8.7 · M 6 · Δ PHI 72'],
  ['Mn 2p',638.7,11.15,'Metallic manganese · approximate',H+' · Δ≈11.2 TF Mn'],['Mn 2p',642.6,0,'One manganese oxide multiplet component','M 96'],
  ['Fe 2p',709.7,0,'FeO multiplet component example · not a unique oxidation-state fingerprint','R2 Fe 2p multiplet table'],
  ['Ni 2p',853.8,17.49,'NiO main envelope example · satellites and multiplets','T 45 Fig. 3.12'],
  ['Fe 2p',706.8,13.1,'Metallic iron',H],['Fe 2p',710.5,13.6,'Iron oxide main envelope','M 88, 108'],
  ['Fe 3p',52.7,0,'Fe secondary line',H],['Co 2p',778.1,15.1,'Metallic cobalt',H],
  ['Co 2p',780.4,0,'Co reference in mixed oxide','H Table 8.7'],['Ni 2p',852.7,17.3,'Metallic nickel',H],
  ['Cu 2p',932.62,19.7,'Cu(0) / Cu(I) overlap','H Table 4.4 · M 82'],
  ['Cu 2p',933.7,19.9,'Cu(II) oxide main envelope','H §6.1.6.1 · T 44'],['Cu 3p',75.1,2.2,'Cu secondary line',H],
  ['Zn 2p',1021.8,23.1,'Zn / zinc compounds',H],['Ga 3d',18.7,0.46,'Ga reference',H+' · Δ TF Ga'],
  ['Ge 3d',29.2,0.6,'Ge reference',H],['As 3d',41.7,0.69,'As reference',H+' · Δ ULB'],['Se 3d',54.6,0.9,'Se reference',H],
  ['Br 3d',69,1,'Br reference',H],['Sr 3d',134.2,1.8,'Sr reference',H],['Y 3d',155.8,1.9,'Y reference',H],
  ['Zr 3d',178.8,2.3,'Metallic zirconium',H],['Zr 3d',182.3,2.4,'ZrO₂ candidate; splitting is an initial constraint','R13'],['Zr 3d',183.1,2.4,'Zr in zircon','M 238'],
  ['Nb 3d',202.3,2.7,'Nb reference',H],['Mo 3d',232.5,3.1,'MoO₃ reference; energy scale and oxygen coordination pending','R10'],['Mo 3d',227.9,3.2,'Metallic molybdenum',H],
  ['Ru 3d',280,4.2,'Ru reference; partner overlaps C 1s',H],['Rh 3d',307.2,4.74,'Rh metal reference','R9'],
  ['Pd 3d',335.2,5.3,'Metallic palladium',H],['Ag 3d',368.21,6,'Metallic silver','H Tables 4.4, C.1'],
  ['Cd 3d',405.2,6.7,'Cd reference',H],['In 3d',443.9,7.5,'In reference',H],['Sn 3d',484.9,8.3,'Metallic tin',H],
  ['Sn 3d',486.4,8.4,'SnO₂ reference','M 98 · H Table C.1'],['Sb 3d',528.2,9.3,'Sb; overlaps O 1s',H],
  ['Te 3d',573,10.4,'Te reference',H],['I 3d',619.3,11.5,'I reference',H],['Cs 3d',726.6,13.9,'Cs reference',H],
  ['Ba 3d',780.5,15.2,'Ba reference',H],['La 3d',836,17,'La reference',H],['Ce 3d',883.8,18.6,'Complex Ce envelope',H],
  ['W 4f',35.1,2.2,'Tungstate','M 196'],['Pt 4f',71,3.35,'Metallic platinum','R12'],['Pt 4f',70.7,3.3,'Metallic platinum reference example','M 8'],
  ['Au 4f',83.96,3.67,'Metallic gold','H Table 4.4 · M 2'],['Pb 4f',137.5,4.8,'Near lead sulfide','M 30'],
  ['Si 2p',103.5,.61,'Near thermally oxidized SiO₂','TF Si · Supplementary Table 8'],
  ['W 4d',243.5,12.4,'Nearby metallic tungsten line; like 4f, a tungsten core line','R16'],
  ['W 4f',31.4,2.18,'Metallic tungsten; overlaps W 5p region','Supplementary Table 8 · W'],
  ['Pb 4f',136.9,4.87,'Metallic lead','TF Pb · Supplementary Table 8'],
  ['Pb 4f',138.4,4.87,'Pb(II) candidate; halides and hydroxides can overlap','TF Pb · Supplementary Table 8'],
  ['Hf 4f',14.3,1.66,'Metallic hafnium','Supplementary Table 8 · Hf'],
  ['Hf 4f',17.2,1.66,'Near HfO₂','Supplementary Table 8 · Hf'],
  ['Ta 4f',21.9,1.91,'Metallic tantalum','Supplementary Table 8 · Ta'],
  ['Ta 4f',26.5,1.91,'Near Ta₂O₅','Supplementary Table 8 · Ta'],
  ['Ir 4f',60.9,2.98,'Metallic iridium','Supplementary Table 8 · Ir'],
  ['Bi 4f',157.0,5.31,'Metallic bismuth','Supplementary Table 8 · Bi'],
  ['V 2p',517.2,7.4,'Near V₂O₅; oxygen coordination pending','Supplementary Table 8 · V'],
  ...[[397.2,'Some metal nitrides'],[398.8,'Pyridinic nitrogen or imine'],[400,'Amine or amide'],[401.8,'Protonated nitrogen or ammonium salt'],[407,'Near nitrate']].map(([e,label])=>['N 1s',e,0,label+' · ranges overlap','Supplementary Table 8 · N']),
  ['Pb 4f',137.8,4.8,'Near lead oxide','M 114']
];
const environment10=[
  ['Ir 4f',61.8,2.9,'Oxide on IrO₂–TiO₂ catalyst; check high-BE satellites','Catalysts 11, 1030 · 10.3390/catal11091030'],
  ['Hf 4f',16.8,1.7,'MOCVD HfO₂ film','Carta et al. · 10.1002/cvde.200706596'],
  ['W 4f',31.7,2.1,'W–N in W₂N-containing film; nitrogen coordination pending','Jiang et al. · Appl. Phys. Lett. 89, 122107, Fig. 3'],
  ['Al 2p',73.4,0,'Al–N envelope in AlN film, not an independent branch','Rare Metals · 10.1007/s12598-015-0506-5'],
  ['Ge 3d',29.9,.6,'GeSe crystal; selenium coordination pending','J. Mater. Chem. A · 10.1039/D1TA05955F, supplementary material'],
];
const screeningAnchors10=[...anchors,...environment10];
const rareCompanions109=[['La',205.8],['Ce',223.2],['Pr',236.3],['Nd',243.3],['Sm',265.6],['Eu',284],['Gd',286],['Tb',322.4],['Dy',333.5],['Ho',345.5],['Er',366.2],['Tm',385.9],['Yb',388.7],['Lu',412.4]].map(([element,be])=>[element+' 4p₁/₂',be,0,'Elemental solid location reference','van der Heide, 2nd ed., Table C.2, pp. 293–294']);
const screeningLines10=screeningAnchors10.map(row=>{
  const [orb,be,gap,state,source]=row;
  return {orb,be,gap,state,source,environmentEntry:environment10.includes(row)};
});

// Each template uses a few independently observed lines. Numbers are not phase boundaries.
const minerals = [
  ['Argentite','Ag₂S',24,{'Ag 3d':368.3,'S 2p':161.5}],
  ['Chalcocite','Cu₂S',26,{'Cu 2p':932.9,'S 2p':162.3}],
  ['Galena','PbS',30,{'Pb 4f':137.5,'S 2p':160.7}],
  ['Covellite','CuS',36,{'Cu 2p':932.4,'S 2p':161.7}],
  ['Sphalerite','ZnS',42,{'Zn 2p':1021.6,'S 2p':161.5}],
  ['Chalcopyrite','CuFeS₂',46,{'Cu 2p':932.1,'Fe 2p':708.1,'S 2p':162.5}],
  ['Pyrite','FeS₂',52,{'Fe 2p':707.1,'S 2p':162.6}],
  ['Molybdenite','MoS₂',54,{'Mo 3d':230.1,'S 2p':162.9}],
  ['Halite','NaCl',70,{'Na 1s':1069,'Cl 2p':196.1}],
  ['Potassium chloride (KCl)','KCl',72,{'K 2p':290.4,'Cl 2p':195.8}],
  ['Fluorite','CaF₂',74,{'Ca 2p':348.2,'F 1s':685.1}],
  ['Cuprite','Cu₂O',82,{'Cu 2p':932.4,'O 1s':530.4}],
  ['Periclase','MgO',84,{'Mg 2p':50.1,'O 1s':530}],
  ['Corundum','Al₂O₃',86,{'Al 2p':73.8,'O 1s':530.5}],
  ['Hematite','Fe₂O₃',88,{'Fe 2p':710.4,'O 1s':529.9}],
  ['Perovskite','CaTiO₃',90,{'Ca 2p':346.8,'Ti 2p':458.2,'O 1s':530.2}],
  ['Rutile','TiO₂',94,{'Ti 2p':458.4,'O 1s':529.6}],
  ['Cassiterite','SnO₂',98,{'Sn 3d':486.4,'O 1s':530.3}],
  ['Anatase','TiO₂',100,{'Ti 2p':458.5,'O 1s':529.8}],
  ['Magnetite','Fe₃O₄',108,{'Fe 2p':710.5,'O 1s':530.1}],
  ['Goethite','FeOOH',120,{'Fe 2p':711,'O 1s':529.9}],
  ['Aluminum hydroxide','Al(OH)₃',130,{'Al 2p':73.9,'O 1s':531.6}],
  ['Calcite','CaCO₃',136,{'Ca 2p':347,'C 1s':289.5,'O 1s':531.2}],
  ['Magnesite','MgCO₃',138,{'Mg 2p':50.6,'C 1s':290,'O 1s':531.8}],
  ['Smithsonite','ZnCO₃',144,{'Zn 2p':1022.2,'C 1s':290.1,'O 1s':532}],
  ['Aragonite','CaCO₃',146,{'Ca 2p':347.3,'C 1s':289.6,'O 1s':531.4}],
  ['Dolomite','CaMg(CO₃)₂',154,{'Ca 2p':347.4,'Mg 2p':50.1,'C 1s':289.8,'O 1s':531.9}],
  ['Azurite','Cu₃(CO₃)₂(OH)₂',162,{'Cu 2p':934.6,'C 1s':289.3,'O 1s':531.4}],
  ['Barite','BaSO₄',176,{'Ba 3d':780.3,'S 2p':168.8,'O 1s':531.8}],
  ['Anhydrite','CaSO₄',182,{'Ca 2p':345.1,'S 2p':168.9,'O 1s':531.8}],
  ['Gypsum','CaSO₄·2H₂O',184,{'Ca 2p':348.1,'S 2p':169,'O 1s':532.1}],
  ['Scheelite','CaWO₄',196,{'Ca 2p':345.4,'W 4f':35.1,'O 1s':530.1}],
  ['Apatite','Ca₅(PO₄)₃(OH,F)',216,{'Ca 2p':347.3,'P 2p':133.2,'O 1s':531}],
  ['Zircon','ZrSiO₄',238,{'Zr 3d':183.1,'Si 2p':102.1,'O 1s':531}],
  ['Beryl','Be₃Al₂Si₆O₁₈',274,{'Be 1s':114.2,'Al 2p':74.9,'Si 2p':102.7,'O 1s':532}],
  ['Enstatite','Mg₂Si₂O₆',282,{'Mg 2p':50.8,'Si 2p':103.3,'O 1s':532}],
  ['Kaolinite','Al₂Si₂O₅(OH)₄',364,{'Al 2p':74.8,'Si 2p':102.9,'O 1s':531.9}],
  ['Muscovite','KAl₂(AlSi₃)O₁₀(OH)₂',378,{'K 2p':293.4,'Al 2p':74.7,'Si 2p':102.7,'O 1s':531.4}],
  ['Quartz','SiO₂',434,{'Si 2p':102.9,'O 1s':532.4}],
  ['Orthoclase','KAlSi₃O₈',438,{'K 2p':292.4,'Al 2p':73.5,'Si 2p':101.7,'O 1s':531}],
  ['Albite','NaAlSi₃O₈',446,{'Na 1s':1071.7,'Al 2p':74.2,'Si 2p':102.3,'O 1s':531.6}]
];
// Independent templates: never mix the energy scales to assemble a match.
const alternateMinerals=[
  ['Halite','NaCl','NIST 2717',{'Na 1s':1072.3,'Cl 2p':198.6}],
  ['Potassium chloride (KCl)','KCl','NIST 963',{'K 2p':292.4,'Cl 2p':198}],
  ['Anhydrite','CaSO₄','Approximate combination from Supplementary Table 8',{'Ca 2p':347.8,'S 2p':168.9,'O 1s':531.8}]
];
const mineralRef=page=>typeof page==='number'?'M '+page+([70,72,182].includes(page)?' · original record, energy scale pending check':''):page;
const spin = {p:['3/2','1/2',2], d:['5/2','3/2',1.5], f:['7/2','5/2',4/3]};
const cautions = {
  'C 1s':'Distinguishing C–O, carbonyl and carboxyl requires independent oxygen spectra. Consider carbonate and π → π* losses at 289–291 eV. M 18–20, 136',
  'O 1s':'A high-BE shoulder can also arise from hydroxyl, water or carbonate. Do not directly quantify oxygen vacancies from it. Check Sb 3d and Na Auger interference. H §8.1.3 · M xx',
  'Cu 2p':'Cu(0) and Cu(I) main peaks overlap. Check high-BE satellites. An example modified Auger parameter for CuO is 1851.5 eV. H §6.1.6.1',
  'Ti 2p':'TiO₂ and lower-valent Ti have different splittings. Check both branch envelopes; distinguishing rutile and anatase also requires structural evidence. M 94, 100',
  'Ca 2p':'Check Mg Auger interference with the high-BE branch. Calcium carbonate requires independent carbonate evidence. M xx, 136',
  'S 2p':'Compare chemical shifts using 2p₃/₂. Fit lower-valent sulfur and sulfate as separate doublets. S 2s overlaps Mo 3d. M 24, 54, 176',
  'Au 4f':'Clean gold 4f₇/₂ can check the energy scale. Metals can exhibit asymmetric high-BE tails. H Table 4.4 · M xx',
  'Si 2p':'The branches are separated by about 0.61 eV. With a large width or step, one apex can represent the entire envelope. M xx',
  'Pb 4f':'Lead compound positions overlap. Ligand evidence is needed to discuss coordination. M 30, 114',
  'Al 2p':'Al 2p splitting is often unresolved. In copper-containing samples Cu 3p may overlap. M xx · H Table C.1'
};
for (const element of ['Fe 2p','Ni 2p','Co 2p','Mn 2p','Cr 2p','Ce 3d']) {
  cautions[element] = 'Multiplets and charge-transfer satellites may occur. A simple doublet area ratio does not directly give oxidation-state fractions. Compare reference spectra and ligand evidence. H §6.1.4–6.1.7';
}
cautions['Ti 2p']+=' Coster–Kronig decay can broaden Ti 2p₁/₂. Compare independent branch widths. TiN final-state satellites can also give extra peaks. H §6.1.6.1.1 · P 108';
cautions['B 1s']='B–N can overlap other boron environments. Use structural characterization to distinguish polymorphs. R3';
cautions['Pt 4f']='Check metal asymmetry and partner width. Al 2p in aluminum-containing samples can overlap the high-BE branch. R12';
cautions['Zr 3d']='Splitting supports orbital pairing but does not establish oxidation state. Check broad high-BE structure for energy loss or other core levels and compare a narrow window. R13, R15';
cautions['Zn 2p']='Metal and ZnO have similar 2p₃/₂ positions. The modified Auger parameter provides additional evidence; the main peak alone does not establish oxidation state. R11';
cautions['Mo 3d']='The Mo 3d region often includes S 2s. Near 232.5 eV, a sulfide partner and a higher-valent Mo main branch can overlap. Check the other high-BE branch and ligand; do not double count. R4, R5';
cautions['Mn 2p']+=' Manganese oxide apices overlap strongly. Check standard samples under identical conditions. Do not assign oxidation state from one apex or splitting. R2, R7';
cautions['Co 2p']+=' Compare satellites 5–11 eV above the main peak with the main line. Ba 3d can overlap; coordination, final states and oxidation state all affect satellites. R2, Supplementary Table 8';
cautions['Pd 3d']='Check metallic asymmetric tails and oxide doublets. Pd 3p₃/₂ can overlap O 1s. Consider dependence on irradiation time. R6';
cautions['La 3d']='La-doped BaTiO₃ can show main lines and shake-up satellites together. Check accompanying structures of both branches. A 73';
cautions['P 2p']='Reference phosphate P 2p splitting: 0.9 eV. The 124.0 eV entry in M 216 conflicts with other tables and branch order; this partner was not used. M 204, 206, 208, 218';
cautions['V 2p']='V 2p₁/₂ lies near O 1s. Check for a background plateau between them. Widen the window and model them jointly if necessary; do not integrate the oxygen tail as vanadium. ';
cautions['W 4f']='Metallic tungsten can have a high-BE tail. Check W 5p₃/₂ overlap with oxides and energy loss; consider treatment history. R16';
cautions['Sn 3d']='Sn(II) and Sn(IV) positions are similar. Verify energy scale and valence band evidence. Do not distinguish them from one Sn 3d position. R17';
cautions['Ce 3d']='Three final-state doublets can arise from one Ce(IV) environment. Check Ce(III) structure, beam reduction and changes with time. R18';
// Companion photoelectron lines and approximate binding energies used in actionable advice.
const cautionReviews={
  'C 1s':[['O 1s',531]], 'O 1s':[['C 1s',284.8]], 'N 1s':[['C 1s',284.8]],
  'Ti 2p':[['N 1s',398],['O 1s',531]], 'Ca 2p':[['C 1s',284.8],['O 1s',531]],
  'Pb 4f':[['S 2p',164],['O 1s',531]], 'Al 2p':[['Cu 3p',75.1]],
  'B 1s':[['N 1s',398]], 'Zn 2p':[['O 1s',531]], 'Mn 2p':[['Mn 3s',83],['Mn 3p',48]],
  'Pd 3d':[['Pd 3p₁/₂',560]], 'W 4f':[['W 4d',243.5],['O 1s',531]], 'Sn 3d':[['O 1s',531]]
};
function cautionText(s,orb){
  const lines=cautionReviews[orb];
  return (cautions[orb]||'')+(lines?' '+reviewLines11(photonEnergy(s),lines):'');
}

const orbitals = [...new Set(anchors.map(row=>row[0]))].sort();
const lines = [];
for (const [orb,be,gap,state,source] of anchors) {
  const info = spin[orb.at(-1)];
  lines.push({orb, be, gap, state, source, branch:gap?info[0]:''});
  if (gap) lines.push({orb,be:be+gap,gap:-gap,state,source,branch:info[1]});
}
for (const [mineral,formula,page,refs] of [...alternateMinerals,...minerals]) {
  for (const [orb,be] of Object.entries(refs)) {
    if (!lines.some(l=>l.orb===orb && Math.abs(l.be-be)<0.35))
      lines.push({orb,be,gap:0,state:mineral+' Reference',mineral:true,source:mineralRef(page),branch:''});
  }
}

// Broad KE windows are triage only. Different channels and chemistry shift maxima.
const augerLines=[['O KLL',508,6],['C KLL',263,8],['F KLL',653,5],['Na KLL',990,5],
  ['Mg KLL',1186,7],['Zn LMM',991,5],['Cu LMM',917,5],['Ni LMM',846,6],
  ['Fe LMM',703,6],['Co LMM',774,6],['Ag MNN',355,6],['Sn MNN',432,6],
  ['In MNN',405,6],['Cd MNN',376,6],['Ge LMM',1147,7]];
const augerGroups={
  'Cu 2p':['Cu LMM',929,937,910,925], 'Zn 2p':['Zn LMM',1018,1026,980,1000],
  'Ag 3d':['Ag MNN',365,371,346,363], 'Sn 3d':['Sn MNN',482,490,420,441],
  'In 3d':['In MNN',441,448,396,415], 'Cd 3d':['Cd MNN',402,409,368,385],
  'Ge 3d':['Ge LMM',27,35,1135,1155]
};
const lossLines=[
  ['Si 2p',98,100.5,17,'Bulk plasmon'],['Si 2p',98,100.5,11.8,'Surface plasmon'],
  ['Al 2p',71,74,15.3,'Bulk plasmon'],['Al 2p',71,74,10.8,'Surface plasmon'],
  ['Ni 2p',851,858,6,'Satellite / energy loss'],['Co 2p',777,783,5.5,'Satellite / energy loss'],
  ['Fe 2p',706,713,6,'Satellite / energy loss'],['Fe 2p',706,713,8,'Satellite / energy loss'],
  ['C 1s',283.8,285.5,6.5,'Aromatic π→π* shake-up']
];
// Require enough photon energy to create the initial core hole (approximate).
const augerOnsets={'O KLL':530,'C KLL':285,'F KLL':685,'Na KLL':1072,'Mg KLL':1304,'Zn LMM':1022,'Cu LMM':933,'Ni LMM':853,'Fe LMM':707,'Co LMM':779,'Ag MNN':368,'Sn MNN':485,'In MNN':444,'Cd MNN':405,'Ge LMM':1217};
