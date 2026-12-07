#!/usr/bin/env python3
"""Build self-contained offline interactive HTML lecture slides for DESY GW Data Analysis."""
from __future__ import annotations

import base64
import mimetypes
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent
OUT_FILE = ROOT.parent / "gw_data_analysis_desy.html"
FIG_DIR = ROOT / "figures"

JS_ORDER = [
    "plot_utils.js",
    "figures.js",
    "gw_zoo.js",
    "mf_explorer_app.js",
    "inference_explorer_app.js",
    "sbi_mechanics_app.js",
    "sbi_explorer_app.js",
    "footnotes.js",
    "plot_layout.js",
    "deck.js",
]


def inline_figures(html: str) -> tuple[str, int]:
    """Replace src="figures/<file>" with offline base64 data URIs."""
    count = 0

    def repl(match: re.Match[str]) -> str:
        nonlocal count
        fname = match.group(1)
        fpath = FIG_DIR / fname
        if not fpath.exists():
            print(f"[warn] figure not found: {fpath}", file=sys.stderr)
            return match.group(0)
        mime, _ = mimetypes.guess_type(fpath.name)
        mime = mime or "image/png"
        b64 = base64.b64encode(fpath.read_bytes()).decode("ascii")
        count += 1
        return f'src="data:{mime};base64,{b64}"'

    out = re.sub(r'src="figures/([^"]+)"', repl, html)
    return out, count


def build() -> None:
    template = (ROOT / "template.html").read_text(encoding="utf-8")
    mathjax_head = (ROOT / "vendor" / "mathjax_head.html").read_text(encoding="utf-8")
    css = (ROOT / "style.css").read_text(encoding="utf-8")

    slide_files = sorted((ROOT / "slides").glob("*.html"))
    if not slide_files:
        sys.exit("No slide files found in src/slides/")
    slides_html = "\n\n".join(
        f"<!-- {sf.name} -->\n{sf.read_text(encoding='utf-8').strip()}"
        for sf in slide_files
    )
    slides_html, fig_count = inline_figures(slides_html)

    js_blocks = []
    for name in JS_ORDER:
        js_path = ROOT / "js" / name
        if not js_path.exists():
            print(f"[warn] missing JS module: {name}", file=sys.stderr)
            continue
        code = js_path.read_text(encoding="utf-8")
        js_blocks.append(
            f"try {{\n// === {name} ===\n{code}\n}} catch (error) {{ console.error('{name}', error); }}"
        )
    scripts_js = "\n".join(js_blocks)

    html = template
    html = html.replace("<!--MATHJAX_HEAD-->", mathjax_head, 1)
    html = html.replace("/*LM_FONTS*/", "", 1)
    html = html.replace("/*STYLESHEET*/", css, 1)
    html = html.replace("<!--SLIDES-->", slides_html, 1)
    html = html.replace("/*SCRIPTS*/", scripts_js, 1)

    OUT_FILE.write_text(html, encoding="utf-8")

    # Sanity-check balanced top-level <script> / <style> tags so nothing can swallow the DOM
    n_sc_open = html.count("<script>")
    n_sc_close = html.count("</script>")
    n_st_open = html.count("<style>")
    n_st_close = html.count("</style>")
    if n_sc_open != n_sc_close or n_st_open != n_st_close:
        sys.exit(
            f"CORRUPT HTML DETECTED: <script> {n_sc_open} vs </script> {n_sc_close}, "
            f"<style> {n_st_open} vs </style> {n_st_close}"
        )

    print(
        f"Built {OUT_FILE} ({OUT_FILE.stat().st_size / 1e6:.2f} MB, "
        f"{len(slide_files)} slides, {fig_count} embedded figures, {len(js_blocks)} JS modules, "
        f"<script>={n_sc_open}/{n_sc_close}, <style>={n_st_open}/{n_st_close})"
    )


if __name__ == "__main__":
    build()
