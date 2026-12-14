"""Audit unclassified high-confidence findings against independent negative evidence.

NIST MOLFORM and known positive classes are used only by the evaluator. An
unlisted class is not a negative label. Count reference spectra, including
those with no findings; keep unassessed claims visible for manual review.
"""
import json
import re

from sweep_forward_pool import SAMPLES, expected_map
from irana import interpret, peakfind


def composition(text):
    match = re.search(r'^##MOLFORM=([^\r\n]+)', text, re.M | re.I)
    formula = ''.join(match[1].split()) if match else ''
    if not re.fullmatch(r'(?:[A-Z][a-z]?\d*)+', formula):
        return None
    atoms = {}
    for element, count in re.findall(r'([A-Z][a-z]?)(\d*)', formula):
        atoms[element] = atoms.get(element, 0) + int(count or 1)
    return atoms


def unsaturation(atoms):
    if atoms is None or atoms.keys() - {'C', 'Si', 'H', 'N', 'O', 'F', 'Cl', 'Br', 'I'}:
        return None
    twice = (2 + 2 * (atoms.get('C', 0) + atoms.get('Si', 0)) + atoms.get('N', 0)
             - sum(atoms.get(element, 0) for element in ('H', 'F', 'Cl', 'Br', 'I')))
    return twice // 2 if twice >= 0 and not twice % 2 else None


def assess(finding, atoms, expected, peaks):
    topic, text = finding['topic'], finding['conclusion']
    flags = []
    if topic == 'strength and shape' and 'C-F' in text:
        if atoms is None:
            return 'unassessed', flags
        if 'F' not in atoms:
            flags.append('reference formula contains no F')
    elif topic == 'overtone check':
        match = re.search(r'at (\d+(?:\.\d+)?) cm\^-1', text)
        centre = next((p for p in peaks if match and p['wavenumber'] == float(match[1])), None)
        window = (878, 902) if 'vinylidene' in text else (898, 922)
        if not centre:
            return 'unassessed', flags
        if not centre['above_noise'] or not any(window[0] <= p['wavenumber'] <= window[1]
                and p['above_noise'] and p['relative'] > centre['relative'] for p in peaks):
            flags.append('no resolved weaker overtone / stronger wag pair')
        budget = unsaturation(atoms)
        reserved = (2 if 'anhydride' in expected else int(bool(set(expected) &
                        {'ester', 'acid_halide', 'aldehyde', 'ketone', 'carboxylic_acid', 'amide'})))
        reserved += 2 * int('nitrile' in expected)
        if atoms and 'aromatic' in expected:
            hetero = atoms.get('O', 0) + atoms.get('N', 0) - int('nitrile' in expected)
            reserved += 3 if hetero else 4
        if budget is not None and budget <= reserved:
            flags.append('no remaining unsaturation for vinyl after known groups')
    elif topic in ('aromatic substitution', 'aromatic ring skeleton'):
        budget = unsaturation(atoms)
        if 'aromatic' not in expected and budget is None:
            return 'unassessed', flags
        if budget is not None and budget < (4 if 'benzene' in text.lower() else 3):
            flags.append('insufficient unsaturation for asserted aromatic ring')
    elif topic == 'nitrile type':
        if atoms is None:
            return 'unassessed', flags
        if 'N' not in atoms:
            flags.append('reference formula contains no N')
    elif topic == 'hybridisation':
        budget = unsaturation(atoms)
        if budget is None:
            return 'unassessed', flags
        if budget == 0:
            flags.append('saturated reference formula excludes sp/sp2 C-H')
    elif topic == 'mineral family':
        match = re.search(r'(?:match the |consistent with the )(borate|carbonate|sulfate|phosphate|nitrate|silicate)\b', text)
        if not match or atoms is None:
            return 'unassessed', flags
        element = dict(borate='B', carbonate='C', sulfate='S', phosphate='P', nitrate='N', silicate='Si')[match[1]]
        if element not in atoms or 'O' not in atoms:
            flags.append(f'reference formula excludes {match[1]}')
    elif topic == 'organic vs inorganic' and 'C-H envelope' in text:
        if atoms is None:
            return 'unassessed', flags
        if not {'C', 'H'} <= atoms.keys():
            flags.append('reference formula excludes C-H')
    else:
        return 'unassessed', flags
    return ('contradiction' if flags else 'not contradicted'), flags


def main():
    expected = expected_map()
    rows, errors, clean = [], [], []
    for path in sorted(SAMPLES.glob('*.dx')):
        want = expected.get(path.stem)
        atoms = composition(path.read_text(errors='replace'))
        if not want or atoms is None:
            errors.append([path.stem, 'missing labels or reference formula'])
            continue
        result = interpret.analyze(*peakfind.load_spectrum(path), tol=6.0)
        clean.append(path.stem)
        for finding in result['findings']:
            if finding['confidence'] != 'high' or finding['classes']:
                continue
            status, flags = assess(finding, atoms, want, result['peaks'])
            rows.append(dict(slug=path.stem, topic=finding['topic'], conclusion=finding['conclusion'],
                             status=status, flags=flags))
    suspects = [row for row in rows if row['flags']]
    affected = {row['slug'] for row in suspects}
    print(f'high unclassified: {len(rows)}; unassessed: {sum(r["status"] == "unassessed" for r in rows)}')
    print(f'contradictions: {len(suspects)}; affected reference spectra: {len(affected)}/{len(clean)}; errors: {len(errors)}')
    for row in suspects:
        print(row['slug'], row['topic'], '; '.join(row['flags']))
    (SAMPLES / 'high-confidence-suspects.json').write_text(json.dumps(dict(
        spectra=clean, errors=errors, rows=rows, suspects=suspects), indent=1) + '\n')
    return int(bool(errors or suspects or not clean))


if __name__ == '__main__':
    raise SystemExit(main())
