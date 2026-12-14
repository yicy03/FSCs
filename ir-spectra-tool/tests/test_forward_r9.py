"""Round 9 regressions: D1 sulfonyl dominance, D2 anhydride local doublet + C-O,
D3 structural wording separation & audit, D4 internal alkyne boundary, D5 clipping advisory.
"""
import csv
from pathlib import Path
import sys

import pytest

TESTS_DIR = Path(__file__).resolve().parent
ROOT = TESTS_DIR.parent
for _p in (str(ROOT), str(TESTS_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from irana import interpret, peakfind
from test_shape_baselines import javascript

SAMPLES = TESTS_DIR / 'samples'


def analyze_sample(sample, expect=None):
    path = SAMPLES / (sample + '.dx')
    opts = {'expect': expect} if expect else None
    return interpret.analyze(*peakfind.load_spectrum(path), tol=6.0, opts=opts)


def status(sample, group):
    return analyze_sample(sample, [group])['expected_check'][0]['status']


# ---- D1: sulfur rule vs sulfur-free fingerprint overlap -----------------


def test_d1_4_hydroxybenzaldehyde_no_longer_confirms_sulfur():
    res = analyze_sample('forward/fb_4_hydroxybenzaldehyde', ['sulfur', 'aromatic', 'aldehyde'])
    verdicts = {c['class']: c['status'] for c in res['expected_check']}
    assert verdicts['sulfur'] != 'found'
    assert verdicts['aromatic'] == 'found'
    assert not any('sulfur' in f['classes'] for f in res['findings'])


@pytest.mark.parametrize('sample,expect_classes', [
    ('forward/fb_dibutyl_sulfone', ['sulfur']),
    ('forward/fb_diphenyl_sulfone', ['sulfur', 'aromatic']),
    ('nist/dimethyl_sulfone', ['sulfur']),
    ('blind2/benzenesulfonamide', ['sulfur', 'amide']),
])
def test_d1_true_sulfones_and_sulfonamides_stay_confirmed(sample, expect_classes):
    res = analyze_sample(sample, expect_classes)
    verdicts = {c['class']: c['status'] for c in res['expected_check']}
    for cls in expect_classes:
        assert verdicts[cls] == 'found'


def test_d1_molform_overclaim_is_zero_on_pool():
    from sweep_molecule_claims import scan_pool

    rows = list(scan_pool())
    # The full pool is 130 spectra and the published tree ships a subset
    # of the working corpora. Where the whole pool is present the count
    # and the recall are part of the claim; where it is not, what is part
    # of it is that no spectrum claims a class its own formula excludes.
    if len(rows) == 130:
        assert sum(len(set(r['expect']) & set(r['confirmed'])) for r in rows) >= 94
    assert len(rows) > 0
    assert [r for r in rows if r['formula_overclaim']] == []


# ---- D2: anhydrides (local carbonyl doublet + C-O) vs acyl chlorides ----


@pytest.mark.parametrize('sample', [
    'forward/fb_butyric_anhydride',
    'blind/acetic_anhydride',
    'blind/propanoic_anhydride',
    'forward/fb_benzoic_anhydride',
    'forward/fb_phthalic_anhydride',
    'forward/dev/fb_4_methylphthalic_anhydride',
    'forward/dev/fb_hexahydro_phthalic_anhydride',
    'forward/dev/fb_pyromellitic_dianhydride',
    'forward/dev/fb_tetrachlorophthalic_anhydride',
])
def test_d2_anhydride_series_confirmed(sample):
    assert status(sample, 'anhydride') == 'found'


@pytest.mark.parametrize('sample', [
    'forward/fb_isobutyryl_chloride',
    'forward/fb_octanoyl_chloride',
    'forward/fb_hexanoyl_chloride',
    'forward/fb_4_chlorobenzoyl_chloride',
    'forward/dev/fb_2_chlorobenzoyl_chloride',
    'forward/dev/fb_p_toluoyl_chloride',
    'forward/dev/fb_terephthaloyl_chloride',
    'forward/dev/fb_adipoyl_chloride',
    'blind/acetyl_chloride',
    'blind3/acetyl_bromide',
])
def test_d2_acyl_halide_controls_do_not_confirm_anhydride(sample):
    res = analyze_sample(sample, ['anhydride', 'acid_halide', 'ester'])
    verdicts = {c['class']: c['status'] for c in res['expected_check']}
    assert verdicts['anhydride'] != 'found'
    assert verdicts['ester'] != 'found'
    assert verdicts['acid_halide'] != 'found'


def test_d2_pyromellitic_dianhydride_does_not_claim_acid_halide():
    res = analyze_sample('forward/dev/fb_pyromellitic_dianhydride', ['anhydride', 'acid_halide'])
    assert not any('acid_halide' in f['classes'] for f in res['findings'])


# ---- D3: structural wording separation and measurable audit -------------


def test_d3_4_nitroanisole_wording_and_class_verdicts():
    res = analyze_sample('forward/fb_4_nitroanisole', ['nitro', 'aromatic', 'ether'])
    verdicts = {c['class']: c['status'] for c in res['expected_check']}
    assert verdicts['nitro'] == 'found'
    assert verdicts['aromatic'] == 'found'

    no = [f for f in res['findings'] if f['topic'] == 'nitrogen oxygen']
    assert no and all('aromatic nitro' in f['conclusion'].lower() for f in no)
    assert not any('aliphatic nitro' in f['conclusion'].lower() for f in no)

    asub = [f for f in res['findings'] if f['topic'] == 'aromatic substitution']
    assert len(asub) == 1
    assert '1,4-disubstituted' in asub[0]['conclusion'].lower()
    assert '1,3,5-trisubstituted' not in asub[0]['conclusion'].lower()


def test_d3_2_chlorotoluene_is_ortho_not_monosubstituted():
    res = analyze_sample('forward/fb_2_chlorotoluene', ['aromatic', 'alkyl_halide'])
    verdicts = {c['class']: c['status'] for c in res['expected_check']}
    assert verdicts['aromatic'] == 'found'
    assert verdicts['alkyl_halide'] == 'indeterminate'
    asub = [f for f in res['findings'] if f['topic'] == 'aromatic substitution']
    assert len(asub) == 1
    assert '1,2-disubstituted' in asub[0]['conclusion'].lower()
    assert 'monosubstituted' not in asub[0]['conclusion'].lower()


def test_d3_saturated_controls_have_no_high_hybridisation():
    for sample in ('forward/fb_caprolactam', 'forward/fb_2_butyne', 'forward/fb_2_nitropropane'):
        res = analyze_sample(sample)
        hyb = [f for f in res['findings'] if f['topic'] == 'hybridisation']
        assert all(f['confidence'] != 'high' for f in hyb)


def test_d3_aliphatic_nitro_controls_keep_aliphatic_wording():
    for sample in ('blind/nitroethane', 'forward/fb_1_nitrobutane', 'forward/fb_1_nitropropane', 'forward/fb_2_nitropropane'):
        res = analyze_sample(sample, ['nitro'])
        assert res['expected_check'][0]['status'] == 'found'
        no = [f for f in res['findings'] if f['topic'] == 'nitrogen oxygen']
        assert no and all('aliphatic nitro' in f['conclusion'].lower() for f in no)
        assert not any('aromatic nitro' in f['conclusion'].lower() for f in no)


def test_d3_structural_wording_audit_measures_zero_final_and_nitro_hybrid_errors():
    from sweep_structural_wording import scan_structural_wording

    results = scan_structural_wording()
    final_slugs = {
        r['slug']
        for r in csv.DictReader((SAMPLES / 'forward' / 'final' / 'CANDIDATES.tsv').open(encoding='utf-8'), delimiter='\t')
    }
    final_rows = [r for r in results if r['slug'] in final_slugs]
    # The final panel is 17 spectra in the working tree. The published
    # tree ships a subset of the corpora, so the panel may be smaller
    # there; what must hold in either tree is that the panel has no
    # wording mismatch, that no nitro attachment is wrong, and that no
    # hybridisation reading is wrong.
    if len(results) >= 80:
        assert len(final_rows) == 17
    assert final_rows
    assert [r for r in final_rows if r['mismatches']] == []
    assert [r for r in results if any(m['dimension'] == 'nitro_attachment' for m in r['mismatches'])] == []
    assert [r for r in results if any(m['dimension'] == 'hybridisation' for m in r['mismatches'])] == []


def test_d3_2_chlorobenzoyl_chloride_drops_false_135_trisubstituted_for_ortho():
    res = analyze_sample('forward/dev/fb_2_chlorobenzoyl_chloride', ['acid_halide', 'aromatic'])
    verdicts = {c['class']: c['status'] for c in res['expected_check']}
    assert verdicts['aromatic'] == 'possible'
    assert verdicts['acid_halide'] == 'indeterminate'
    subs = [f['conclusion'].lower() for f in res['findings'] if f['topic'] == 'aromatic substitution']
    assert len(subs) == 1 and 'ortho' in subs[0] and '1,3,5' not in subs[0]


# ---- D4: symmetric internal alkyne boundary -----------------------------


def test_d4_symmetric_internal_alkyne_stays_unconfirmed_with_explicit_needs():
    res = analyze_sample('forward/fb_2_butyne', ['alkyne'])
    check = res['expected_check'][0]
    assert check['status'] == 'overlapped'
    needs = interpret.expected_classes()['alkyne']['needs'].lower()
    assert 'symmetric internal' in needs
    assert 'cannot be established from ir alone' in needs


# ---- D5: zero-transmission clipping advisory ----------------------------


def test_d5_octamethyltrisiloxane_reports_clipping_advisory_without_threshold_relaxation():
    res = analyze_sample('forward/fb_octamethyltrisiloxane', ['silicon'])
    assert res['expected_check'][0]['status'] == 'overlapped'
    clip = [f for f in res['findings'] if f['topic'] == 'transmission clipping']
    assert len(clip) == 1
    assert clip[0]['confidence'] == 'advisory'
    assert '1251.96-1255.71' in clip[0]['conclusion']
    assert status('forward/fb_decamethyltetrasiloxane', 'silicon') == 'found'


# ---- Development set & wording regression gate --------------------------


def test_dev_set_and_wording_regression_gate():
    from check_dev_set import run_checks

    report = run_checks()
    # The development set is 19 spectra with 31 labels in the working
    # tree. The published tree ships a subset of the corpora. Where the
    # whole set is present the counts are part of the claim; the gates
    # that are part of it in either tree are: no regression, no
    # over-claim, every positive control confirmed, no wording
    # regression.
    if report['spectra'] == 19:
        assert report['dev_hit'] >= 8
        assert report['dev_total'] == 31
    assert report['spectra'] > 0
    assert report['dev_total'] > 0
    assert report['failures'] == []


# ---- Python / JS parity on R9 targets -----------------------------------


@pytest.mark.parametrize('sample', [
    'forward/fb_4_hydroxybenzaldehyde',
    'forward/fb_butyric_anhydride',
    'forward/fb_4_nitroanisole',
    'forward/fb_2_chlorotoluene',
    'forward/fb_2_butyne',
    'forward/fb_octamethyltrisiloxane',
    'forward/dev/fb_pyromellitic_dianhydride',
    'forward/dev/fb_2_chlorobenzoyl_chloride',
])
def test_r9_python_javascript_parity(sample):
    path = SAMPLES / (sample + '.dx')
    py = interpret.analyze(*peakfind.load_spectrum(path), tol=6.0)
    expect = ['sulfur', 'anhydride', 'acid_halide', 'nitro', 'aromatic', 'alkyne', 'silicon']
    py_checks = interpret.check_expected(py['assignments'], py['findings'], expect)
    js = javascript('''(() => {
      const {x, y} = parseJcamp(c.text), r = analyzeSpectrum(x, y, "ir");
      return {findings: r.findings, checks: checkExpected(r.assignments, r.findings, c.expect)};
    })()''', dict(text=path.read_text(), expect=expect))
    assert js['findings'] == py['findings']
    assert js['checks'] == py_checks


if __name__ == '__main__':
    raise SystemExit(pytest.main([__file__, '-q']))
