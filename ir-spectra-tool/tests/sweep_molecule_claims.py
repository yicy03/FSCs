"""Judge an over-claim from what the compound can contain, not from what
was expected.

The pool sweep counted a class outside the expectation as an over-claim.
That was wrong: a chlorobenzene does contain an aromatic ring, a
tolunitrile does too, and an allyl alcohol does contain a double bond.
Those confirmations are correct.

An over-claim is a class the molecule cannot have at all - a double bond
in a plain aldehyde, a halogen in a saturated siloxane, an aromatic ring
in an alkane. That is a property of the molecule, so the test has to read
the molecule. The compound name carries its skeleton, and the names are
known, so this derives what each compound may contain from its name and
then asks whether any confirmed class is outside that.

The derivation is deliberately conservative: when the name does not make
a class impossible, the class stays possible. A compound that is only
known by a trade name is treated as able to contain anything.
"""
import csv
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))

from irana import interpret, peakfind   # noqa: E402

SAMPLES = ROOT / "tests" / "samples" / "forward"

# words in a compound name that rule a class out
EXCLUDES = [
    (r"\balkane\b|\bhexane\b|\bheptane\b|\boctane\b|\bpentane\b|\bbutane\b|"
     r"\bdecane\b|\bundecane\b|\bdodecane\b|\btridecane\b", ("aromatic", "alkene", "nitrile", "alkyne", "nitro")),
    (r"\bsiloxane\b|\bsiloxane\b|\bdisiloxane\b|\btrisiloxane\b|"
     r"\btetrasiloxane\b|\bpentasiloxane\b|\bcyclopentasiloxane\b|"
     r"\bcyclotetrasiloxane\b", ("aromatic", "alkene", "nitrile", "alkyne", "alcohol", "nitro", "carbonyl")),
    (r"\baldehyde\b|\balkanal\b|\bpropanal\b|\bpentanal\b|\bheptanal\b|"
     r"\bmethanal\b|\bformaldehyde\b|\btolualdehyde\b|"
     r"\bcyclohexanecarboxaldehyde\b|\bcarboxaldehyde\b", ("alkene", "nitrile", "alkyne")),
    (r"\bnitrile\b|\bcyanide\b|\bcarbonitrile\b|\bpropionitrile\b|\bvaleronitrile\b|"
     r"\bnonanenitrile\b|\bacetonitrile\b|\bbenzonitrile\b|"
     r"\bacrylonitrile\b|\b2-propenenitrile\b|\bphenylacetonitrile\b|"
     r"\btolunitrile\b|\bterephthalonitrile\b|\bmalononitrile\b",
     ("alcohol", "silicon")),
    (r"\balkyne\b|\bpropyne\b|\bhexyne\b|\boctyne\b|\bpentyne\b|"
     r"\bbutyne\b|\bphenylacetylene\b|\bacetylene\b", ("alcohol", "ester", "nitro")),
    (r"\bester\b|\bacetate\b|\bformate\b|\bbenzoate\b|\bpropionate\b|"
     r"\bbutyrate\b|\bisobutyrate\b|\bmyristate\b|\bstearate\b|\bolate\b|\boleate\b",
     ("ketone", "amine", "nitrile", "alkyne")),
    (r"\bketone\b|\bheptanone\b|\bhexanone\b|\bpentanone\b|\bbutanone\b|"
     r"\bcyclohexanone\b|\bcyclopentanone\b|\bdecanone\b|\boctanone\b|"
     r"\bnonanone\b|\bdecanone\b", ("ester", "acid_halide", "amine")),
    (r"\bether\b|\bdiethyl ether\b|\bdiphenyl ether\b|\bphenetole\b|"
     r"\bmorpholine\b|\btetrahydrofuran\b|\bdioxane\b", ("ester", "ketone", "acid_halide", "nitrile")),
    (r"\bamine\b|\bbutylamine\b|\bhexylamine\b|\boctylamine\b|\bheptylamine\b|"
     r"\bdiethylamine\b|\bdibutylamine\b|\btributylamine\b|\btriethylamine\b|"
     r"\bdimethylamine\b|\bmethylamine\b|\baniline\b|\bdimethylaniline\b|"
     r"\bcyclohexylamine\b|\bpropylamine\b|\bpropylenediamine\b",
     ("ester", "ketone", "nitrile", "alkyne")),
    (r"\bamide\b|\bformamide\b|\bacetamide\b|\bbutanamide\b|\bisobutyramide\b|"
     r"\bbenzamide\b|\bcaprolactam\b|\bformanilide\b|\bformyl\b|"
     r"\bnicotinamide\b|\bpalmitamide\b", ("ester", "nitrile", "alkyne", "alcohol")),
    (r"\banhydride\b|\bphthalic anhydride\b|\bmaleic anhydride\b|"
     r"\bacetic anhydride\b|\bbenzoic anhydride\b|\bnaphthalic anhydride\b|"
     r"\bbutyric anhydride\b", ("alcohol", "nitrile", "alkyne", "amine")),
    (r"\bsulfoxide\b|\bsulfone\b|\bsulphide\b|\bsulfide\b|\bthiol\b|\bdisulfide\b",
     ("nitrile", "alkyne", "alcohol", "ester")),
    (r"\bnitro\b|\bnitromethane\b|\bnitropropane\b|\bnitrotoluene\b",
     ("alkene", "nitrile", "alkyne")),
    (r"\bchloride\b|\bbromide\b|\biodide\b|\bfluoride\b|\bhalide\b",
     ("alkene", "nitrile", "alkyne", "alcohol", "ester", "silicon")),
    (r"\balcohol\b|\bbutanol\b|\bhexanol\b|\boctanol\b|\bdecanol\b|"
     r"\bethanol\b|\bmethanol\b|\bpropanol\b|\bphenol\b|\bcresol\b|"
     r"\bbenzyl alcohol\b|\bphenylethanol\b|\ballyl alcohol\b|\bethylene glycol\b|"
     r"\bpropylene glycol\b|\bglycerol\b", ("nitrile", "alkyne", "silicon", "nitro", "ester")),
    (r"\bphosph\w*\b|\bphosphate\b|\bphosphite\b", ("alkene", "nitrile", "alkyne")),
]


