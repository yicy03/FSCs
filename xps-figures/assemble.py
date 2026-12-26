"""Build the same offline figure workspace into the two XPS editions."""
from pathlib import Path
import json, re

ROOT = Path(__file__).resolve().parent


def read(name):
    return (ROOT / name).read_text(encoding='utf-8').strip()


def assemble(page, lang):
    messages = {}
    for line in read('labels.txt').splitlines():
        if not line.strip():
            continue
        key, en, zh = line.split('|')
        assert key not in messages and en and zh, key
        messages[key] = zh if lang == 'zh' else en

    def inject(tag, before):
        nonlocal page
        if page.count(tag) != 1:
            raise ValueError(f'Expected exactly one XPS insertion point {tag}')
        page = page.replace(tag, before + tag)

    for tag, action in [('<button id="svgBtn"', 'open'), ('<button id="openReport"', 'export'),
                        ('<button data-export="data"', 'compare'), ('<button id="jTests"', 'joint')]:
        inject(tag, f'<button type="button" class="xpf-open" data-figure="{action}">{messages["open"]}</button>')
    inject('<dialog id="exportDialog"', '<dialog id="xpf" aria-labelledby="xpf-heading"></dialog>\n')
    page = page.replace('</style>', '\n'+read('figure.css')+'\n</style>', 1)
    src = '\n'.join(read(p) for p in ('codec.js', 'data.js', 'draw.js', 'workspace.js'))
    for token in re.findall(r"""\btr\(['"]([\w-]+)['"]\)""", src):
        assert token in messages, token
    script = ('\n/*\n'+read('LICENSE.txt')+'\n*/\nconst XPSFigures=(()=>{\n"use strict";\n'
              'const lang='+json.dumps(lang)+', messages='+json.dumps(messages, ensure_ascii=False)+
              ', tr=k=>messages[k]??k;\nconst codec={},fontsTTF='+read('fonts.json')+';\n'+src+'\n})();\n')
    assert '</script' not in script.lower()
    head, tail = page.rsplit('</script>', 1)
    return head+script+'</script>'+tail
