"""Morvia zero-Node validator & production dist/ builder."""
from __future__ import annotations

import hashlib
import os
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"

TEXT_EXTS = {".html", ".css", ".js", ".ts", ".json", ".webmanifest", ".svg", ".md", ".yml"}
MOJIBAKE_MARKERS = ["Ã¼", "Ã¶", "Ã§", "Ä±", "ÄŸ", "ÅŸ", "Ãœ", "Ã–", "Ã‡", "Ä°", "Åž", "ğŸ", "â€”", "â€™", "â€œ"]
COPY_ITEMS = ["index.html", "404.html", "manifest.webmanifest", "sw.js", "icons", "src"]


def fail(msg: str) -> None:
    print(f"[ERROR] {msg}")
    sys.exit(1)


def check_utf8_and_mojibake() -> None:
    for path in ROOT.rglob("*"):
        if not path.is_file():
            continue
        if any(part in {"dist", ".git", "node_modules"} for part in path.parts):
            continue
        if path.suffix.lower() not in TEXT_EXTS:
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError as exc:
            fail(f"Invalid UTF-8 in {path.relative_to(ROOT)}: {exc}")
        if path.name == "build.py":
            continue
        for marker in MOJIBAKE_MARKERS:
            if marker in text:
                fail(f"Possible mojibake '{marker}' found in {path.relative_to(ROOT)}")
    print("[OK] UTF-8 & mojibake check passed.")


def extract_i18n_keys(js_path: Path) -> set[str]:
    text = js_path.read_text(encoding="utf-8")
    keys = set(re.findall(r"^\s*([a-zA-Z0-9_]+)\s*:", text, flags=re.MULTILINE))
    return keys


def check_i18n_parity() -> None:
    en_keys = extract_i18n_keys(ROOT / "src" / "i18n" / "en.js")
    tr_keys = extract_i18n_keys(ROOT / "src" / "i18n" / "tr.js")
    missing_in_tr = sorted(en_keys - tr_keys)
    extra_in_tr = sorted(tr_keys - en_keys)
    if missing_in_tr or extra_in_tr:
        if missing_in_tr:
            print(f"[ERROR] Keys missing in tr.js: {missing_in_tr}")
        if extra_in_tr:
            print(f"[ERROR] Extra keys in tr.js: {extra_in_tr}")
        sys.exit(1)
    print(f"[OK] i18n parity verified ({len(en_keys)} keys in EN & TR).")


def check_html_and_imports() -> None:
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    if "user-scalable=no" in html.lower() or "maximum-scale=1" in html.lower():
        fail("index.html must not lock viewport zoom (user-scalable=no / maximum-scale=1).")

    refs = re.findall(r'(?:href|src)=["\'](\./[^"\'#?]+)["\']', html)
    for ref in refs:
        target = (ROOT / ref[2:]).resolve()
        if not target.exists():
            fail(f"Missing HTML asset reference: {ref}")

    for js_file in (ROOT / "src").rglob("*.js"):
        content = js_file.read_text(encoding="utf-8")
        imports = re.findall(r'(?:import|export)\s+[^"\']*from\s+["\'](\.[^"\']+)["\']', content)
        for imp in imports:
            resolved = (js_file.parent / imp).resolve()
            if not resolved.exists():
                fail(f"Missing ES module import '{imp}' in {js_file.relative_to(ROOT)}")

    print(f"[OK] HTML links ({len(refs)}) and all ES module relative imports resolved.")


def compute_build_hash() -> str:
    h = hashlib.sha256()
    for path in sorted((ROOT / "src").rglob("*")):
        if path.is_file():
            h.update(path.relative_to(ROOT).as_posix().encode("utf-8"))
            h.update(path.read_bytes())
    h.update((ROOT / "index.html").read_bytes())
    return h.hexdigest()[:8]


def build_dist(build_hash: str) -> None:
    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir(parents=True, exist_ok=True)

    for name in COPY_ITEMS:
        src = ROOT / name
        dst = DIST / name
        if not src.exists():
            fail(f"Required build item missing: {name}")
        if src.is_dir():
            shutil.copytree(src, dst)
        else:
            shutil.copy2(src, dst)

    # Stamp dist/index.html & dist/sw.js with content hash to eliminate stale caches
    dist_html_path = DIST / "index.html"
    dist_html = dist_html_path.read_text(encoding="utf-8")
    dist_html = re.sub(
        r'((?:href|src)=["\']\./src/[^"\'?]+)(["\'])',
        rf"\1?v={build_hash}\2",
        dist_html,
    )
    dist_html_path.write_text(dist_html, encoding="utf-8")

    dist_sw_path = DIST / "sw.js"
    dist_sw = dist_sw_path.read_text(encoding="utf-8")
    dist_sw = dist_sw.replace("morvia-v1-shell", f"morvia-v1-{build_hash}")
    dist_sw_path.write_text(dist_sw, encoding="utf-8")

    total_bytes = sum(f.stat().st_size for f in DIST.rglob("*") if f.is_file())
    print(f"[OK] Built dist/ cleanly (hash={build_hash}, total={total_bytes:,} bytes).")


def main() -> None:
    check_utf8_and_mojibake()
    check_i18n_parity()
    check_html_and_imports()
    build_hash = compute_build_hash()
    build_dist(build_hash)
    print("[SUCCESS] Morvia build completed with 0 errors, 0 warnings.")


if __name__ == "__main__":
    main()
