"""Where things live, so the same script runs on the main PC and on the render PC (see docs/pc-remoto.md).

    REPO    the Barullo checkout this package belongs to (Z:/home/ddev/www/barullo or D:/Barullo)
    RENDER  heavy render output, outside the repo (C:/Users/Veintiuno/barullo-render or D:/barullo-render)
    HDRI    shared HDRI library inside RENDER

Both can be overridden with the BARULLO_RENDER / BARULLO_HDRI environment variables.
"""
import os
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]          # .../tools/blender-pipeline/barullo_pipeline/paths.py

_RENDER_CANDIDATES = (Path("C:/Users/Veintiuno/barullo-render"), Path("D:/barullo-render"))


def _render_dir():
    if os.environ.get("BARULLO_RENDER"):
        return Path(os.environ["BARULLO_RENDER"])
    for p in _RENDER_CANDIDATES:
        if p.exists():
            return p
    return _RENDER_CANDIDATES[0]


RENDER = _render_dir()
HDRI = Path(os.environ["BARULLO_HDRI"]) if os.environ.get("BARULLO_HDRI") else RENDER / "hdri"
