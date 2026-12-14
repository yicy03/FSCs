"""Select a fresh, held-out compound set for a true forward blind test.

The rules are frozen at the current commit. The answers are written down
BEFORE the tool is run, and the samples are never seen by the tool with
their identity: the harness gets the file bytes and the class list only.

Selection rules, in order:
  1. the compound must not appear in any existing sample directory
     (nist, blind, blind2, blind3, blind4, newblind) - by slug OR by the
     CAS recorded in its manifest
  2. it must exercise a capability the audit flagged, so the blind set
     actually tests something: the new nitrile/alkyne rules, the classes
     whose verdict is usually weaker, and the conservative stances
  3. it must be resolvable at NIST

The CAS check matters more than the slug check: the same compound may have
been fetched under a different name before.
"""
import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SAMPLES = ROOT / "tests" / "samples"

def _norm_cas(cas):
    return re.sub(r"[^0-9]", "", cas or "")


# --- every CAS already used, from every manifest and .dx in tests/samples ---
used_cas = set()
used_slugs = set()
for f in sorted(SAMPLES.rglob("*.dx")):
    used_slugs.add(f.stem)
    try:
        txt = f.read_text(encoding="utf-8", errors="replace")
        m = re.search(r"^##CAS REGISTRY NO=(.*)$", txt, re.M | re.I)
        if m and _norm_cas(m.group(1)):
            used_cas.add(_norm_cas(m.group(1)))
    except Exception:
        pass
for d in sorted(SAMPLES.iterdir()):
    if not d.is_dir():
        continue
    for man in list(d.glob("MANIFEST.tsv")) + list(d.glob("RESULTS.tsv")):
        try:
            with open(man, encoding="utf-8", errors="replace") as fh:
                for row in csv.DictReader(fh, delimiter="\t"):
                    cas = _norm_cas(row.get("cas") or "")
                    if cas:
                        used_cas.add(cas)
                    slug = (row.get("slug") or "").strip()
                    if slug:
                        used_slugs.add(slug)
        except Exception:
            continue

