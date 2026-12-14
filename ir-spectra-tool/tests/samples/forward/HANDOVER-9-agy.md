# Handover 9 (AGY -> Codex)

## Status at Freeze
- **Hold-out untouched**: Neither `~/irana-holdout/` nor `~/irana-holdout-sealed/` was read, listed, or scored during Round 9 or the follow-up.
- **Historical freeze preserved**: `tests/known_limits.py` and all files under `tests/samples/forward/round1`..`round8` and `final/` are unmodified (`irana/knowledge.py` is also clean with zero diff vs `HEAD`).
- **Browser bundle synced**: [`build/IRANA-KB.js`](file:///Users/chenyiyi/ir-spectra-analyzer/build/IRANA-KB.js) and [`build/irana-kb.json`](file:///Users/chenyiyi/ir-spectra-analyzer/build/irana-kb.json) match [`irana/knowledge.py`](file:///Users/chenyiyi/ir-spectra-analyzer/irana/knowledge.py); Python/JS parity passes (`418/418` in `test_js_parity.py`, `26/26` in `parity_on_real_spectra.py`, plus `test_r9_python_javascript_parity` in `test_forward_r9.py`).

## What Changed & Key Takeaways
1. **D1 (`sulfonyl_pair` false positive on `fb_4_hydroxybenzaldehyde`)**: Tightened `sulfonyl_pair.rules[0]` with `dominant_in_region: [1000, 1400]` (no formula gate or name blacklist at inference). `fb_4_hydroxybenzaldehyde` drops `sulfur` `found` -> `band` (`0` sulfur findings) while true sulfones/sulfonamides remain confirmed (`fb_dibutyl_sulfone`, `fb_diphenyl_sulfone`, `dimethyl_sulfone`, `benzenesulfonamide`).
2. **D2 (`fb_butyric_anhydride` & anhydride series vs acyl halides)**: Added a 3-band corroborated open-chain anhydride rule (`[1810, 1855] + [1740, 1770] + [1000, 1135]`, `dominant_in_region: [1650, 1900]`) rather than lowering the global `0.50` floor to `0.49`, and widened cyclic 3-band anhydride to `[1840, 1875] + [1760, 1815] + [1200, 1300]` (`min_separation: 35`, removed brittle `no_overtone`, aligned `acid_halide` `exclude_signature`). All `9` tested anhydrides across `forward`/`blind`/`dev` confirm; all `10` acyl-halide controls stay unconfirmed.
3. **D3 (Structural wording & measurable audit)**:
   - Fixed `para` (`exclude_significant` `0.15`), `1,2,4-trisubstituted` (`tolerance: 0`, `support: [[900, 865]]`, `0.15`, `stronger_primary: true`), `1,3,5-trisubstituted` (`tolerance: 0`, `support: [[700, 675]]`, `0.15`), ortho/para interference filtering against weak `< 680` shoulders (`fb_2_chlorotoluene` -> `ortho`), `nitro_class` + `aromatic_nitro_context` gating (`fb_4_nitroanisole` -> `aromatic nitro`), and `hybridisation` `high` requiring `confirmed_unsat` (`fb_caprolactam`, `fb_2_butyne` -> `low`).
   - Added [`tests/samples/forward/STRUCTURAL-AUDIT.tsv`](file:///Users/chenyiyi/ir-spectra-analyzer/tests/samples/forward/STRUCTURAL-AUDIT.tsv) and [`tests/sweep_structural_wording.py`](file:///Users/chenyiyi/ir-spectra-analyzer/tests/sweep_structural_wording.py) (`87` audited, `29/38` substitution matches with `9` pinned mismatches listed below, `7/7` nitro-attachment matches / `0` mismatches, `33/33` saturated hybridisation clean / `0` high mismatches, `0/17` mismatches on `final/`, exits non-zero on any regression).
4. **D4 (Symmetric internal alkyne boundary)**: Kept `fb_2_butyne` at `overlapped`; updated `expected_classes["alkyne"]["needs"]` to document the Raman requirement and IR-inactive symmetric `C#C` limit.
5. **D5 (`fb_octamethyltrisiloxane` clipping)**: Diagnosed `T=0.0` clipping (`1251.96-1255.71`, `214.63-225.86 cm^-1`) floored to `A=5.0`, compressing unclipped bands. Added `'transmission clipping'` `[advisory]` finding in Python and JS without relaxing silicon floors (`fb_decamethyltetrasiloxane` stays `silicon = found`).
6. **Follow-up hygiene & regression gates**:
   - **Scoring formula (`irana/knowledge.py`)**: Reverted the leftover undocumented scoring edit in [`irana/knowledge.py`](file:///Users/chenyiyi/ir-spectra-analyzer/irana/knowledge.py#L197-L198) back to `(1 - 0.75 * centrality ** 1.5) * (1.0 + (width / 60.0) ** 1.5) * 100` (`git diff irana/knowledge.py` empty). Pool stays `96/185` with `0` over-claims.
   - **Development set & positive-control regression check ([`tests/check_dev_set.py`](file:///Users/chenyiyi/ir-spectra-analyzer/tests/check_dev_set.py))**: Upgraded to exit non-zero on any regression from the `8/31` `dev/` confirmed baseline, any `MOLFORM`/name over-claim on `dev/`, any false confirmation on `dev/` acyl-halide/dianhydride guards, any failure on `15` positive-control spectra (`16/16` confirmed across `alcohol`, `alkene`, `alkyne`, `aldehyde`, `ketone`, `ester`, `carboxylic_acid`, `amide`, `amine`, `ether`, `nitro`, `silicon`, `sulfur`, and open-chain `anhydride`), or any wording regression (`test_dev_set_and_wording_regression_gate` in `tests/test_forward_r9.py` also runs it).
   - **NIST entry provenance notes in [`tests/samples/forward/POOL.tsv`](file:///Users/chenyiyi/ir-spectra-analyzer/tests/samples/forward/POOL.tsv)**: Recorded the exact repo copy metadata for `fb_1_chloronaphthalene` (`C90131` / CAS `90-13-1`, `Index=0` gas 880pt `MSDC-IR`), `fb_caprolactam` (CAS `105-60-2` / `C105602`, `COBLENTZ NO. 9872` / `cob9872` 4230pt `CCl4`/`CS2` solution, fetched in `abcf01eb` without a `MANIFEST.tsv` `index`), and `fb_phthalic_anhydride` (`C85449` / CAS `85-44-9`, `Index=0` gas 880pt `MSDC-IR`; `round3/` holds `Index=1` split mull), noting that the hold-out copies are distinct NIST entries with different hashes.

## Known Remaining Limits / Open Items for Codex Blind Review
- **9 substitution mismatches in `STRUCTURAL-AUDIT.tsv`** (deferred conservatively):
  - `fb_1_chloronaphthalene`, `fb_naphthalic_anhydride` (bicyclic rings matched as benzene `ortho` / `1,2,3-trisubstituted`),
  - `fb_4_nitrobenzoic_acid`, `fb_p_toluoyl_chloride`, `fb_m_nitrotoluene`, `fb_o_tolunitrile` (`1,2,3-trisubstituted` via COO/ring fingerprint in `750-810` + `705-745`),
  - `fb_4_nitrotoluene` (`ortho` `[735, 770]` stronger than `840` `para`),
  - `fb_benzyl_chloride` (`meta` `high` via `C-Cl` near `698`),
  - `fb_3_nitrophthalic_anhydride` (`monosubstituted` `high`).
- **`fb_2_chlorobenzoyl_chloride` on `dev/`**: Dropping the buggy `1,3,5-trisubstituted` (`646 + 874`) fixed its substitution wording (`ortho`), moving `aromatic` from `found` -> `possible` because its `v19` ring stretch (`1466`) is below `1480-1525` (`CH2` overlap and `blind3/2_ethynylpyridine` Round 8 boundary). Overall `dev/` improved `6/31 -> 8/31`.
- **Thin `dev/` classes (`19` spectra)**: Do not tune `amine` (`0/1`), `nitro` (`0/1`), `carboxylic_acid` (`0/1`), `phosphorus` (`0/1`), or `ether` (`0/3`) on `dev/` without hold-out feedback; run custodian scoring on `~/irana-holdout/` next.

## Verification Snapshot
- `pytest` (main suite, `--ignore=tests/test_server_expect.py`): `765 passed, 1 xfailed, 240 subtests passed` (`exit 0`)
- `pytest tests/test_server_expect.py`: `4 passed, 7 subtests passed` (`exit 0`)
- `tests/check_dev_set.py`: `19` dev spectra, `8 / 31` confirmed (baseline >= 8), `0` dev regressions, `0` dev over-claims, `16 / 16` positive controls confirmed, `29 / 38` substitution (`9` known mismatches), `7 / 7` nitro attachment, `33 / 33` saturated hybridisation clean, `0` wording regressions (`exit 0`)
- `tests/sweep_forward_pool.py`: `130` scanned, `96 / 185` confirmed, `0` unlisted found, `0` impossible (name), `0` MOLFORM over-claims (`exit 0`)
- `tests/sweep_molecule_claims.py`: `130` scanned, `0` name over-claims, `0` form over-claims (`exit 0`)
- `tests/sweep_high_confidence.py`: `high unclassified: 140; unassessed: 1`, `0` contradictions, `0/130` affected, `0` errors (`exit 0`)
- `tests/sweep_structural_wording.py`: `87` audited, `29 / 38` substitution (`9` known mismatches), `7 / 7` nitro attachment (`0` mismatches), `33 / 33` saturated hybridisation clean (`0` false high), `0` regressions (`exit 0`)
- `tests/test_js_parity.py`: `418 checks, 0 failures` (`exit 0`)
- `tests/parity_on_real_spectra.py`: `26 / 26` identical structural findings (`exit 0`)
- `tests/final_account.py --sets nist blind blind2 blind3 forward`: `ALL 195 found (266/376, 70.7%)`, `0` false HIGH claims (`exit 0`)
