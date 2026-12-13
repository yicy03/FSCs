"""Newblind regressions: immutable spectra, modality, and competing evidence."""
from functools import lru_cache

import pytest

from irana import interpret, knowledge, peakfind
from test_shape_baselines import ROOT, javascript


@lru_cache(maxsize=None)
def measured(sample):
    return interpret.analyze(*peakfind.load_spectrum(ROOT / 'tests/samples' / (sample + '.dx')))


def reliable(result, wn, group):
    band = next(a for a in result['assignments'] if abs(a['wavenumber'] - wn) < .02)
    return any(c['group_id'] == group and not c['broad'] for c in band['candidates'])


@pytest.mark.parametrize('slug,expect', [('nb01', ['amine']), ('nb02', ['ester']),
                                       ('nb03', ['ester', 'alkene'])])
def test_newblind_full_python_javascript_parity(slug, expect):
    result = measured('newblind/' + slug)
    checks = interpret.check_expected(result['assignments'], result['findings'], expect)
    assert all(c['status'] == 'found' for c in checks)
    actual = javascript('''(() => {
      const {x,y}=parseJcamp(c.text), r=analyzeSpectrum(x,y,"ir");
      return {findings:r.findings, checks:checkExpected(r.assignments,r.findings,c.expect),
        reliable:r.assignments.map(a=>[a.wavenumber,a.candidates.filter(h=>!h.broad).map(h=>h.groupId)]),
        raman:r.assignments.flatMap(a=>a.candidates.filter(h=>h.groupId.endsWith("_raman")))};
    })()''', dict(text=(ROOT / 'tests/samples/newblind' / (slug + '.dx')).read_text(), expect=expect))
    assert actual['findings'] == result['findings']
    assert actual['checks'] == checks
    assert actual['reliable'] == [[a['wavenumber'], [c['group_id'] for c in a['candidates']
                                                   if not c['broad']]] for a in result['assignments']]
    assert actual['raman'] == []
    assert not any(c['group_id'].endswith('_raman') for a in result['assignments'] for c in a['candidates'])


def test_cyclohexylamine_retains_nh_stretch_and_scissor():
    result = measured('newblind/nb01')
    assert reliable(result, 3349, 'nh_stretch')
    assert reliable(result, 1600, 'nh2_scissor')
    assert not reliable(result, 3349, 'water_artifact')
    assert not reliable(result, 1600, 'arom_ring')
    assert any(f['topic'] == 'amine type' and 'Primary amine' in f['conclusion']
               and f['confidence'] == 'medium' for f in result['findings'])


def test_methacrylate_ester_and_shifted_terminal_wag():
    result = measured('newblind/nb03')
    assert reliable(result, 1171.25, 'ester_co')
    assert reliable(result, 1641.88, 'cc_stretch')
    assert reliable(result, 942.5, 'oop_vinyl_terminal')
    band = next(a for a in result['assignments'] if a['wavenumber'] == 1020.31)
    assert all(c['group_id'] != 'arom_v12_raman' for c in band['candidates'])
    assert any(f['topic'] == 'carbonyl type' and 'Ester candidate' in f['conclusion']
               and f['confidence'] == 'medium' for f in result['findings'])


@pytest.mark.parametrize('spectrum', ['ir', 'raman'])
def test_ring_breathing_modality_in_both_engines(spectrum):
    expected = spectrum == 'raman'
    for wn in (998, 1010, 1020.31, 1022):
        assert any(h['group']['id'] == 'arom_v12_raman'
                   for h in knowledge.lookup(wn, spectrum=spectrum)) == expected
        assert javascript('lookup(c.wn,c.spectrum).some(h=>h.group.id==="arom_v12_raman")',
                          dict(wn=wn, spectrum=spectrum)) == expected
    py = knowledge.reference_table(spectrum)
    js = javascript('referenceTable(c.spectrum)', dict(spectrum=spectrum))
    assert py == js
    assert any(r['id'] == 'arom_v12_raman' for r in py) == expected


def test_modality_audit_keeps_real_ir_modes():
    groups = {g['id']: g for g in knowledge.GROUPS}
    assert {g['id'] for g in groups.values() if g.get('spectrum') == 'raman'} == {'arom_v12_raman'}
    assert all(g.get('spectrum') == 'raman' for g in groups.values() if g['id'].endswith('_raman'))
    # Table 12.1 describes contrast between effects, not universal exclusivity.
    for group, wn in [('nitrile', 2250), ('cc_stretch', 1640), ('cc_triple', 2120), ('sh', 2565)]:
        assert any(h['group']['id'] == group for h in knowledge.lookup(wn))


