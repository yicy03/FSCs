from pathlib import Path

import pytest

from irana import interpret, peakfind


SAMPLES = Path(__file__).parent / 'samples'


def status(sample, group):
    result = interpret.analyze(*peakfind.load_spectrum(SAMPLES / (sample + '.dx')),
                               opts={'expect': [group]})
    return result['expected_check'][0]['status']


@pytest.mark.parametrize('name,group', [('propanal', 'alkene'), ('benzamide', 'alcohol'),
                                        ('benzamide', 'alkene')])
def test_no_confirmation_from_shared_bands(name, group):
    assert status('forward/fb_' + name, group) != 'found'


@pytest.mark.parametrize('sample,wanted', [('blind2/styrene', 'found'), ('forward/fb_1_hexene', 'found'),
    ('blind2/cyclohexene', 'found'), ('forward/fb_acrylonitrile_gas', 'found'),
    ('blind2/maleic_anhydride', 'possible')])
def test_olefin_controls(sample, wanted):
    assert status(sample, 'alkene') == wanted


@pytest.mark.parametrize('name', ['1_butanol_gas', '1_heptanol', '1_pentanol', '1_phenylethanol',
    '2_butanol', '2_methyl_2_butanol', 'allyl_alcohol', 'cyclopentanol', 'p_cresol',
    'propargyl_alcohol', 'propylene_glycol'])
def test_confirmed_alcohols(name):
    assert status('forward/fb_' + name, 'alcohol') == 'found'


@pytest.mark.parametrize('name,wanted', [('butanamide', 'found'), ('isobutyramide', 'found'),
                                       ('n_ethylacetamide', 'found')])
def test_amide_controls(name, wanted):
    assert status('forward/fb_' + name, 'amide') == wanted
    if name == 'isobutyramide':
        # Both N-H stretches accompany one broad amide I / NH2 bending envelope.
        result = interpret.analyze(*peakfind.load_spectrum(SAMPLES / 'forward/fb_isobutyramide.dx'))
        assert any('Primary amide candidate' in f['conclusion'] and f['confidence'] == 'medium'
                   for f in result['findings'])


def peak_verdicts(bands, groups, phase='gas'):
    peaks = [dict(wavenumber=wn, relative=height, above_noise=True) for wn, height in bands]
    opts = {'phase': phase}
    assignments = interpret.assign_bands(peaks, opts=opts)
    findings = interpret.infer_structure(peaks, assignments, tol=6, opts=opts)
    return [row['status'] for row in interpret.check_expected(assignments, findings, groups)]


@pytest.mark.parametrize('extra,found', [([], False), ([(3055, .1)], True)])
def test_contested_wags_need_another_mode(extra, found):
    bands = [(1653, .06), (839, .1), (972, .1), (1749, 1)]
    assert (peak_verdicts(bands + extra, ['alkene']) == ['found']) == found


@pytest.mark.parametrize('extra,alcohol', [([], 'band'), ([(3640, .3)], 'found')])
def test_amide_nh_is_not_a_second_oh(extra, alcohol):
    bands = [(3497, .6), (1725, .52), (1492, .5), (1240, .25), (1080, .4), (1440, 1)]
    assert peak_verdicts(bands + extra, ['amide', 'alcohol']) == ['found', alcohol]


@pytest.mark.parametrize('name', ['propanal', 'butanal'])
def test_measured_gas_aldehydes(name):
    assert status('forward/fb_' + name, 'aldehyde') == 'found'


@pytest.mark.parametrize('missing,phase,found', [(None, 'gas', True), (0, 'gas', False),
    (1, 'gas', False), (2, 'gas', False), (None, None, False)])
def test_gas_aldehyde_requires_three_witnesses(missing, phase, found):
    bands = [(1750, 1), (2810, .3), (2714, .4)]
    kept = [band for index, band in enumerate(bands) if index != missing]
    assert (peak_verdicts(kept, ['aldehyde'], phase) == ['found']) == found


def test_raw_reflectance_is_not_an_absorption_trace():
    axis, raw = peakfind.load_spectrum(SAMPLES / 'forward/fb_benzamide.dx')
    result = interpret.analyze(axis, raw, opts={'atr': True, 'baseline': True})
    assert result['spectrum_y'] == list(raw)
    assert result['findings'] and all(item['confidence'] == 'advisory' for item in result['findings'])
    assert 'reflectance' in ' '.join(result['prep_notes']).lower()


def test_positive_labels_are_not_negative_evidence(tmp_path):
    from sweep_molecule_claims import impossible_classes, pool_metadata

    (tmp_path / 'POOL.tsv').write_text('slug\tname\tclasses\nref\tChlorobenzene\talkyl_halide\n')
    (tmp_path / 'MANIFEST.tsv').write_text('slug\tname\nref\tChlorobenzene\n')
    assert pool_metadata(tmp_path)['ref']['classes'] == ['alkyl_halide']
    (tmp_path / 'CANDIDATES.tsv').write_text('slug\tname\tclasses\nref\tChlorobenzene\talkyl_halide,aromatic\n')
    assert pool_metadata(tmp_path)['ref']['classes'] == ['alkyl_halide', 'aromatic']
    assert 'aromatic' not in impossible_classes('Chlorobenzene')
    assert 'alkene' in impossible_classes('Propanal')


if __name__ == '__main__':
    raise SystemExit(pytest.main([__file__, '-q']))
