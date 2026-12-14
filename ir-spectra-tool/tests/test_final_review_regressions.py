"""Final blind4 review: independent counterexamples and both runtime paths.

Keep measured full spectra separate from controlled peak lists that isolate
the 690 support test. Some source spectra already lack a substitution finding
or select the wrong pattern; these are not fourteen clean end-to-end positives.
"""
import pytest

from irana import interpret, knowledge, peakfind
from test_blind4_regressions import MONOSUBSTITUTED, measured_both, supported_both
from test_shape_baselines import ROOT, javascript


def peaks_both(rows, shapes=None):
    peaks = [dict(wavenumber=w, relative=r) for w, r in rows]
    assignments = interpret.assign_bands(peaks, shapes=shapes)
    findings = interpret.infer_structure(peaks, assignments)
    expected = interpret.check_expected(assignments, findings, ['sulfur', 'amide', 'alcohol'])
    js = javascript('''(() => {
      const a=assignBands(c.peaks,"ir",null,6,{}, {},c.shapes);
      const f=inferStructure(c.peaks,a);
      return {findings:f, reliable:a.map(a=>[a.wavenumber,
        a.candidates.filter(h=>!h.broad).map(h=>h.groupId)]),
        expected:checkExpected(a,f,["sulfur","amide","alcohol"])};
    })()''', dict(peaks=peaks, shapes=shapes or {}))
    assert js['findings'] == findings
    assert js['expected'] == expected
    assert js['reliable'] == [[a['wavenumber'], [c['group_id'] for c in a['candidates']
                                              if not c['broad']]] for a in assignments]
    return assignments, findings, expected


COUNTEREXAMPLES = [
    ('p-nitroaniline', [(3480,.45),(3360,.55),(3220,.25),(1630,.65),
                      (1595,.70),(1505,.85),(1330,1),(1175,.35),(1110,.40),(840,.45)]),
    ('4-aminophenol', [(3340,.60),(3280,.50),(3220,.40),(1615,.35),
                      (1510,.80),(1340,.30),(1240,.85),(1170,.35),(830,.50)]),
]


@pytest.mark.parametrize('name,rows', COUNTEREXAMPLES)
def test_sulfur_free_amines_do_not_claim_sulfonamide(name, rows):
    assignments, findings, expected = peaks_both(rows, {3220: {'shape': 'broad'}})
    assert not any(c['group_id']=='sulfonamide_nh2_bend' and not c['broad']
                   for a in assignments for c in a['candidates'])
    assert not any(f['topic']=='sulfonamide pattern' for f in findings)
    assert expected[0]['status'] not in ('found', 'band')
    if name == '4-aminophenol':
        assert expected[2]['status'] == 'found'
        assert any(f['topic']=='alcohol type' and 'phenol candidate' in f['conclusion']
                   for f in findings)


SULFONAMIDE = {1637:.20, 1330:.75, 1150:.8, 3360:.5, 3260:.5}


@pytest.mark.parametrize('wn,value,accepted', [
    (1330,.5,True), (1330,.499,False), (1150,.5,True), (1150,.499,False),
    (3360,.1,True), (3360,.099,False), (3260,.1,True), (3260,.099,False),
    (1637,.05,True), (1637,.049,False), (1637,.55,True), (1637,.551,True), (1637,1,True),
])
def test_sulfonamide_strength_limits_apply_to_band_and_pattern(wn, value, accepted):
    relatives = {**SULFONAMIDE, wn:value}
    assert supported_both('sulfonamide_nh2_bend',1637,relatives) == accepted
    _, findings, _ = peaks_both(list(relatives.items()))
    assert any(f['topic']=='sulfonamide pattern' for f in findings) == accepted


@pytest.mark.parametrize('old,new,accepted', [
    (1330,1310,True), (1330,1340,True), (1330,1309,False), (1330,1341,False),
    (1330,1370,False), (1150,1135,True), (1150,1165,True),
    (1150,1134,False), (1150,1166,False), (1150,1175,False),
])
def test_so2_windows_do_not_expand_by_matching_tolerance(old, new, accepted):
    relatives = {new:SULFONAMIDE[old], **{w:r for w,r in SULFONAMIDE.items() if w!=old}}
    assert supported_both('sulfonamide_nh2_bend',1637,relatives) == accepted
    _, findings, _ = peaks_both(list(relatives.items()))
    assert any(f['topic']=='sulfonamide pattern' for f in findings) == accepted