@pytest.mark.parametrize('wn', [1600, 1580, 1485, 1450])
@pytest.mark.parametrize('partner', [None, 3030, 690])
def test_ring_skeleton_needs_independent_corroboration(wn, partner):
    wns = [wn] + ([] if partner is None else [partner])
    hit = next(h for h in knowledge.lookup(wn, wavenumbers=wns) if h['group']['id'] == 'arom_ring')
    assert hit['supported'] == (partner is not None)
    js = javascript('lookup(c.wn,"ir",c.wns).find(h=>h.group.id==="arom_ring").supported',
                    dict(wn=wn, wns=wns))
    assert js == hit['supported']


@pytest.mark.parametrize('partner', [None, 1630])
def test_water_3300_is_tentative_even_with_bending_partner(partner):
    wns = [3349] + ([] if partner is None else [partner])
    hit = next(h for h in knowledge.lookup(3349, wavenumbers=wns) if h['group']['id'] == 'water_artifact')
    assert hit['broad']
    assert hit['supported'] == (partner is not None)
    assert javascript('lookup(3349,"ir",c.wns).find(h=>h.group.id==="water_artifact").broad', dict(wns=wns))


def rule_both(rule, peaks, assigned):
    py = interpret._rule_matches(rule, peaks, tol=6, assigned=assigned)[0]
    js_peaks = [{**p, 'aboveNoise': p.get('above_noise', False)} for p in peaks]
    js = javascript('ruleMatches(c.rule,c.peaks,6,new Set(),new Map(),{},new Map(c.assigned))!==null',
                    dict(rule=rule, peaks=js_peaks, assigned=list(assigned.items())))
    assert py == js
    return py


@pytest.mark.parametrize('fault', [None, 'missing_partner', 'noise_partner', 'weak_partner', 'ordinary_partner',
                                  'unassigned_carbonyl', 'unassigned_acyl'])
def test_weak_alkoxy_route_requires_the_complete_confirmed_pattern(fault):
    rule = next(r for r in knowledge.DIAG['carbonyl_type']['rules']
                if r.get('assigned_groups') == {'0': 'carbonyl', '1': 'ester_co'})
    peaks = [dict(wavenumber=w, relative=r, above_noise=True)
             for w, r in [(1745, 1), (1200, .8), (1020, .1)]]
    assigned = {1745: 'carbonyl', 1200: 'ester_co'}
    if fault == 'missing_partner': peaks.pop()
    if fault == 'noise_partner': peaks[-1]['above_noise'] = False
    if fault == 'weak_partner': peaks[-1]['relative'] = .079
    if fault == 'ordinary_partner': peaks[-1]['relative'] = .15
    if fault == 'unassigned_carbonyl': assigned.pop(1745)
    if fault == 'unassigned_acyl': assigned.pop(1200)
    assert rule_both(rule, peaks, assigned) == (fault is None)


@pytest.mark.parametrize('omitted', [None, 3349, 3274, 1600])
def test_weak_primary_amine_requires_both_stretches_and_scissor(omitted):
    rule = knowledge.DIAG['amine_type']['rules'][-1]
    peaks = [dict(wavenumber=w, relative=.07, above_noise=True)
             for w in (3349, 3274, 1600) if w != omitted]
    assigned = {3349: 'nh_stretch', 1600: 'nh2_scissor'}
    assert rule_both(rule, peaks, assigned) == (omitted is None)
    if omitted is None:
        peaks[-1]['above_noise'] = False
        assert not rule_both(rule, peaks, assigned)
        peaks[-1]['above_noise'] = True
        assert not rule_both(rule, peaks, {**assigned, 1680: 'amide_I'})


@pytest.mark.parametrize('cc_group,wag_group,confidence', [
    ('cc_stretch', 'oop_vinyl_terminal', 'medium'),
    ('nh2_scissor', 'oop_vinyl_terminal', 'low'),
    ('cc_stretch', 'acid_oh_oop', 'low'),
])
def test_shifted_wag_requires_both_reliable_assignments(cc_group, wag_group, confidence):
    peaks = [dict(wavenumber=1642, relative=.11), dict(wavenumber=942, relative=.24)]
    assignments = [dict(wavenumber=p['wavenumber'], relative=p['relative'],
                        candidates=[dict(group_id=g, broad=False)])
                   for p, g in zip(peaks, (cc_group, wag_group))]
    result = interpret.infer_structure(peaks, assignments)
    js_assignments = [{**a, 'candidates': [dict(groupId=a['candidates'][0]['group_id'], broad=False)]}
                      for a in assignments]
    actual = javascript('inferStructure(c.peaks,c.assignments)', dict(peaks=peaks, assignments=js_assignments))
    assert actual == result
    assert next(f['confidence'] for f in result if f['topic'] == 'alkene') == confidence
