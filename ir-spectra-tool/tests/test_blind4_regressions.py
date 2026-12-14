"""Blind4 fixes: measured holdouts plus counterfactuals, in both engines.

The samples and their pre-existing expectations are never rewritten here.
"""
from functools import lru_cache

import numpy as np
import pytest

from irana import interpret, jcamp, knowledge, peakfind
from test_shape_baselines import ROOT, javascript
from test_review3_regressions import read_jcamp, rule_both

SAMPLES = ROOT / 'tests/samples'
DESCENDING_PACKED = [
    'blind4/b4_01', 'blind4/b4_02',
    'blind2/acetonitrile', 'blind2/acrylonitrile', 'blind2/triphenyl_phosphate',
    'blind3/1_butanol', 'blind3/2_propanol', 'blind3/benzyl_alcohol',
    'nist/acetone', 'nist/acetonitrile', 'nist/ethanol', 'nist/ethyl_acetate',
    'nist/formamide', 'nist/toluene',
]
# All fourteen genuine monosubstituted compounds cited in the review. Some
# already lack a complete substitution diagnosis; their 690 support and
# aromatic-class evidence must survive the narrower support window.
MONOSUBSTITUTED = [
    ('nist/toluene', 694.42), ('nist/styrene', 698.32),
    ('nist/benzaldehyde', 688.98), ('nist/benzonitrile', 692.07),
    ('nist/nitrobenzene', 690), ('nist/phenol', 689.21),
    ('nist/aniline', 691.94), ('nist/benzyl_alcohol', 698),
    ('blind3/methyl_benzoate', 686.97), ('blind3/ethyl_benzoate', 686.7),
    ('nist/benzoic_acid', 682.87), ('blind/benzoyl_chloride', 681.03),
    ('blind2/benzophenone', 694.44), ('blind2/acetophenone', 689.19),
]


@lru_cache(maxsize=None)
def measured(sample):
    x, y = peakfind.load_spectrum(SAMPLES / (sample + '.dx'))
    return interpret.analyze(x, y)


@lru_cache(maxsize=None)
def measured_both(sample):
    py = measured(sample)
    js = javascript('''(() => {
      const {x,y}=parseJcamp(c.text);
      const r=analyzeSpectrum(x,y,"ir");
      return {n:r.n_peaks, findings:r.findings,
        reliable:r.assignments.map(a=>[a.wavenumber,a.candidates.filter(h=>!h.broad).map(h=>h.groupId)]),
        expected:checkExpected(r.assignments,r.findings,c.expect)};
    })()''', dict(text=(SAMPLES / (sample + '.dx')).read_text(),
                 expect=['amide', 'alcohol', 'ester', 'aromatic', 'sulfur']))
    assert js['n'] == py['n_peaks']
    assert js['findings'] == py['findings']
    assert js['reliable'] == [[a['wavenumber'], [c['group_id'] for c in a['candidates']
                              if not c['broad']]] for a in py['assignments']]
    assert js['expected'] == interpret.check_expected(py['assignments'], py['findings'],
                                                       ['amide', 'alcohol', 'ester', 'aromatic', 'sulfur'])
    return py


@pytest.mark.parametrize('sample', DESCENDING_PACKED)
def test_unsigned_delta_preserves_axis_and_every_ordinate(sample):
    path = SAMPLES / (sample + '.dx')
    text = path.read_text()
    head = jcamp._header(text)
    first, last, step = [float(head[k]) for k in ('FIRSTX', 'LASTX', 'DELTAX')]
    assert first > last and step > 0
    rows = jcamp._table_rows(text)
    xf, yf = float(head.get('XFACTOR', 1)), float(head.get('YFACTOR', 1))
    # Independent row-by-row reference: apply direction BEFORE pairing X/Y.
    expected_x = [row[0]*xf - i*step for row in rows for i in range(len(row)-1)]
    expected_y = [v*yf for row in rows for v in row[1:]]
    # QUANT-IR's rounded row starts can overlap even with the correct sign.
    # Sort complete PAIRS, keeping each ordinate with its signed row coordinate.
    reference = sorted(zip(expected_x, expected_y), key=lambda pair: -pair[0])
    x, y = jcamp.read_jcamp(path)
    assert len(x) == int(head['NPOINTS'])
    assert np.all(np.diff(x) < 0)
    assert list(zip(x, y)) == reference
    assert x[0] == pytest.approx(first, abs=step + .005*xf)
    assert x[-1] == pytest.approx(last, abs=step + .005*xf)
    if abs((first-last) - step*(len(x)-1)) <= 2*step:
        assert np.allclose(np.diff(x), -step)
    else:
        # QUANT-IR headers are not globally uniform: printed row starts override
        # their inconsistent span/NPOINTS, while DELTAX governs points WITHIN rows.
        assert np.all(-np.diff(x) <= step + .01*xf)
    js = javascript('parseJcamp(c.text)', dict(text=text))
    assert js['x'] == x and js['y'] == y