@pytest.mark.parametrize('missing', [1330,1150,3360,3260])
def test_each_sulfonamide_partner_needs_its_own_peak(missing):
    relatives = {w:r for w,r in SULFONAMIDE.items() if w!=missing}
    assert not supported_both('sulfonamide_nh2_bend',1637,relatives)
    _, findings, _ = peaks_both(list(relatives.items()))
    assert not any(f['topic']=='sulfonamide pattern' for f in findings)


@pytest.mark.parametrize('extra', [{1505:.8,1355:.8}])
def test_independent_nitro_pair_vetoes_the_sulfonamide_candidate(extra):
    relatives = {**SULFONAMIDE, **extra}
    assert not supported_both('sulfonamide_nh2_bend',1637,relatives)
    _, findings, _ = peaks_both(list(relatives.items()))
    assert not any(f['topic']=='sulfonamide pattern' for f in findings)


def test_so2_partners_do_not_promote_subtype_over_general_nh2_scissor():
    # Both groups qualify. Test lookup ordering separately from structural
    # witnesses, then verify the full assignment still keeps the general bend.
    relatives = {**SULFONAMIDE, 1637:.35}
    ids = [h['group']['id'] for h in knowledge.lookup(
        1637,wavenumbers=list(relatives),relatives=relatives) if not h['broad']]
    js = javascript('lookup(1637,"ir",Object.keys(c).map(Number),undefined,{},c)'
                    '.filter(h=>!h.broad).map(h=>h.group.id)', relatives)
    assert js == ids
    assert ids.index('nh2_scissor') < ids.index('sulfonamide_nh2_bend')
    assignments, findings, expected = peaks_both(list(relatives.items()))
    bend = next(a for a in assignments if a['wavenumber']==1637)
    assert [c['group_id'] for c in bend['candidates'] if not c['broad']] == ['nh2_scissor']
    assert [c['status'] for c in expected[:2]] == ['found','found']
    signature, = [f for f in findings if f['topic']=='sulfonamide pattern']
    assert signature['confidence']=='medium'
    assert all(str(w) in signature['conclusion'] for w in relatives)


def test_phenol_rule_is_independent_of_a_sulfonamide_assignment():
    rule = next(rule for rule in knowledge.DIAG['alcohol_type']['rules'] if 'exclude_primary_signature' in rule)
    peaks = [dict(wavenumber=w,relative=r) for w,r in [(3220,.4),(1240,.8),(1615,.35)]]
    assigned = {3220:'oh_stretch',1615:'sulfonamide_nh2_bend'}
    assert interpret._rule_matches(rule,peaks,assigned=assigned)[0]
    assert javascript('ruleMatches(c.rule,c.peaks,8,new Set(),new Map(),{},new Map(c.assigned))!==null',
                      dict(rule=rule,peaks=peaks,assigned=list(assigned.items())))


def aromatic(findings):
    finding, = [f for f in findings if f['topic']=='aromatic substitution']
    return finding


@pytest.mark.parametrize('sample,wn', MONOSUBSTITUTED)
@pytest.mark.parametrize('carbonyl', [False,True])
def test_fourteen_measured_supports_keep_mono_high_with_or_without_carbonyl(sample, wn, carbonyl):
    result = measured_both(sample)
    band = min(result['peaks'], key=lambda p:abs(p['wavenumber']-wn))
    assert band['wavenumber']==pytest.approx(wn,abs=.02)
    # Controlled integration test, NOT a claim that the full raw spectrum
    # already picks mono: hold a resolved mono primary and ring stretch fixed,
    # retaining each real support's measured position and relative intensity.
    rows = [(3070,.2),(1600,.5),(760,.8),(band['wavenumber'],band['relative'])]
    if carbonyl:
        rows.append((1715,1))
    _, findings, _ = peaks_both(rows)
    f = aromatic(findings)
    assert f['confidence']=='high' and f['conclusion'].startswith('monosubstituted')
    assert '700-725' not in f['conclusion']


