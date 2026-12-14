"""Boundary repairs: independent positive evidence and both engine assertions.

The p-toluenesulfonamide fixture is the unmodified NIST/Coblentz 05776
solid split-mull trace, Index=2 (downloaded 2026-12-13):
https://webbook.nist.gov/cgi/cbook.cgi?JCAMP=C70553&Index=2&Type=IR
Sulfanilamide uses published measured frequencies, with explicitly controlled
relative heights because the source table does not provide absorbances.
No held-out file in tests/samples is changed.
"""
from copy import deepcopy
from unittest.mock import patch

import pytest

from irana import interpret, knowledge, peakfind
from test_blind4_regressions import measured_both, supported_both
from test_final_review_regressions import SULFONAMIDE, peaks_both, aromatic
from test_shape_baselines import ROOT, javascript


def test_measured_p_toluenesulfonamide_full_trace_is_found():
    path = ROOT / 'tests/fixtures/p_toluenesulfonamide_nist.dx'
    x, y = peakfind.load_spectrum(path)
    py = interpret.analyze(x, y)
    js = javascript('''(() => {
      const {x,y}=parseJcamp(c.text), r=analyzeSpectrum(x,y,"ir");
      return {findings:r.findings, expected:checkExpected(r.assignments,r.findings,["sulfur","amide"])};
    })()''', dict(text=path.read_text()))
    assert js['findings'] == py['findings']
    assert any(f['topic']=='sulfonamide pattern' for f in js['findings'])
    expected = interpret.check_expected(py['assignments'],py['findings'],['sulfur','amide'])
    assert js['expected'] == expected
    assert [e['status'] for e in expected] == ['found','found']


def test_sulfanilamide_published_peak_positions_with_controlled_heights():
    # Prajapat et al. (2019), DOI 10.13005/ojc/350137, Table 3.
    # Frequencies are experimental; relative heights are controlled inputs.
    rows = [(3478,.65),(3375,.65),(3338,.2),(3267,.8),(1628,.7),
            (1572,.7),(1314,.8),(1147,1),(900,.3),(694,.3),(563,.4)]
    _, findings, expected = peaks_both(rows)
    assert any(f['topic']=='sulfonamide pattern' for f in findings)
    assert [e['status'] for e in expected[:2]] == ['found','found']


@pytest.mark.parametrize('aromatic_band', [1478,1490,1500,1510,1570,1582])
@pytest.mark.parametrize('bend', [.05,.551,1])
def test_aromatic_band_and_carbonyl_do_not_veto_complete_sulfonamide(aromatic_band,bend):
    relatives = {**SULFONAMIDE,1637:bend,aromatic_band:.8,1715:.9}
    assert supported_both('sulfonamide_nh2_bend',1637,relatives)
    _, findings, _ = peaks_both(list(relatives.items()))
    assert any(f['topic']=='sulfonamide pattern' for f in findings)


@pytest.mark.parametrize('symmetric,relative,accepted', [
    (1330,.8,True),(1340,.8,True),(1340.01,.8,False),
    (1355,.499,True),(1355,.5,False),(1370,.8,False),(1370.01,.8,True)])
def test_nitro_pair_needs_independent_symmetric_peak(symmetric,relative,accepted):
    relatives = {**SULFONAMIDE,1505:.8,symmetric:relative}
    assert supported_both('sulfonamide_nh2_bend',1637,relatives) == accepted
    _, findings, _ = peaks_both(list(relatives.items()))
    assert any(f['topic']=='sulfonamide pattern' for f in findings) == accepted


@pytest.mark.parametrize('asymmetric,relative,accepted', [
    (1499.99,.8,True),(1500,.5,False),(1505,.499,True),
    (1570,.8,False),(1570.01,.8,True)])
def test_nitro_asymmetric_window_has_its_own_tolerance(asymmetric,relative,accepted):
    relatives = {**SULFONAMIDE,1355:.8,asymmetric:relative}
    assert supported_both('sulfonamide_nh2_bend',1637,relatives) == accepted


def aromatic_both(support,tol,override=None,core=None):
    rows = [(3070,.2),(1605,.5),(1530,.6),(1488,.4),(1350,.5),(755,.7),(support,.3)]
    if core is not None:
        rows.append((core,.25))
    peaks = [dict(wavenumber=w,relative=r) for w,r in rows]
    block = deepcopy(knowledge.DIAG['aromatic_substitution'])
    if override:
        rule = next(r for r in block['rules'] if r['pattern']=='1,2,3-trisubstituted')
        rule.update(override)
    with patch.dict(knowledge.DIAG, aromatic_substitution=block):
        py = interpret.infer_structure(peaks,tol=tol)
    js = javascript('''(() => {
      KB.structural_diagnostics.aromatic_substitution=c.block;
      return inferStructure(c.peaks,null,c.tol);
    })()''',dict(peaks=peaks,tol=tol,block=block))
    assert js == py
    return aromatic(py)


