"""Run the tracked JS sources with a fresh KB template in temporary storage."""
import atexit
from functools import lru_cache
import os
from pathlib import Path
import shutil
import tempfile

import pytest
import make_browser_build

ROOT = Path(__file__).resolve().parents[1]


@lru_cache(maxsize=1)
def runtime_env():
    if shutil.which("node") is None:
        pytest.skip("node is not installed")
    directory = tempfile.TemporaryDirectory(prefix="irana-js-tests-")
    atexit.register(directory.cleanup)
    path = Path(directory.name) / "IRANA-KB.js"
    path.write_text(make_browser_build.render_engine())
    return {**os.environ, "IRANA_TEST_KB": str(path)}


def parity_script():
    # Keep the tracked harness intact; replace only its source-loading paths.
    source = (ROOT / "build/parity_harness.js").read_text()
    source = source.replace('path.resolve(__dirname, "..")', 'process.cwd()')
    return source.replace('load("build/IRANA-KB.js");',
        'vm.runInThisContext(fs.readFileSync(process.env.IRANA_TEST_KB, "utf8"));')
