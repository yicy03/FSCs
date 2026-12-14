"""Measure positive-label recall separately from reference-name exclusions."""
import json

from sweep_molecule_claims import SAMPLES, pool_metadata, scan_pool


def expected_map():
    return {slug: meta['classes'] for slug, meta in pool_metadata().items()}


def main():
    rows = list(scan_pool())
    over = []
    formula_over = []
    hits = total = 0
    for row in rows:
        want, confirmed = set(row['expect']), set(row['confirmed'])
        hits += len(want & confirmed)
        total += len(want)
        row['unlisted'] = sorted(confirmed - want)
        row['extra'] = row['overclaim']
        if row['extra']:
            over.append((row['slug'], row['extra']))
        if row.get('formula_overclaim'):
            formula_over.append((row['slug'], row['formula_overclaim']))
        print(f"  {row['slug']:30s} confirmed={','.join(row['confirmed']) or '-'}"
              + (f"  IMPOSSIBLE: {','.join(row['extra'])}" if row['extra'] else '')
              + (f"  MOLFORM_OVER: {','.join(row['formula_overclaim'])}" if row.get('formula_overclaim') else ''))
    print('\n=== forward pool sweep ===')
    print(f'  spectra scanned        : {len(rows)}')
    print(f'  with known expectation : {sum(bool(row["expect"]) for row in rows)}')
    print(f'  confirmed class-spectra: {hits} / {total}')
    print(f'  spectra with unlisted found (review only): {sum(bool(row["unlisted"]) for row in rows)}')
    print(f'  spectra with impossible found (name)     : {len(over)}')
    print(f'  spectra with MOLFORM over-claims         : {len(formula_over)}')
    out = SAMPLES / 'pool-scan.json'
    out.write_text(json.dumps({'rows': rows, 'over': over, 'formula_over': formula_over}, indent=1, ensure_ascii=False), encoding='utf-8')
    print(f'  written: {out}')
    return int(not rows or bool(over) or bool(formula_over))


if __name__ == '__main__':
    raise SystemExit(main())
