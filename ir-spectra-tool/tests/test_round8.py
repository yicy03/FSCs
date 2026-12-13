"""Check acid and Si-H witnesses independently of expected-class totals."""
from pathlib import Path
import unittest

from test_round6 import read_sample, verdict
from irana import interpret, knowledge, peakfind


class RoundEight(unittest.TestCase):
    def test_esters_have_no_acid_finding(self):
        esters = {
            'nist': 'ethyl_acetate hexyl_acetate isoamyl_acetate methyl_acetate methyl_benzoate',
            'blind2': 'methyl_acetate',
            'blind3': 'butyl_acetate ethyl_benzoate ethyl_propionate methyl_benzoate isopropyl_acetate',
        }
        for name, slugs in esters.items():
            for slug in slugs.split():
                with self.subTest(name=name, slug=slug):
                    result = read_sample(f'{name}/{slug}')
                    self.assertFalse(any('carboxylic_acid' in finding['classes'] for finding in result['findings']))
        self.assertEqual(verdict('blind3/isopropyl_acetate', 'ester')['status'], 'found')
        self.assertEqual(verdict('blind3/isopropyl_acetate', 'carboxylic_acid')['status'], 'band')

    def test_real_acid_findings(self):
        for sample, count in [('nist/acetic_acid', 1), ('nist/acrylic_acid', 1),
                              ('nist/propanoic_acid', 0), ('nist/formic_acid', 0),
                              ('blind/butanoic_acid', 2), ('blind2/butanoic_acid', 2),
                              ('blind2/valeric_acid', 1)]:
            with self.subTest(sample=sample):
                findings = read_sample(sample)['findings']
                self.assertEqual([item['confidence'] for item in findings if 'carboxylic_acid' in item['classes']],
                                 ['high'] * count)
                self.assertEqual(verdict(sample, 'carboxylic_acid')['status'], 'found' if count else 'band')

    def test_sum_tone_is_weak_but_not_just_a_window(self):
        rule = knowledge.DIAG['alcohol_type']['rules'][1]
        for relative, winner, carbonyl, expected in [(.059, None, 'carbonyl', False),
                                                     (.06, None, 'carbonyl', True),
                                                     (.12, 'nh_stretch', 'carbonyl', False),
                                                     (.12, None, 'amide_I', False)]:
            with self.subTest(relative=relative, winner=winner, carbonyl=carbonyl):
                peaks = [dict(wavenumber=wn, relative=height) for wn, height in
                         [(2980, .8), (2627, relative), (1710, .8)]]
                assigned = {1710: carbonyl}
                if winner:
                    assigned[2627] = winner
                self.assertEqual(interpret._rule_matches(rule, peaks, assigned=assigned)[0], expected)

    def test_envelope_shoulders_clear_trace_floor(self):
        axis = [2375, 2750, 2950, 3150, 3575, 1700]
        for left, right, expected in [(.03, .045, False), (.07, .035, True), (.07, .01, False)]:
            heights = [0, left, .1, right, 0, 1]
            for values, orientation in [(heights, 'absorbance'), ([1-height for height in heights], 'transmittance')]:
                with self.subTest(left=left, right=right, orientation=orientation):
                    self.assertEqual(interpret._acid_envelope(axis, values, orientation), expected)

    def test_silane_stretch_and_partners(self):
        for slug, positions in [('triethylsilane', [2095, 810, 2964]),
                                ('diphenyl_silane', [2140, 933, 841, 3074])]:
            sample = 'blind3/' + slug
            with self.subTest(slug=slug):
                self.assertEqual(verdict(sample, 'silicon')['status'], 'found')
                anchor = next(band for band in read_sample(sample)['assignments'] if band['wavenumber'] == positions[0])
                self.assertEqual([c['group_id'] for c in anchor['candidates'] if not c['broad']], ['silane'])
                peaks = [dict(wavenumber=wn, relative=.8, above_noise=True) for wn in positions]
                for index in range(len(peaks)):
                    for incomplete in [peaks[:index] + peaks[index+1:],
                                       [dict(band, above_noise=idx != index) for idx, band in enumerate(peaks)]]:
                        self.assertFalse(any(item['topic'] == 'silicon hydride'
                                             for item in interpret.infer_structure(incomplete)))

    def test_unsettled_classes_and_phase(self):
        path = Path(__file__).parent / 'samples/blind3/3_pentanone.dx'
        self.assertEqual(peakfind.load_spectrum(path)[1].phase, 'gas')
        self.assertEqual(verdict('blind3/3_pentanone', 'ketone')['status'], 'possible')
        self.assertEqual(verdict('blind3/2_ethynylpyridine', 'aromatic')['status'], 'possible')


if __name__ == '__main__':
    unittest.main()
