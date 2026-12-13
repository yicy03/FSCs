"""Structural reference for band identities, independent of measured frequencies.

Rows encode supported classes (tuning only), then finer structural features.
The blind class labels live exclusively in the committed EXPECTED.tsv.
"""
import re

TUNED = '''
acetaldehyde aldehyde me
acetamide amide me primary_amide
acetanilide amide,aromatic me mono secondary_amide
acetic_acid carboxylic_acid me
acetone ketone me
acetonitrile nitrile me
acetylene alkyne terminal_yne
acrylic_acid carboxylic_acid,alkene vinyl
acrylonitrile nitrile,alkene vinyl
aniline amine,aromatic mono primary_amine
benzaldehyde aldehyde,aromatic mono
benzene aromatic
benzoic_acid carboxylic_acid,aromatic mono
benzonitrile aromatic,nitrile mono
benzyl_alcohol alcohol,aromatic mono methylene
bromomethane alkyl_halide me cbr
carbon_tetrachloride alkyl_halide ccl
chloroform alkyl_halide sp3 ccl
cyclohexanol alcohol methylene sp3 chain4 many_ch2
cyclohexanone ketone methylene chain4 many_ch2 cyclic
cyclohexene alkene cis methylene chain4 many_ch2
dichloromethane alkyl_halide methylene ccl
diethyl_ether ether me methylene
dimethyl_ether ether me
dimethyl_sulfone sulfur me sulfone
dimethyl_sulfoxide sulfur me so
dimethylamine amine me secondary_amine
dimethylformamide amide me formyl tertiary_amide
ethanol alcohol me methylene
ethyl_acetate ester me methylene
ethylene_glycol alcohol methylene
fluorobenzene aromatic mono cf
formaldehyde aldehyde
formamide amide formyl primary_amide
formic_acid carboxylic_acid formyl
glycerol alcohol methylene sp3
hexanal aldehyde me methylene chain4 many_ch2
hexyl_acetate ester me methylene chain4 many_ch2
iodomethane alkyl_halide me ci
isoamyl_acetate ester me methylene branched
methyl_acetate ester me
methyl_benzoate ester,aromatic mono me
methyl_tbutyl_ether ether me branched tbutyl
methylamine amine me primary_amine
nitrobenzene nitro,aromatic mono
nitrobenzene_old nitro,aromatic mono
nitromethane nitro me
phenol aromatic,alcohol mono
propanoic_acid carboxylic_acid me methylene
propionitrile nitrile me methylene
propyne alkyne me terminal_yne
pyridine aromatic heteroaromatic
styrene aromatic,alkene mono vinyl
thiophene aromatic,sulfur heteroaromatic cs
toluene aromatic mono me
triethylamine amine me methylene tertiary_amine
trimethylamine amine me tertiary_amine
urea amide primary_amide
'''

BLIND = '''
acetic_anhydride me
propanoic_anhydride me methylene
maleic_anhydride cis
acetyl_chloride me ccl
benzoyl_chloride mono ccl
oxalyl_chloride ccl
sodium_acetate me
potassium_benzoate mono
sodium_benzoate mono
trimethyl_phosphate me po po_c
triethyl_phosphate me methylene po po_c
triethyl_phosphite me methylene po_c
tetramethylsilane me sime_me
trimethylchlorosilane me sime_me
hexamethyldisiloxane me sime_me siloxane
bromochloromethane methylene cbr ccl
one_bromopropane me methylene cbr
iodoform sp3 ci
one_three_dinitrobenzene meta
nitroethane me methylene
ethanethiol me methylene sh cs
dimethyl_disulfide me cs ss
methyl_phenyl_sulfone me mono sulfone
n_methylacetamide me secondary_amide
acetamidine me imine nh_stretch
methyl_isocyanate me isocyanate
phenyl_isocyanate mono isocyanate
cinnamaldehyde mono internal_unspecified
benzophenone mono conjugated
butanoic_acid me methylene
hexanoic_acid me methylene chain4 many_ch2
oxalic_acid
'''


