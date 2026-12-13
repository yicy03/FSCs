"""Round 4 known-truth contracts, evaluated against both current engines."""
from unittest.mock import patch

import numpy as np
import pytest

from irana import cli, interpret, knowledge, minerals, peakfind
from test_shape_baselines import ROOT, gaussian, javascript
from test_review3_regressions import read_jcamp, rule_both


def shape_both(x, y, centre, window=12, orientation=None):
    py = interpret.measure_shape(x, y, centre, window=window, orientation=orientation)
    js = javascript('measureShape(c.x,c.y,c.centre,c.orientation,null,c.window)',
                    dict(x=x.tolist(), y=y.tolist(), centre=centre,
                         orientation=orientation, window=window))
    assert js == py
    return py


def test_hexyl_acetate_ch_stretch_is_measurable():
    x, y = peakfind.load_spectrum(ROOT / 'tests/samples/hexyl-acetate.csv')
    result = shape_both(x, y, 2960)
    assert result['shape'] != 'unknown'
    # A resolved C-H stretch in this sample is about 12 cm^-1 wide.
    assert 6 <= result['width'] <= 25


@pytest.mark.parametrize('centre', [2250, 3200, 1715])
@pytest.mark.parametrize('width', [12, 100, 150, 200, 300])
def test_broad_gaussian_on_arch_baseline(centre, width):
    x = np.arange(400., 4001.)
    base = .05 + .25 * (1 - ((x - 2200) / 1800)**2)
    result = shape_both(x, base + gaussian(x, centre, width), centre)
    assert result['shape'] != 'unknown'
    assert result['width'] == pytest.approx(width, rel=.3)


@pytest.mark.parametrize('centre', [1715, 2250, 3200])
def test_broad_lorentzian_has_finite_width(centre):
    x = np.arange(400., 4001.)
    result = shape_both(x, .1 + .2 / (1 + ((x-centre)/150)**2), centre)
    assert result['shape'] != 'unknown'
    assert result['width'] == pytest.approx(300, rel=.3)


@pytest.mark.parametrize('slope', [-.0003, .0003])
@pytest.mark.parametrize('transmittance', [False, True])
def test_detector_saturates_after_adding_sloped_baseline(slope, transmittance):
    x = np.arange(1500, 1900.25, .25)
    y = np.minimum(.16 + slope*(x-1715) + gaussian(x, 1715, 24, 1), .5)
    if transmittance:
        x, y = x[::-1], 1-y[::-1]
    result = shape_both(x, y, 1715)
    assert result['shape'] != 'unknown'
    assert abs(result['asymmetry']) < .2
    # Baseline at the centre gives the reference half-height of .17.
    truth = 24*np.sqrt(np.log(1/.17)/np.log(2))
    assert result['width'] == pytest.approx(truth, abs=.3)


@pytest.mark.parametrize('centre,width', [(400,12),(405,12),(410,30),(415,40),(3990,30),(3995,12),(4000,12)])
def test_truncated_half_height_still_is_unknown(centre, width):
    x = np.arange(400., 4001.)
    result = shape_both(x, .1 + gaussian(x, centre, width), centre)
    assert result['shape'] == 'unknown'


def test_custom_apex_window_and_shifted_valley_scan():
    x = np.arange(1500., 1701.)
    y = .1 + gaussian(x, 1600, 12) + gaussian(x, 1570, 12, .3)
    assert shape_both(x, y, 1618)['shape'] == 'unknown'
    result = shape_both(x, y, 1618, window=22)
    assert result['width'] == pytest.approx(12, abs=1)
    assert abs(result['asymmetry']) < .1


def lookup_both(group, wn=1650, others=(), relatives=None, width=15):
    with patch.object(knowledge, 'GROUPS', [group]):
        py, = knowledge.lookup(wn, wavenumbers=others, relatives=relatives, band_width=width)
    js = javascript('(()=>{KB.groups=[c.group];const h=lookup(c.wn,"ir",c.others,undefined,{},c.relatives,c.width)[0];return [h.supported,h.broad];})()',
                    dict(group=group, wn=wn, others=list(others), relatives=relatives, width=width))
    assert js == [py['supported'], py['broad']]
    return py


def test_lookup_signature_partner_uses_observed_frequency():
    group = dict(id='test', ranges=[dict(lo=1650, hi=1650, tolerance=30, requires=[[1490,1510]])],
                 exclude_signature_partner=dict(bands=[[1615,1635],[1490,1510]]))
    hit = lookup_both(group, wn=1625, others=[1500])
    assert not hit['supported'] and hit['broad']


def test_lookup_null_width_is_unrestricted_and_null_floor_inherits():
    group = dict(id='test', ranges=[dict(lo=1650, hi=1650, max_width=None)])
    assert lookup_both(group)['supported']
    group['min_relative'] = .6
    group['ranges'][0]['min_relative'] = None
    assert not lookup_both(group, relatives={1650:.3})['supported']


@pytest.mark.parametrize('kind', ['partner', 'group', 'range'])
def test_lookup_exclusions_require_distinct_witnesses(kind):
    group = dict(id='test', ranges=[dict(lo=1650, hi=1650)])
    exclusion = dict(bands=[[1490,1510],[1500,1520]])
    if kind == 'partner':
        group['exclude_signature_partner'] = exclusion
        group['ranges'][0]['requires'] = [[1490,1520]]
    elif kind == 'group':
        group['exclude_signature'] = exclusion
    else:
        group['ranges'][0]['exclude_signature'] = exclusion
    assert lookup_both(group, others=[1505,1505])['supported']
    assert not lookup_both(group, others=[1505,1506])['supported']


