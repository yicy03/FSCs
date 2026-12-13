"""Print the paired measurement. --report regenerates the entire Markdown report."""
import argparse
from collections import Counter

from test_blind_spectra import ROOT, SAMPLES, dataset, interpret, read_table


def metrics(rows):
    def total(key):
        return sum(row[key] for row in rows)

    statuses = [status for row in rows for status in row['verdicts'].values()]
    return [len(rows), len(statuses), total('false_high') / len(rows), total('false_high'),
            total('missed') / len(rows), total('missed'), 100 * statuses.count('found') / len(statuses),
            100 * total('assigned') / total('bands'), 100 * total('reliable') / total('bands'),
            total('high') / len(rows), total('high'), total('bands'), total('assigned'), total('reliable'),
            total('false_top'), 100 * total('false_top') / total('assigned')]


def cell(value):
    return str(value).replace('|', '\\|').replace('\n', ' ')


def table(headers, records):
    return '\n'.join('| ' + ' | '.join(map(cell, row)) + ' |' for row in [headers, ['---'] * len(headers), *records])


def comparison(tuned, blind):
    names = ['Spectra', 'Expected class instances', 'False HIGH / spectrum', 'False HIGH, total',
             'Missing / spectrum', 'Missing, total', 'Expected classes found (%)', 'Detected bands assigned (%)',
             'Detected bands reliably assigned (%)', 'HIGH / spectrum', 'HIGH, total', 'Detected bands',
             'Bands assigned', 'Bands reliably assigned', 'Absent top group, total', 'Absent top group / assigned bands (%)']
    records = []
    for name, left, right in zip(names, metrics(tuned), metrics(blind), strict=True):
        fmt = 'd' if isinstance(left, int) else '.2f'
        records.append((name, format(left, fmt), format(right, fmt), format(right-left, '+' + fmt)))
    return table(['Metric', 'Tuning', 'Blind', 'Blind − tuning¹'], records)


