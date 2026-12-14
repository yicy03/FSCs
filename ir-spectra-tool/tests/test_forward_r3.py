from pathlib import Path

import numpy as np
import pytest

from irana import interpret, peakfind


SAMPLES = Path(__file__).parent / 'samples'


def analyze_file(slug):
    return interpret.analyze(*peakfind.load_spectrum(SAMPLES / (slug + '.dx')),
                             opts={'expect': ['alcohol', 'alkyne', 'alkene']})


def verdict(result, key):
    return next(row for row in result['expected_check'] if row['class'] == key)


@pytest.mark.parametrize('slug', ['forward/fb_' + name for name in (
    'phenylacetylene', '1_pentyne', '1_hexyne', '1_heptyne', '1_octyne')] + ['regressions/1_octyne_gas'])
def test_terminal_witnesses(slug):
    result = analyze_file(slug)
    alkyne = verdict(result, 'alkyne')
    assert alkyne['status'] == 'found'
    assert verdict(result, 'alcohol')['status'] != 'found'
    for low, high in [(3280, 3380), (2100, 2140)]:
        assert any(low <= row['wavenumber'] <= high for row in alkyne['evidence'])


@pytest.mark.parametrize('name', ['1_butanol_gas', 'cyclopentanol', 'p_cresol', 'propylene_glycol'])
def test_alcohol_controls(name):
    result = analyze_file('forward/fb_' + name)
    assert verdict(result, 'alcohol')['status'] == 'found'
    assert verdict(result, 'alkyne')['status'] != 'found'


@pytest.mark.parametrize('name', ['butylamine', 'cyclohexylamine'])
def test_amine_is_not_alkyne(name):
    assert verdict(analyze_file('forward/fb_' + name), 'alkyne')['status'] != 'found'


@pytest.mark.parametrize('triple,noise,bend,width,found', [
    (.037, True, .8, 38, True), (.045, True, .8, 38, True),
    (None, True, .8, 38, False), (.045, False, .8, 38, False),
    (.045, True, 0, 38, False), (.045, True, .8, 210, False),
])
def test_independent_witnesses(triple, noise, bend, width, found):
    bands = [(3333.4, .25), (3614, .25), (1080, .4), (634, bend)]
    if triple is not None:
        bands.append((2118, triple))
    peaks = [dict(wavenumber=wn, relative=rel, above_noise=noise if wn == 2118 else True)
             for wn, rel in bands if rel]
    widths = {3333.4: width, 3614: 18, 2118: 31}
    opts = {'phase': 'gas'}
    assignments = interpret.assign_bands(peaks, widths=widths, opts=opts)
    findings = interpret.infer_structure(peaks, assignments, widths=widths, opts=opts)
    alkyne, alcohol = interpret.check_expected(assignments, findings, ['alkyne', 'alcohol'])
    assert (alkyne['status'] == 'found') == found
    assert alcohol['status'] == 'found'


def test_real_trans_wag():
    check = verdict(analyze_file('forward/fb_trans_3_hexene'), 'alkene')
    assert check['status'] == 'band'
    assert all(term in check['conclusion'] for term in ('964', '1630-1680', '86.38%', 'CCl4'))
    assert 'masked by' not in check['conclusion']


@pytest.mark.parametrize('state,opaque,cut,expected', [
    ('AQUEOUS SOLUTION', True, False, 'water bending'),
    ('SOLUTION IN CCl4', True, False, 'transmission floor'),
    ('AQUEOUS SOLUTION', False, False, 'not resolved'),
    ('', False, False, 'not resolved'),
    ('', False, True, 'not covered'),
])
def test_missing_stretch(tmp_path, state, opaque, cut, expected):
    axis = np.arange(750, 1501 if cut else 2001)
    signal = .90 - .60 * np.exp(-((axis - 964) / 5) ** 2)
    if opaque:
        signal[(axis > 1628) & (axis < 1682)] = 0
    path = tmp_path / 'anonymous.dx'
    path.write_text(f'##STATE={state}\n##XUNITS=1/CM\n##YUNITS=TRANSMITTANCE\n'
                    f'##DELTAX=1\n##FIRSTX={axis[0]}\n##LASTX={axis[-1]}\n##NPOINTS={len(axis)}\n'
                    '##XYDATA=(X++(Y..Y))\n' + '\n'.join(f'{wn} {val}' for wn, val in zip(axis, signal)) + '\n##END=\n')
    check = interpret.analyze(*peakfind.load_spectrum(path), opts={'expect': ['alkene']})['expected_check'][0]
    assert check['status'] == 'band'
    assert expected in check['conclusion']
    assert ('masked by' in check['conclusion']) == (state == 'AQUEOUS SOLUTION' and opaque)
