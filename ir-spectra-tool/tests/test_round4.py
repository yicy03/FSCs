"""Check the band pair, the missing acid signature and the ambiguous alkene independently."""
import json
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from irana import interpret, peakfind


class RoundFour(unittest.TestCase):
    def test_real_readings_in_both_engines(self):
        silicon = {
            'tetramethylsilane': (1242.6, 856.88), 'trimethylchlorosilane': (1252.96, 847.1),
            'hexamethyldisiloxane': (1248.04, 836.95),
        }
        classes = {slug: ['silicon', 'aromatic'] for slug in silicon}
        classes.update(hexanoic_acid=['carboxylic_acid'], maleic_anhydride=['alkene'])
        script = '''
        const fs = require('fs'), vm = require('vm');
        for (const name of ['KB', 'engine']) vm.runInThisContext(fs.readFileSync(`build/IRANA-${name}.js`, 'utf8'));
        const classes = JSON.parse(fs.readFileSync(0, 'utf8'));
        console.log(JSON.stringify(Object.entries(classes).map(([slug, expect]) => {
          const path = `tests/samples/blind/${slug}.dx`;
          const {x,y} = parseSpectrum(fs.readFileSync(path, 'utf8'), path);
          const res = analyzeSpectrum(x,y,'ir',6,null,{expect});
          return [res.expected_check, res.findings, res.assignments.map(band => [band.wavenumber,
            band.candidates.filter(c => !c.broad).map(c => c.groupId)])];
        })));
        '''
        output = subprocess.run(['node', '-e', script], cwd=ROOT, input=json.dumps(classes),
                                text=True, capture_output=True, check=True)
        for (slug, expect), (checks, findings, bands) in zip(classes.items(), json.loads(output.stdout), strict=True):
            with self.subTest(slug=slug):
                result = interpret.analyze(*peakfind.load_spectrum(ROOT / 'tests/samples/blind' / (slug + '.dx')),
                                           opts={'expect': expect})
                self.assertEqual(checks, result['expected_check'])
                self.assertEqual(findings, result['findings'])
                if slug in silicon:
                    self.assertEqual([check['status'] for check in checks], ['found', 'overlapped'])
                    self.assertFalse(any('aromatic' in finding['classes'] for finding in findings))
                    self.assertEqual(any(finding['topic'] == 'siloxane type' for finding in findings),
                                     slug == 'hexamethyldisiloxane')
                    for position, group in zip(silicon[slug], ['sime_me', 'sime_rock'], strict=True):
                        self.assertEqual(dict(bands)[position], [group])
                        band = next(band for band in result['assignments'] if band['wavenumber'] == position)
                        self.assertEqual([c['group_id'] for c in band['candidates'] if not c['broad']], [group])
                elif slug == 'hexanoic_acid':
                    self.assertEqual(checks[0]['status'], 'missing')
                    self.assertIn('not that acid is absent', checks[0]['conclusion'])
                else:
                    self.assertEqual(checks[0]['status'], 'possible')
                    self.assertTrue(any('competing substitution patterns' in text for text in checks[0]['findings']))

    def test_pair_requires_width_and_methyl_evidence(self):
        for primary, rock, methyl in [(8, 12, False), (8, 8, True), (12, 8, True), (8, None, True), (26, 30, True)]:
            with self.subTest(primary=primary, rock=rock, methyl=methyl):
                peaks = [{'wavenumber': position, 'relative': 0.8} for position in
                         ([1250, 845, 2960] if methyl else [1250, 845])]
                bands = interpret.assign_bands(peaks, widths={1250: primary, 845: rock})
                self.assertFalse(any(c['group_id'].startswith('sime_') and not c['broad']
                                     for band in bands for c in band['candidates']))

    def test_silicon_does_not_exclude_a_real_ring(self):
        peaks = [{'wavenumber': position, 'relative': 0.8} for position in (1250, 845, 2960, 1600, 1500, 3060)]
        widths = {1250: 8, 845: 17}
        bands = interpret.assign_bands(peaks, widths=widths)
        findings = interpret.infer_structure(peaks, bands, widths=widths)
        checks = interpret.check_expected(bands, findings, ['silicon', 'aromatic'])
        self.assertEqual([check['status'] for check in checks], ['found', 'found'])


if __name__ == '__main__':
    unittest.main()