@pytest.mark.parametrize('packed', [True, False])
@pytest.mark.parametrize('first,last,delta', [(2000, 1996, 1), (2000, 1996, -1),
                                             (1996, 2000, -1), (1996, 2000, 1)])
def test_delta_sign_comes_from_endpoints_in_both_layouts(packed, first, last, delta):
    header = f'##FIRSTX={first}\n##LASTX={last}\n##NPOINTS=5\n##DELTAX={delta}\n'
    table = f'##XYDATA=(X++(Y..Y))\n{first} 1 2 3 4 5' if packed else '##XYDATA=(..Y)\n1 2 3 4 5'
    text = header + table + '\n##END='
    x, y = read_jcamp(text)
    assert x == list(range(2000, 1995, -1))
    assert y == ([1,2,3,4,5] if first > last else [5,4,3,2,1])
    js = javascript('parseJcamp(c.text)', dict(text=text))
    assert js['x'] == x and js['y'] == y


def reliable(result, wn, group):
    a = next(a for a in result['assignments'] if abs(a['wavenumber']-wn) < .1)
    return any(c['group_id'] == group and not c['broad'] for c in a['candidates'])


def test_primary_amide_doublet_and_no_secondary_amine():
    result = measured_both('blind4/b4_02')
    assert result['n_peaks'] == 21
    assert all(reliable(result, wn, 'nh_stretch') for wn in (3372,3187))
    primary = [f for f in result['findings'] if 'primary amide' in f['conclusion']]
    assert len(primary) == 2 and all(f['confidence'] == 'high' for f in primary)
    assert not any('secondary amine' in f['conclusion'] for f in result['findings'])
    assert any('Two bands in 3150-3500' in f['conclusion'] for f in result['findings'])


def test_secondary_amine_excludes_amide_even_with_one_resolved_nh():
    rule = next(r for r in knowledge.DIAG['amine_type']['rules'] if r.get('nh_count') == 1)
    peaks = [dict(wavenumber=w,relative=.5) for w in (3372,1465,1656)]
    for amide in (False, True):
        assigned = {3372:'nh_stretch', **({1656:'amide_I'} if amide else {})}
        ok,_ = interpret._rule_matches(rule,peaks,assigned=assigned)
        js = javascript('ruleMatches(c.rule,c.peaks,8,new Set(),new Map(),{},new Map(c.assigned))!==null',
                        dict(rule=rule,peaks=peaks,assigned=list(assigned.items())))
        assert ok == js == (not amide)


def supported_both(group, wn, relatives, shape=None):
    py = any(h['supported'] and not h['broad'] for h in knowledge.lookup(
        wn, wavenumbers=list(relatives), relatives=relatives, band_shape=shape)
        if h['group']['id'] == group)
    js = javascript('lookup(c.wn,"ir",Object.keys(c.relatives).map(Number),undefined,{},c.relatives,null,c.shape).some(h=>h.group.id===c.group && h.supported && !h.broad)',
                    dict(group=group, wn=wn, relatives=relatives, shape=shape))
    assert js == py
    return py


def test_low_nh_requires_high_nh_partner_and_rejects_cyclohexanol():
    assert supported_both('nh_stretch',3187,{3187:.7,3372:.9,1656:1})
    assert not supported_both('nh_stretch',3187,{3187:.7,1656:1})
    result = measured_both('nist/cyclohexanol')
    assert not reliable(result,3212.44,'nh_stretch')
    assert not any(f['confidence']=='high' and 'secondary amine' in f['conclusion'] for f in result['findings'])