@pytest.mark.parametrize('tol', [6,8])
@pytest.mark.parametrize('support', list(range(726,734)))
def test_polar_interference_in_entire_upper_tolerance_skirt(tol,support):
    f = aromatic_both(support,tol)
    if support <= 725+tol:
        assert f['confidence']=='medium'
        assert f['conclusion'].startswith('1,2,3-trisubstituted')
    else:
        assert not f['conclusion'].startswith('1,2,3-trisubstituted')


@pytest.mark.parametrize('tol,support,confidence', [
    (6,674,'medium'),(6,675.99,'medium'),(6,676,'high'),
    (8,672,'medium'),(8,673.99,'medium'),(8,674,'high'),
    (6,681,'high'),(8,698.32,'high'),(8,698.49,'high'),
    (8,698.5,'medium'),(6,699,'medium'),(8,699,'medium')])
def test_core_and_interference_lower_boundary_use_tolerance(tol,support,confidence):
    assert aromatic_both(support,tol)['confidence']==confidence


@pytest.mark.parametrize('tol', [6,8])
def test_core_witness_protects_against_high_skirt_competitor(tol):
    assert aromatic_both(725+tol,tol,core=690)['confidence']=='high'


def test_competitor_uses_its_own_window_and_tolerance():
    override = {'support':[[740,680]],'tolerance':3}
    assert aromatic_both(743,8,override)['confidence']=='medium'
    assert not aromatic_both(743.01,8,override)['conclusion'].startswith('1,2,3-trisubstituted')
    # A narrower rule tolerance must also shrink its matching/downgrade window.
    assert aromatic_both(727,8,{'tolerance':2})['confidence']=='medium'
    assert not aromatic_both(727.01,8,{'tolerance':2})['conclusion'].startswith('1,2,3-trisubstituted')


def test_benzenesulfonamide_has_no_alcohol_type_but_keeps_sulfur():
    result = measured_both('blind2/benzenesulfonamide')
    assert not any(f['topic']=='alcohol type' for f in result['findings'])
    assert any(f['topic']=='sulfonamide pattern' for f in result['findings'])


def test_methyl_salicylate_retains_alcohol():
    result = measured_both('blind4/b4_03')
    assert any(f['topic']=='alcohol type' for f in result['findings'])
    verdict, = interpret.check_expected(result['assignments'],result['findings'],['alcohol'])
    assert verdict['status']=='found'


@pytest.mark.parametrize('missing,accepted', [(None,False),(3268,True),(1637,True)])
def test_alcohol_exclusion_requires_nh_pair_and_bend(missing,accepted):
    rule = next(rule for rule in knowledge.DIAG['alcohol_type']['rules'] if 'exclude_primary_signature' in rule)
    peaks = [dict(wavenumber=w,relative=r) for w,r in
             [(3363,.54),(3268,.57),(1637,.062),(1153,.97)] if w!=missing]
    assigned = {3363:'oh_stretch'}
    py = interpret._rule_matches(rule,peaks,assigned=assigned)[0]
    js = javascript('ruleMatches(c.rule,c.peaks,8,new Set(),new Map(),{},new Map(c.assigned))!==null',
                    dict(rule=rule,peaks=peaks,assigned=list(assigned.items())))
    assert py == js == accepted


@pytest.mark.parametrize('wn', [1350,1410])
@pytest.mark.parametrize('relative', [.049,.05,.059,.06])
def test_veto_only_oh_bend_never_has_paired_noise_exemption(wn,relative):
    peaks = [dict(wavenumber=w,relative=r) for w,r in [(wn,relative),(3350,.6),(1100,.5)]]
    shapes = {wn:{'shape':'blunt'}}
    py = interpret.assign_bands(peaks,shapes=shapes)
    js = javascript('assignBands(c.peaks,"ir",null,6,{}, {},c.shapes).map(a=>a.candidates.filter(h=>h.groupId==="oh_bend").map(h=>[h.paired,h.broad]))',
                    dict(peaks=peaks,shapes=shapes))
    expected = [[[c['paired'],c['broad']] for c in a['candidates'] if c['group_id']=='oh_bend'] for a in py]
    assert js == expected
    assert expected[0] and not expected[0][0][0]
    if relative < .06:
        assert expected[0][0][1]


def test_all_veto_only_groups_are_excluded_from_paired_flag():
    peaks = [dict(wavenumber=w,relative=r) for w,r in SULFONAMIDE.items()]
    py = interpret.assign_bands(peaks)
    ids = [g['id'] for g in knowledge.GROUPS if g.get('partners_veto_only')]
    assert not any(c.get('paired') for a in py for c in a['candidates'] if c['group_id'] in ids)
    assert javascript('assignBands(c.peaks).every(a=>a.candidates.every(h=>!c.ids.includes(h.groupId)||!h.paired))',
                      dict(peaks=peaks,ids=ids))
