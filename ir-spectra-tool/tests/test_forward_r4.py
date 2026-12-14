from pathlib import Path

import numpy as np
import pytest

from irana import interpret, peakfind


SAMPLES = Path(__file__).parent / 'samples'


def check(sample, *classes):
    result = interpret.analyze(*peakfind.load_spectrum(SAMPLES / (sample + '.dx')))
    return interpret.check_expected(result['assignments'], result['findings'], classes)


@pytest.mark.parametrize('slug,wrong,right,status', [
    ('hexanenitrile', 'alkene', 'nitrile', 'possible'),
    ('iodobenzene', 'alkene', 'aromatic', 'found'),
    ('octamethylcyclotetrasiloxane', 'aromatic', 'silicon', 'found'),
    ('octanoyl_chloride', 'anhydride', 'acid_halide', 'possible'),
])
def test_false_confirmations(slug, wrong, right, status):
    negative, positive = check('forward/fb_' + slug, wrong, right)
    assert negative['status'] != 'found'
    assert positive['status'] == status


@pytest.mark.parametrize('sample,group,status', [
    ('forward/fb_phthalic_anhydride', 'anhydride', 'found'),
    ('forward/fb_diphenyl_sulfone', 'aromatic', 'found'),
    ('blind2/maleic_anhydride', 'anhydride', 'found'),
    ('blind2/cyclohexene', 'alkene', 'found'),
    ('forward/fb_1133_tetramethyldisiloxane', 'silicon', 'found'),
    ('forward/fb_1_nitropropane', 'nitro', 'found'),
    ('forward/fb_diphenyl_sulfoxide', 'sulfur', 'indeterminate'),
])
def test_measured_controls(sample, group, status):
    assert check(sample, group)[0]['status'] == status


def test_ambiguous_weak_stretch_is_retained():
    result, = check('blind2/maleic_anhydride', 'alkene')
    assert result['status'] == 'possible'
    assert any('1634.81' in text for text in result['findings'])


def test_real_absorbance_not_opacity():
    result, = check('forward/fb_1_methylcyclohexene', 'alkene')
    assert result['status'] == 'band'
    assert 'not resolved' in result['conclusion']
    assert 'transmission floor' not in result['conclusion']
    assert 'masked' not in result['conclusion']


@pytest.mark.parametrize('units,window,limited', [
    ('TRANSMITTANCE', .005, True), ('ABSORBANCE', .005, False),
    ('TRANSMITTANCE', .8, False), ('TRANSMITTANCE', 'dip', False),
])
def test_window_not_state(tmp_path, units, window, limited):
    axis = np.arange(700, 1901)
    trace = np.full(len(axis), .85)
    if window == 'dip':
        trace[axis == 1650] = .005
    else:
        trace[(axis >= 1628) & (axis <= 1682)] = window
    path = tmp_path / 'anonymous.dx'
    path.write_text(f'##XUNITS=1/CM\n##YUNITS={units}\n##XYDATA=(XY..XY)\n'
                    + '\n'.join(f'{wn} {val}' for wn, val in zip(axis, trace)) + '\n##END=\n')
    result = interpret.analyze(*peakfind.load_spectrum(path))
    text = ' '.join(item['conclusion'] for item in result['findings'])
    assert ('Low transmitted flux' in text) == limited
    assert 'masked by' not in text
    if limited:
        assert not any(1630 <= band['wavenumber'] <= 1680 for band in result['peaks'])


def band_status(bands, group):
    peaks = [dict(wavenumber=wn, relative=height, above_noise=clear) for wn, height, clear in bands]
    assignments = interpret.assign_bands(peaks)
    return interpret.check_expected(assignments, interpret.infer_structure(peaks, assignments, tol=6), [group])[0]['status']


@pytest.mark.parametrize('stretch,clear,extra,found', [
    (1652, True, [], True), (1652, False, [], False), (1626, True, [], False),
    (1626, True, [(3050, .2, True)], True), (1626, True, [(3050, .2, False)], False),
])
def test_same_weak_height_different_witness(stretch, clear, extra, found):
    bands = [(stretch, .0374, clear), (967, .7, True), (2940, 1, True), *extra]
    assert (band_status(bands, 'alkene') == 'found') == found


@pytest.mark.parametrize('subset,found', [((0, 1, 2), True), ((0, 2), False), ((1, 2), False)])
def test_conjugated_open_chain_doublet(subset, found):
    bands = [(1775, 1, True), (1720, .65, True), (1045, .5, True)]
    assert (band_status([bands[index] for index in subset], 'anhydride') == 'found') == found


def test_sulfur_boundary_is_not_a_class_ban():
    assert band_status([(1050, .8, True), (689, .3, True), (672, .2, True)], 'sulfur') == 'found'
    assert interpret.check_expected([], [], ['acid_halide'])[0]['status'] == 'indeterminate'
