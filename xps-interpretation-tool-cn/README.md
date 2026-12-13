# XPS 解析台中文版源码

`src/` 的 19 个文件复制自冻结中文 11.4.1。只有 `style.css` 与 `template.html` 的页头区别于原版；16 个 JS 模块和 `dialogs.html` 未改动。不调用英文翻译流程，也不读写英文源码目录。

从本目录运行 `python3 build.py`，在仓库根目录得到 `XPS-Interpretation.html`。也可传入自选输出路径。构建器检查恰有三个内联脚本块，并将它们按页面顺序交给 `node --check`。打开页面不需要 Python 或 Node.js。

## 复核

将 `ZH_ROOT` 指向原始冻结目录，`PLAN` 与 `RAW_DIR` 分别指向同一份 42 谱计划和原始文件；`NODE_PATH` 需能找到 `linkedom`。测试输入不随本页分发。不要在冻结目录内生成任何输出。

```sh
set -eu
out=$(mktemp -d)
for f in src/*.js src/dialogs.html; do cmp "$f" "$ZH_ROOT/$f"; done
python3 "$ZH_ROOT/build.py" "$out/reference.html"
python3 build.py "$out/release.html"
driver="$HOME/.hermes/skills/research/xps-interpretation/scripts/bench_headless.cjs"
for name in reference release; do
  node "$driver" "$out/$name.html" "$PLAN" "$RAW_DIR" "$out/$name.json"
done
python3 - "$out" <<'PY'
import json, sys
from pathlib import Path
out = Path(sys.argv[1])
before, after = [json.loads((out / (name + '.json')).read_bytes())['rows']
                 for name in ('reference', 'release')]
assert len(before) == len(after) == 42
for old, new in zip(before, after):
    assert all(old[key] == new[key] for key in ('id', 'truth', 'single', 'full', 'r2'))
PY
```

台架原始输出保存完整候选名称序列和首项等级；逐候选核对等级时，应额外记录 `evidence.hits` 中各项的 `orb` 与 `level`。实测所用 11.4.1 对照 HTML 的 SHA-256 为 `405ada2b4bc0e5fb6811dacdbfa3ba6223e601736816dc5d2e88865d05c4d053`。不要将外观相同或同名的旧构建当作 11.4.1。