def composition(text):
    """Parse ##MOLFORM= into an element count dict, or None if unavailable."""
    match = re.search(r'^##MOLFORM=([^\r\n]+)', text, re.M | re.I)
    formula = ''.join(match[1].split()) if match else ''
    if not re.fullmatch(r'(?:[A-Z][a-z]?\d*)+', formula):
        return None
    atoms = {}
    for element, count in re.findall(r'([A-Z][a-z]?)(\d*)', formula):
        atoms[element] = atoms.get(element, 0) + int(count or 1)
    return atoms


def unsaturation(atoms):
    """Closed-shell ring+double-bond equivalents when all elements have standard valence."""
    if atoms is None or atoms.keys() - {'C', 'Si', 'H', 'N', 'O', 'F', 'Cl', 'Br', 'I'}:
        return None
    twice = (2 + 2 * (atoms.get('C', 0) + atoms.get('Si', 0)) + atoms.get('N', 0)
             - sum(atoms.get(element, 0) for element in ('H', 'F', 'Cl', 'Br', 'I')))
    return twice // 2 if twice >= 0 and not twice % 2 else None


def formula_impossible_classes(atoms):
    """Classes excluded purely by elemental composition and closed-shell DBE."""
    if not atoms:
        return ()
    dbe = unsaturation(atoms)
    c = atoms.get('C', 0)
    h = atoms.get('H', 0)
    n = atoms.get('N', 0)
    o = atoms.get('O', 0)
    hal = sum(atoms.get(el, 0) for el in ('F', 'Cl', 'Br', 'I'))
    out = set()
    if o < 1 or h < 1:
        out.add('alcohol')
    if o < 1:
        out.update(('ether', 'aldehyde', 'ketone', 'acid_halide', 'amide'))
    if o < 2:
        out.update(('carboxylic_acid', 'ester', 'carboxylate', 'nitro'))
    if o < 3:
        out.add('anhydride')
    if n < 1:
        out.update(('amide', 'amine', 'nitrile', 'nitro'))
    if c < 1:
        out.update(('aldehyde', 'ketone', 'carboxylic_acid', 'ester', 'anhydride',
                    'carboxylate', 'acid_halide', 'amide', 'nitrile', 'alkane', 'alkyl_halide'))
    if c < 2:
        out.update(('alkene', 'alkyne', 'ester', 'anhydride'))
    if c < 3:
        out.update(('ketone', 'aromatic'))
    if h < 1:
        out.update(('aldehyde', 'carboxylic_acid', 'alkane'))
    if hal < 1:
        out.update(('acid_halide', 'alkyl_halide'))
    if atoms.get('Si', 0) < 1:
        out.add('silicon')
    if atoms.get('S', 0) < 1:
        out.add('sulfur')
    if atoms.get('P', 0) < 1:
        out.add('phosphorus')
    if dbe is not None:
        if dbe < 1:
            out.update(('alkene', 'alkyne', 'aldehyde', 'ketone', 'carboxylic_acid',
                        'ester', 'anhydride', 'acid_halide', 'amide', 'nitrile'))
        if dbe < 2:
            out.update(('alkyne', 'anhydride', 'nitrile'))
        if dbe < 3:
            out.add('aromatic')
    return tuple(sorted(out))