def report(tuned, blind):
    directory = SAMPLES / 'blind'
    manifest, labels = read_table(directory / 'MANIFEST.tsv'), read_table(directory / 'EXPECTED.tsv')
    measured = {row['slug']: row for row in blind}
    sets = [('blind', blind), ('tuning', tuned)]
    left, right = metrics(tuned), metrics(blind)
    chunks = ['# IRANA · Round 1 blind measurement',
              f"**Expected classes found: {left[6]:.2f}% on tuning versus {right[6]:.2f}% on blind ({right[6]-left[6]:+.2f} percentage points).** False HIGH claims per spectrum changed from {left[2]:.2f} to {right[2]:.2f} ({right[2]-left[2]:+.2f}). This is a measured generalization gap on a deliberately different class mix, not a causal estimate of training-set overfitting.",
              '## 1. What was downloaded',
              f"{len(blind)} numeric, CAS-verified NIST IR files from {len(labels)} named targets; {len(labels)-len(blind)} unsuccessful. The names identify the intended chemistry; invalid or conflicting supplied identifiers are shown rather than used to label another substance. The WebBook record is keyed by the verified CAS. `MANIFEST.tsv` records each scanned index, point count or rejection, prior attempts (including inconclusive headers during rate limiting), title and state. A zero-point scanned image is not a trace. Successful rows correspond to `tests/samples/blind/<slug>.dx`. 'Found' here means a **found expected** class, not every group suggested by the engine."]
    inventory = []
    for slug, label in labels.items():
        download = manifest[slug]
        status = (f"verified: index {download['index']}, {download['npts']} points" if slug in measured else
                  'not scored: ' + download['index_trials'])
        found = [key for key, value in measured.get(slug, {}).get('verdicts', {}).items() if value == 'found']
        inventory.append((slug, download['spec_cas'] if label['cas'] != download['spec_cas'] else '—', label['cas'],
                          label['formula'], ', '.join(found) or ('none' if slug in measured else 'n/a'), label['classes'] or '(no supported key)', status))
    chunks += [table(['Slug', 'Spec CAS if corrected', 'CAS', 'Formula', 'Found', 'Expected', 'Download'], inventory),
               'Expectations were written from structures and committed in `0b9e47b`; `1b9802c` corrected three CAS fields, changing no class or formula, before any analysis. Acquisition used the existing NIST fetcher’s URL, transport and header matchers, enumerated published IR indices and chose the most points among matching numeric records. No compound was selected by its scores. The baseline contains 58 files but only 57 distinct CAS numbers: `nitrobenzene_old.dx` is byte-identical to `nitrobenzene.dx`. Both count in the requested file-weighted baseline. Blind CAS numbers are unique and disjoint from baseline. Butanoic acid has a separate figure-derived example elsewhere in the repo; held-out here means new NIST files and no CAS overlap with the specified tuning directory, not proof of no historical exposure anywhere.',
               '## 2. Measurement', comparison(tuned, blind),
               '¹ Differences use unrounded values; percentages differ in percentage points. Found/missing use all expected **class instances**, not spectra. A compound without a supported key contributes to the HIGH and band metrics only. Band rates pool all detected bands, not per-file percentages. Assigned means at least one candidate; reliable means at least one non-broad candidate under the existing engine convention. Neither means correct. Top means the literal first candidate, even if tentative. An absent molecular group counts against it; atmospheric artifacts and a generic lattice-region note do not assert a molecular group. Compatibility is not expert validation that a particular vibration generated the peak.',
               'The engine receives only X and Y. Afterwards the scorer calls `interpret.check_expected` directly on the unchanged result (the same function that processes `opts["expect"]`). `blind_chemistry.py` supplies structure-derived reference features, including alkyl branching, aromatic substitution and specific heteroatom bonds. Like the existing audit we inspect each HIGH finding, but do not infer connectivity from substring order in a molecular formula. A wrong subtype counts even if the parent class is present. A HIGH candidate naming an absent structure counts even if worded “possible”; a warning explicitly requiring independent fluorine confirmation is not a fluorine assertion. Repeated findings are counted individually; no double-counting within a finding.',
               table(['Set', 'Found', 'Possible', 'Band', 'Overlapped', 'Missing', 'Classes without a whole-spectrum assertion¹', 'Found among assertion-capable classes'], [coverage(name, rows) for name, rows in sets]),
               '¹ Class instances, not distinct labels. A band-only class cannot reach “found” through its own rule. The conditional rate is descriptive, not a replacement for the headline. See `RESULTS.tsv` for every blind verdict, top-candidate name/ID/wavenumber and incompatibility, and acquisition units. To reproduce: `python3.12 tests/test_blind_spectra.py`, then `python3.12 tests/report_blind_vs_tuned.py`; add `--report` to regenerate this document on stdout.',
               '## 3. Every false HIGH claim',
               table(['Set', 'Compound', 'Formula (JCAMP notation for tuning)', 'Topic', 'Exact claim', 'Why false'],
                     [(name, row['slug'], row['formula'], finding['topic'], finding['claim'], finding['why']) for name, rows in sets for row in rows for finding in row['false_claims']]),
               '## 4. Every missed group',
               table(['Set', 'Compound', 'Missing class'], [(name, row['slug'], key) for name, rows in sets for row in rows for key, value in row['verdicts'].items() if value == 'missing']),
               '## 5. Ranked diagnosis']
    counts = [Counter(f['topic'] for row in rows for f in row['false_claims']) for _, rows in sets]
    locations = {'hybridisation': 'infer_structure: above/below 3000 split', 'overtone check': 'infer_structure → knowledge.lookup: oop_overtone',
                 'mineral family': 'infer_structure: organic-signature gate and mineral classifier', 'secondary amide': 'infer_structure: contour',
                 'alkyl composition': '_rule_matches: fingerprint doublet / CH₂:CH₃ contrast', 'aromatic substitution': 'infer_structure: ring_supported / strongest OOP pattern'}
    chunks += [table(['False-HIGH topic (ranked by blind count)', 'Blind', 'Tuning', 'Rule path in irana/interpret.py'],
                     [(key, counts[0][key], counts[1][key], locations.get(key, '_rule_matches / infer_structure → structural_diagnostics.' + key.replace(' ', '_'))) for key in sorted(counts[0] | counts[1], key=lambda key: (-counts[0][key], -counts[1][key], key))]),
               'The biggest blind **rule family** is carbonyl typing. It conflates three mechanisms: false amides from overlapping stretches/bends, anhydrides from high bands (sometimes without a second carbonyl), and esters from fingerprint partners. The sulfone alone has no carbonyl yet receives all three types. Its JCAMP header declares transmittance but `peakfind.detect_orientation` infers absorbance, so `preprocess.preprocess` skips conversion and troughs are not read as absorption peaks. Do not try to fix this example by widening a carbonyl window. The largest **individual recurrent rule** across both sets is the hard 3000 split: a peak position is treated as proof of a C–H type with no independent band evidence.',
               'Strict misses: one per set; there is no empirical ranking below that tie. For blind `hexanoic_acid` the gas trace has a strongest peak at 1782 cm⁻¹, but no acid-dimer partner near 950. The peak is detected, not lost to prominence. The acid checks in `data/group_frequencies.json` (`structural_diagnostics.alcohol_type`, `expected_classes.carboxylic_acid`) do not recognize the monomer combination: the high carbonyl-region peak has no carbonyl candidate and the 3578 O–H assignment is not an acid-specific group. For tuning `propionitrile`, the nearest peak to the nominal C≡N center is 2270, outside the 2250 ±15 window in `groups[nitrile]`; `knowledge.lookup` drops it and `check_expected` correctly reports no evidence by its own definition. “Band” and “overlapped” are not counted as misses.',
               'Input fidelity is a separate confounder. A largest-NPOINTS policy can select optical constants or reflectance instead of a simple absorption/transmission trace. For concatenated JCAMPs, `irana/jcamp.py:_header` keeps the last header while `_table_rows` uses the first XYDATA block. For nitroethane this pairs dispersion-index data with the absorption-index scale; these are different physical quantities. The benchmark retains these files and does not change preprocessing. The following sensitivity check excludes only files with optical-constant/reflectance headers or contradictory explicit A/T orientation; it does not repair them or attribute all their errors to decoding.',
               table(['Set', 'Flagged file', 'Declared Y units (in file order)', 'Raw orientation guess', 'False HIGH'], [(name, row['slug'], row['units'], row['input_guess'], row['false_high']) for name, rows in sets for row in rows if flagged(row)]),
               comparison([row for row in tuned if not flagged(row)], [row for row in blind if not flagged(row)]),
               'The largest-point file for 1-bromopropane covers only the fingerprint region (about 385–833 cm⁻¹). `infer_structure` treats absence of an organic C–H signature as support for considering minerals even when that region was never measured. The two inputs “no band detected” and “no measurement” need different handling.',
               '## 6. Proposed optimisation plan',
               'Ranked by expected benefit per unit of work, not a claim of measured post-fix performance. Start with the largest single-rule opportunity across both cohorts. Acceptance examples below are for prospective engineering checks, not tuned cutoffs or a Round 1 gate.',
               '1. **Stop assigning both C–H types from a split alone.** In `irana/interpret.py:infer_structure`, reserve HIGH for both envelopes with independent group-specific partners. Mayo Chs. 2–3 give the 3000 boundary as a guide; Ning §5.5.1.2 requires coexisting bands. This one rule accounts for '+str(counts[0]['hybridisation'])+' blind plus '+str(counts[1]['hybridisation'])+' tuning false claims. Acceptance: no false mixed-hybridisation HIGH on these cases, preserve supported mixed cases such as toluene and do not erase the underlying bands.',
               '2. **Fix the quantity before interpreting it.** In `irana/jcamp.py` parse each block with its own header; carry its units into `irana/preprocess.py:preprocess`. Apply Wartewig §10.3 only to transmittance; do not read dispersion peaks as absorbance. If no suitable quantity is available, explicitly abstain. Acceptance: methyl phenyl sulfone uses its declared transmittance, nitroethane selects the absorption-index block with its own scale, and an only-dispersion or reflectance record is labeled rather than silently treated as absorbance. Re-run all files; disclose abstentions, not just better averages.',
               '3. **Separate carbonyl and overtone hypotheses before issuing HIGH.** In `structural_diagnostics.carbonyl_type` and `infer_structure`, require independent evidence for each subtype: an anhydride doublet, a supported amide pattern, or ester C–O evidence; do not promote a terminal-wag overtone solely from a near-doubled frequency. Mayo Chs. 3 III.B, 7 III.D and 8 I.A distinguish these signatures. Acceptance: remove the spurious ester and terminal-wag HIGHs on maleic anhydride, the anhydride HIGH on acetyl chloride, and primary-amide HIGH on cinnamaldehyde; preserve correct ester/amide cases and report unresolved alternatives at lower confidence.',
               '4. **Gate fingerprint assertions on independent support and observed range.** In `infer_structure` / `_rule_matches`, distinguish unmeasured C–H regions from measured absence, require ring support for aromatic nitro and branch-specific evidence before inferring alkyl substitution. Mayo Ch. 2 G.3, Ch. 5 and Ch. 9 III.B; Chukanov requires an anion band set. Acceptance: no mineral HIGH for 1-bromopropane or tetramethylsilane; nitroethane retains its true nitro group without an aromatic-nitro or tert-butyl HIGH. Review top-candidate incompatibility as well as the number of assigned bands.',
               '5. **Recover the two missing classes without blanket widening.** In `groups[carbonyl]`, `groups[nitrile]`, `structural_diagnostics.alcohol_type` and `knowledge.lookup`, distinguish monomer from dimer evidence (Mayo Ch. 6 IV.B) and a narrow gas-phase nitrile from a broad isocyanate (Ch. 4 II.A.1). Acceptance: both misses gain at least compatible band evidence, no nitrile HIGH for isocyanates, and no generic alcohol or acid promotion for esters. For silicon, phosphorus, sulfur and halides, validate any new whole-spectrum rule on fresh cases; broad fingerprint matches alone do not justify HIGH (Mayo Ch. 9).',
               '## 7. Deliberate non-changes and verification',
               'No changes to IRANA, the KB, existing tests, tuning spectra, scoring weights or peak detection. No alternate orientation, hand-picked spectrum, synthetic replacement, merged duplicate, relabeled failure or post-hoc quality gate. No independent, defensible numerical threshold was supplied before scoring. The absent carboxylate salts leave that class untested here. Isocyanate and amidine have no expected-class key; an empty class list is not a successful detection. Reassess any eventual fixes on a fresh holdout as well as both of these now-inspected sets.',
               'New files: `BLIND_ROUND1_REPORT.md`; `tests/{blind_chemistry,fetch_blind_spectra,test_blind_spectra,report_blind_vs_tuned}.py`; `tests/samples/blind/{BASELINE.sha256,EXPECTED.tsv,MANIFEST.tsv,RESULTS.tsv}`; and the verified `.dx` paths identified in §1. No pre-existing files were modified. The checkout is a Git worktree despite the spec’s fallback note. `git diff --stat` checks unstaged tracked changes; `git diff --name-status bcce01b`, `git diff --cached --stat` and `git status --short --untracked-files=all` also cover the expectations commits, index and new files. `shasum -a 256 -c tests/samples/blind/BASELINE.sha256` checks the start-of-run bytes of all pre-existing tracked files, including every engine file and every tuning spectrum.']
    return '\n\n'.join(chunks)


def coverage(name, rows):
    labels = [(key, value) for row in rows for key, value in row['verdicts'].items()]
    counts = Counter(status for _, status in labels)
    capable = sum(bool(interpret.expected_classes()[key]['asserts']) for key, _ in labels)
    return (name, *(counts[key] for key in ['found', 'possible', 'band', 'overlapped', 'missing']), len(labels)-capable,
            f"{counts['found']}/{capable} ({100*counts['found']/capable:.2f}%)")


def flagged(row):
    units = row['units'].lower()
    return 'dispersion' in units or 'reflectance' in units or (units in {'absorbance', 'transmittance'} and units != row['input_guess'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--report', action='store_true')
    args = parser.parse_args()
    tuned, blind = dataset('nist'), dataset('blind')
    print(report(tuned, blind) if args.report else comparison(tuned, blind))