@pytest.mark.parametrize('sample,wn', MONOSUBSTITUTED)
def test_all_fourteen_monosubstituted_690_supports_survive(sample, wn):
    result = measured(sample)
    band = min(result['peaks'], key=lambda p: abs(p['wavenumber']-wn))
    assert band['wavenumber'] == pytest.approx(wn, abs=.02)
    for pattern in ('monosubstituted', 'meta'):
        rule = next(r for r in knowledge.DIAG['aromatic_substitution']['rules'] if r['pattern']==pattern)
        assert rule['support'] == [[698,682]]
        assert interpret._band_matches([band], *rule['support'][0], tol=6)
        # Isolate the support window, retaining the measured support frequency/height.
        peaks = [dict(wavenumber=760,relative=.6), band]
        assert interpret._rule_matches(rule,peaks,tol=6)[0]
        assert javascript('ruleMatches(c.rule,c.peaks,6)!==null',dict(rule=rule,peaks=peaks))
    verdict = interpret.check_expected(result['assignments'],result['findings'],['aromatic'])[0]
    assert verdict['status'] in ('found','band')


def test_polar_aromatic_conflict_is_medium_and_alcohol_ester_are_found():
    result = measured_both('blind4/b4_03')
    aromatic, = [f for f in result['findings'] if f['topic']=='aromatic substitution']
    assert aromatic['confidence']=='medium'
    assert 'monosubstituted' not in aromatic['conclusion']
    assert '700-725' in aromatic['conclusion'] and 'ortho disubstitution cannot be excluded' in aromatic['conclusion']
    checks = interpret.check_expected(result['assignments'],result['findings'],['alcohol','ester','aromatic'])
    assert all(c['status']=='found' for c in checks)
    assert reliable(result,3197.05,'oh_stretch')
    assert any(f['confidence']=='medium' and 'chelated) ester candidate' in f['conclusion'] for f in result['findings'])


def test_nonpolar_aromatic_pattern_keeps_high_confidence():
    result = measured_both('nist/toluene')
    assert any(f['confidence']=='high' and f['conclusion'].startswith('monosubstituted') for f in result['findings'])


def test_branching_rejects_gas_rotational_legs_and_retains_real_isopropyl():
    ketone = measured_both('blind4/b4_01')
    assert not any(f['topic']=='alkyl composition' and ('isopropyl' in f['conclusion'] or 'tert-butyl' in f['conclusion']) for f in ketone['findings'])
    alcohol = measured_both('blind3/2_methyl_1_propanol')
    assert any(f['confidence']=='high' and 'isopropyl or gem-dimethyl' in f['conclusion'] for f in alcohol['findings'])


def test_real_tert_butyl_ether_does_not_invent_an_unresolved_doublet():
    result = measured_both('nist/methyl_tbutyl_ether')
    lower, = interpret._band_matches(result['peaks'],1365,1365,tol=6)
    assert lower['relative'] >= .25
    assert not interpret._band_matches(result['peaks'],1395,1395,tol=6)
    # This genuine tert-butyl trace has only the lower leg resolved. A positive
    # two-leg intensity-boundary test below is necessarily a synthetic case.
    assert not any(f['topic']=='alkyl composition' and 'tert-butyl' in f['conclusion']
                   for f in result['findings'])


@pytest.mark.parametrize('index,upper,upper_floor,lower_floor', [(1,1385,.2,.2),(2,1395,.15,.25)])
def test_branching_intensity_boundaries_in_both_engines(index, upper, upper_floor, lower_floor):
    rule = knowledge.DIAG['alkyl_composition']['rules'][index]
    def peaks(a,b):return [dict(wavenumber=upper,relative=a),dict(wavenumber=1365,relative=b)]
    assert rule_both(rule,peaks(upper_floor,lower_floor+.1))[0]
    assert not rule_both(rule,peaks(upper_floor-.001,lower_floor+.1))[0]
    assert not rule_both(rule,peaks(upper_floor,lower_floor-.001))[0]
    if index == 2:
        findings = interpret.infer_structure(peaks(.2,.5))
        js = javascript('inferStructure(c.peaks)',dict(peaks=peaks(.2,.5)))
        assert js==findings
        assert any(f['topic']=='alkyl composition' and f['confidence']=='medium' and f['conclusion'].startswith('a tert-butyl') for f in findings)


