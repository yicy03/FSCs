"""Forward round 1: use the same blind decision path for positives and decoys."""
import unittest
from pathlib import Path

from irana import interpret, knowledge, peakfind


def read_bands(bands, widths=None, phase='gas'):
    peaks = [dict(wavenumber=position, relative=height, above_noise=True)
             for position, height in bands]
    options = {'phase': phase}
    shapes = {position: {'width': width, 'shape': 'blunt'} for position, width in (widths or {}).items()}
    assignments = interpret.assign_bands(peaks, opts=options, widths=widths, shapes=shapes)
    findings = interpret.infer_structure(peaks, assignments, tol=6, opts=options, widths=widths)
    checks = interpret.check_expected(assignments, findings, ['alkene', 'alkyne', 'alcohol'])
    return {check['class']: check for check in checks}, findings, assignments


class ForwardRepairs(unittest.TestCase):
    def test_explicit_primary_floors(self):
        self.assertFalse([(topic, index) for topic, block in knowledge.DIAG.items()
                          for index, rule in enumerate(block['rules']) if not rule.get('min_relative') and not
                          (topic == 'nitrile_type' and rule.get('isolated_in') and rule.get('require_above_noise')
                           and rule.get('max_primary_width') and rule.get('assigned_groups'))])

    def test_weak_ester_lines(self):
        for wag, stretch in [(.0187, .0133), (.0187, .1074), (.3319, .0133)]:
            checks, findings, _ = read_bands([(789.94, wag), (1682.6, stretch), (1234, 1)])
            with self.subTest(wag=wag, stretch=stretch):
                self.assertNotEqual(checks['alkene']['status'], 'found')
                self.assertFalse(any(item['topic'] == 'alkene substitution' and 'wag' in item['conclusion']
                                     for item in findings))
                if stretch == .0133:
                    self.assertNotEqual(checks['alkene']['status'], 'possible')

    def test_true_cyclohexene(self):
        checks, _, _ = read_bands([(720.82, .3319), (1652.49, .0622), (2925, 1)])
        self.assertEqual(checks['alkene']['status'], 'found')

    def test_carbonyl_excludes_alcohol_not_oh(self):
        for stretch in (3576.09, 3322):
            bands = [(stretch, .32), (1080, .55)]
            with self.subTest(stretch=stretch):
                self.assertEqual(read_bands(bands, {stretch: 38})[0]['alcohol']['status'], 'found')
                checks, findings, _ = read_bands(bands + [(1790, 1)], {stretch: 38})
                self.assertNotEqual(checks['alcohol']['status'], 'found')
                self.assertTrue(any('carbonyl' in item['conclusion'].lower() and 'alcohol' in item['conclusion'].lower()
                                    for item in findings))

    def test_shared_terminal_stretch(self):
        contour = [(3334, .2893), (3322, .3201), (2118, .0448), (1254, .2042)]
        widths = {3334: 41.1, 3322: 36.9}
        checks, _, assignments = read_bands(contour + [(634, 1)], widths)
        self.assertEqual(checks['alkyne']['status'], 'found')
        self.assertTrue(any(row['wavenumber'] in (3322, 3334) and 'acetylenic' in row['name']
                            for row in checks['alkyne']['evidence']))
        self.assertNotEqual(checks['alcohol']['status'], 'found')
        self.assertTrue(any(cand['group_id'] == 'ch_sp' and cand['broad'] and 'better match' in cand['caution']
                            for band in assignments for cand in band['candidates']))
        for bands, phase in [(contour, 'gas'), (contour + [(634, 1)], 'liquid'),
                             (contour[1:] + [(634, 1)], 'gas')]:
            self.assertNotEqual(read_bands(bands, widths, phase)[0]['alkyne']['status'], 'found')

    def test_doublet_needs_scissoring(self):
        for doublet in [[(3334, .2893), (3322, .3201)], [(3400, .8), (3300, .8)]]:
            checks, findings, _ = read_bands(doublet)
            self.assertNotEqual(checks['alkyne']['status'], 'found')
            self.assertFalse(any('nh2' in item['conclusion'].lower() and item['confidence'] in ('high', 'medium')
                                 for item in findings))

    def test_measured_controls(self):
        samples = Path(__file__).parent / 'samples'
        for slug, wanted in [('forward/fb_ethyl_acetate_gas', {'alkene': 'band', 'ester': 'found'}),
                             ('forward/fb_propionic_acid', {'alcohol': 'band', 'carboxylic_acid': 'band'}),
                             ('forward/fb_1_hexyne', {'alkyne': 'found', 'alcohol': 'band'}),
                             ('forward/fb_acrylonitrile_gas', {'alkene': 'found', 'nitrile': 'indeterminate'}),
                             ('nist/propyne', {'alkyne': 'found'})]:
            with self.subTest(slug=slug):
                result = interpret.analyze(*peakfind.load_spectrum(samples / (slug + '.dx')))
                checks = interpret.check_expected(result['assignments'], result['findings'], wanted)
                self.assertEqual({item['class']: item['status'] for item in checks}, wanted)


if __name__ == '__main__':
    unittest.main()