# --- candidates ---------------------------------------------------------
# Each entry: slug, NIST search name, aliases, expected classes, why chosen.
# The expected classes are the ground truth written down before any run.
CANDIDATES = [
    # new nitrile rule: a conjugated nitrile and an aliphatic one
    ("fb_cinnamonitrile", "Cinnamonitrile", ["cinnamonitrile", "benzeneacrylonitrile"], ["nitrile", "aromatic"],
     "conjugated aromatic nitrile; exercises the 2225 +/- 15 conjugated window"),
    ("fb_valeronitrile", "Valeronitrile", ["valeronitrile"], ["nitrile"],
     "aliphatic nitrile; the plain 2250 +/- 10 window"),
    ("fb_acrylonitrile_gas", "Acrylonitrile", ["2-propenenitrile"], ["nitrile", "alkene"],
     "nitrile next to an alkene; the two must be told apart"),
    # new alkyne rule: a terminal alkyne carries both bands
    ("fb_1_hexyne", "1-Hexyne", ["1-hexyne"], ["alkyne"],
     "terminal alkyne; C-H and C#C must both be present"),
    ("fb_phenylacetylene", "Phenylacetylene", ["ethynylbenzene", "benzene, ethynyl-"], ["alkyne", "aromatic"],
     "terminal alkyne on an aromatic ring"),
    # classes whose verdict is usually weak
    ("fb_n_methylacetamide_gas", "N-Methylacetamide", ["n-methylacetamide"], ["amide"],
     "secondary amide; one N-H stretch only, so the window list must be honest"),
    ("fb_diethylamine", "Diethylamine", ["diethylamine", "ethylamine, n-", "ethanamine, n-ethyl-"], ["amine"],
     "secondary amine; exercises single N-H stretch + C-N without false primary -NH2 or alkyne"),
    ("fb_propionic_acid", "Propionic acid", ["propanoic acid"], ["carboxylic_acid"],
     "carboxylic acid, dimer vs monomer question"),
    ("fb_isobutyric_acid", "Isobutyric acid", ["2-methylpropanoic acid"], ["carboxylic_acid", "alkane"],
     "branched acid"),
    ("fb_cyclohexanone_gas", "Cyclohexanone", ["cyclohexanone"], ["ketone"],
     "cyclic ketone, no aromatic ring"),
    ("fb_acetophenone_gas", "Acetophenone", ["acetophenone"], ["ketone", "aromatic"],
     "aromatic ketone"),
    ("fb_benzyl_amine", "Benzylamine", ["benzenemethanamine"], ["amine", "aromatic"],
     "primary amine on an aromatic ring"),
    ("fb_ethyl_acetate_gas", "Ethyl acetate", ["ethyl acetate"], ["ester"],
     "ester with a clear acyl C-O partner"),
    ("fb_ethyl_phenyl_acetate", "Ethyl phenylacetate", ["benzeneacetic acid, ethyl ester"], ["ester", "aromatic"],
     "aromatic ester"),
    # conservative stances that must stay conservative
    ("fb_iodobenzene", "Iodobenzene", ["benzene, iodo-"], ["alkyl_halide", "aromatic"],
     "C-I is a fingerprint band; IR alone cannot establish it"),
    ("fb_trimethyl_phosphate_gas", "Trimethyl phosphate", ["phosphate, trimethyl"], ["phosphorus"],
     "P-O-C needs independent phosphorus evidence"),
    ("fb_cyclohexyl_bromide", "Cyclohexyl bromide", ["bromocyclohexane"], ["alkyl_halide", "alkane"],
     "C-Br fingerprint band"),
    # simple controls that should be easy
    ("fb_1_butanol_gas", "1-Butanol", ["1-butanol"], ["alcohol"],
     "primary alcohol with a free O-H"),
    ("fb_diisopropyl_ether", "Diisopropyl ether", ["diisopropyl ether", "isopropyl ether", "propane, 2,2'-oxybis-"], ["ether"],
     "secondary dialkyl ether; exercises C-O-C ether stretch without carbonyl or O-H"),
    ("fb_propylene_glycol", "Propylene glycol", ["1,2-propanediol"], ["alcohol"],
     "diol; two O-H bands"),
    ("fb_acetophenone_ether", "Phenetole", ["benzene, ethoxy-"], ["ether", "aromatic"],
     "aryl alkyl ether"),
    ("fb_succinic_acid", "Succinic acid", ["butanedioic acid"], ["carboxylic_acid"],
     "dicarboxylic acid"),
    ("fb_diethyl_oxalate", "Diethyl oxalate", ["diethyl oxalate", "ethanedioic acid, diethyl ester", "oxalic acid, diethyl ester"], ["ester"],
     "two acyl C-O partners, a two-part ester signature without C=C or O-H"),
    ("fb_ethyl_lactate", "Ethyl lactate", ["2-hydroxypropanoic acid, ethyl ester"], ["ester", "alcohol"],
     "ester and hydroxyl together"),
    ("fb_tert_butanol", "tert-Butanol", ["2-methyl-2-propanol"], ["alcohol"],
     "tertiary alcohol; no C-H adjacent to O"),

    # --- round 2 & round 3 expansion (34 new compounds; answers written before fetch) ---
    # D1 & alkene substitution patterns: real alkenes must still confirm after min_relative gates
    ("fb_1_octene", "1-Octene", ["1-octene"], ["alkene"],
     "vinyl terminal alkene (R-CH=CH2); tests C=C stretch near 1640 with 990/910 =CH/=CH2 wags after min_relative gates"),
    ("fb_2_methyl_1_pentene", "2-Methyl-1-pentene", ["2-methyl-1-pentene", "1-pentene, 2-methyl-"], ["alkene"],
     "vinylidene alkene (R2C=CH2); tests 890 cm^-1 =CH2 wag rule with D1 min_relative threshold"),
    ("fb_trans_3_hexene", "trans-3-Hexene", ["trans-3-hexene", "3-hexene, (e)-", "3-hexene, (trans)-"], ["alkene"],
     "trans-disubstituted internal alkene; tests weak IR C=C stretch alongside strong ~965 cm^-1 trans =CH wag"),
    ("fb_cis_cyclooctene", "cis-Cyclooctene", ["cis-cyclooctene", "cyclooctene", "cyclooctene, (z)-"], ["alkene"],
     "cis-disubstituted cyclic alkene; tests cis wag near 700 cm^-1 with C=C stretch under D1 thresholds"),
    ("fb_1_methylcyclohexene", "1-Methylcyclohexene", ["1-methylcyclohexene", "cyclohexene, 1-methyl-"], ["alkene"],
     "trisubstituted alkene (R2C=CHR); directly exercises the 820 +/- 20 trisubstituted wag rule that over-claimed in D1"),

    # D1 & D2 negative controls: real carbonyls WITHOUT C=C and WITHOUT O-H
    ("fb_cyclopentanone", "Cyclopentanone", ["cyclopentanone"], ["ketone"],
     "strained 5-ring ketone (~1745 cm^-1) without C=C or O-H; must NOT false-trigger alkene (D1), ester, or alcohol (D2)"),
    ("fb_2_hexanone", "2-Hexanone", ["2-hexanone"], ["ketone"],
     "open-chain aliphatic ketone without C=C or O-H; tests D1/D2 negative controls against weak fingerprint bands"),
    ("fb_methyl_isobutyrate", "Methyl isobutyrate", ["methyl isobutyrate", "propanoic acid, 2-methyl-, methyl ester"], ["ester"],
     "branched aliphatic ester without C=C or O-H; tests D1 (no alkene from weak bands near 800) and D2 (strong C=O+C-O must not trigger alcohol)"),
    ("fb_butanal", "Butanal", ["butanal", "butyraldehyde"], ["aldehyde"],
     "aliphatic aldehyde with strong C=O + Fermi doublet, no C=C or O-H; tests aldehyde confirmation and D1/D2 negative control"),

    # D3 terminal alkynes (gas & liquid) + internal alkyne control
    ("fb_1_pentyne", "1-Pentyne", ["1-pentyne"], ["alkyne"],
     "short-chain terminal alkyne (gas/vapor); tests D3 fix so ~3330 cm^-1 C#C-H stretch stays in alkyne evidence instead of oh_stretch exclusivity"),
    ("fb_1_heptyne", "1-Heptyne", ["1-heptyne"], ["alkyne"],
     "liquid terminal alkyne; tests D3 co-existence of alkyne C#C-H vs oh_stretch in condensed phase with narrower band shape"),
    ("fb_3_hexyne", "3-Hexyne", ["3-hexyne"], ["alkyne"],
     "symmetric internal alkyne lacking acetylenic C-H; tests conservative stance (must not confirm terminal alkyne)"),

    # D2 & D3 controls: real alcohols (must still confirm) and primary/secondary/tertiary amines
    ("fb_1_pentanol", "1-Pentanol", ["1-pentanol"], ["alcohol"],
     "real primary aliphatic alcohol without carbonyl; must still confirm alcohol after D2 carbonyl exclusion and D3 changes"),
    ("fb_cyclopentanol", "Cyclopentanol", ["cyclopentanol"], ["alcohol"],
     "real secondary cyclic alcohol without carbonyl; tests alcohol confirmation via secondary C-O (~1070) + O-H"),
    ("fb_2_methyl_2_butanol", "2-Methyl-2-butanol", ["2-methyl-2-butanol", "2-butanol, 2-methyl-"], ["alcohol"],
     "real tertiary alcohol without carbonyl; tests alcohol confirmation via tertiary C-O (~1150) + O-H"),
    ("fb_p_cresol", "p-Cresol", ["p-cresol", "phenol, 4-methyl-"], ["alcohol", "aromatic"],
     "para-substituted phenol; tests alcohol/phenol + aromatic confirmation and 2H para OOP ring pattern"),
    ("fb_butylamine", "Butylamine", ["butylamine", "1-butanamine", "n-butylamine", "n-butyl amine"], ["amine"],
     "real primary aliphatic amine (-NH2 doublet + ~1620 scissor); must still confirm amine after D3 blocks false -NH2 on alkynes"),
    ("fb_cyclohexylamine", "Cyclohexylamine", ["cyclohexylamine", "cyclohexanamine"], ["amine"],
     "real primary alicyclic amine; tests primary -NH2 doublet + NH2 scissoring/wagging recognition after D3"),
    ("fb_dibutylamine", "Dibutylamine", ["dibutylamine", "1-butanamine, n-butyl-", "di-n-butylamine"], ["amine"],
     "real secondary aliphatic amine (single N-H stretch + bend); probes weak secondary amine coverage (replaced dipropylamine)"),
    ("fb_morpholine", "Morpholine", ["morpholine"], ["amine", "ether"],
     "cyclic secondary amine + ether; probes secondary amine alongside C-O-C ether"),
    ("fb_nn_dimethylaniline", "N,N-Dimethylaniline", ["n,n-dimethylaniline", "benzenamine, n,n-dimethyl-"], ["amine", "aromatic"],
     "tertiary aromatic amine lacking N-H stretch; probes honest conservative handling of tertiary amine + aromatic ring"),

    # D3 extra terminal alkynes (liquid/condensed phase & bifunctional)
    ("fb_1_octyne", "1-Octyne", ["1-octyne", "octyne-1"], ["alkyne"],
     "condensed-phase terminal alkyne (solution); tests D3 co-existence of C#C-H stretch vs oh_stretch in non-gas phase"),
    ("fb_propargyl_alcohol", "Propargyl alcohol", ["propargyl alcohol", "2-propyn-1-ol"], ["alkyne", "alcohol"],
     "bifunctional terminal alkyne + primary alcohol; tests D3 coexistence when both alkyne and alcohol are genuinely present"),

    # D4 nitrile intensity survey (different substitutions and phases)
    ("fb_hexanenitrile", "Hexanenitrile", ["hexanenitrile", "capronitrile"], ["nitrile"],
     "linear unconjugated aliphatic nitrile (2250 +/- 10); contributes C#N relative intensity data to D4 survey (replaced butyronitrile npts=0)"),
    ("fb_isobutyronitrile", "Isobutyronitrile", ["isobutyronitrile", "propanenitrile, 2-methyl-"], ["nitrile"],
     "branched aliphatic nitrile; probes D4 C#N relative intensity near the 0.03 candidate floor"),
    ("fb_p_tolunitrile", "p-Tolunitrile", ["p-tolunitrile", "benzonitrile, 4-methyl-"], ["nitrile", "aromatic"],
     "conjugated aromatic nitrile (2225 +/- 15) with para 2H substitution; tests nitrile + aromatic in D4 survey"),
    ("fb_methacrylonitrile", "Methacrylonitrile", ["methacrylonitrile", "2-propenenitrile, 2-methyl-"], ["nitrile", "alkene"],
     "conjugated vinylidene nitrile + alkene; probes both D4 nitrile intensity and D1 vinylidene wag"),

    # Weak or untested classes: sulfoxide/sulfone, nitro (aromatic & aliphatic), anhydride, acid_halide, silicon/siloxane
    ("fb_diphenyl_sulfone", "Diphenyl sulfone", ["diphenyl sulfone", "benzene, 1,1'-sulfonylbis-"], ["sulfur", "aromatic"],
     "aromatic sulfone (SO2 asym ~1320 + sym ~1155); exercises sulfonyl pair rule + aromatic ring (replaced sulfolane)"),
    ("fb_diphenyl_sulfoxide", "Diphenyl sulfoxide", ["diphenyl sulfoxide", "benzene, 1,1'-sulfinylbis-"], ["sulfur", "aromatic"],
     "aromatic sulfoxide (strong S=O ~1045 without SO2 pair); exercises sulfoxide_pattern rule + aromatic ring"),
    ("fb_1_nitropropane", "1-Nitropropane", ["1-nitropropane", "propane, 1-nitro-"], ["nitro"],
     "non-aromatic primary nitroalkane; exercises aliphatic NO2 antisymmetric (~1550) and symmetric (~1380) pair"),
    ("fb_m_nitrotoluene", "m-Nitrotoluene", ["m-nitrotoluene", "benzene, 1-methyl-3-nitro-"], ["nitro", "aromatic"],
     "aromatic nitro compound (meta-disubstituted); exercises nitro + aromatic + 3H/1H ring pattern"),
    ("fb_4_nitroanisole", "4-Nitroanisole", ["4-nitroanisole", "p-nitroanisole", "benzene, 1-methoxy-4-nitro-"], ["nitro", "ether", "aromatic"],
     "aryl alkyl ether + aromatic nitro; exercises multi-class separation of nitro vs aryl C-O-C vs para ring"),
    ("fb_phthalic_anhydride", "Phthalic anhydride", ["phthalic anhydride", "1,3-isobenzofurandione"], ["anhydride", "aromatic"],
     "conjugated aromatic cyclic anhydride; exercises anhydride coupled C=O doublet + ortho aromatic ring"),
    ("fb_octanoyl_chloride", "Octanoyl chloride", ["octanoyl chloride"], ["acid_halide"],
     "aliphatic acyl chloride; exercises acid_halide rule (carbonyl > 1800 cm^-1) without false ester or alkene (replaced butyryl/propionyl chloride)"),
    ("fb_octamethylcyclotetrasiloxane", "Octamethylcyclotetrasiloxane", ["octamethylcyclotetrasiloxane", "cyclotetrasiloxane, octamethyl-"], ["silicon"],
     "cyclic siloxane (Si-O-Si ~1080 + Si-CH3 ~1260/800); exercises silicon/siloxane rules without Si-H"),
    ("fb_1133_tetramethyldisiloxane", "1,1,3,3-Tetramethyldisiloxane", ["1,1,3,3-tetramethyldisiloxane", "disiloxane, 1,1,3,3-tetramethyl-"], ["silicon"],
     "hydride-terminated siloxane (Si-H ~2125 + Si-O-Si ~1060 + Si-CH3 ~1255); exercises silicon hydride + siloxane + methyl"),

    # --- round 4 expansion (33 new compounds; answers written before fetch) ---
    # Weak-band floors (a) & class coverage (c): nitriles of several lengths and types
    ("fb_nonanenitrile", "Nonanenitrile", ["nonanenitrile", "pelargononitrile"], ["nitrile"],
     "linear C9 aliphatic nitrile (C#N ~2250); tests alkene weak-band floor so weak ~1630 bands cannot trigger false alkene while probing nitrile coverage"),
    ("fb_decanenitrile", "Decanenitrile", ["decanenitrile", "caprinitrile"], ["nitrile"],
     "linear C10 aliphatic nitrile (C#N ~2250); extends aliphatic nitrile chain-length survey for C#N intensity vs alkene weak-band floor"),
    ("fb_4_bromobenzonitrile", "4-Bromobenzonitrile", ["4-bromobenzonitrile", "p-bromobenzonitrile", "benzonitrile, 4-bromo-"], ["nitrile", "aromatic", "alkyl_halide"],
     "para-bromo aromatic nitrile (2225 C#N + para ring + aryl C-Br); tests nitrile + aromatic + halobenzene weak-band floor while keeping C-Br conservative"),
    ("fb_phenylacetonitrile", "Phenylacetonitrile", ["phenylacetonitrile", "benzeneacetonitrile", "benzyl cyanide"], ["nitrile", "aromatic"],
     "unconjugated benzylic nitrile (2250 C#N + monosubstituted aromatic); tests nitrile + aromatic separation without alkene over-claim"),
    ("fb_adiponitrile", "Adiponitrile", ["adiponitrile", "hexanedinitrile"], ["nitrile"],
     "aliphatic dinitrile (C#N ~2250); tests nitrile coverage and weak-band floors with zero C=C or aromatic ring"),

    # Weak-band floors (a) & conservative alkyl_halide: halobenzenes
    ("fb_bromobenzene", "Bromobenzene", ["bromobenzene", "benzene, bromo-"], ["alkyl_halide", "aromatic"],
     "monosubstituted aryl bromide; tests alkene weak-band floor (~880/1600 overtones must not trigger alkene) while keeping C-Br conservative"),
    ("fb_chlorobenzene", "Chlorobenzene", ["chlorobenzene", "benzene, chloro-"], ["alkyl_halide", "aromatic"],
     "monosubstituted aryl chloride; tests alkene weak-band floor on halobenzene while keeping C-Cl conservative and aromatic confirmed"),
    ("fb_4_chlorotoluene", "4-Chlorotoluene", ["4-chlorotoluene", "p-chlorotoluene", "benzene, 1-chloro-4-methyl-"], ["alkyl_halide", "aromatic"],
     "para-disubstituted aryl chloride; tests alkene weak-band floor on para aromatic ring while keeping C-Cl conservative"),
    ("fb_14_dichlorobenzene", "1,4-Dichlorobenzene", ["1,4-dichlorobenzene", "p-dichlorobenzene", "benzene, 1,4-dichloro-"], ["alkyl_halide", "aromatic"],
     "symmetric para-dichlorobenzene; tests alkene weak-band floor and para 2H OOP ring pattern without false alkene"),

    # Weak-band floors (a) & silicon coverage (c): saturated siloxanes / alkoxysilane
    ("fb_octamethyltrisiloxane", "Octamethyltrisiloxane", ["octamethyltrisiloxane", "trisiloxane, octamethyl-"], ["silicon"],
     "linear saturated trisiloxane (Si-O-Si ~1060 + Si-CH3 ~1260/800); tests aromatic weak-band floor so weak ~1600/1550 bands do not trigger false aromatic"),
    ("fb_decamethyltetrasiloxane", "Decamethyltetrasiloxane", ["decamethyltetrasiloxane", "tetrasiloxane, decamethyl-"], ["silicon"],
     "linear saturated tetrasiloxane; tests aromatic weak-band floor on longer siloxane chain and probes silicon boundary/coverage"),
    ("fb_dodecamethylpentasiloxane", "Dodecamethylpentasiloxane", ["dodecamethylpentasiloxane", "pentasiloxane, dodecamethyl-"], ["silicon"],
     "linear saturated pentasiloxane; tests aromatic weak-band floor against weak combination bands near 1600 cm^-1"),
    ("fb_decamethylcyclopentasiloxane", "Decamethylcyclopentasiloxane", ["decamethylcyclopentasiloxane", "cyclopentasiloxane, decamethyl-"], ["silicon"],
     "10-membered cyclic saturated siloxane (D5); tests aromatic weak-band floor alongside octamethylcyclotetrasiloxane"),
    ("fb_tetraethoxysilane", "Tetraethoxysilane", ["tetraethoxysilane", "tetraethyl orthosilicate", "silicic acid, tetraethyl ester"], ["silicon"],
     "tetraalkoxysilane (Si-O-C ~1080-1100 without Si-CH3 or aromatic ring); probes silicon coverage and aromatic weak-band floor"),

    # Rule self-consistency (b) & class coverage (c): real anhydrides vs real acid halides
    ("fb_benzoic_anhydride", "Benzoic anhydride", ["benzoic anhydride", "benzoic acid, anhydride"], ["anhydride", "aromatic"],
     "acyclic conjugated aromatic anhydride (coupled C=O doublet ~1785/1725 + C-O); positive control that Possible anhydride second-carbonyl check keeps real anhydrides"),
    ("fb_butyric_anhydride", "Butyric anhydride", ["butyric anhydride", "butanoic acid, anhydride"], ["anhydride"],
     "acyclic aliphatic anhydride (coupled C=O doublet ~1815/1750 + C-O, no aromatic); tests Possible anhydride second-carbonyl requirement on open-chain anhydride"),
    ("fb_naphthalic_anhydride", "1,8-Naphthalic anhydride", ["naphthalic anhydride", "1,8-naphthalic anhydride", "1h,3h-naphtho[1,8-cd]pyran-1,3-dione"], ["anhydride", "aromatic"],
     "fused aromatic cyclic anhydride (coupled C=O doublet + naphthalene ring); tests Possible anhydride second-carbonyl requirement in condensed/solid phase"),
    ("fb_hexanoyl_chloride", "Hexanoyl chloride", ["hexanoyl chloride", "n-caproyl chloride", "caproyl chloride"], ["acid_halide"],
     "aliphatic acyl chloride (single high C=O >1800 cm^-1, no second carbonyl); tests Possible anhydride second-carbonyl check blocks false anhydride"),
    ("fb_isobutyryl_chloride", "Isobutyryl chloride", ["isobutyryl chloride", "isobutryl chloride", "propanoyl chloride, 2-methyl-"], ["acid_halide"],
     "branched aliphatic acyl chloride (single high C=O >1800 cm^-1); tests Possible anhydride must not fire without second carbonyl"),
    ("fb_4_chlorobenzoyl_chloride", "4-Chlorobenzoyl chloride", ["4-chlorobenzoyl chloride", "benzoyl chloride, 4-chloro-"], ["acid_halide", "aromatic", "alkyl_halide"],
     "para-substituted aromatic acyl chloride; tests aromatic acid_halide vs anhydride separation while keeping aryl C-Cl conservative"),

    # Weak-band floors (a) & class coverage (c): nitro, sulfoxide, sulfone, sulfate
    ("fb_2_nitropropane", "2-Nitropropane", ["2-nitropropane", "propane, 2-nitro-"], ["nitro"],
     "secondary aliphatic nitroalkane (NO2 asym ~1555 + sym ~1360); probes nitro coverage/boundary without aromatic ring"),
    ("fb_4_nitrotoluene", "4-Nitrotoluene", ["4-nitrotoluene", "p-nitrotoluene", "benzene, 1-methyl-4-nitro-"], ["nitro", "aromatic"],
     "para-nitrotoluene; probes aromatic nitro + para 2H OOP ring pattern and weak-band floors"),
    ("fb_1_nitrobutane", "1-Nitrobutane", ["1-nitrobutane", "butane, 1-nitro-"], ["nitro"],
     "primary aliphatic nitroalkane (NO2 asym ~1555 + sym ~1380); probes nitro coverage without aromatic interference"),
    ("fb_4_chloronitrobenzene", "4-Chloronitrobenzene", ["4-chloronitrobenzene", "p-chloronitrobenzene", "benzene, 1-chloro-4-nitro-"], ["nitro", "aromatic", "alkyl_halide"],
     "para-chloronitrobenzene; probes aromatic nitro + para 2H OOP ring while keeping aryl C-Cl conservative and testing weak-band floors"),
    ("fb_dimethyl_sulfate", "Dimethyl sulfate", ["dimethyl sulfate", "sulfuric acid, dimethyl ester"], ["sulfur"],
     "dialkyl sulfate (SO2 asym ~1385 + sym ~1195); probes sulfur coverage without aromatic ring"),
    ("fb_dibutyl_sulfone", "Dibutyl sulfone", ["dibutyl sulfone", "n-butyl sulfone", "butane, 1,1'-sulfonylbis-"], ["sulfur"],
     "aliphatic sulfone (SO2 ~1315/1135 without aromatic ring); isolates sulfonyl pair from aromatic bands"),
    ("fb_1_chloronaphthalene", "1-Chloronaphthalene", ["1-chloronaphthalene", "naphthalene, 1-chloro-"], ["alkyl_halide", "aromatic"],
     "bicyclic aryl chloride; tests alkene weak-band floor on bicyclic aromatic ring while keeping C-Cl conservative"),

    # Positive controls (d): real weak bands, non-terminal alkynes, alcohols, amines, esters
    ("fb_2_butyne", "2-Butyne", ["2-butyne"], ["alkyne"],
     "symmetric internal alkyne (weak/IR-forbidden C#C, no =C-H or sp C-H); verifies non-terminal alkyne does not false-trigger alcohol or amine"),
    ("fb_2_pentyne", "2-Pentyne", ["2-pentyne"], ["alkyne"],
     "unsymmetric internal alkyne (weak C#C ~2230 without sp C-H); verifies internal alkyne boundary vs terminal alkyne"),
    ("fb_cyclopentene", "Cyclopentene", ["cyclopentene"], ["alkene"],
     "strained cyclic cis-alkene with genuinely weak C=C (~1615) and =C-H (~3060); positive control that weak-band floors do not break real alkenes"),
    ("fb_1_hexene", "1-Hexene", ["1-hexene"], ["alkene"],
     "terminal aliphatic alkene (C=C ~1642 + 990/910 vinyl wags); positive control for alkene confirmation under weak-band floors"),
    ("fb_1_hexanol", "1-Hexanol", ["1-hexanol"], ["alcohol"],
     "linear primary aliphatic alcohol (broad O-H + primary C-O ~1055); positive control for alcohol confirmation"),
    ("fb_1_heptanol", "1-Heptanol", ["1-heptanol"], ["alcohol"],
     "linear C7 primary aliphatic alcohol (broad O-H + primary C-O ~1055); positive control for condensed-phase alcohol confirmation"),
    ("fb_1_heptene", "1-Heptene", ["1-heptene"], ["alkene"],
     "terminal C7 aliphatic alkene (C=C ~1642 + 990/910 vinyl wags); positive control for alkene confirmation under weak-band floors"),
    ("fb_ethyl_butyrate", "Ethyl butyrate", ["ethyl butyrate", "butanoic acid, ethyl ester"], ["ester"],
     "aliphatic ester (C=O ~1740 + acyl C-O ~1180); positive control for ester without triggering alcohol or alkene"),
    ("fb_tributylamine", "Tributylamine", ["tributylamine", "1-butanamine, n,n-dibutyl-"], ["amine"],
     "tertiary aliphatic amine (C-N without N-H stretch); probes conservative amine boundary without false alkyne or alcohol"),
    ("fb_4_nitrobenzoic_acid", "4-Nitrobenzoic acid", ["4-nitrobenzoic acid", "p-nitrobenzoic acid", "benzoic acid, 4-nitro-"], ["nitro", "carboxylic_acid", "aromatic"],
     "solid aromatic nitro carboxylic acid; probes nitro + para aromatic + carboxylic_acid in solid phase without false alkene"),
    ("fb_terephthalonitrile", "Terephthalonitrile", ["terephthalonitrile", "1,4-benzenedicarbonitrile"], ["nitrile", "aromatic"],
     "solid para-dinitrile; probes conjugated nitrile + para aromatic in solid phase without false alkene"),
    ("fb_1_octanol", "1-Octanol", ["1-octanol"], ["alcohol"],
     "condensed-phase C8 primary alcohol; positive control that weak-band floors do not break real alcohol confirmation"),
    ("fb_benzyl_benzoate", "Benzyl benzoate", ["benzyl benzoate", "benzoic acid, phenylmethyl ester"], ["ester", "aromatic"],
     "liquid aromatic ester; positive control for ester + aromatic without triggering false alcohol or anhydride"),
    ("fb_phthalimide", "Phthalimide", ["phthalimide", "1h-isoindole-1,3(2h)-dione"], ["amide", "aromatic"],
     "solid cyclic imide (coupled C=O + N-H); tests imide carbonyl doublet does not false-trigger anhydride or alcohol"),
    ("fb_2_butanol", "2-Butanol", ["2-butanol", "sec-butyl alcohol"], ["alcohol"],
     "secondary aliphatic alcohol (broad O-H + secondary C-O ~1100); positive control for condensed-phase alcohol confirmation"),
    ("fb_1_decanol", "1-Decanol", ["1-decanol"], ["alcohol"],
     "C10 linear primary alcohol (broad O-H + primary C-O ~1055); positive control for alcohol without false alkene from long alkyl chain"),
    ("fb_2_ethyl_1_hexanol", "2-Ethyl-1-hexanol", ["2-ethyl-1-hexanol", "1-hexanol, 2-ethyl-"], ["alcohol"],
     "branched primary aliphatic alcohol; positive control for condensed-phase alcohol under weak-band floors"),
    ("fb_2_chlorotoluene", "2-Chlorotoluene", ["2-chlorotoluene", "o-chlorotoluene", "benzene, 1-chloro-2-methyl-"], ["alkyl_halide", "aromatic"],
     "ortho-chlorotoluene; tests alkene weak-band floor on ortho aromatic ring while keeping aryl C-Cl conservative"),
    ("fb_1_hexylamine", "1-Hexylamine", ["1-hexylamine", "1-hexanamine", "hexylamine"], ["amine"],
     "primary aliphatic amine (-NH2 doublet + ~1610 scissor); positive control for real primary amine confirmation"),
    ("fb_methyl_octanoate", "Methyl octanoate", ["methyl octanoate", "octanoic acid, methyl ester"], ["ester"],
     "long-chain aliphatic methyl ester; positive control for ester without triggering false alcohol or alkene"),
    ("fb_2_heptanone", "2-Heptanone", ["2-heptanone", "methyl amyl ketone"], ["ketone"],
     "aliphatic methyl ketone; negative control against weak-band alkene or alcohol over-claims"),
    ("fb_1_bromopentane", "1-Bromopentane", ["1-bromopentane", "pentane, 1-bromo-"], ["alkyl_halide", "alkane"],
     "primary alkyl bromide; tests conservative alkyl_halide stance and weak-band floors"),
    ("fb_butyl_butyrate", "Butyl butyrate", ["butyl butyrate", "butanoic acid, butyl ester"], ["ester"],
     "symmetric aliphatic ester; positive control for ester without triggering alcohol or alkene"),
    ("fb_o_tolunitrile", "o-Tolunitrile", ["o-tolunitrile", "benzonitrile, 2-methyl-"], ["nitrile", "aromatic"],
     "ortho-methyl aromatic nitrile; tests conjugated C#N + ortho aromatic ring without false alkene"),
    ("fb_m_tolunitrile", "m-Tolunitrile", ["m-tolunitrile", "benzonitrile, 3-methyl-"], ["nitrile", "aromatic"],
     "meta-methyl aromatic nitrile; tests conjugated C#N + meta aromatic ring without false alkene"),
    ("fb_o_nitrotoluene", "o-Nitrotoluene", ["o-nitrotoluene", "benzene, 1-methyl-2-nitro-"], ["nitro", "aromatic"],
     "ortho-nitrotoluene; probes aromatic nitro + ortho ring pattern and weak-band floors"),
    ("fb_octylamine", "Octylamine", ["octylamine", "1-octanamine", "n-octylamine"], ["amine"],
     "C8 primary aliphatic amine (-NH2 doublet + scissor); positive control for primary amine on long alkyl chain without false alkene"),
    ("fb_heptylamine", "Heptylamine", ["heptylamine", "1-heptanamine", "n-heptylamine"], ["amine"],
     "C7 primary aliphatic amine (-NH2 doublet + scissor); positive control for primary amine confirmation"),
    ("fb_benzyl_chloride", "Benzyl chloride", ["benzyl chloride", "benzene, (chloromethyl)-"], ["alkyl_halide", "aromatic"],
     "benzylic chloride; tests alkene weak-band floor on monosubstituted ring while keeping C-Cl conservative"),
    ("fb_1_phenylethanol", "1-Phenylethanol", ["1-phenylethanol", "benzenemethanol, alpha-methyl-"], ["alcohol", "aromatic"],
     "secondary benzylic alcohol; positive control for alcohol + monosubstituted aromatic under weak-band floors"),
    ("fb_allyl_alcohol", "Allyl alcohol", ["allyl alcohol", "2-propen-1-ol"], ["alcohol", "alkene"],
     "bifunctional primary alcohol + terminal alkene; positive control that weak-band floors preserve both alkene and alcohol"),
    ("fb_heptanoic_acid", "Heptanoic acid", ["heptanoic acid"], ["carboxylic_acid"],
     "C7 aliphatic carboxylic acid; positive control for carboxylic acid dimer O-H + C=O without false alkene"),

    # --- stratified baseline expansion (69 new compounds; answers written before fetch) ---
    # Aldehydes (gas, solution, solid; aliphatic linear, alicyclic, aromatic conjugated, phenolic)
    ("fb_propanal", "Propanal", ["propanal", "propionaldehyde"], ["aldehyde"],
     "short C3 aliphatic aldehyde (gas); tests aldehyde C=O (~1735) + Fermi C-H doublet (2720/2820) without ketone over-claim"),
    ("fb_pentanal", "Pentanal", ["pentanal", "valeraldehyde"], ["aldehyde"],
     "linear C5 aliphatic aldehyde (vapor); probes aldehyde Fermi C-H doublet persistence across chain lengths"),
    ("fb_heptanal", "Heptanal", ["heptanal", "heptaldehyde"], ["aldehyde"],
     "C7 aliphatic aldehyde (solution); tests condensed-phase aldehyde C=O + Fermi doublet vs C-H envelope"),
    ("fb_p_tolualdehyde", "4-Methylbenzaldehyde", ["4-methylbenzaldehyde", "p-tolualdehyde", "benzaldehyde, 4-methyl-"], ["aldehyde", "aromatic"],
     "para-substituted conjugated aromatic aldehyde (solution); tests lowered conjugated C=O (~1700) + Fermi doublet + para 2H ring"),
    ("fb_4_hydroxybenzaldehyde", "4-Hydroxybenzaldehyde", ["4-hydroxybenzaldehyde", "benzaldehyde, 4-hydroxy-"], ["aldehyde", "alcohol", "aromatic"],
     "solid phenolic conjugated aldehyde (split mull); probes aldehyde + phenolic O-H + para aromatic ring in solid phase"),
    ("fb_4_chlorobenzaldehyde", "4-Chlorobenzaldehyde", ["4-chlorobenzaldehyde", "p-chlorobenzaldehyde", "benzaldehyde, 4-chloro-"], ["aldehyde", "aromatic", "alkyl_halide"],
     "para-chloro aromatic aldehyde (gas); tests conjugated aldehyde + para ring while keeping aryl C-Cl conservative"),
    ("fb_cyclohexanecarboxaldehyde", "Cyclohexanecarboxaldehyde", ["cyclohexanecarboxaldehyde", "cyclohexylmethanal"], ["aldehyde"],
     "alicyclic non-conjugated aldehyde (gas); probes aldehyde Fermi doublet on saturated ring without aromatic ring"),

    # Amides (primary, secondary, tertiary, lactam; aliphatic & aromatic; gas, solution, solid)
    ("fb_butanamide", "Butyramide", ["butanamide", "butyramide"], ["amide"],
     "primary aliphatic amide (solid split mull); tests NH2 doublet + Amide I/II in condensed phase without false amine"),
    ("fb_isobutyramide", "Isobutyramide", ["isobutyramide", "propanamide, 2-methyl-"], ["amide"],
     "branched primary aliphatic amide (solid split mull); probes solid-phase primary amide NH2 stretch + Amide I/II"),
    ("fb_benzamide", "Benzamide", ["benzamide"], ["amide", "aromatic"],
     "primary aromatic amide (solid Nujol mull); tests primary amide NH2 doublet + Amide I/II alongside monosubstituted ring"),
    ("fb_n_ethylacetamide", "N-Ethylacetamide", ["n-ethylacetamide", "acetamide, n-ethyl-"], ["amide"],
     "secondary acyclic aliphatic amide (solution); tests single N-H stretch + Amide I (~1650) + Amide II (~1550)"),
    ("fb_n_methylbenzamide", "N-Methylbenzamide", ["n-methylbenzamide", "benzamide, n-methyl-"], ["amide", "aromatic"],
     "secondary aromatic amide (solution); tests secondary amide N-H + Amide I/II separation from aromatic ring modes"),
    ("fb_caprolactam", "Caprolactam", ["caprolactam", "2h-azepin-2-one, hexahydro-"], ["amide"],
     "7-membered cyclic lactam (solution); probes cis secondary amide where Amide II is weak/absent"),
    ("fb_nn_dimethylacetamide", "N,N-Dimethylacetamide", ["n,n-dimethylacetamide", "acetamide, n,n-dimethyl-"], ["amide"],
     "tertiary aliphatic amide lacking N-H (gas); tests conservative amide boundary when N-H and Amide II are absent"),

    # Pure saturated alkanes (negative controls across liquid neat & gas)
    ("fb_hexane", "Hexane", ["hexane", "n-hexane"], ["alkane"],
     "linear C6 saturated alkane (liquid neat); negative control verifying alkyl C-H/CH2/CH3 does not false-trigger alkene, ether, or aromatic"),
    ("fb_heptane", "Heptane", ["heptane", "n-heptane"], ["alkane"],
     "linear C7 saturated alkane (liquid neat); negative control against weak-band alkene/aromatic over-claims"),
    ("fb_cyclohexane", "Cyclohexane", ["cyclohexane"], ["alkane"],
     "unsubstituted cyclic alkane without CH3 (liquid neat); tests CH2 scissor/rock without CH3 umbrella false triggers"),
    ("fb_isooctane", "2,2,4-Trimethylpentane", ["2,2,4-trimethylpentane", "pentane, 2,2,4-trimethyl-", "isooctane"], ["alkane"],
     "highly branched saturated alkane (gas); tests tert-butyl/isopropyl C-H bends without false functional-group claims"),

    # Acid halides (aliphatic & aromatic; mono- & di-acyl; gas & solution)
    ("fb_2_chlorobenzoyl_chloride", "2-Chlorobenzoyl chloride", ["2-chlorobenzoyl chloride", "o-chlorobenzoyl chloride", "benzoyl chloride, 2-chloro-"], ["acid_halide", "aromatic", "alkyl_halide"],
     "ortho-chloro aromatic acyl chloride (gas); tests high C=O + ortho ring without false ester or anhydride"),
    ("fb_p_toluoyl_chloride", "4-Methylbenzoyl chloride", ["4-methylbenzoyl chloride", "p-toluoyl chloride", "p-toluyl chloride", "benzoyl chloride, 4-methyl-"], ["acid_halide", "aromatic"],
     "para-methyl aromatic acyl chloride (gas); tests Fermi-split aroyl chloride doublet (~1775/1735) does not trigger ester or anhydride"),
    ("fb_terephthaloyl_chloride", "Terephthaloyl chloride", ["terephthaloyl chloride", "1,4-benzenedicarbonyl dichloride"], ["acid_halide", "aromatic"],
     "para-aromatic diacyl chloride (solution); tests condensed-phase aroyl chloride vs ester/anhydride separation"),
    ("fb_adipoyl_chloride", "Adipoyl chloride", ["adipoyl chloride", "adipoyl dichloride", "hexanedioyl dichloride"], ["acid_halide"],
     "aliphatic diacyl chloride (solution); tests ~1800 cm^-1 C=O in condensed phase without false anhydride or oop_overtone"),

    # Anhydrides (cyclic saturated, cyclic aromatic, dianhydride; gas & solid mull)
    ("fb_3_nitrophthalic_anhydride", "3-Nitrophthalic anhydride", ["3-nitrophthalic anhydride", "1,3-isobenzofurandione, 4-nitro-"], ["anhydride", "nitro", "aromatic"],
     "solid nitro-substituted cyclic aromatic anhydride (mineral oil mull); tests coupled anhydride C=O doublet alongside NO2 in solid phase"),
    ("fb_tetrachlorophthalic_anhydride", "Tetrachlorophthalic anhydride", ["tetrachlorophthalic anhydride", "1,3-isobenzofurandione, 4,5,6,7-tetrachloro-", "1,3-isobenzofurandione, tetrachloro-"], ["anhydride", "aromatic", "alkyl_halide"],
     "perchlorinated cyclic aromatic anhydride lacking aromatic C-H (split mull); tests anhydride doublet when ring C-H is absent"),
    ("fb_pyromellitic_dianhydride", "Pyromellitic dianhydride", ["pyromellitic dianhydride", "1,2,4,5-benzenetetracarboxylic dianhydride", "1h,3h-benzo[1,2-c:4,5-c']difuran-1,3,5,7-tetrone"], ["anhydride", "aromatic"],
     "symmetric aromatic dianhydride (gas); tests high-frequency 5-ring anhydride doublet (~1855/1795) without false ester"),
    ("fb_4_methylphthalic_anhydride", "4-Methylphthalic anhydride", ["4-methylphthalic anhydride", "1,3-isobenzofurandione, 5-methyl-"], ["anhydride", "aromatic"],
     "substituted cyclic aromatic anhydride (gas); tests coupled C=O doublet + 1,2,4-ring pattern"),
    ("fb_hexahydro_phthalic_anhydride", "1,2-Cyclohexanedicarboxylic anhydride", ["1,2-cyclohexanedicarboxylic anhydride", "hexahydrophthalic anhydride", "1,3-isobenzofurandione, hexahydro-"], ["anhydride"],
     "non-aromatic saturated 5-ring cyclic anhydride; isolates cyclic anhydride C=O doublet (~1860/1785) from aromatic modes"),

    # Ethers (aliphatic, cyclic, vinyl, aryl, heteroaromatic; gas & solution)
    ("fb_anisole", "Anisole", ["anisole", "benzene, methoxy-"], ["ether", "aromatic"],
     "prototypical aryl methyl ether (gas); tests aryl-O-C (~1250/1040) alongside monosubstituted aromatic ring"),
    ("fb_dibutyl_ether", "Dibutyl ether", ["dibutyl ether", "butane, 1,1'-oxybis-", "butyl ether"], ["ether"],
     "linear long-chain dialkyl ether (gas); tests aliphatic C-O-C (~1120) against long alkyl C-H without carbonyl"),
    ("fb_tetrahydropyran", "Tetrahydropyran", ["tetrahydropyran", "2h-pyran, tetrahydro-"], ["ether"],
     "unstrained 6-ring cyclic aliphatic ether (gas); tests cyclic C-O-C (~1095) without false alcohol or ester"),
    ("fb_ethyl_vinyl_ether", "Ethyl vinyl ether", ["ethyl vinyl ether", "ethene, ethoxy-"], ["ether", "alkene"],
     "enol ether (solution); tests conjugated C=C (~1615/1640) + vinyl C-O-C (~1200) coexistence"),
    ("fb_benzofuran", "Benzofuran", ["benzofuran"], ["ether", "aromatic"],
     "bicyclic heteroaromatic ether (solution); tests condensed-phase aryl ether + aromatic separation"),

    # Sulfur (thiols, thioether, sulfonyl chlorides, sulfonamide; gas, liquid, solution, solid)
    ("fb_1_butanethiol", "1-Butanethiol", ["1-butanethiol", "butanethiol"], ["sulfur"],
     "aliphatic thiol (gas); probes weak S-H (~2570) conservative sulfur boundary without false S=O or SO2"),
    ("fb_thiophenol", "Benzenethiol", ["benzenethiol", "thiophenol"], ["sulfur", "aromatic"],
     "aromatic thiol (gas); probes weak S-H (~2570) + monosubstituted aromatic ring"),
    ("fb_dimethyl_sulfide", "Dimethyl sulfide", ["dimethyl sulfide", "methane, thiobis-"], ["sulfur"],
     "simple aliphatic thioether (liquid neat); negative control for C-S without S=O/SO2 or false ether/alkene"),
    ("fb_methanesulfonyl_chloride", "Methanesulfonyl chloride", ["methanesulfonyl chloride", "methylsulfonyl chloride"], ["sulfur"],
     "aliphatic sulfonyl chloride (gas); tests strong SO2 (~1380/1175) shift without aromatic bands"),
    ("fb_p_toluenesulfonamide", "p-Toluenesulfonamide", ["p-toluenesulfonamide", "benzenesulfonamide, 4-methyl-"], ["sulfur", "aromatic", "amide"],
     "solid primary aromatic sulfonamide (split mull); tests sulfonamide NH2 doublet + SO2 pair + para aromatic ring"),
    ("fb_benzenesulfonyl_chloride", "Benzenesulfonyl chloride", ["benzenesulfonyl chloride", "phenylsulfonyl chloride"], ["sulfur", "aromatic"],
     "aromatic sulfonyl chloride (solution); tests high-frequency SO2 pair (~1375/1185) + monosubstituted ring"),

    # Phosphorus (phosphates, phosphites, phosphonates, phosphine; liquid neat & solution)
    ("fb_tributyl_phosphate", "Tributyl phosphate", ["tributyl phosphate", "phosphoric acid, tributyl ester"], ["phosphorus"],
     "trialkyl phosphate (solution); tests strong P=O (~1280) + P-O-C (~1030) conservative indeterminate phosphorus stance"),
    ("fb_triphenylphosphine", "Triphenylphosphine", ["triphenylphosphine", "phosphine, triphenyl-"], ["phosphorus", "aromatic"],
     "triaryl phosphine lacking P=O (solution); tests aromatic confirmation while keeping P-Ar conservative"),
    ("fb_trimethyl_phosphite", "Trimethyl phosphite", ["trimethyl phosphite", "phosphorous acid, trimethyl ester"], ["phosphorus"],
     "trialkyl phosphite (solution); tests P-O-C (~1020) without P=O must not false-trigger ether or silicon"),
    ("fb_diethyl_phosphite", "Diethyl phosphite", ["diethyl phosphite", "phosphonic acid, diethyl ester"], ["phosphorus"],
     "dialkyl phosphonate with P-H (~2430) + P=O (~1260) + P-O-C (solution); tests P-H vs nitrile/alkyne/thiol separation"),
    ("fb_dimethyl_methylphosphonate", "Dimethyl methylphosphonate", ["dimethyl methylphosphonate", "phosphonic acid, methyl-, dimethyl ester"], ["phosphorus"],
     "alkyl phosphonate (liquid neat); tests neat-phase P=O + P-O-C + P-CH3 (~1315) without false silicon or nitro"),
    ("fb_diethyl_chlorophosphate", "Diethyl chlorophosphate", ["diethyl chlorophosphate", "phosphorochloridic acid, diethyl ester"], ["phosphorus"],
     "dialkyl phosphorochloridate; tests P=O (~1290) + P-O-C (~1030) conservative phosphorus handling"),

    # Carboxylate salts (solid mulls; probes -COO- antisym/sym pair without carbonyl >1700)
    ("fb_sodium_butyrate", "Sodium butyrate", ["sodium butyrate", "butanoic acid, sodium salt"], ["carboxylate"],
     "aliphatic carboxylate salt (solid split mull); tests -COO- antisymmetric (~1560) and symmetric (~1410) pair"),
    ("fb_sodium_oxalate", "Sodium oxalate", ["sodium oxalate", "ethanedioic acid, disodium salt"], ["carboxylate"],
     "dicarboxylate salt lacking C-H (solid split mull); isolates -COO- stretches (~1630/1335) without alkyl C-H"),
    ("fb_acetic_acid_calcium_salt", "Acetic acid, calcium salt", ["acetic acid, calcium salt", "calcium acetate"], ["carboxylate"],
     "divalent metal carboxylate salt (solid mineral oil mull); tests -COO- pair (~1560/1420) in mineral oil mull"),
    ("fb_barium_acetate", "Acetic acid, barium salt", ["acetic acid, barium salt", "barium acetate"], ["carboxylate"],
     "barium acetate (solid mineral oil mull); tests -COO- pair (~1550/1410) without false nitro or amide"),

    # Phase & structural supplementation for existing classes (solid/liquid/solution diversity)
    ("fb_octanoic_acid", "Octanoic acid", ["octanoic acid", "caprylic acid"], ["carboxylic_acid"],
     "C8 aliphatic carboxylic acid (solution); tests condensed-phase acid dimer O-H + C=O (~1710) + 940 OOP bend"),
    ("fb_salicylic_acid", "Salicylic acid", ["salicylic acid", "benzoic acid, 2-hydroxy-"], ["carboxylic_acid", "alcohol", "aromatic"],
     "intramolecularly H-bonded phenolic acid (solid KBr pellet); tests shifted C=O (~1660) + phenolic O-H + ortho ring"),
    ("fb_oleic_acid", "Oleic acid", ["oleic acid", "9-octadecenoic acid (z)-"], ["carboxylic_acid", "alkene"],
     "long-chain unsaturated fatty acid (liquid neat); tests carboxylic_acid + weak internal cis alkene in neat liquid"),
    ("fb_4_methyl_2_pentanone", "4-Methyl-2-pentanone", ["4-methyl-2-pentanone", "2-pentanone, 4-methyl-", "methyl isobutyl ketone"], ["ketone"],
     "branched aliphatic methyl ketone (gas); tests gas-phase ketone C=O (~1725) without false ester or alkene"),
    ("fb_acetophenone_4_methyl", "4-Methylacetophenone", ["4-methylacetophenone", "p-methylacetophenone", "ethanone, 1-(4-methylphenyl)-"], ["ketone", "aromatic"],
     "para-substituted conjugated aryl ketone (solution); tests conjugated ketone C=O (~1685) + para 2H aromatic ring"),
    ("fb_4_methoxyacetophenone", "4-Methoxyacetophenone", ["4-methoxyacetophenone", "ethanone, 1-(4-methoxyphenyl)-"], ["ketone", "ether", "aromatic"],
     "para-methoxy aryl ketone (solution); tests conjugated ketone + aryl ether C-O-C + para aromatic coexistence"),
    ("fb_diethoxydimethylsilane", "Diethoxydimethylsilane", ["diethoxydimethylsilane", "dimethyl diethoxy silane", "silane, diethoxydimethyl-"], ["silicon"],
     "alkoxydimethylsilane (liquid neat); provides neat-liquid silicon sample with Si-Me (~1260/805) and Si-O-C (~1080)"),
    ("fb_tetravinylsilane", "Tetravinylsilane", ["tetravinylsilane", "silane, tetraethenyl-"], ["silicon", "alkene"],
     "vinylsilane lacking Si-O or Si-Me (solid between salts); tests solid-phase silicon + vinyl alkene coexistence"),
    ("fb_phenylsilane", "Phenylsilane", ["phenylsilane", "silane, phenyl-"], ["silicon", "aromatic"],
     "aromatic silane with SiH3 (~2155/915) (solution); tests Si-H + monosubstituted aromatic ring"),
    ("fb_dimethyl_phthalate", "Dimethyl phthalate", ["dimethyl phthalate", "1,2-benzenedicarboxylic acid, dimethyl ester"], ["ester", "aromatic"],
     "ortho aromatic diester (solution); tests conjugated aryl ester C=O + acyl C-O + ortho 4H ring"),
    ("fb_propyl_acetate", "Propyl acetate", ["propyl acetate", "acetic acid, propyl ester"], ["ester"],
     "short linear aliphatic acetate (solution); tests solution-phase ester C=O (~1740) + C-O (~1240/1045)"),
    ("fb_methyl_methacrylate", "Methyl methacrylate", ["methyl methacrylate", "2-propenoic acid, 2-methyl-, methyl ester", "2-methylacrylic, methyl ester"], ["ester", "alkene"],
     "conjugated vinylidene ester (gas); tests ester + vinylidene alkene coexistence without false alcohol"),
    ("fb_trans_stilbene", "trans-Stilbene", ["trans-stilbene", "benzene, 1,1'-(1,2-ethenediyl)bis-, (e)-", "stilbene"], ["alkene", "aromatic"],
     "conjugated trans-diaryl alkene (solution); tests trans =CH wag (~960) + monosubstituted aromatic without C=C over-suppression"),
    ("fb_diphenylamine", "Diphenylamine", ["diphenylamine", "benzenamine, n-phenyl-"], ["amine", "aromatic"],
     "solid secondary diaryl amine (solid); tests single sharp N-H (~3380) + C-N (~1315) + monosubstituted aromatic in solid phase"),
    ("fb_p_toluidine", "p-Toluidine", ["p-toluidine", "benzenamine, 4-methyl-"], ["amine", "aromatic"],
     "primary para-substituted arylamine (solution); tests aniline NH2 doublet + scissor + para 2H ring"),
    ("fb_1_chlorobutane", "1-Chlorobutane", ["1-chlorobutane", "butane, 1-chloro-"], ["alkyl_halide", "alkane"],
     "primary alkyl chloride (solution); tests conservative C-Cl stance alongside saturated alkyl chain"),
    ("fb_benzotrifluoride", "Benzotrifluoride", ["benzotrifluoride", "alpha,alpha,alpha-trifluorotoluene", "benzene, (trifluoromethyl)-"], ["alkyl_halide", "aromatic"],
     "aryl CF3 compound (solution); tests strong C-F bands (~1325/1130) + aromatic ring without false ether or silicon"),
    ("fb_2_naphthol", "2-Naphthol", ["2-naphthol", "2-naphthalenol"], ["alcohol", "aromatic"],
     "solid bicyclic phenol (solid); tests solid-phase broad H-bonded O-H + phenolic C-O + naphthalene ring"),
    ("fb_1_nitronaphthalene", "1-Nitronaphthalene", ["1-nitronaphthalene", "naphthalene, 1-nitro-"], ["nitro", "aromatic"],
     "bicyclic aromatic nitro compound (solution); tests solution-phase NO2 pair alongside fused bicyclic aromatic ring"),
    ("fb_diphenylacetylene", "Diphenylacetylene", ["diphenylacetylene", "benzene, 1,1'-(1,2-ethynediyl)bis-"], ["alkyne", "aromatic"],
     "symmetric internal diaryl alkyne (solution); tests conservative internal alkyne stance alongside monosubstituted aromatic"),
    ("fb_malononitrile", "Malononitrile", ["malononitrile", "propanedinitrile"], ["nitrile"],
     "aliphatic dinitrile (liquid neat); tests neat-liquid unconjugated C#N (~2270) without false aromatic or alkene"),
    # --- second expansion: the classes the stratified baseline found thin ---
    # aldehyde had a single sample; the rule could not be judged at all
    ("fb_propanal", "Propanal", ["propanal"], ["aldehyde"],
     "short-chain aliphatic aldehyde; the C=O at ~1730 with the aldehyde C-H Fermi doublet near 2720/2820"),
    ("fb_pentanal", "Pentanal", ["pentanal"], ["aldehyde"],
     "medium-chain aliphatic aldehyde; checks the Fermi doublet survives at a different chain length"),
    ("fb_heptanal", "Heptanal", ["heptanal"], ["aldehyde"],
     "long-chain aliphatic aldehyde; the C-H envelope near 3000 must not be mistaken for the aldehyde C-H"),
    ("fb_p_tolualdehyde", "p-Tolualdehyde", ["4-methylbenzaldehyde", "benzaldehyde, 4-methyl-"], ["aldehyde", "aromatic"],
     "aromatic aldehyde; ring evidence and the aldehyde pair together, and the ring C-H must not be read as the aldehyde C-H"),
    ("fb_4_chlorobenzaldehyde", "4-Chlorobenzaldehyde", ["benzaldehyde, 4-chloro-"], ["aldehyde", "aromatic", "alkyl_halide"],
     "aromatic aldehyde carrying C-Cl; the aldehyde pair and the ring must both be read, and the C-Cl must stay unconfirmed"),
    ("fb_4_hydroxybenzaldehyde", "4-Hydroxybenzaldehyde", ["benzaldehyde, 4-hydroxy-"], ["aldehyde", "alcohol", "aromatic"],
     "aromatic aldehyde carrying phenolic O-H; the O-H band near 3200-3600 must not be taken for an N-H or an sp C-H"),
    ("fb_cyclohexanecarboxaldehyde", "Cyclohexanecarboxaldehyde", ["cyclohexanecarboxaldehyde"], ["aldehyde", "alkane"],
     "gas-phase aliphatic aldehyde on a ring; separates the aldehyde pair from the ring C-H envelope"),
    # amide had two samples; primary, secondary and tertiary were untested
    ("fb_butanamide", "Butanamide", ["n-butyramide", "butanamide"], ["amide"],
     "primary aliphatic amide; the NH2 doublet plus Amide I and Amide II must all be found"),
    ("fb_isobutyramide", "Isobutyramide", ["isobutyramide"], ["amide"],
     "branched primary amide; the same three witnesses with a different skeleton"),
    ("fb_benzamide", "Benzamide", ["benzamide"], ["amide", "aromatic"],
     "primary aromatic amide; Amide I near 1650 sits close to aromatic C=C, so the ring must not be mistaken for it"),
    ("fb_n_methylbenzamide", "N-Methylbenzamide", ["benzamide, n-methyl-"], ["amide", "aromatic"],
     "secondary aromatic amide; one N-H stretch only, so the unresolved-window list must be honest"),
    ("fb_n_ethylacetamide", "N-Ethylacetamide", ["n-ethylacetamide"], ["amide"],
     "secondary aliphatic amide; one N-H stretch with a scissor, the case that most needs an honest window list"),
    ("fb_nn_dimethylacetamide", "N,N-Dimethylacetamide", ["n,n-dimethylacetamide", "formamide, n,n-dimethyl-"], ["amide"],
     "tertiary amide; no N-H at all, so only Amide I and C-N may stand and the tool must not invent an N-H"),
    ("fb_caprolactam", "Caprolactam", ["caprolactam"], ["amide", "alkane"],
     "cyclic lactam; the ring C=O near 1650 with an N-H, a case where ring strain moves the carbonyl"),
    # carboxylic acid had four samples, all of one phase
    ("fb_heptanoic_acid", "Heptanoic acid", ["heptanoic acid"], ["carboxylic_acid"],
     "gas-phase aliphatic acid; the monomer C=O at ~1790 with a free O-H, no dimer band"),
    # acid halide had four samples; a benzylic chloride is a different class
    ("fb_benzyl_chloride", "Benzyl chloride", ["benzyl chloride"], ["aromatic", "alkyl_halide"],
     "benzylic chloride; C-Cl sits in the fingerprint region, so it must stay unconfirmed while the ring is read"),
    # alcohol and alkene together: an allylic alcohol has both
    ("fb_allyl_alcohol", "Allyl alcohol", ["2-propen-1-ol", "allyl alcohol"], ["alcohol", "alkene"],
     "allylic alcohol; an O-H next to a C=C, so neither may swallow the other"),
    ("fb_1_phenylethanol", "1-Phenylethanol", ["1-phenylethanol"], ["alcohol", "aromatic"],
     "secondary benzylic alcohol; the O-H overlaps the aromatic C-H region, a known crowding case"),
]

