from functools import lru_cache
from pathlib import Path

import pytest

from irana import interpret, peakfind


@lru_cache
def spectrum(sample):
    path = Path(__file__).parent / 'samples' / (sample + '.dx')
    return interpret.analyze(*peakfind.load_spectrum(path))


@pytest.mark.parametrize('sample,group,status', [
    ('forward/fb_nonanenitrile', 'nitrile', 'possible'),
    ('forward/fb_dibutyl_sulfone', 'sulfur', 'found'),
    ('forward/fb_diphenyl_sulfoxide', 'sulfur', 'indeterminate'),
    ('forward/fb_benzoic_anhydride', 'anhydride', 'found'),
    ('forward/fb_phthalic_anhydride', 'anhydride', 'found'),
    ('blind2/styrene', 'alkene', 'found'), ('blind2/styrene', 'aromatic', 'found'),
    ('blind2/cyclohexene', 'alkene', 'found'), ('blind2/maleic_anhydride', 'alkene', 'possible'),
    ('blind2/maleic_anhydride', 'anhydride', 'found'),
])
def test_class_boundary(sample, group, status):
    result = spectrum(sample)
    assert interpret.check_expected(result['assignments'], result['findings'], [group])[0]['status'] == status


@pytest.mark.parametrize('slug,group', [('hexanoyl_chloride', 'ester'), ('benzoic_anhydride', 'ester'),
    ('4_chlorobenzoyl_chloride', 'ester'), ('14_dichlorobenzene', 'alkene')])
def test_competing_assignment(slug, group):
    result = spectrum('forward/fb_' + slug)
    assert interpret.check_expected(result['assignments'], result['findings'], [group])[0]['status'] != 'found'


@pytest.mark.parametrize('slug', ['decamethylcyclopentasiloxane', 'decamethyltetrasiloxane', 'dodecamethylpentasiloxane'])
def test_siloxane_fingerprint(slug):
    assert not any('C-F' in finding['conclusion'] for finding in spectrum('forward/fb_' + slug)['findings']
                   if finding['confidence'] != 'advisory')


@pytest.mark.parametrize('slug,expected', [('hexanoyl_chloride', False), ('butyric_anhydride', False),
                                          ('1_hexene', True), ('1_heptene', True)])
def test_overtone_vs_carbonyl(slug, expected):
    assert any(finding['topic'] == 'overtone check' for finding in spectrum('forward/fb_' + slug)['findings']) == expected


def test_sulfonyl_is_a_pair_not_a_subtype():
    for bands, supported in [([(1320, True), (1131, True)], True), ([(1320, False), (1131, True)], False),
                             ([(1050, True)], False), ([(1400, True), (1200, True)], False)]:
        findings = interpret.infer_structure([dict(wavenumber=wn, relative=.9, above_noise=clear) for wn, clear in bands])
        assert any(f['topic'] == 'sulfonyl pair' for f in findings) == supported
    assert not any(f['topic'] == 'sulfonyl pair' for f in spectrum('forward/fb_dimethyl_sulfate')['findings'])


@pytest.mark.parametrize('slug', ['1_hexyne', '1_octyne', '1_pentyne', '2_butyne', 'hexanoyl_chloride', 'bromobenzene'])
def test_non_nitrile_controls(slug):
    assert not any('nitrile' in f['classes'] for f in spectrum('forward/fb_' + slug)['findings'])


def test_audit_negative_evidence():
    from sweep_high_confidence import assess, composition

    def check(topic, text, formula, classes=(), peaks=()):
        return assess(dict(topic=topic, conclusion=text), composition('##MOLFORM=' + formula), classes, peaks)[0]

    assert check('strength and shape', 'C-F absorption', 'C2 H5 Cl') == 'contradiction'
    assert check('strength and shape', 'C-F absorption', 'C2 H5 F') == 'not contradicted'
    assert check('strength and shape', 'C-F absorption', '?') == 'unassessed'
    assert check('aromatic substitution', 'benzene', 'C10 H7 Cl', ['alkyl_halide']) == 'not contradicted'
    assert check('aromatic substitution', 'benzene', 'C6 H14') == 'contradiction'
    peaks = [dict(wavenumber=wn, relative=rel, above_noise=True) for wn, rel in [(1820, .2), (910, .8)]]
    assert check('overtone check', 'Band at 1820 cm^-1: vinyl', 'C5 H8 O', ['ketone'], peaks) == 'not contradicted'
    assert check('overtone check', 'Band at 1820 cm^-1: vinyl', 'C5 H9 Cl O', ['acid_halide'], peaks) == 'contradiction'


def test_mineral_fingerprint_is_not_elemental_evidence():
    assert not any(f['topic'] == 'mineral family' and f['confidence'] == 'high'
                   for f in spectrum('forward/fb_octamethyltrisiloxane')['findings'])
