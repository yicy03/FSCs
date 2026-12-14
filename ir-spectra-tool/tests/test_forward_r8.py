"""Round 8 regressions: amide/carbonyl order before alkene, structural OOP checks, and MOLFORM audit."""
from pathlib import Path

import pytest

from irana import interpret, peakfind
from test_shape_baselines import javascript


SAMPLES = Path(__file__).parent / 'samples'


def analyze_sample(sample, expect=None):
    path = SAMPLES / (sample + '.dx')
    opts = {'expect': expect} if expect else None
    return interpret.analyze(*peakfind.load_spectrum(path), tol=6.0, opts=opts)


def status(sample, group):
    return analyze_sample(sample, [group])['expected_check'][0]['status']


@pytest.mark.parametrize('slug', [
    'caprolactam',
    'n_methylbenzamide',
    '4_hydroxybenzaldehyde',
    '4_chlorobenzaldehyde',
])
def test_non_alkenes_are_not_confirmed_as_alkene(slug):
    assert status('forward/fb_' + slug, 'alkene') != 'found'


def test_n_methylbenzamide_confirms_amide_and_uses_amide_carbonyl():
    res = analyze_sample('forward/fb_n_methylbenzamide', ['amide', 'aromatic', 'alkene'])
    verdicts = {c['class']: c['status'] for c in res['expected_check']}
    assert verdicts['amide'] == 'found'
    assert verdicts['aromatic'] == 'found'
    assert verdicts['alkene'] != 'found'


def test_caprolactam_reads_carbonyl_below_1700_not_alkene():
    res = analyze_sample('forward/fb_caprolactam', ['amide', 'alkene'])
    verdicts = {c['class']: c['status'] for c in res['expected_check']}
    assert verdicts['amide'] == 'possible'
    assert verdicts['alkene'] != 'found'


@pytest.mark.parametrize('sample,wanted', [
    ('blind2/styrene', 'found'),
    ('forward/fb_1_hexene', 'found'),
    ('forward/fb_1_heptene', 'found'),
    ('forward/fb_1_octene', 'found'),
    ('forward/fb_2_methyl_1_pentene', 'found'),
    ('blind2/cyclohexene', 'found'),
    ('forward/fb_acrylonitrile_gas', 'found'),
    ('forward/fb_allyl_alcohol', 'found'),
    ('nist/acrylic_acid', 'found'),
    ('newblind/nb03', 'found'),
    ('blind/cinnamaldehyde', 'found'),
    ('blind2/maleic_anhydride', 'possible'),
])
def test_real_alkenes_and_carbonyl_alkenes_preserved(sample, wanted):
    assert status(sample, 'alkene') == wanted


def peak_verdicts(bands, groups, phase=None):
    peaks = [dict(wavenumber=wn, relative=height, above_noise=True) for wn, height in bands]
    opts = {'phase': phase} if phase else {}
    assignments = interpret.assign_bands(peaks, opts=opts)
    findings = interpret.infer_structure(peaks, assignments, tol=6, opts=opts)
    return [row['status'] for row in interpret.check_expected(assignments, findings, groups)]


def test_fumarate_ester_and_vinyl_benzoate_coexist_with_carbonyl():
    # Diethyl fumarate model: ester C=O + C-O pair + trans C=C + trans C-H wag + sp2 C-H
    fumarate = [(1730, 1.0), (1646, 0.30), (1260, 0.45), (1160, 0.75), (1035, 0.45), (972, 0.40), (3082, 0.12), (2985, 0.35)]
    assert peak_verdicts(fumarate, ['ester', 'alkene']) == ['found', 'found']

    # Vinyl benzoate model: ester C=O + C-O + aromatic ring + strong vinyl C=C + shifted =CH2 wag + sp2 C-H
    vinyl_benzoate = [(1730, 1.0), (1648, 0.40), (1601, 0.20), (1585, 0.12), (1492, 0.15),
                      (1272, 0.85), (1150, 0.55), (1110, 0.40), (948, 0.30), (875, 0.35), (710, 0.55), (3072, 0.15)]
    assert peak_verdicts(vinyl_benzoate, ['ester', 'aromatic', 'alkene']) == ['found', 'found', 'found']


def test_aromatic_cis_or_trisub_bands_alone_do_not_confirm_alkene():
    # Para-disubstituted aromatic aldehyde with weak 1674 and 820 OOP: cannot confirm alkene
    para_ald = [(1713, 1.0), (1674, 0.065), (1598, 0.34), (1580, 0.38), (1490, 0.25),
                (820, 0.43), (855, 0.065), (3107, 0.021)]
    assert peak_verdicts(para_ald, ['aromatic', 'alkene']) == ['found', 'possible']

    # Strong 1646 shoulder + aromatic 3047 + 836/717 (no vinyl/vinylidene/trans wag): cannot confirm alkene
    phenolic_ald = [(1663, 0.93), (1646, 0.54), (1596, 0.95), (1519, 0.52),
                    (836, 0.31), (717, 0.12), (3047, 0.78)]
    assert peak_verdicts(phenolic_ald, ['aromatic', 'alkene']) == ['found', 'possible']


def test_4_hydroxybenzaldehyde_does_not_claim_sulfur_from_fingerprint_overlap():
    res = analyze_sample('forward/fb_4_hydroxybenzaldehyde', ['sulfur', 'aromatic'])
    sulf = [f for f in res['findings'] if 'sulfur' in f['classes']]
    assert sulf == []
    verdicts = {c['class']: c['status'] for c in res['expected_check']}
    assert verdicts['sulfur'] != 'found'
    assert verdicts['aromatic'] == 'found'


@pytest.mark.parametrize('slug', [
    'fb_caprolactam',
    'fb_n_methylbenzamide',
    'fb_4_hydroxybenzaldehyde',
    'fb_4_chlorobenzaldehyde',
])
def test_python_javascript_parity_on_r8_targets(slug):
    path = SAMPLES / 'forward' / (slug + '.dx')
    py = interpret.analyze(*peakfind.load_spectrum(path), tol=6.0)
    expect = ['alkene', 'amide', 'aromatic', 'sulfur']
    py_checks = interpret.check_expected(py['assignments'], py['findings'], expect)
    js = javascript('''(() => {
      const {x, y} = parseJcamp(c.text), r = analyzeSpectrum(x, y, "ir");
      return {findings: r.findings, checks: checkExpected(r.assignments, r.findings, c.expect)};
    })()''', dict(text=path.read_text(), expect=expect))
    assert js['findings'] == py['findings']
    assert js['checks'] == py_checks


def test_molform_independent_negative_evidence():
    from sweep_high_confidence import composition
    from sweep_molecule_claims import formula_impossible_classes

    assert 'sulfur' in formula_impossible_classes(composition('##MOLFORM=C7 H6 O2'))
    assert 'alkene' not in formula_impossible_classes(composition('##MOLFORM=C6 H11 N O'))
    assert 'alkene' in formula_impossible_classes(composition('##MOLFORM=C6 H14'))
    assert 'silicon' in formula_impossible_classes(composition('##MOLFORM=C8 H9 N O'))


if __name__ == '__main__':
    raise SystemExit(pytest.main([__file__, '-q']))