@pytest.mark.parametrize('header', ['##YFACTOR=', '##YFACTOR= $$ none'])
def test_blank_yfactor_preserves_signal(header):
    text = header+'\n##XYDATA=(XY..XY)\n2000 1.5\n1900 2.5\n##END='
    x, y = read_jcamp(text)
    js = javascript('parseJcamp(c.text)', dict(text=text))
    assert y == js['y'] == [1.5,2.5]
    assert x == js['x'] == [2000,1900]


@pytest.mark.parametrize('text,message', [
    ('##FIRSTX=2000\n##DELTAX=\n##XYDATA=(..Y)\n1 2 3\n##END=', 'DELTAX'),
    ('##XYDATA=(XY..XY)\n,\n##END=', 'line 2'),
])
def test_missing_delta_and_empty_data_row_are_rejected(text, message):
    with pytest.raises(ValueError, match=message):
        read_jcamp(text)
    js = javascript('(()=>{try{parseJcamp(c.text);return "accepted";}catch(e){return e.message;}})()', dict(text=text))
    assert message in js


@pytest.mark.parametrize('invalid', ['nan', 'inf', '', '0x10', '1e400', '1_0', '١٠'])
def test_invalid_factor_falls_back_to_valid_alias(invalid):
    text = f'##XFACTOR={invalid}\n##XFACT=2\n##XYDATA=(XY..XY)\n1000 1\n900 2\n##END='
    x, y = read_jcamp(text)
    js = javascript('parseJcamp(c.text)', dict(text=text))
    assert x == js['x'] == [2000,1800]
    assert y == js['y'] == [1,2]


@pytest.mark.parametrize('limit', [-1,0,True,False,1.5,None,'2'])
def test_minerals_library_rejects_invalid_limit(limit):
    with pytest.raises(ValueError, match='positive integer'):
        minerals.identify([], limit=limit)
    assert javascript('(()=>{try{identifyMineral([],undefined,c.limit);return false;}catch(e){return e.message.includes("positive integer");}})()',dict(limit=limit))


@pytest.mark.parametrize('argument', ['-1','nan','inf','150'])
def test_cli_prominence_percent_fails_before_opening_file(argument):
    with pytest.raises(SystemExit) as exc:
        cli.main(['analyze','absent.csv','--prominence-percent',argument])
    assert exc.value.code == 2
    assert javascript('(()=>{try{findPeaks([1,2],[0,1],"absorbance",Number(c.arg));return false;}catch(e){return true;}})()',dict(arg=argument))


def test_null_prominence_percent_defaults_to_zero():
    x = np.arange(2100., 2401.)
    y = .1 + gaussian(x)
    py = interpret.analyze(x, y, opts={'prominence_percent':None})
    assert py == interpret.analyze(x, y, opts={'prominence_percent':0})
    js = javascript('analyzeSpectrum(c.x,c.y,"ir",undefined,null,{prominence_percent:null})',dict(x=x.tolist(),y=y.tolist()))
    assert js['n_peaks'] == py['n_peaks'] == 1
    assert js['assignments'][0]['shape'] == py['assignments'][0]['shape']


@pytest.mark.parametrize('count,fraction', [(0,None),(None,0),(None,None),(0,1)])
def test_zero_and_null_count_constraints(count, fraction):
    rule = dict(bands=[[1600,1700]], count=count, strong_fraction=fraction)
    assert rule_both(rule,[dict(wavenumber=1650,relative=.7)])[0]


def test_xy_header_is_sniffed_without_jcamp_extension(tmp_path):
    text = '##XYDATA=(XY..XY)\n2000 1\n1900 2\n##END='
    path = tmp_path/'spectrum.txt'
    path.write_text(text)
    x, y = peakfind.load_spectrum(path)
    js = javascript('parseSpectrum(c.text,"spectrum.txt")',dict(text=text))
    assert x.tolist() == js['x'] and y.tolist() == js['y']


def test_mineral_observed_bands_use_even_rounding():
    peaks = [dict(wavenumber=w, relative=.1 if w>1700 else .7) for w in [2968.5,2862.5,2506.5,1778.5,1452.5,1420.5,879.5,871.5,700.5]]
    py = [f for f in interpret.infer_structure(peaks) if f['topic']=='mineral family']
    js = javascript('inferStructure(c.peaks).filter(f=>f.topic==="mineral family")', dict(peaks=peaks))
    assert py and py == js
    assert '2862' in py[0]['conclusion']


def test_nearly_equal_lobes_share_the_envelope_centre():
    x = np.arange(2100, 2400.1, .1)
    y = .1 + .00001*(x-2250) + gaussian(x,2243,14,.3) + gaussian(x,2257,14,.2995)
    result = shape_both(x, y, 2250)
    assert result['shape'] != 'unknown'
    assert abs(result['asymmetry']) < .02


def test_pytest_parity_skips_without_node(monkeypatch):
    import test_js_parity
    monkeypatch.setattr(test_js_parity.shutil, 'which', lambda _: None)
    with pytest.raises(pytest.skip.Exception, match='node is not installed'):
        test_js_parity.test_js_python_parity()