def impossible_classes(name):
    """Classes the named compound cannot contain."""
    if not name:
        return ()
    low = name.lower()
    out = set()
    for pattern, classes in EXCLUDES:
        if re.search(pattern, low):
            out.update(classes)
    return tuple(out)


def pool_metadata(samples=SAMPLES):
    """Prefer curated candidate labels to pool defaults; an unlabeled manifest is metadata only."""
    pool = {}
    for path in [samples / 'POOL.tsv', samples / 'CANDIDATES.tsv', samples / 'MANIFEST.tsv',
                 *sorted(samples.glob('round*/CANDIDATES.tsv')),
                 samples / 'final' / 'CANDIDATES.tsv']:
        if not path.exists():
            continue
        with path.open(encoding='utf-8') as source:
            for row in csv.DictReader(source, delimiter='\t'):
                if not row.get('slug'):
                    continue
                meta = pool.setdefault(row['slug'], {'name': '', 'classes': []})
                meta['name'] = row.get('name') or meta['name']
                labels = [key.strip() for key in (row.get('classes') or '').split(',') if key.strip()]
                if labels:
                    meta['classes'] = labels
    return pool


def scan_pool():
    pool = pool_metadata()
    classes = sorted(interpret.expected_classes())
    for path in sorted(SAMPLES.glob('*.dx')):
        meta = pool[path.stem]
        atoms = composition(path.read_text(errors='replace'))
        res = interpret.analyze(*peakfind.load_spectrum(path), tol=6.0)
        allc = {c["class"]: c["status"] for c in
                interpret.check_expected(res.get("assignments") or [],
                                        res.get("findings") or [], classes)}
        confirmed = sorted(k for k, v in allc.items() if v == "found")
        banned = set(impossible_classes(meta["name"]))
        bad = [k for k in confirmed if k in banned]
        formula_banned = set(formula_impossible_classes(atoms))
        formula_bad = [k for k in confirmed if k in formula_banned]
        yield {"slug": path.stem, "name": meta["name"], "expect": meta["classes"],
               "confirmed": confirmed, "banned": sorted(banned), "overclaim": bad,
               "formula": atoms, "formula_banned": sorted(formula_banned),
               "formula_overclaim": formula_bad,
               'verdicts': allc, 'n_peaks': res['n_peaks'], 'n_find': len(res['findings'])}


def main():
    fields = ('slug', 'name', 'expect', 'confirmed', 'banned', 'overclaim',
              'formula', 'formula_banned', 'formula_overclaim')
    rows = [{key: row[key] for key in fields} for row in scan_pool()]
    over = [row for row in rows if row['overclaim']]
    formula_over = [row for row in rows if row['formula_overclaim']]

    print("=== over-claims judged against what the molecule can contain ===")
    print("  spectra scanned              : %d" % len(rows))
    print("  names with no exclusion      : %d" % sum(not row['banned'] for row in rows))
    print("  spectra with MOLFORM coverage: %d" % sum(bool(row['formula']) for row in rows))
    print("  spectra over-claiming (name) : %d" % len(over))
    print("  spectra over-claiming (form) : %d" % len(formula_over))
    for r in over:
        print("\n  [name] %-25s %s" % (r["slug"], r["name"]))
        print("     expect=%s  confirmed=%s" % (",".join(r["expect"]), ",".join(r["confirmed"])))
        print("     impossible here   : %s" % ",".join(r["banned"]))
    for r in formula_over:
        print("\n  [MOLFORM] %-22s %s (%s)" % (r["slug"], r["name"], r["formula"]))
        print("     expect=%s  confirmed=%s  formula_overclaim=%s" % (
            ",".join(r["expect"]), ",".join(r["confirmed"]), ",".join(r["formula_overclaim"])))
    out = SAMPLES / "molecule-claims.json"
    out.write_text(json.dumps({"rows": rows, "over": over, "formula_over": formula_over},
                              indent=1, ensure_ascii=False),
                   encoding="utf-8")
    print("\n  written: %s" % out)
    return int(not rows or bool(over) or bool(formula_over))


if __name__ == "__main__":
    raise SystemExit(main())
