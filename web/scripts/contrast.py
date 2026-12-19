"""WCAG contrast audit for QuantRadar's colour tokens (light + dark), read from web/src/index.css.

Text pairs must reach 4.5:1 (AA, normal text). Control outlines, chart lines and focus rings must reach
3:1 against the page (WCAG 1.4.11, non-text contrast).
Run: python3 web/scripts/contrast.py   (exit code 1 if anything fails)
"""
import re
import sys
from pathlib import Path

css = Path(__file__).resolve().parents[1].joinpath("src/index.css").read_text()


def block(pattern: str) -> dict:
    m = re.search(pattern, css, re.S)
    return dict(re.findall(r"--([\w-]+):\s*(#[0-9a-fA-F]{6})", m.group(1))) if m else {}


light = block(r":root \{(.*?)\n\}")
light.update({k: v for k, v in (block(r":root \{(.*?)\n\}")).items()})
dark = dict(light)
dark.update(block(r':root\[data-theme="dark"\] \{(.*?)\n\}'))


def rgb(h):
    return [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]


def lum(h):
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in rgb(h)]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def ratio(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


TEXT = [
    # (text token, background token, where)
    *[(t, b, "body/secondary/muted text") for t in ("text-primary", "text-secondary", "text-muted") for b in ("bg", "surface-2", "card")],
    *[(t, "fresh", "text on a newly arrived alert") for t in ("text-primary", "text-secondary", "text-muted", "link", "pos", "neg")],
    ("pos", "bg", "Positive heading, up moves"), ("neg", "bg", "Negative heading, down moves"), ("neu", "bg", "Neutral heading"),
    *[(t, "card", "on an alert card") for t in ("pos", "neg", "neu", "link")],
    ("link", "bg", "links"), ("link", "surface-2", "links on hover fill"), ("error", "bg", "error messages"),
    ("accent-ink", "accent-strong", "filled button"), ("series-1", "bg", "stock label on the chart"),
    ("mast-ink", "mast", "masthead"), ("mast-soft", "mast", "masthead, unselected"), ("turmeric", "mast", "system warning"),
    ("turmeric-ink", "turmeric", "replay strip, system problem, log in button"),
]
# Non-text marks that carry meaning on their own: control outlines, chart lines, focus rings.
BORDERS = [("border-strong", "bg"), ("series-1", "bg"), ("series-2", "bg"), ("alert-line", "bg"), ("focus", "bg")]

fails = 0
for mode, t in (("light", light), ("dark", dark)):
    print(f"== {mode}")
    rows = []
    for fg, bg, where in TEXT:
        rows.append((where, f"{fg} on {bg}", ratio(t[fg], t[bg]), 4.5))
    for b, page in BORDERS:
        rows.append(("mark vs page", f"{b} vs {page}", ratio(t[b], t[page]), 3.0))
    for where, pair, r, need in rows:
        ok = r >= need
        fails += not ok
        print(f"  {'PASS' if ok else 'FAIL'} {r:5.2f}:1 (need {need}) {pair:44s} {where}")
print("FAILURES:", fails)
sys.exit(1 if fails else 0)
