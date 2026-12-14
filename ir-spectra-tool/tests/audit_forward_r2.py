"""Read-only R2 audit. Run with PYTHONPATH=. from the checkout being tested."""
import argparse
import csv
import json
from pathlib import Path
from unittest.mock import patch

from irana import interpret, knowledge, peakfind


def scan(samples):
    forward = samples / 'forward'
    with (forward / 'round1/CANDIDATES.tsv').open() as manifest:
        candidates = list(csv.DictReader(manifest, delimiter='\t'))
    rows = {}
    for candidate in candidates:
        slug = candidate['slug']
        result = interpret.analyze(*peakfind.load_spectrum(forward / (slug + '.dx')), tol=6)
        checks = interpret.check_expected(result['assignments'], result['findings'], interpret.expected_classes())
        rows[slug] = dict(expected=candidate['classes'].split(','), n_peaks=result['n_peaks'],
                          checks={item['class']: item['status'] for item in checks},
                          alkyne_evidence=next(item['evidence'] for item in checks if item['class'] == 'alkyne'),
                          findings=result['findings'])
    return rows


def nitriles(samples, extra):
    rows = {}
    for path in sorted(samples.rglob('*nitrile*.dx')) + extra:
        result = interpret.analyze(*peakfind.load_spectrum(path))
        bands = result['assignments']
        options = {}
        for floor in (.01, .015, .03, .05):
            with patch.dict(knowledge.DIAG['nitrile_type']['rules'][0], min_relative=floor):
                replay = interpret.analyze(*peakfind.load_spectrum(path))
            check, = interpret.check_expected(replay['assignments'], replay['findings'], ['nitrile'])
            options[floor] = check['status']
        rows[str(path)] = dict(bands=[(band['wavenumber'], band['relative'], band['above_noise'], band['shape']['width'])
                                     for band in bands if 2210 <= band['wavenumber'] <= 2260], verdicts=options)
    return rows


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--samples', type=Path, default=Path('tests/samples'))
    parser.add_argument('--nitriles', action='store_true')
    parser.add_argument('--extra', type=Path, nargs='*', default=[])
    args = parser.parse_args()
    print(json.dumps(nitriles(args.samples, args.extra) if args.nitriles else scan(args.samples), indent=2))