# Known CAS numbers so we can enforce CAS-level exclusion BEFORE fetching from NIST.
CANDIDATE_CAS = {
    "fb_diethylamine": "109-89-7",
    "fb_diisopropyl_ether": "108-20-3",
    "fb_diethyl_oxalate": "95-92-1",
    "fb_benzyl_amine": "100-46-9",
    "fb_trimethyl_phosphate_gas": "512-56-1",
    "fb_1_octene": "111-66-0",
    "fb_2_methyl_1_pentene": "763-29-1",
    "fb_trans_3_hexene": "13269-52-8",
    "fb_cis_cyclooctene": "931-87-3",
    "fb_1_methylcyclohexene": "591-49-1",
    "fb_cyclopentanone": "120-92-3",
    "fb_2_hexanone": "591-78-6",
    "fb_methyl_isobutyrate": "547-63-7",
    "fb_butanal": "123-72-8",
    "fb_1_pentyne": "627-19-0",
    "fb_1_heptyne": "628-71-7",
    "fb_3_hexyne": "928-49-4",
    "fb_1_pentanol": "71-41-0",
    "fb_cyclopentanol": "96-41-3",
    "fb_2_methyl_2_butanol": "75-85-4",
    "fb_p_cresol": "106-44-5",
    "fb_butylamine": "109-73-9",
    "fb_cyclohexylamine": "108-91-8",
    "fb_dibutylamine": "111-92-2",
    "fb_morpholine": "110-91-8",
    "fb_nn_dimethylaniline": "121-69-7",
    "fb_1_octyne": "629-05-0",
    "fb_propargyl_alcohol": "107-19-7",
    "fb_hexanenitrile": "628-73-9",
    "fb_isobutyronitrile": "78-82-0",
    "fb_p_tolunitrile": "104-85-8",
    "fb_methacrylonitrile": "126-98-7",
    "fb_diphenyl_sulfone": "127-63-9",
    "fb_diphenyl_sulfoxide": "945-51-7",
    "fb_1_nitropropane": "108-03-2",
    "fb_m_nitrotoluene": "99-08-1",
    "fb_4_nitroanisole": "100-17-4",
    "fb_phthalic_anhydride": "85-44-9",
    "fb_octanoyl_chloride": "111-64-8",
    "fb_octamethylcyclotetrasiloxane": "556-67-2",
    "fb_1133_tetramethyldisiloxane": "3277-26-7",
    "fb_nonanenitrile": "2243-27-8",
    "fb_decanenitrile": "1975-78-6",
    "fb_4_bromobenzonitrile": "623-00-7",
    "fb_phenylacetonitrile": "140-29-4",
    "fb_adiponitrile": "111-69-3",
    "fb_bromobenzene": "108-86-1",
    "fb_chlorobenzene": "108-90-7",
    "fb_4_chlorotoluene": "106-43-4",
    "fb_14_dichlorobenzene": "106-46-7",
    "fb_1_chloronaphthalene": "90-13-1",
    "fb_octamethyltrisiloxane": "107-51-7",
    "fb_decamethyltetrasiloxane": "141-62-8",
    "fb_dodecamethylpentasiloxane": "141-63-9",
    "fb_decamethylcyclopentasiloxane": "541-02-6",
    "fb_tetraethoxysilane": "78-10-4",
    "fb_benzoic_anhydride": "93-97-0",
    "fb_butyric_anhydride": "106-31-0",
    "fb_naphthalic_anhydride": "81-84-5",
    "fb_hexanoyl_chloride": "142-61-0",
    "fb_isobutyryl_chloride": "79-30-1",
    "fb_4_chlorobenzoyl_chloride": "122-01-0",
    "fb_2_nitropropane": "79-46-9",
    "fb_1_nitrobutane": "627-05-4",
    "fb_4_nitrotoluene": "99-99-0",
    "fb_4_chloronitrobenzene": "100-00-5",
    "fb_dimethyl_sulfate": "77-78-1",
    "fb_dibutyl_sulfone": "598-04-9",
    "fb_2_butyne": "503-17-3",
    "fb_2_pentyne": "627-21-4",
    "fb_cyclopentene": "142-29-0",
    "fb_1_hexene": "592-41-6",
    "fb_1_heptene": "592-76-7",
    "fb_1_hexanol": "111-27-3",
    "fb_1_heptanol": "111-70-6",
    "fb_ethyl_butyrate": "105-54-4",
    "fb_tributylamine": "102-82-9",
    "fb_4_nitrobenzoic_acid": "62-23-7",
    "fb_terephthalonitrile": "623-26-7",
    "fb_1_octanol": "111-87-5",
    "fb_benzyl_benzoate": "120-51-4",
    "fb_phthalimide": "85-41-6",
    "fb_2_butanol": "78-92-2",
    "fb_1_decanol": "112-30-1",
    "fb_2_ethyl_1_hexanol": "104-76-7",
    "fb_2_chlorotoluene": "95-49-8",
    "fb_1_hexylamine": "111-26-2",
    "fb_methyl_octanoate": "111-11-5",
    "fb_2_heptanone": "110-43-0",
    "fb_1_bromopentane": "110-53-2",
    "fb_butyl_butyrate": "109-21-7",
    "fb_o_tolunitrile": "529-19-1",
    "fb_m_tolunitrile": "620-22-4",
    "fb_o_nitrotoluene": "88-72-2",
    "fb_octylamine": "111-86-4",
    "fb_heptylamine": "111-68-2",
    "fb_benzyl_chloride": "100-44-7",
    "fb_1_phenylethanol": "98-85-1",
    "fb_allyl_alcohol": "107-18-6",
    "fb_heptanoic_acid": "111-14-8",
    "fb_propanal": "123-38-6",
    "fb_pentanal": "110-62-3",
    "fb_heptanal": "111-71-7",
    "fb_p_tolualdehyde": "104-87-0",
    "fb_4_hydroxybenzaldehyde": "123-08-0",
    "fb_4_chlorobenzaldehyde": "104-88-1",
    "fb_cyclohexanecarboxaldehyde": "2043-61-0",
    "fb_butanamide": "541-35-5",
    "fb_isobutyramide": "563-83-7",
    "fb_benzamide": "55-21-0",
    "fb_n_ethylacetamide": "625-50-3",
    "fb_n_methylbenzamide": "613-93-4",
    "fb_caprolactam": "105-60-2",
    "fb_nn_dimethylacetamide": "127-19-5",
    "fb_hexane": "110-54-3",
    "fb_heptane": "142-82-5",
    "fb_cyclohexane": "110-82-7",
    "fb_isooctane": "540-84-1",
    "fb_2_chlorobenzoyl_chloride": "609-65-4",
    "fb_p_toluoyl_chloride": "874-60-2",
    "fb_terephthaloyl_chloride": "100-20-9",
    "fb_adipoyl_chloride": "111-50-2",
    "fb_3_nitrophthalic_anhydride": "641-70-3",
    "fb_tetrachlorophthalic_anhydride": "117-08-8",
    "fb_pyromellitic_dianhydride": "89-32-7",
    "fb_4_methylphthalic_anhydride": "19438-61-0",
    "fb_hexahydro_phthalic_anhydride": "85-42-7",
    "fb_anisole": "100-66-3",
    "fb_dibutyl_ether": "142-96-1",
    "fb_tetrahydropyran": "142-68-7",
    "fb_ethyl_vinyl_ether": "109-92-2",
    "fb_benzofuran": "271-89-6",
    "fb_1_butanethiol": "109-79-5",
    "fb_thiophenol": "108-98-5",
    "fb_dimethyl_sulfide": "75-18-3",
    "fb_methanesulfonyl_chloride": "124-63-0",
    "fb_p_toluenesulfonamide": "70-55-3",
    "fb_benzenesulfonyl_chloride": "98-09-9",
    "fb_tributyl_phosphate": "126-73-8",
    "fb_triphenylphosphine": "603-35-0",
    "fb_trimethyl_phosphite": "121-45-9",
    "fb_diethyl_phosphite": "762-04-9",
    "fb_dimethyl_methylphosphonate": "756-79-6",
    "fb_diethyl_chlorophosphate": "814-49-3",
    "fb_sodium_butyrate": "156-54-7",
    "fb_sodium_oxalate": "62-76-0",
    "fb_acetic_acid_calcium_salt": "62-54-4",
    "fb_barium_acetate": "543-80-6",
    "fb_octanoic_acid": "124-07-2",
    "fb_salicylic_acid": "69-72-7",
    "fb_oleic_acid": "112-80-1",
    "fb_4_methyl_2_pentanone": "108-10-1",
    "fb_acetophenone_4_methyl": "122-00-9",
    "fb_4_methoxyacetophenone": "100-06-1",
    "fb_diethoxydimethylsilane": "78-62-6",
    "fb_tetravinylsilane": "1112-55-6",
    "fb_phenylsilane": "694-53-1",
    "fb_dimethyl_phthalate": "131-11-3",
    "fb_propyl_acetate": "109-60-4",
    "fb_methyl_methacrylate": "80-62-6",
    "fb_trans_stilbene": "103-30-0",
    "fb_diphenylamine": "122-39-4",
    "fb_p_toluidine": "106-49-0",
    "fb_1_chlorobutane": "109-69-3",
    "fb_benzotrifluoride": "98-08-8",
    "fb_2_naphthol": "135-19-3",
    "fb_1_nitronaphthalene": "86-57-7",
    "fb_diphenylacetylene": "501-65-5",
    "fb_malononitrile": "109-77-3",
}


