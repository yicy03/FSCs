"""Compare two unmodified bench_headless.cjs receipts, ignoring timing and prose."""
import json
import sys
from collections import Counter
from pathlib import Path

original, english = [json.loads(Path(name).read_bytes()) for name in sys.argv[1:]]
for field in ('plan', 'driver'):
    assert original['sha256'][field] == english['sha256'][field], field
before, after = original['rows'], english['rows']
assert len(before) == len(after) == len({row['id'] for row in after}) == 42
for left, right in zip(before, after):
    for field in ('id', 'truth', 'blind', 'axisUnchanged', 'n', 'r2', 'negPct', 'bg'):
        assert left[field] == right[field], (left['id'], field)
    assert right['axisUnchanged']
    for mode in ('single', 'full'):
        for field in ('hit', 'hits'):
            assert left[mode][field] == right[mode][field], (left['id'], mode, field)
        for field in ('orb', 'level'):
            assert (left[mode]['first'] or {}).get(field) == (right[mode]['first'] or {}).get(field)
for mode, strict, expected in [('single', False, (34, 0, 8)), ('single', True, (0, 0, 42)),
                               ('full', False, (36, 0, 6)), ('full', True, (21, 0, 21))]:
    counts = Counter()
    for row in after:
        first = row[mode]['first']
        counts['empty' if not first or strict and first['level'] != 'confirmed' else
               'correct' if first['orb'] == row['truth'] else 'wrong'] += 1
    result = tuple(counts[field] for field in ('correct', 'wrong', 'empty'))
    assert result == expected
    print(mode, 'confirmed' if strict else 'first', result)
print('42 paired spectra; 84 candidate lists and first grades identical;',
      sum(row['r2'] is not None for row in after), 'numeric R² values identical.')
