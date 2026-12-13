"""Fetch all advertised NIST IR indices; a partial scan is not a verified maximum."""
import csv
import html
import re
import sys
import time
from pathlib import Path

from fetch_nist_spectra import BASE, CASFILE_RE, NPTS_RE, STATE_RE, TITLE_RE, curl

OUT = Path(__file__).resolve().parent / 'samples' / 'blind'
CORRECTIONS = dict(benzoyl_chloride='98-88-8', oxalyl_chloride='79-37-6', sodium_acetate='127-02-4',
                   potassium_benzoate='582-52-5', one_bromopropane='106-99-2',
                   iodoform='75-11-6', one_three_dinitrobenzene='99-54-7', nitroethane='79-10-5',
                   methyl_phenyl_sulfone='3119-28-6', acetamidine='407-57-6',
                   methyl_isocyanate='616-38-6', phenyl_isocyanate='103-72-0')


def get_spectrum(row):
    slug, cas = row['slug'], row['cas']
    code = 'C' + cas.replace('-', '')
    record = html.unescape(curl(f'{BASE}?ID={code}&Mask=80'))
    indices = sorted({0, *map(int, re.findall(rf'ID={code}&Type=IR-SPEC&Index=(\d+)', record, re.I))})
    trials, candidates, errors = [], [], []
    if '</html>' not in record.lower():
        errors.append('incomplete index listing')
    for index in indices:
        url = f'{BASE}?JCAMP={code}&Index={index}&Type=IR'
        for delay in (10, 30, 60, 0):
            text = curl(url)
            if 'rate limit' not in text.lower():
                break
            trials.append(f'{index}:rate limited')
            time.sleep(delay)
        title, identity, points = TITLE_RE.search(text), CASFILE_RE.search(text), NPTS_RE.search(text)
        if title and 'not found' in title[1].lower():
            result = 'not found'
        elif points and points[1].strip() == '0':
            result = 'zero numeric points (image only)'
        elif identity and identity[1].strip().replace('-', '') == code[1:] and points and title and '##END' in text:
            state = STATE_RE.search(text)
            result = points[1].strip()
            candidates.append((int(result), -index, title[1].strip(), state[1].strip() if state else '', text))
        else:
            result = ('header CAS ' + identity[1].strip() if identity else title[1].strip() if title else 'no verified JCAMP header')
            if not identity:
                errors.append(f'index {index}: {result}')
        trials.append(f'{index}:{result}')
    status, best_index, count, title, state = '; '.join(errors) or 'no matching downloadable IR', '', '', '', ''
    if candidates and not errors:
        count, neg_index, title, state, text = max(candidates)
        best_index, status = -neg_index, 'verified'
        (OUT / (slug + '.dx')).write_text(text, encoding='utf-8')
    elif (OUT / (slug + '.dx')).exists():
        raise RuntimeError(f'{slug}: fetch failed; existing file left untouched')
    print(slug, status, best_index, count, flush=True)
    return [slug, CORRECTIONS.get(slug, cas), cas, status, best_index, count, title, state, '; '.join(trials)]


def main():
    only = set(sys.argv[1:])
    with (OUT / 'EXPECTED.tsv').open() as source:
        targets = list(csv.DictReader(source, delimiter='\t'))
    old = {}
    if only - {row['slug'] for row in targets}:
        raise ValueError('Unknown slug')
    if (OUT / 'MANIFEST.tsv').exists():
        with (OUT / 'MANIFEST.tsv').open() as source:
            old = {row['slug']: row for row in csv.DictReader(source, delimiter='\t')}
    rows = []
    for row in targets:
        slug = row['slug']
        if only and slug not in only:
            rows.append(list(old[slug].values()))
            continue
        previous = old.get(slug, {})
        history = previous.get('prior_scans', '')
        if previous:
            history = ' | '.join(filter(None, (history, f"{previous['cas']} [{previous['index_trials']}]")))
        rows.append(get_spectrum(row) + [history])
    with (OUT / 'MANIFEST.tsv').open('w') as dest:
        writer = csv.writer(dest, delimiter='\t', lineterminator='\n')
        writer.writerow('slug spec_cas cas status index npts title state index_trials prior_scans'.split())
        writer.writerows(rows)


if __name__ == '__main__':
    main()