@pytest.mark.parametrize('shape,partners,expected', [
    ('broad',{1210:.5},True), ('sharp',{1210:.5},False),
    ('broad',{1210:.199},False), ('broad',{1210:.5,3372:.9,1656:1},False),
])
def test_chelated_oh_shape_partners_and_primary_amide_exclusion(shape,partners,expected):
    assert supported_both('oh_stretch',3197,{3197:.12,**partners},shape)==expected


@pytest.mark.parametrize('group,wn,own,partners', [
    ('carboxylate',1580,.20,{1360:.06}),
    ('carboxylate_sym',1360,.15,{1580:.20}),
    ('amide_I',1680,.15,{1625:.15}),
    ('amide_I',1650,.15,{1550:.15}),
    ('amide_I',1600,.40,{1250:.15}),
    ('amide_II',1625,.10,{1680:.06}),
    ('amide_II',1550,.10,{1645:.06}),
])
def test_weak_self_or_partner_cannot_corroborate(group,wn,own,partners):
    assert supported_both(group,wn,{wn:own,**partners})
    assert not supported_both(group,wn,{wn:own-.001,**partners})
    weaker = {w:r-.001 for w,r in partners.items()}
    assert not supported_both(group,wn,{wn:own,**weaker})


@pytest.mark.parametrize('group,wn,partners', [('carboxylate',1580,{1360:.3}),('carboxylate_sym',1360,{1580:.4})])
def test_carboxylate_is_excluded_by_substantial_carbonyl(group,wn,partners):
    assert supported_both(group,wn,{wn:.4,1715:.349,**partners})
    assert not supported_both(group,wn,{wn:.4,1715:.35,**partners})


@pytest.mark.parametrize('partners,expected', [({2100:.015,3300:.1},True),
    ({2100:.014,3300:.1},False),({2100:.015,3300:.099},False),({2100:1},False)])
def test_alkyne_bend_requires_both_stretch_partners(partners,expected):
    assert supported_both('cc_triple_bend',667,{667:.3,**partners})==expected


@pytest.mark.parametrize('sample', ['blind3/2_ethynylpyridine','nist/acetylene','nist/propyne'])
def test_real_terminal_alkynes_retain_bend(sample):
    result=measured_both(sample)
    assert any(c['group_id']=='cc_triple_bend' and not c['broad'] for a in result['assignments'] for c in a['candidates'])


def test_sulfonamide_is_a_corroborated_nh2_bend_not_an_amide_carbonyl():
    result=measured_both('blind2/benzenesulfonamide')
    # The complete signature supports the general NH2 bend; the sulfur subtype
    # is a structural candidate and must not win through paired priority.
    assert reliable(result,1637,'nh2_scissor')
    assert not reliable(result,1637,'sulfonamide_nh2_bend')
    assert not reliable(result,1637,'amide_I')
    checks=interpret.check_expected(result['assignments'],result['findings'],['amide','sulfur'])
    assert [c['status'] for c in checks]==['found','found']
    assert any(f['topic']=='sulfonamide pattern' and f['confidence']=='medium' for f in result['findings'])
    partners={1334:1,1153:.97,3363:.54,3268:.57}
    assert supported_both('sulfonamide_nh2_bend',1637,{1637:.062,**partners})
    for omitted in partners:
        assert not supported_both('sulfonamide_nh2_bend',1637,{1637:.062,**{w:r for w,r in partners.items() if w!=omitted}})


def test_chelated_ester_requires_all_three_assigned_witnesses():
    rule, = (rule for rule in knowledge.DIAG['carbonyl_type']['rules'] if rule.get('chelated_oh'))
    peaks=[dict(wavenumber=1682,relative=1),dict(wavenumber=1250,relative=.5),dict(wavenumber=3197,relative=.12)]
    assigned={1682:'carbonyl',3197:'oh_stretch'}
    for omitted in (None,1682,1250,3197):
        subset=[p for p in peaks if p['wavenumber']!=omitted]
        ok,_=interpret._rule_matches(rule,subset,tol=6,assigned=assigned)
        js=javascript('ruleMatches(c.rule,c.peaks,6,new Set(),new Map(),{},new Map(c.assigned))!==null',
                      dict(rule=rule,peaks=subset,assigned=list(assigned.items())))
        assert ok==js==(omitted is None)
    assert not interpret._rule_matches(rule,peaks,assigned={1682:'carbonyl'})[0]
