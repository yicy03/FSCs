"""R6 measured class evidence and limits, through the ordinary spectrum reader."""
from functools import lru_cache
from pathlib import Path

import numpy as np
import pytest

from irana import interpret, peakfind


@lru_cache
def read(sample):
    return interpret.analyze(*peakfind.load_spectrum(Path(__file__).parent / "samples" / (sample + ".dx")))


def verdict(sample, group):
    result = read(sample)
    check, = interpret.check_expected(result["assignments"], result["findings"], [group])
    return check["status"]


@pytest.mark.parametrize("name", ["butylamine", "1_hexylamine", "heptylamine", "octylamine",
                                  "diethylamine", "cyclohexylamine"])
def test_aliphatic_amine(name):
    assert verdict("forward/fb_" + name, "amine") == "found"


@pytest.mark.parametrize("name", ["morpholine", "nn_dimethylaniline", "tributylamine"])
def test_ambiguous_or_absent_nh(name):
    assert verdict("forward/fb_" + name, "amine") != "found"


def test_solvent_contaminated_bend():
    # The trace documents CCl4 contamination at both 750 and 1550.
    assert verdict("forward/fb_dibutylamine", "amine") == "possible"


@pytest.mark.parametrize("name", ["2_hexanone", "2_heptanone", "cyclohexanone_gas"])
def test_aliphatic_ketone(name):
    assert verdict("forward/fb_" + name, "ketone") == "found"


@pytest.mark.parametrize("sample", ["forward/fb_ethyl_acetate_gas", "blind3/ethyl_benzoate"])
def test_ester_is_not_ketone(sample):
    assert verdict(sample, "ketone") != "found"


@pytest.mark.parametrize("sample,group,status", [
    ("blind2/styrene", "alkene", "found"), ("blind2/styrene", "aromatic", "found"),
    ("blind2/cyclohexene", "alkene", "found"), ("blind2/maleic_anhydride", "alkene", "possible"),
    ("blind2/maleic_anhydride", "anhydride", "found"), ("forward/fb_dibutyl_sulfone", "sulfur", "found"),
    ("forward/fb_benzoic_anhydride", "anhydride", "found"), ("forward/fb_acetophenone_gas", "ketone", "possible"),
])
def test_preserved_spectral_evidence(sample, group, status):
    assert verdict(sample, group) == status


@pytest.mark.parametrize("key", ["alkane", "nitrile", "alkyl_halide", "acid_halide"])
def test_shared_band_leaves_class_indeterminate(key):
    group, wn = {"alkane": ("ch_sp3", 2960), "alkyl_halide": ("cbr", 630),
                 "nitrile": ("nitrile", 2250), "acid_halide": ("carbonyl", 1800)}[key]
    assignments = [dict(wavenumber=wn, relative=.8, candidates=[dict(group_id=group, name=group, broad=False)])]
    check, = interpret.check_expected(assignments, [], [key])
    assert check["status"] == "indeterminate"
    assert check["evidence"]


@pytest.mark.parametrize("name,window", [
    ("butylamine", (3200, 3500)), ("butylamine", (1570, 1680)),
    ("diethylamine", (580, 830)), ("diethylamine", (1020, 1250)),
])
def test_weak_nh_needs_independent_modes(name, window):
    path = Path(__file__).parent / "samples/forward" / ("fb_" + name + ".dx")
    x, y = peakfind.load_spectrum(path)
    cut = (x >= window[0]) & (x <= window[1])
    y = y.copy()
    y[cut] = np.interp(x[cut], x[~cut][::-1], y[~cut][::-1])
    result = interpret.analyze(x, y, opts={"phase": "gas", "expect": ["amine"]})
    assert result["expected_check"][0]["status"] != "found"


def test_missing_ester_window_is_not_negative_evidence():
    path = Path(__file__).parent / "samples/forward/fb_2_hexanone.dx"
    x, y = peakfind.load_spectrum(path)
    keep = (x < 1000) | (x > 1125)
    opts = {"expect": ["ketone"]}
    # Slicing the JCAMP array drops its units. Use the already converted trace.
    result = read("forward/fb_2_hexanone")
    check, = interpret.analyze(x[keep], np.array(result["spectrum_y"])[keep], opts=opts)["expected_check"]
    assert check["status"] != "found"


@pytest.mark.parametrize("name", ["dibutylamine", "diethylamine", "butylamine", "octylamine",
                                  "2_hexanone", "cyclohexanone_gas"])
def test_browser_reports_the_same_witnesses(name):
    from test_shape_baselines import javascript
    path = Path(__file__).parent / "samples/forward" / ("fb_" + name + ".dx")
    result = read("forward/fb_" + name)
    keys = ["ketone", "amine", "alkane", "nitrile"]
    actual = javascript("""(() => {
        const {x,y} = parseJcamp(c.text);
        const r = analyzeSpectrum(x,y,"ir",6,null,{expect:c.keys});
        return r.expected_check;
    })()""", dict(text=path.read_text(), keys=keys))
    assert actual == interpret.check_expected(result["assignments"], result["findings"], keys)


@pytest.mark.parametrize("extra,status", [([], "found"), ([(1240, .8), (1055, .4)], "possible")])
def test_strained_carbonyl_requires_separable_skeletal_evidence(extra, status):
    x = np.arange(4000., 399., -1.)
    bands = [(1750, 1), (1160, .28), (2940, .65)] + extra
    y = sum(height * np.exp(-.5 * ((x - centre) / 5) ** 2) for centre, height in bands)
    result = interpret.analyze(x, y, opts={"expect": ["ketone"]})
    assert result["expected_check"][0]["status"] == status


def test_measured_strained_carbonyl_with_ambiguous_strong_fingerprint():
    assert verdict("forward/fb_cyclopentanone", "ketone") == "possible"