def cas_used(slug):
    cas = _norm_cas(CANDIDATE_CAS.get(slug, ""))
    return bool(cas and cas in used_cas)


def slug_used(slug):
    if slug in used_slugs:
        return True
    for d in SAMPLES.iterdir():
        if d.is_dir() and (d / (slug + ".dx")).exists():
            return True
    return False


def main():
    print("used slugs: %d   used CAS: %d" % (len(used_slugs), len(used_cas)))
    rows = []
    for slug, name, aliases, classes, why in CANDIDATES:
        if slug_used(slug):
            print("  SKIP (slug used): %s" % slug)
            continue
        if cas_used(slug):
            print("  SKIP (CAS used):  %s (%s)" % (slug, CANDIDATE_CAS.get(slug, "")))
            continue
        rows.append({"slug": slug, "name": name, "aliases": aliases,
                     "classes": classes, "why": why})
    print("\ncandidates selected: %d" % len(rows))
    out = ROOT / "tests" / "samples" / "forward"
    out.mkdir(parents=True, exist_ok=True)
    (out / "CANDIDATES.tsv").write_text(
        "slug\tname\taliases\tclasses\twhy\n" +
        "".join("%s\t%s\t%s\t%s\t%s\n" % (r["slug"], r["name"], "|".join(r["aliases"]),
                                           ",".join(r["classes"]), r["why"]) for r in rows),
        encoding="utf-8")
    print("written: %s" % (out / "CANDIDATES.tsv"))
    for r in rows:
        print("  %-28s %-24s %s" % (r["slug"], r["name"][:24], ",".join(r["classes"])))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
