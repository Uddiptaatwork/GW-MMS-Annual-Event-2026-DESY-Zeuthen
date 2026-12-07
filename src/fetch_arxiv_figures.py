#!/usr/bin/env python3
"""Optional helper to download open-access arXiv PDFs of landmark GW papers
for extracting additional verbatim publication figures when online.

Run from the GW_lecture_DESY directory:
    python3 src/fetch_arxiv_figures.py
"""
from __future__ import annotations

import pathlib
import time
import urllib.request

PAPERS = {
    "gw150914_prl2016": ("1602.03837", "Abbott et al. (2016), PRL 116, 061102 — GW150914 Discovery"),
    "gw170817_prl2017": ("1710.05832", "Abbott et al. (2017), PRL 119, 161101 — GW170817 BNS Merger"),
    "lvk_noise_guide_2020": ("1908.11170", "Abbott et al. (2020), CQG 37, 055002 — LIGO-Virgo Noise Guide"),
    "gwtc3_pop_2023": ("2111.03634", "Abbott et al. (2023), PRX 13, 011048 — GWTC-3 Population"),
    "nanograv15_2023": ("2306.16213", "Agazie et al. (2023), ApJL 951, L8 — NANOGrav 15-yr Hellings-Downs"),
    "peregrine_2023": ("2304.02035", "Bhardwaj et al. (2023/2024), PRD — peregrine Sequential TMNRE"),
    "dingo_is_2023": ("2210.05686", "Dax et al. (2023), PRL 130, 171403 — DINGO-IS"),
    "dingo_bns_2025": ("2407.09602", "Dax et al. (2025), Nature — DINGO-BNS"),
    "gwtc4_2025": ("2508.18082", "LVK Collaboration (2025) — GWTC-4.0 Catalog"),
}

OUT = pathlib.Path(__file__).resolve().parent / "arxiv_pdfs"


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for slug, (aid, desc) in PAPERS.items():
        dst = OUT / f"{slug}_{aid}.pdf"
        if dst.exists() and dst.stat().st_size > 10_000:
            print(f"[skip] {dst.name}")
            continue
        url = f"https://arxiv.org/pdf/{aid}.pdf"
        print(f"[fetch] {aid} ({desc}) -> {dst.name}")
        req = urllib.request.Request(url, headers={"User-Agent": "DESY-GW-Lecture-Prep/1.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            dst.write_bytes(resp.read())
        time.sleep(3.2)  # Respect arXiv rate limit (max 1 req / 3 s)
    print(f"Done. PDFs saved to {OUT}")


if __name__ == "__main__":
    main()
