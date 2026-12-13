"""Measure unchanged IRANA on held-out numeric NIST spectra; no quality gate."""
import csv
import json
import re
import sys
from collections import Counter
from pathlib import Path

from blind_chemistry import BLIND, TUNED, expand, false_reason, formula_evidence, rows, top_verdict
from fetch_nist_spectra import CASFILE_RE, NPTS_RE

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from irana import interpret, jcamp, peakfind

SAMPLES = ROOT / 'tests/samples'


def read_table(path):
    with path.open(encoding='utf-8') as stream:
        records = list(csv.DictReader(stream, delimiter='\t'))
    keyed = {row['slug']: row for row in records}
    if len(keyed) != len(records):
        raise ValueError(f'Duplicate slug in {path}')
    return keyed


def measure(path, label, tags):
    header = path.read_text(encoding='utf-8')
    cas = CASFILE_RE.search(header)[1].strip()
    if {value.strip() for value in CASFILE_RE.findall(header)} != {label['cas']}:
        raise ValueError(f'{path}: CAS {cas} != {label["cas"]}')
    axis, intensities = jcamp.read_jcamp(path)
    if len(axis) < 2 or len(axis) != len(intensities):
        raise ValueError(f'{path}: not a numeric spectrum')
    if path.parent.name == 'blind' and len(axis) != int(NPTS_RE.search(header)[1]):
        raise ValueError(f'{path}: incomplete numeric trace')
    result = interpret.analyze(axis, intensities)
    assignments, findings = result['assignments'], result['findings']
    classes = list(filter(None, label['classes'].split(',')))
    if set(classes) - interpret.expected_classes().keys():
        raise ValueError(label)
    verdicts = {item['class']: item['status'] for item in interpret.check_expected(assignments, findings, classes)}
    features = expand(classes, tags)
    high = [claim for claim in findings if claim['confidence'].lower().startswith('high')]
    false = [dict(topic=claim['topic'], claim=claim['conclusion'], why=reason + formula_evidence(label['formula'], claim))
             for claim in high if (reason := false_reason(claim, features))]
    top = []
    for band in assignments:
        if band['candidates']:
            candidate = band['candidates'][0]
            top.append([band['wavenumber'], candidate['group_id'], candidate['name'], top_verdict(candidate, features)])
    if len(assignments) != result['n_peaks']:
        raise ValueError(f'{path}: band denominator mismatch')
    return dict(slug=path.stem, cas=cas, formula=label['formula'], verdicts=verdicts,
                units=' / '.join(value.strip() for value in re.findall(r'^##YUNITS=(.*)', header, re.M)),
                input_guess=peakfind.detect_orientation(intensities), orientation=result['orientation'], prep_notes=result['prep_notes'],
                xmin=min(axis), xmax=max(axis), peak_positions=[band['wavenumber'] for band in assignments],
                high=len(high), false_high=len(false), missed=sum(status == 'missing' for status in verdicts.values()),
                bands=len(assignments), assigned=len(top), reliable=sum(any(not item['broad'] for item in band['candidates']) for band in assignments),
                false_top=sum(entry[-1] == 'absent' for entry in top), false_claims=false, top_candidates=top)


def dataset(name):
    directory = SAMPLES / name
    manifest = read_table(directory / 'MANIFEST.tsv')
    if name == 'blind':
        labels = read_table(directory / 'EXPECTED.tsv')
        tags = rows(BLIND)
        if set(manifest) != set(labels) or set(tags) != set(labels):
            raise ValueError('Incomplete blind roster')
        selected = {slug for slug, row in manifest.items() if row['status'] == 'verified'}
        tuned_ids = {row['cas'] for row in read_table(SAMPLES / 'nist/MANIFEST.tsv').values()}
        selected_ids = {labels[slug]['cas'] for slug in selected}
        if selected_ids & tuned_ids or len(selected_ids) != len(selected):
            raise ValueError('CAS overlap or duplicate blind CAS')
        for slug in selected:
            row = manifest[slug]
            header = (directory / (slug + '.dx')).read_text()
            candidates = [(int(count), -int(index)) for index, count in re.findall(r'(?:^|; )(\d+):(\d+)(?=;|$)', row['index_trials'])]
            if (row['cas'] != labels[slug]['cas'] or int(row['npts']) != int(NPTS_RE.search(header)[1]) or
                    max(candidates) != (int(row['npts']), -int(row['index']))):
                raise ValueError(f'{slug}: inconsistent download provenance')
    else:
        labels, selected, tags = manifest, set(manifest), {}
        for slug, (classes, *features) in rows(TUNED).items():
            labels[slug]['classes'], tags[slug] = classes, features
    files = sorted(directory.glob('*.dx'))
    if selected != {path.stem for path in files} or not files:
        raise ValueError(f'{name}: files and manifest disagree')
    return [measure(path, labels[path.stem], tags[path.stem]) for path in files]


def write_results(results):
    with (SAMPLES / 'blind/RESULTS.tsv').open('w', encoding='utf-8') as dest:
        writer = csv.DictWriter(dest, results[0].keys(), delimiter='\t', lineterminator='\n')
        writer.writeheader()
        for row in results:
            writer.writerow({key: json.dumps(value, ensure_ascii=False) if isinstance(value, (list, dict)) else value for key, value in row.items()})


def main():
    results = dataset('blind')
    write_results(results)
    for row in results:
        print(row['slug'], ', '.join(f'{key}={status}' for key, status in row['verdicts'].items()) or '(no supported class)',
              f"| false HIGH {row['false_high']}/{row['high']} | false top {row['false_top']}/{row['assigned']}")
    statuses = Counter(status for row in results for status in row['verdicts'].values())
    print('Class verdicts:', dict(sorted(statuses.items())))
    print('Totals:', {key: sum(row[key] for row in results) for key in ('false_high', 'high', 'missed', 'false_top', 'assigned', 'reliable', 'bands')})


if __name__ == '__main__':
    main()