def rows(text):
    return {slug: fields for slug, *fields in (line.split() for line in text.strip().splitlines())}


def expand(classes, tags):
    features = set(classes) | set(tags)
    implications = {
        'aromatic': 'arom_ring arom_pucker arom_sumtone arom_v6b arom_v12_raman ch_sp2',
        'mono': 'oop_arom_5H', 'meta': 'oop_cis_arom arom_1H',
        'alkene': 'ch_sp2 cc_stretch', 'cis': 'ch_olefin_nonterminal oop_cis',
        'internal_unspecified': 'ch_olefin_nonterminal oop_trans oop_cis',
        'vinyl': 'ch_olefin_terminal ch_olefin_nonterminal oop_vinyl_terminal oop_vinyl_trans oop_overtone',
        'formyl': 'unsat_ch', 'aldehyde': 'aldehyde_CH carbonyl unsat_ch',
        'ch_sp2': 'unsat_ch', 'terminal_yne': 'cc_triple cc_triple_bend ch_sp unsat_ch',
        'me': 'ch_sp3', 'methylene': 'ch_sp3', 'sp3': 'ch_sp3',
        'chain4': 'ch2_rock', 'branched': 'methyl_branch',
        'amide': 'amide_I carbonyl', 'secondary_amide': 'amide_II nh_stretch',
        'primary_amide': 'amide_II nh_stretch nh2_scissor nh2_wag',
        'primary_amine': 'nh_stretch nh2_wag nh2_scissor',
        'secondary_amine': 'nh_stretch nh_bend_secondary',
        'nitro': 'nitro_asym nitro_sym', 'sulfone': 'so2_asym so2_sym cs',
        'so': 'cs', 'ketone': 'carbonyl', 'ester': 'ester_co carbonyl',
        'acid_halide': 'carbonyl', 'anhydride': 'anhydride_co carbonyl',
        'carboxylic_acid': 'carbonyl acid_oh_oop acid_2600 oh_stretch oh_bend',
        'alcohol': 'oh_stretch oh_bend oh_oop alcohol_co', 'carboxylate': 'carboxylate_sym',
    }
    before = set()
    while before != features:
        before = features.copy()
        for key in before:
            features.update(implications.get(key, '').split())
    return features


def top_verdict(candidate, features):
    group = candidate['group_id']
    if group in {'water_artifact', 'co2_background', 'lattice_mode'}:
        return 'not a molecular group'
    if group == 'ch3_deform':
        note = candidate['note']
        present = ('cs' in features and 'methylene' in features if 'S-CH2' in note else
                   'methylene' in features if 'CH2' in note else 'me' in features)
    else:
        present = group in features
    return 'compatible' if present else 'absent'


