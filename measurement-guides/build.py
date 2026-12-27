"""Rebuild the self-contained guide in each public tool, preserving the app bytes."""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
GROUPS = {
    'JV-Interpretation': ('J–V', 'jv jvt'),
    'EQE-Interpretation': ('EQE', 'eqe eqet'),
    'JV-EQE-Studio': ('J–V × EQE', 'joint jointt'),
    'XRD-Interpretation': ('XRD', 'xrd gix edxrd'),
    'GIWAXS-Interpretation': ('GIWAXS', 'gi az'),
    'PL-EL-Interpretation': ('PL · EL', 'pl trpl el plqy'),
    'XPS-Interpretation': ('XPS', 'survey core'),
    'IR-Raman-Interpretation': ('IR · Raman', 'ir raman'),
    'NMR-Interpretation': ('NMR', 'nmr qnmr nmr2'),
}
GROUPS['IR-Interpretation'] = GROUPS['IR-Raman-Interpretation']
LABELS = {
    'zh': '测试导读|返回工具|测量原理|样品要求|擅长获取的信息|能力边界|建议如何验证|原理示意 · 非实测数据|暂停|播放|重播|动画进度|选择测试方法',
    'en': 'Measurement guide|Back to tool|How it works|Sample requirements|What it measures best|Limits of interpretation|How to check|Illustration · No measured data|Pause|Play|Replay|Animation progress|Select a method'
}
START, END = '<!-- FSCs measurement guide -->', '<!-- /FSCs measurement guide -->'

def read(name):
    return (HERE / name).read_text(encoding='utf-8')

def embed(page, key, language):
    title, topics = GROUPS[key]
    data = {}
    for lang in (LABELS if key.startswith('IR-') else [language]):
        rows = [line.split('|') for line in read(lang + '.txt').splitlines()]
        assert all(len(row) == 12 and all(row) for row in rows)
        index = {row[0]: row for row in rows}
        assert len(rows) == len(index) == 22
        data[lang] = [LABELS[lang].split('|'), [index[t] for t in topics.split()]]
    config = json.dumps([title, language, data, read('guide.css')], ensure_ascii=False)
    script = '(()=>{\n"use strict";\nconst [tool,initial,db,css]=' + config + ';\n'
    script += read('scene.js') + '\n' + read('guide.js') + '\n})();'
    assert '</script' not in script.lower()
    block = START + '\n<script>\n' + script + '\n</script>\n' + END
    if START in page:
        assert page.count(START) == page.count(END) == 1
        return page.partition(START)[0] + block + page.partition(END)[2]
    before, body, after = page.rpartition('</body>')
    assert body
    return before + block + '\n' + body + after

if __name__ == '__main__':
    for key in GROUPS:
        for lang, suffix in [('zh',''),('en','-EN')]:
            path = HERE.parent / (key + suffix + '.html')
            original = path.read_bytes().decode()
            updated = embed(original, key, lang)
            if updated != original:
                path.write_bytes(updated.encode())
                print(path.name)
