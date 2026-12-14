"""Raw orientation before conversion, and diagnostic limits without a formula."""
import json
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from irana import interpret, jcamp, knowledge, peakfind, preprocess

SAMPLES = ROOT / 'tests/samples'
UP = 'absorbance'
DOWN = 'transmittance'


def browser(paths):
    script = '''
      const fs = require('fs'), vm = require('vm');
      for (const name of ['KB', 'engine']) vm.runInThisContext(fs.readFileSync(`build/IRANA-${name}.js`, 'utf8'));
      const paths = JSON.parse(fs.readFileSync(0, 'utf8'));
      console.log(JSON.stringify(paths.map(path => {
        const {x, y} = parseSpectrum(fs.readFileSync(path, 'utf8'), path);
        return [y.declaredOrientation || null, preprocessSpectrum(x, y, {auto_abs: false}).orientation];
      })));
    '''
    return json.loads(subprocess.run(['node', '-e', script], cwd=ROOT, check=True,
                      input=json.dumps(list(map(str, paths))), capture_output=True, text=True).stdout)


class RawOrientation(unittest.TestCase):
    def check_readers(self, path, js, declared, expected):
        axis, raw = peakfind.load_spectrum(path)
        self.assertEqual(js, [declared, expected])
        self.assertEqual(getattr(raw, 'declared_orientation', None), declared)
        self.assertEqual(peakfind.detect_orientation(raw), expected)
        self.assertEqual(preprocess.preprocess(axis, raw, {'auto_abs': False})['orientation'], expected)
        if path.suffix == '.dx':
            self.assertEqual(peakfind.detect_orientation(jcamp.read_jcamp(path)[1]), expected)
        return peakfind.detect_orientation(np.asarray(raw))

    def test_both_corpora(self):
        units = {'TRANSMITTANCE': DOWN, 'ABSORBANCE': UP, 'Reflectance': UP,
                 '(micromol/mol)-1m-1 (base 10)': UP, 'dispersion index': None}
        paths = sorted(path for folder in ('blind', 'nist') for path in (SAMPLES / folder).iterdir()
                       if path.suffix in ('.dx', '.jdx'))
        # Both corpora have to be covered, and every file in them has to
        # read with the right orientation. The exact count is not part of
        # the claim: the published tree ships a subset of the working
        # corpora, and a fixed number would only assert how the tree was
        # assembled rather than what the reader does.
        self.assertTrue(any(p.parent.name == 'blind' for p in paths),
                        "the blind corpus is missing")
        self.assertTrue(any(p.parent.name == 'nist' for p in paths),
                        "the nist corpus is missing")
        self.assertGreaterEqual(len(paths), 8, "too few spectra to be a corpus")
        for path, js in zip(paths, browser(paths), strict=True):
            with self.subTest(path=path.name):
                unit = re.search(r'^##YUNITS=(.*)$', path.read_text().split('##XYDATA=')[0], re.M)[1].strip()
                expected = units[unit] or (DOWN if path.stem in ('pyridine', 'thiophene') else UP)
                inferred = self.check_readers(path, js, units[unit], expected)
                self.assertEqual(inferred, expected)

    def test_header_precedence(self):
        rows = '\n'.join(f'{2000 - index} {int(index == 8)}' for index in range(20))
        table = '##XYDATA=(X..Y)\n' + rows + '\n##END=\n'
        with tempfile.TemporaryDirectory() as directory:
            cases = [('##YLABEL=% Transmission\n', DOWN), ('', None),
                     ('##YUNITS=dispersion index\n##YLABEL=% Transmission\n', None),
                     ('##YUNITS=Absorbance\n##YLABEL=% Transmission\n', UP),
                     ('##YUNITS=arbitrary units\n', None)]
            paths = []
            for index, (header, _) in enumerate(cases):
                path = Path(directory) / f'{index}.dx'
                path.write_text(header + table + '##YUNITS=TRANSMITTANCE\n' + table)
                paths.append(path)
            csv = Path(directory) / 'raw.csv'
            csv.write_text(rows)
            paths.append(csv)
            for path, js, (_, declared) in zip(paths, browser(paths), cases + [('', None)], strict=True):
                with self.subTest(path=path.name):
                    self.check_readers(path, js, declared, declared or UP)


class DiagnosticLimits(unittest.TestCase):
    def test_real_controls(self):
        # The statuses are the CURRENT, correct readings - a test that
        # pinned an earlier wrong reading would lock the defect in.
        # tetramethylsilane was 'overlapped' until the Si-Me window was
        # widened to cover the measured 1242.6 cm-1 (Mayo Ch. 9 III.B:
        # "a strong and very characteristic absorption"); it is now found.
        for slug, key, status in [('methyl_phenyl_sulfone', 'anhydride', None),
                                  ('tetramethylsilane', 'silicon', 'found'),
                                  ('hexamethyldisiloxane', 'silicon', 'found'),
                                  ('triethyl_phosphate', 'phosphorus', 'indeterminate'),
                                  ('bromochloromethane', 'alkyl_halide', 'indeterminate')]:
            with self.subTest(slug=slug):
                result = interpret.analyze(*peakfind.load_spectrum(SAMPLES / 'blind' / (slug + '.dx')),
                                           opts={'expect': [key]})
                conclusions = ' '.join(item['conclusion'].lower() for item in result['findings'])
                if status is not None:
                    self.assertEqual(result['expected_check'][0]['status'], status)
                if slug == 'methyl_phenyl_sulfone':
                    self.assertNotIn('anhydride', conclusions)
                    self.assertTrue(any(note.startswith('converted') for note in result['prep_notes']))
                if slug == 'tetramethylsilane':
                    self.assertNotIn('siloxane', conclusions)
                if status == 'indeterminate':
                    self.assertIn(result['expected_check'][0]['needs'].lower(), conclusions)
                groups = {c['group_id'] for band in result['assignments']
                          for c in band['candidates']}
                # A group the book says cannot be identified from the IR
                # may still be OFFERED - the knowledge base's own Appendix 1
                # test asks for exactly that - but it can never be the
                # RELIABLE reading of a band.  Mayo Ch. 9: "It is seldom
                # possible to tell from the IR or Raman spectrum that a
                # halogen is present."
                REFERENCE_ONLY = {'ccl', 'cbr', 'ci', 'ph', 'po', 'po_op', 'po_c'}
                for band in result['assignments']:
                    for c in band['candidates']:
                        if c['group_id'] in REFERENCE_ONLY:
                            self.assertTrue(c['broad'],
                                            '%s is offered but must not be '
                                            'reliable' % c['group_id'])
                            self.assertTrue(c.get('caution'))
        band, = interpret.assign_bands([{'wavenumber': 1065.8, 'relative': 1.0}])
        self.assertIn('cf', [candidate['group_id'] for candidate in band['candidates']])

    def test_siloxane_stretch_witness(self):
        rule, = (rule for rule in knowledge.DIAG['siloxane_type']['rules'] if rule.get('compatible_assignment'))
        peaks = [{'wavenumber': wn, 'relative': 0.8} for wn in (1260, 1050, 840, 760)]
        widths = {1260: 8, 1050: 30, 840: 16, 760: 18}
        self.assertTrue(interpret._rule_matches(rule, peaks, widths=widths)[0])
        self.assertFalse(interpret._rule_matches(rule, peaks, widths={**widths, 1050: 5})[0])
        self.assertFalse(interpret._rule_matches(rule, peaks, widths=widths, assigned={1050: 'alcohol_co'})[0])


if __name__ == '__main__':
    unittest.main()
