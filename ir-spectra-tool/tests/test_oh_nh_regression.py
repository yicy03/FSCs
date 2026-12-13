"""O-H/N-H competition must follow corroboration and measured band shape."""
from functools import lru_cache

import numpy as np
import pytest

from irana import interpret, knowledge, peakfind
from test_shape_baselines import ROOT, javascript


@lru_cache(maxsize=None)
def measured(sample):
    path = ROOT / 'tests/samples' / (sample + '.dx')
    result = interpret.analyze(*peakfind.load_spectrum(path))
    actual = javascript('''(() => {
      const {x,y}=parseJcamp(c.text), r=analyzeSpectrum(x,y,"ir");
      return {findings:r.findings,
        bands:r.assignments.map(a=>[a.wavenumber,a.shape,
          a.candidates.filter(h=>!h.broad).map(h=>h.groupId)]),
        checks:checkExpected(r.assignments,r.findings,c.expect)};
    })()''', dict(text=path.read_text(), expect=['alcohol', 'amine']))
    assert actual['findings'] == result['findings']
    assert actual['bands'] == [[a['wavenumber'], a['shape'],
                               [c['group_id'] for c in a['candidates'] if not c['broad']]]
                              for a in result['assignments']]
    assert actual['checks'] == interpret.check_expected(
        result['assignments'], result['findings'], ['alcohol', 'amine'])
    return result


def test_ethylene_glycol_commits_broad_oh_and_alcohol_reading():
    result = measured('nist/ethylene_glycol')
    band = next(a for a in result['assignments'] if abs(a['wavenumber'] - 3369.32) < .02)
    assert band['shape']['shape'] == 'broad'
    assert band['shape']['width'] > 55
    assert [c['group_id'] for c in band['candidates'] if not c['broad']] == ['oh_stretch']
    alcohol = next(f for f in result['findings'] if f['topic'] == 'alcohol type')
    assert 'O-H with C-O' in alcohol['conclusion']
    assert '3369.32' in alcohol['conclusion'] and '1085.96' in alcohol['conclusion']
    assert interpret.check_expected(result['assignments'], result['findings'], ['alcohol'])[0]['status'] == 'found'


@pytest.mark.parametrize('bend,supported', [(1589.9, False), (1590, True),
                                          (1620, True), (1650, True),
                                          (1650.1, False), (1654.41, False)])
def test_aryl_nh_requires_book_scissoring_window(bend, supported):
    # Select a frequency unique to the aromatic antisymmetric route, with
    # no alcohol C-O witness. An unrelated 1654 band is not NH2 evidence.
    hits = knowledge.lookup(3450, wavenumbers=[3450, bend],
                            relatives={3450: .5, bend: .5})
    hit = next(h for h in hits if h['group']['id'] == 'nh_stretch')
    assert hit['supported'] == supported
    assert javascript('lookup(3450,"ir",[3450,c.bend],undefined,{},'
                      '{3450:.5,[c.bend]:.5}).find(h=>h.group.id==="nh_stretch").supported',
                      dict(bend=bend)) == supported


@pytest.mark.parametrize('sample,positions', [
    ('nist/aniline', [3441.13, 3358.07]),
    ('blind2/benzylamine', [3365.26, 3283.62]),
    ('newblind/nb01', [3349]),
])
def test_resolved_primary_amines_keep_nh(sample, positions):
    result = measured(sample)
    for wn in positions:
        band = next(a for a in result['assignments'] if abs(a['wavenumber'] - wn) < .02)
        assert any(c['group_id'] == 'nh_stretch' and not c['broad'] for c in band['candidates'])
    if sample == 'newblind/nb01':
        assert interpret.check_expected(result['assignments'], result['findings'], ['amine'])[0]['status'] == 'found'


@pytest.mark.parametrize('sample', ['nist/methylamine', 'nist/dimethylamine',
                                  'nist/trimethylamine', 'nist/triethylamine',
                                  'blind2/piperidine'])
def test_other_real_amines_keep_python_javascript_agreement(sample):
    measured(sample)


@pytest.mark.parametrize('reverse', [False, True])
@pytest.mark.parametrize('transmittance', [False, True])
def test_raw_saturation_on_sloping_background_retains_measurable_width(reverse, transmittance):
    x = np.arange(1500, 1900.25, .25)
    baseline = .1 + .0003 * (x - 1500)
    y = np.minimum(baseline + np.exp(-4 * np.log(2) * ((x - 1715) / 24) ** 2), .5)
    # Independent dense-grid FWHM of the clipped peak above its known
    # baseline, evaluated at the physical midpoint of the raw flat top.
    dense = np.linspace(1500, 1900, 400001)
    base = .1 + .0003 * (dense - 1500)
    raw = np.minimum(base + np.exp(-4 * np.log(2) * ((dense - 1715) / 24) ** 2), .5)
    plateau = dense[raw == .5]
    centre = (plateau[0] + plateau[-1]) / 2
    half = (.5 - (.1 + .0003 * (centre - 1500))) / 2
    above = dense[raw - base >= half]
    truth = above[-1] - above[0]
    orientation = 'transmittance' if transmittance else 'absorbance'
    if transmittance:
        y = 1 - y
    if reverse:
        x, y = x[::-1], y[::-1]
    shape = interpret.measure_shape(x, y, centre, orientation=orientation)
    assert shape['width'] == pytest.approx(truth, abs=.3)
    assert javascript('measureShape(c.x,c.y,c.centre,c.orientation)',
                      dict(x=x.tolist(), y=y.tolist(), centre=centre, orientation=orientation)) == shape