def false_reason(finding, features):
    topic, text = finding['topic'], finding['conclusion'].lower()
    if topic == 'hybridisation':
        missing = [label for key, label in [('unsat_ch', 'sp²/sp C–H'), ('ch_sp3', 'sp³ C–H')] if key not in features]
        return 'The 3000 cm⁻¹ split treats peaks on either side as two types of C–H; the structure lacks ' + ' and '.join(missing) + '.' if missing else ''
    if topic == 'overtone check':
        key = 'vinylidene' if 'vinylidene' in text else 'vinyl'
        return '' if key in features else f'A fingerprint peak and its near-double are read as a {key} wag and overtone without the required terminal =CH₂ structure.'
    if topic == 'aromatic substitution':
        key = 'mono' if text.startswith('monosubstituted') else 'meta' if text.startswith('1,3-disubstituted') else text.split(' benzene')[0]
        return '' if key in features else 'The ring-support and out-of-plane windows select a benzene substitution pattern absent from this structure.'
    if topic == 'alkyl composition':
        key = 'chain4' if 'connected methylene' in text else 'tbutyl' if text.startswith('a tert-butyl') else 'branched' if 'isopropyl' in text else 'many_ch2'
        return '' if key in features else f'Alkyl bend/stretch coincidences satisfy the {key} rule without that alkyl skeleton.'
    if topic == 'mineral family':
        return 'Fingerprint coincidences pass the inorganic family classifier without the stated mineral phase.'
    if topic == 'organic vs inorganic':
        return '' if features & {'ch_sp3', 'unsat_ch'} else 'The near-3000 envelope is attributed to C–H even though there is no carbon-bound hydrogen.'
    if topic == 'strength and shape':
        if text.startswith(('a weak band', 'several strong fingerprint')):
            return ''
        raise ValueError(finding)
    for subtype in ('primary amide', 'secondary amide', 'tertiary amide', 'primary amine', 'secondary amine'):
        if subtype in text and subtype.replace(' ', '_') not in features:
            return f'Overlapping stretch/bend windows satisfy the {subtype} pattern without its nitrogen substitution and bonding.'
    if 'two amide carbonyls sharing' in text:
        return 'Two low-frequency peaks are interpreted as an imide pair; no imide nitrogen connects two carbonyls.'
    if topic == 'nitrogen oxygen' and 'nitro' in features and (('aromatic' in features) != text.startswith('aromatic')):
        return 'Two overlapping NO₂ windows select the wrong aromatic/aliphatic environment.'
    if ('open-chain ketone' in text and features & {'cyclic', 'conjugated'} or
            'conjugated ketone' in text and 'ketone' in features and 'conjugated' not in features):
        return 'Carbonyl position alone selects a ketone environment absent from this skeleton.'
    classes = set(finding['classes'])
    if topic == 'alkene substitution':
        classes = {'alkene'}
    if classes:
        if classes & features:
            return ''
        triggers = {'anhydride': 'Two high-frequency peaks are taken for coupled anhydride carbonyls' if 'coupled' in text else 'A high carbonyl and a fingerprint partner are taken for an anhydride signature',
                    'ester': 'A carbonyl and two fingerprint regions are read as ester C=O and C–O',
                    'carboxylic_acid': 'The carbonyl and a fingerprint band near 950 are read as a bonded acid dimer' if '950' in text else 'The carbonyl and O–H-region bands are read as an acid dimer',
                    'aromatic': 'Coincident ring-stretch windows are taken as a ring skeleton',
                    'carboxylate': 'Two overlapping bands are interpreted as the antisymmetric and symmetric COO⁻ pair',
                    'nitro': 'Two overlapping bands are interpreted as the antisymmetric and symmetric NO₂ pair',
                    'alcohol': 'An X–H-region peak and a fingerprint peak are paired as O–H and C–O',
                    'aldehyde': 'A carbonyl-region band and a C–H-region partner are read as a formyl group'}
        trigger = triggers.get(next(iter(classes))) if len(classes) == 1 else None
        return (trigger or f'The {topic} rule matches coincident frequency windows') + f", but the structure has no {' / '.join(sorted(classes))} group."
    raise ValueError(f'Unclassified HIGH claim: {finding}')


def formula_evidence(formula, finding):
    elements = set(re.findall(r'[A-Z][a-z]?', formula.replace(' ', '')))
    required = {'amide': 'CNO', 'amine': 'N', 'ester': 'CO', 'carboxylic_acid': 'CHO',
                'anhydride': 'CO', 'nitro': 'NO', 'alcohol': 'OH', 'carboxylate': 'CO',
                'aldehyde': 'CHO', 'ketone': 'CO'}
    alternatives = [set(required.get(key, '')) - elements for key in finding['classes']]
    missing = set.intersection(*alternatives) if alternatives else set()
    return ' Formula lacks ' + ', '.join(sorted(missing)) + '.' if missing else ''