@pytest.mark.parametrize('sample,wn', MONOSUBSTITUTED)
def test_fourteen_unmodified_full_spectra_have_no_polar_downgrade(sample, wn):
    findings = measured_both(sample)['findings']
    for f in findings:
        if f['topic']=='aromatic substitution':
            assert f['confidence']=='high'
            assert '700-725' not in f['conclusion']
    # Explicitly preserve known missing diagnoses rather than calling those
    # passes for a correct mono label. These are separate pre-existing gaps.
    missing = {'nist/benzyl_alcohol','blind3/methyl_benzoate','blind3/ethyl_benzoate',
               'nist/benzoic_acid','blind2/benzophenone'}
    assert any(f['topic']=='aromatic substitution' for f in findings) == (sample not in missing)


@pytest.mark.parametrize('sample', ['benzaldehyde','acetophenone'])
def test_review_csv_reproductions_restore_high(sample):
    x,y = peakfind.load_spectrum(ROOT/'tests/samples'/f'{sample}.csv')
    result = interpret.analyze(x,y)
    js = javascript('analyzeSpectrum(c.x,c.y,"ir").findings',dict(x=x.tolist(),y=y.tolist()))
    assert js==result['findings']
    f=aromatic(js)
    assert f['confidence']=='high' and f['conclusion'].startswith('monosubstituted')
    assert '700-725' not in f['conclusion']


@pytest.mark.parametrize('carbonyl', [False,True])
@pytest.mark.parametrize('support,confidence', [(681,'high'),(690,'high'),(698,'high'),
                                              (699,'medium'),(700,'medium'),(704,'medium'),
                                              (708,'medium'),(725,'medium')])
def test_actual_support_position_controls_downgrade(carbonyl,support,confidence):
    # The supplied non-carbonyl polar ortho counterexample, plus edge cases.
    rows=[(3070,.2),(1605,.5),(1530,.6),(1488,.4),(1350,.5),(755,.7),(support,.3)]
    if carbonyl:
        rows.append((1715,1))
    _,findings,_=peaks_both(rows)
    f=aromatic(findings)
    assert f['confidence']==confidence
    assert ('700-725' in f['conclusion']) == (confidence=='medium')
    assert ('ortho disubstitution cannot be excluded' in f['conclusion']) == (confidence=='medium')
    if support in (708,725):
        assert f['conclusion'].startswith('1,2,3-trisubstituted')


@pytest.mark.parametrize('primary', [755,790])
def test_core_support_overrides_a_competing_broad_window(primary):
    # The broad trisubstituted window selects the stronger 708; mono/meta
    # selects the genuine 690. A core witness must protect the winner.
    _,findings,_=peaks_both([(3070,.2),(1600,.5),(1715,1),(primary,.8),(690,.3),(708,.4)])
    f=aromatic(findings)
    assert f['confidence']=='high' and '700-725' not in f['conclusion']
    assert f['conclusion'].startswith('monosubstituted' if primary==755 else '1,3-disubstituted')


def test_competing_interference_downgrades_a_winner_without_core_support():
    # 699 is in the upper tolerance skirt, outside the protected core.
    # The competing 725-680 pattern uses 708 on the same primary.
    _,findings,_=peaks_both([(3070,.2),(1600,.5),(755,.8),(699,.3),(708,.4)])
    f=aromatic(findings)
    assert f['confidence']=='medium' and '700-725' in f['conclusion']


def test_non_nitro_non_carbonyl_polar_ortho_pattern_is_not_high():
    # An O-H/C-O context with no NO2 or carbonyl still has the 708 interferent.
    _,findings,_=peaks_both([(3340,.5),(3070,.2),(1605,.5),(1488,.4),
                            (1240,.6),(755,.7),(708,.3)])
    f=aromatic(findings)
    assert f['confidence']=='medium' and f['conclusion'].startswith('1,2,3-trisubstituted')
    assert 'ortho disubstitution cannot be excluded' in f['conclusion']


@pytest.mark.parametrize('lower', [3150,3156,3179,3180])
def test_single_amide_nh_counts_low_symmetric_stretch(lower):
    rule=next(r for r in knowledge.DIAG['carbonyl_type']['rules'] if r.get('single_amide_nh'))
    peaks=[dict(wavenumber=w,relative=.5) for w in (1645,1550,3300,lower)]
    for second in (False,True):
        assigned={3300:'nh_stretch', **({lower:'nh_stretch'} if second else {})}
        py=interpret._rule_matches(rule,peaks,assigned=assigned)[0]
        js=javascript('ruleMatches(c.rule,c.peaks,8,new Set(),new Map(),{},new Map(c.assigned))!==null',
                      dict(rule=rule,peaks=peaks,assigned=list(assigned.items())))
        assert py==js==(not second)
