"""Known-truth shape regressions, including the default analysis path."""
import json
from pathlib import Path
import subprocess
import unittest

import numpy as np

from irana import interpret, peakfind
from browser_runtime import runtime_env

ROOT = Path(__file__).resolve().parents[1]


def gaussian(x, centre=2250, width=12, height=0.2):
    return height * np.exp(-4 * np.log(2) * ((x - centre) / width) ** 2)


def javascript(expression, payload):
    script = """
const fs=require('fs'), vm=require('vm');
vm.runInThisContext(fs.readFileSync(process.env.IRANA_TEST_KB,'utf8'));
vm.runInThisContext(fs.readFileSync('build/IRANA-engine.js','utf8'));
const c=JSON.parse(fs.readFileSync(0,'utf8'));
console.log(JSON.stringify(""" + expression + "));"
    result = subprocess.run(['node', '-e', script], cwd=ROOT, input=json.dumps(payload),
                            capture_output=True, text=True, check=True, env=runtime_env())
    return json.loads(result.stdout)


class ShapeBaselines(unittest.TestCase):
    def setUp(self):
        self.x = np.linspace(4000, 400, 3600)
        self.line = np.linspace(0.05, 0.40, len(self.x))
        self.y = self.line + gaussian(self.x)

    def both(self, x, y, centre, baseline=None, orientation=None):
        # Baseline is deliberately omitted on all default-path counterexamples.
        expected = interpret.measure_shape(x, y, centre, baseline=baseline, orientation=orientation)
        ctx = interpret._shape_context(x, y, orientation, baseline)
        self.assertEqual(interpret.measure_shape(x, y, centre, context=ctx), expected)
        payload = dict(x=list(x), y=list(y), centre=centre, baseline=baseline,
                       orientation=orientation)
        if isinstance(baseline, np.ndarray):
            payload['baseline'] = baseline.tolist()
        actual = javascript("(() => {const o=c.orientation; "
                            "const ctx=shapeContext(c.x,c.y,o,c.baseline); "
                            "return [measureShape(c.x,c.y,c.centre,o,ctx), "
                            "c.baseline===null?measureShape(c.x,c.y,c.centre,o):null];})()", payload)
        self.assertEqual(actual[0], expected)
        if baseline is None:
            self.assertEqual(actual[1], expected)
        return expected

    def test_linear_background_does_not_reverse_orientation(self):
        self.assertEqual(peakfind.detect_orientation(self.y), 'absorbance')
        self.assertEqual(peakfind.detect_orientation(1 - self.y), 'transmittance')
        declared = self.y.view(peakfind._RawIntensities)
        declared.declared_orientation = 'transmittance'
        self.assertEqual(peakfind.detect_orientation(declared), 'transmittance')

    def test_apex_recovery_and_both_axis_directions(self):
        for centre in (2242, 2250, 2261):
            for reverse in (False, True):
                x, y = (self.x[::-1], self.y[::-1]) if reverse else (self.x, self.y)
                for values in (y, 1-y):
                    shape = self.both(x, values, centre)
                    self.assertAlmostEqual(shape['width'], 12, delta=0.2)
                    self.assertEqual(shape['shape'], 'sharp')

    def test_analyze_and_direct_measurement_agree(self):
        result = interpret.analyze(self.x, self.y)
        self.assertEqual(result['n_peaks'], 1)
        self.assertEqual(result['orientation'], 'absorbance')
        for band in result['assignments']:
            self.assertEqual(band['shape'], self.both(self.x, self.y, band['wavenumber']))
            self.assertAlmostEqual(band['shape']['width'], 12, delta=0.2)
        actual = javascript("analyzeSpectrum(c.x,c.y).assignments.map(a=>a.shape)",
                            dict(x=self.x.tolist(), y=self.y.tolist()))
        self.assertEqual(actual, [a['shape'] for a in result['assignments']])

    def test_curvature_of_both_signs_keeps_true_width(self):
        curves = [0.05 + 0.25*((4000-self.x)/3600)**2,
                  0.05 + 0.25*(1-((self.x-2200)/1800)**2)]
        for curve in curves:
            for centre in (2250, 500):
                shape = self.both(self.x, curve+gaussian(self.x, centre), centre)
                self.assertAlmostEqual(shape['width'], 12, delta=0.3)

    def test_broad_and_multiple_bands_detect_orientation_without_override(self):
        spectra = [self.line+gaussian(self.x, 3200, 300),
                   self.line+sum(gaussian(self.x,c,w) for c,w in [(3200,300),(2250,12),(1715,30)])]
        for y in spectra:
            self.assertEqual(peakfind.detect_orientation(y), 'absorbance')
            self.assertEqual(javascript('detectOrientation(c.y)', dict(y=y.tolist())), 'absorbance')
            shape = self.both(self.x, y, 3200)
            self.assertAlmostEqual(shape['width'], 300, delta=0.3)
            result = interpret.analyze(self.x,y)
            self.assertEqual(result['orientation'], 'absorbance')
            self.assertFalse(any('converted' in s for s in result['prep_notes']))

    def test_nonuniform_physical_axis_orientation(self):
        x = 10000/np.linspace(2.5,25,3600)
        y = .05+.35*(4000-x)/3600+gaussian(x,3200,300)
        self.assertEqual(peakfind.detect_orientation(y,x), 'absorbance')
        self.assertEqual(javascript('detectOrientation(c.y,c.x)',dict(x=x.tolist(),y=y.tolist())), 'absorbance')
        self.assertAlmostEqual(self.both(x,y,3200)['width'],300,delta=0.5)

    def test_unresolved_edges_use_default_baseline(self):
        for centre in (400,401,403,405,3995,3997,4000):
            for reverse in (False,True):
                x = self.x[::-1] if reverse else self.x
                shape = self.both(x,.1+gaussian(x,centre),centre)
                self.assertIsNone(shape['width'])
                self.assertEqual(shape['shape'],'unknown')

    def test_missing_band_does_not_borrow_distant_peak(self):
        for centre in (2100,2160,2200,2276):
            self.assertIsNone(self.both(self.x,self.y,centre)['width'])
        self.assertIsNone(self.both(self.x,self.line,2250)['width'])
        self.assertIsNone(self.both(self.x,self.y,2250,baseline=1)['width'])

    def test_noisy_shoulders_do_not_hijack_apex(self):
        for seed in (0,1,42):
            y=self.line+gaussian(self.x,height=.4)+np.random.default_rng(seed).normal(0,.003,len(self.x))
            for centre in (2242,2258):
                shape=self.both(self.x,y,centre)
                self.assertAlmostEqual(shape['width'],12,delta=.7)
                self.assertEqual(shape['shape'],'sharp')

    def test_saturated_plateau_midpoint_is_symmetric(self):
        x=np.arange(1500,1900.25,.25)
        peak=np.minimum(gaussian(x,1715,24,1),.4)
        # Clipping at .4 gives half height .2 of the original Gaussian.
        truth=24*np.sqrt(np.log(5)/np.log(2))
        for base in (np.full(len(x),.1),.1+.0003*(x-1500)):
            shape=self.both(x,base+peak,1715)
            self.assertAlmostEqual(shape['width'],truth,delta=.2)
            self.assertAlmostEqual(shape['asymmetry'],0,delta=.01)

    def test_real_merged_doublet_centroid_keeps_envelope_width(self):
        x=np.arange(2100,2400.1,.1)
        signal=gaussian(x,2243,14,.3)+gaussian(x,2257,14,.3)
        indices=[int(np.argmax(signal[:1500])),1500+int(np.argmax(signal[1500:]))]
        peaks=[dict(index=i,wavenumber=float(x[i]),intensity=float(signal[i]),relative=1,
                    prominence=float(signal[i]),above_noise=True,noise_multiple=20) for i in indices]
        merged=peakfind._merge_split_bands(peaks,x,signal,.01)
        self.assertEqual(len(merged),1)
        centre=merged[0]['wavenumber']
        self.assertAlmostEqual(centre,2250,delta=.2)
        # Independent dense-grid envelope reference, with known zero baseline.
        dense=np.linspace(2200,2300,100001)
        reference=gaussian(dense,2243,14,.3)+gaussian(dense,2257,14,.3)
        above=dense[reference>=reference.max()/2]
        truth=above[-1]-above[0]
        shape=self.both(x,.1+signal,centre)
        self.assertAlmostEqual(shape['width'],truth,delta=.3)
        self.assertAlmostEqual(shape['asymmetry'],0,delta=.01)

    def test_coarse_sampling_has_a_numeric_accuracy_bound(self):
        x=np.linspace(4000,400,450)
        shape=self.both(x,gaussian(x),2250)
        # At ~8 cm^-1 spacing, allow interpolation error, not arbitrary parity.
        self.assertAlmostEqual(shape['width'],12,delta=2)

    def test_taller_resolved_neighbour_is_not_selected(self):
        x=np.arange(1500,1601,dtype=float)
        y=.001*x+np.maximum(0,1-abs(x-1550)/4)+2*np.maximum(0,1-abs(x-1561)/5)
        self.assertEqual(self.both(x,y,1550)['width'],4)

    def test_transmittance_external_baseline_has_original_sign(self):
        for base in (np.full(len(self.x),.95),.95-self.line):
            y=base-gaussian(self.x)
            for baseline in (base, float(base[0])) if np.ptp(base)==0 else (base,):
                shape=self.both(self.x,y,2250,baseline=baseline,orientation='transmittance')
                self.assertAlmostEqual(shape['width'],12,delta=.2)
                self.assertIs(type(shape['asymmetry']),float)

    def test_explicit_baseline_allows_first_interval_crossing(self):
        x=np.linspace(400,500,101)
        shape=self.both(x,.1+gaussian(x,406.5),406.5,baseline=.1)
        self.assertAlmostEqual(shape['width'],12,delta=.2)
