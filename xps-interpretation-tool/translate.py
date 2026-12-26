"""Localize exact source tokens; refuse partial dictionaries and in-place inputs."""
import argparse
import json
import re
import subprocess
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
HAN = re.compile(r'[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]')
PUNCT = re.compile('[，。；：、（）【】！？《》“”]')
HTML = re.compile(r'<!--.*?-->|<[^>]+>|[^<]+', re.S)
ATTRIBUTE = re.compile(r'''=\s*(["'])(.*?)\1''', re.S)


def inventory(source):
    files = sorted(source.glob('*.js'))
    units = json.loads(subprocess.check_output(['node', ROOT/'tokenize.cjs', *files], text=True))
    for path in sorted([*files, *source.glob('*.html'), *source.glob('*.css')]):
        text = path.read_text(encoding='utf-8')
        spans = units.get(str(path), [])
        if path.suffix == '.html':
            for token in HTML.finditer(text):
                if token[0].startswith('<'):
                    for attr in ATTRIBUTE.finditer(token[0]):
                        spans.append((token.start()+attr.start(2), token.start()+attr.end(2), 'attribute'))
                else:
                    spans.append((*token.span(), 'text'))
        if path.suffix == '.css':
            spans.extend((item.start(1), item.end(1), 'comment') for item in re.finditer(r'/\*(.*?)\*/', text, re.S))
        yield path, text, [(start, end, kind) for start, end, kind in sorted(spans)
                           if HAN.search(text[start:end]) or PUNCT.search(text[start:end])]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='unmodified Chinese 12.0 src directory')
    args = parser.parse_args()
    source = args.source.resolve(strict=True)
    destination = ROOT/'src'
    if source == destination.resolve() or not (source/'template.html').is_file():
        parser.error('Supply the upstream source directory, not the English output.')
    if not (source/'compare12.js').is_file() or '<div class="version">12.0</div>' not in (source/'template.html').read_text(encoding='utf-8'):
        parser.error('Use the Chinese 12.0 sources including compare12.js.')
    dictionary = json.loads((ROOT/'i18n/zh_en.json').read_text(encoding='utf-8'))
    # Parse the three closed sets of sample options from the same source snapshot.
    # Older projects store the source labels. Free-text fields must be kept verbatim.
    focus = (source/'focus.js').read_text(encoding='utf-8')
    aliases = {}
    for field in ('Matrix', 'Electrical', 'Process'):
        values = re.search(r'^  '+field+r':\[([^\]]+)\]', focus, re.M)
        if values is None:
            parser.error('Study categories have changed. Check the input source.')
        choices = re.findall(r"'([^']+)'", values[1])
        if not choices or any(key not in dictionary for key in choices):
            parser.error('Missing study choices for '+field)
        aliases[field] = choices
    missing, hits, pending = Counter(), Counter(), {}
    for path, text, spans in inventory(source):
        for start, end, kind in reversed(spans):
            original = text[start:end]
            if original not in dictionary:
                missing[original] += 1
                continue
            hits[original] += 1
            text = text[:start]+dictionary[original]+text[end:]
        pending[path.name] = text
    print(f'{len(hits)}/{len(hits)+len(missing)} distinct keys; {sum(hits.values())} hits; '
          f'{sum(missing.values())} unmatched occurrences ({len(missing)} distinct)')
    if missing:
        raise SystemExit(json.dumps(missing, ensure_ascii=False, indent=2))
    for name, text in pending.items():
        if HAN.search(text):
            raise SystemExit(f'Unrecognized Han outside dictionary tokens in {name}')
    for name, text in pending.items():
        if name == 'style.css':
            continue
        if name == 'focus.js':
            original = 'function normalizeStudy(input={}){'
            text = text.replace(original, '// Recognize the closed-choice labels stored in Chinese projects.\n'
                                'const originalStudyLabels='+json.dumps(aliases, ensure_ascii=True)+';\n'+original)
            guard = "    if(typeof v!=='string'||v.length>2000"
            text = text.replace(guard, """    const originalIndex=originalStudyLabels[field]?.indexOf(v)??-1;
    if(originalIndex>=0)v=groups[field][originalIndex];
"""+guard)
        if name == 'series.js':
            text = text.replace("'Baseline sample'+", "'Baseline sample · '+")
            text = text.replace("keys.length+' samples</h3>", "keys.length+(keys.length===1?' sample':' samples')+'</h3>")
            text = text.replace("return parts.join('');", "return parts.map(part=>part.trim()).join(' ');")
        if name == 'compare12.js':
            # The reference can be any measured scan, including a sample within a series.
            text = text.replace("'Baseline sample'", "'Reference'")
            text = text.replace("lines.length+'Spectrum'", "lines.length+'-spectra'")
            text = text.replace("matched.length+' peak pairs.", "matched.length+(matched.length===1?' peak pair':' peak pairs')+'.")
        if name in ('focus.js', 'app.js'):
            text = text.replace(',first?.level,', ',evidenceLabels11[first?.level],')
        if name == 'app.js':
            text = text.replace("rows.length+' Group</h3>", "rows.length+(rows.length===1?' component':' components')+'</h3>")
            text = text.replace("s.initial.length+' Group'", "s.initial.length+(s.initial.length===1?' component':' components')")
            text = text.replace("{none:'None',linear:'Linear',shirley:'Shirley'}[t.actualBg]+'Background'",
                                "{none:'No background',linear:'Linear background',shirley:'Shirley background'}[t.actualBg]")
        if name in ('report.js', 'app.js'):
            for label in ('Background', 'Local peak'):
                text = text.replace(f"n.includes('{label}')", f"n.toLowerCase().includes('{label.lower()}')")
        if name == 'report.js':
            text = text.replace('lang="zh-CN"', 'lang="en"').replace("'zh-CN'", "'en-US'")
            for old, new in {'#20394a':'#1f2933','#077970':'#660874','#cbdcdf':'#e6e1ec',
                             '#12665e':'#660874','#526979':'#6b7280','#07685d':'#660874',
                             '#e0f2ef':'#f3e8ff','#d6e5e6':'#e6e1ec','#08786d':'#660874',
                             '#eaf6f4':'#f3e8ff','#14564f':'#660874','#dfe9ed':'#e6e1ec',
                             '#415f70':'#1f2933','#f0f6f7':'#f6f4f9','#08746b':'#660874',
                             '#158276':'#660874'}.items():
                text = text.replace(old, new)
        if name == 'template.html':
            text = text.replace('lang="zh-CN"', 'lang="en"')
            start = text.index('<header>')
            end = text.index('<div class="actions">', start)
            text = text[:start]+'''<header><div class="wrap top header">
  <h1 class="ts-name">XPS Interpretation</h1>
  <div class="sub-title">Photoelectron Spectroscopy · Workbench</div>
  <div class="attrib">Tsinghua University, Solar Energy Conversion and Storage Lab</div>
  <div class="version">12.0</div>
  '''+text[end:]
        text = re.sub(r'[ \t]+$', '', text, flags=re.M).rstrip()+'\n'
        (destination/name).write_text(text, encoding='utf-8')


if __name__ == '__main__':
    main()
