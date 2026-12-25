"""Event study for news alerts, and its RESULTS.md section.

For each affected stock of each news alert:
- t0 = our alert time if the market is open then, else the next session open ("next open").
  We alert on the news, so returns are measured from when we could act, not from publication.
- Returns at +15 min, +1 hour and the session close after t0, each relative to NIFTY 50
  (abnormal = stock return - NIFTY return over the same interval). A horizon that would
  run past that session's close is left empty rather than stretched into the next day.
- A directional call is a hit if the abnormal return has the predicted sign. Exact zeros
  are ties and excluded. The baseline is a random up/down call, which hits 50% in
  expectation whatever the returns are, so each group's hit rate is tested against 0.5
  with an exact two-sided binomial test, alongside a Wilson 95% interval.
- One story often arrives as a filing and then as several articles. They share one price move,
  so a stock counts once per direction and trading day: the first call that has a price.
- Only high-impact news is called (models.py), so the tables are about that, as on the Model performance page.
  The impacts we don't call are scored in one table of their own.
"""

from __future__ import annotations

import math
import time
from datetime import datetime, timedelta
from typing import Callable, Iterable

from ..market import IST, MarketCalendar
from ..replay import percentile, wilson
from ..store import Store
from .models import CALLED_SINCE, is_call

PriceFn = Callable[[str, float, float], list[tuple[int, float]]]   # symbol, start (excl), end (incl)
HORIZONS = (("15m", 15 * 60), ("1h", 60 * 60))
TOL_S = 180          # a price sample must be within 3 min of the target time
CLOSE_TOL_S = 1800   # Dhan stock bars can end at 15:14, so accept a close sample up to 30 min early


def _at_or_before(prices: PriceFn, sym: str, t: float, floor: float, tol: float) -> float | None:
    pts = prices(sym, max(floor, t - tol) - 1, t)
    return pts[-1][1] if pts else None


def _first_at_or_after(prices: PriceFn, sym: str, t: float, tol: float) -> float | None:
    pts = prices(sym, t - 1, t + tol)
    return pts[0][1] if pts else None


def event_window(cal: MarketCalendar, alert_ts: float) -> tuple[float, str, float]:
    """(t0, rule, session_close) for an alert fired at alert_ts."""
    at = datetime.fromtimestamp(alert_ts, IST)
    if cal.is_open(at):
        t0, rule = alert_ts, "alert time"
    else:
        t0, rule = cal.next_open(at).timestamp(), "next open"
    _, close = cal.session(datetime.fromtimestamp(t0, IST).date())
    return t0, rule, close.timestamp()


def evaluate_stock(cal: MarketCalendar, prices: PriceFn, index: str, sym: str, alert_ts: float) -> dict:
    t0, rule, close = event_window(cal, alert_ts)
    out = {"t0": t0, "t0_rule": rule, "eval_note": None}
    if rule == "alert time":
        p0, i0 = _at_or_before(prices, sym, t0, t0 - TOL_S, TOL_S), _at_or_before(prices, index, t0, t0 - TOL_S, TOL_S)
    else:
        p0, i0 = _first_at_or_after(prices, sym, t0, TOL_S), _first_at_or_after(prices, index, t0, TOL_S)
    if p0 is None or i0 is None:
        out["eval_note"] = "no price at t0"
        return out
    targets = [(k, t0 + s) for k, s in HORIZONS if t0 + s <= close] + [("close", close - 1)]
    for key, t in targets:
        tol = CLOSE_TOL_S if key == "close" else TOL_S
        p1, i1 = _at_or_before(prices, sym, t, t0, tol), _at_or_before(prices, index, t, t0, tol)
        if p1 is None or i1 is None:
            continue
        r, ri = p1 / p0 - 1, i1 / i0 - 1
        out[f"ret_{key}"], out[f"idx_{key}"], out[f"abn_{key}"] = r, ri, r - ri
    return out


def evaluate_pending(store: Store, cal: MarketCalendar, prices: PriceFn, index: str,
                     now: float | None = None, settle_s: float = 600) -> int:
    """Evaluate stocks whose t0 session has closed (plus settle_s). Returns how many were evaluated."""
    now = time.time() if now is None else now
    rows = store.conn.execute(
        """SELECT s.id, s.ticker, a.created_at FROM news_alert_stocks s JOIN news_alerts a ON a.id = s.news_alert_id
           WHERE s.evaluated_at IS NULL""").fetchall()
    n = 0
    for sid, sym, created in rows:
        _, _, close = event_window(cal, created)
        if now < close + settle_s:
            continue
        r = evaluate_stock(cal, prices, index, sym, created)
        cols = ["t0", "t0_rule", "eval_note"] + [f"{p}_{h}" for h in ("15m", "1h", "close") for p in ("ret", "idx", "abn")]
        store.conn.execute(f"UPDATE news_alert_stocks SET {', '.join(c + '=?' for c in cols)}, evaluated_at=? WHERE id=?",
                           (*[r.get(c) for c in cols], now, sid))
        n += 1
    store.conn.commit()
    return n


# --- statistics -----------------------------------------------------------------------------

def first_calls(calls: Iterable, key: Callable) -> list:
    """Keep the first of each run of repeats. `calls` oldest first; `key` gives (ticker, direction, trading day)."""
    seen: set = set()
    return [c for c in calls if (k := key(c)) not in seen and not seen.add(k)]


def binom_two_sided(k: int, n: int, p: float = 0.5) -> float:
    """Exact two-sided binomial p-value (sum of outcomes no more likely than k)."""
    if n == 0:
        return math.nan
    # in logs: the plain coefficients stop fitting in a float at n = 1030
    logs = [math.lgamma(n + 1) - math.lgamma(i + 1) - math.lgamma(n - i + 1) + i * math.log(p) + (n - i) * math.log(1 - p)
            for i in range(n + 1)]
    return min(1.0, math.fsum(math.exp(x) for x in logs if x <= logs[k] + 1e-9))


def hit_stats(rows: list[tuple[str, float | None]]) -> dict:
    """rows: (direction, abnormal return). Ties (0.0) and missing returns are excluded."""
    usable = [(d, a) for d, a in rows if d in ("up", "down") and a is not None and a != 0]
    k = sum((d == "up") == (a > 0) for d, a in usable)
    n = len(usable)
    lo, hi = wilson(k, n)
    return {"n": n, "hits": k, "rate": k / n if n else math.nan, "ci": (lo, hi), "p": binom_two_sided(k, n),
            "ties": sum(1 for d, a in rows if d in ("up", "down") and a == 0),
            "missing": sum(1 for d, a in rows if d in ("up", "down") and a is None),
            "no_direction": sum(1 for d, _ in rows if d not in ("up", "down"))}


def render_news_results(store: Store, *, generated: datetime, min_n: int = 30, mode: str = "live") -> str:
    rows = store.conn.execute(
        """SELECT a.event_type, s.relation, s.direction, s.abn_15m, s.abn_1h, s.abn_close, a.source, s.evaluated_at,
                  s.ticker, COALESCE(s.t0, a.created_at), s.strength, a.created_at
           FROM news_alert_stocks s JOIN news_alerts a ON a.id = s.news_alert_id WHERE a.mode = ?
           ORDER BY a.created_at, s.id""", (mode,)).fetchall()
    alerts = store.conn.execute("SELECT created_at, published_at, source FROM news_alerts WHERE mode=?", (mode,)).fetchall()
    items = store.conn.execute("SELECT COUNT(*), MIN(fetched_at), MAX(fetched_at) FROM news_items").fetchone()
    by_status = dict(store.conn.execute("SELECT status, COUNT(*) FROM news_items GROUP BY status").fetchall())
    evaluated = [r for r in rows if r[7] is not None]
    priced = [r for r in evaluated if r[2] and any(x is not None for x in r[3:6])]

    def once(some: list, *also: int) -> list:
        return first_calls(some, lambda r: (r[8], r[2], datetime.fromtimestamp(r[9], IST).date(), *(r[i] for i in also)))

    counted = [r for r in priced if is_call(r[2], r[10])]
    calls = once(counted)
    before = once([r for r in priced if r[11] < CALLED_SINCE.timestamp()])
    switched = f"{CALLED_SINCE.day} {CALLED_SINCE:%B %Y}"

    def fmt_rng(a, b):
        f = lambda t: datetime.fromtimestamp(t, IST).strftime("%Y-%m-%d %H:%M IST")
        return f"{f(a)} to {f(b)}" if a else "no data"

    L = ["## News-driven alerts (event study)", "",
         f"Generated {generated.strftime('%Y-%m-%d %H:%M UTC')} by `python -m newsalert evaluate-news`. "
         "Only measured values are reported; groups with fewer than "
         f"{min_n} usable calls are marked **too few** and shouldn't be read as evidence.", "",
         "### Data", "",
         f"- News items archived: {items[0]:,} ({fmt_rng(items[1], items[2])})"
         + ("; " + ", ".join(f"{k} {v:,}" for k, v in sorted(by_status.items())) if by_status else ""),
         f"- News alerts: {len(alerts):,}; affected-stock rows: {len(rows):,}; evaluated (session closed): {len(evaluated):,}",
         "- Prices: live Dhan LTP samples (60 s) recorded by live mode; NIFTY 50 as the benchmark.", "",
         "### Method", "",
         "- **Start (t0):** our alert time if the market was open, otherwise the next session open "
         "(news published outside market hours is measured from the next open).",
         "- **Returns:** stock minus NIFTY 50 over t0→+15 min, t0→+1 h and t0→that session's close. "
         "Horizons that would run past the close are left empty.",
         f"- **Calls:** since {switched} only high-impact news gets an up or down call; before that every impact did. "
         "Unless a table says otherwise it counts high impact only, whenever it was sent.",
         "- **Hit:** the abnormal return has the predicted sign. Ties excluded. Calls without a direction "
         "(most rule-classified NSE filings) are counted but not scored.",
         "- **Repeats:** a stock counts once per direction and trading day (the first call), because later articles "
         f"on the same story share its price move. {len(counted) - len(calls):,} high-impact repeats left out. By impact, a "
         "stock counts once for each impact too, so those rows can add up to more than the row for every impact.",
         "- **Baseline:** a random up/down call hits 50% in expectation, so each hit rate is tested against 50% "
         "(exact two-sided binomial test) with a Wilson 95% CI.", ""]

    def table(title: str, groups: list[tuple[str, list]]) -> None:
        L.extend([f"### {title}", "", "| Group | Horizon | n | Hit rate (95% CI) | vs 50% random (p) | Note |",
                  "|---|---|---:|---|---:|---|"])
        any_row = False
        for name, grp in groups:
            for hz, col in (("+15 min", 3), ("+1 h", 4), ("close", 5)):
                st = hit_stats([(r[2], r[col]) for r in grp])
                if st["n"] == 0 and not grp:
                    continue
                any_row = True
                if st["n"] == 0:
                    L.append(f"| {name} | {hz} | 0 | — | — | no scored calls |")
                    continue
                note = "**too few**" if st["n"] < min_n else ""
                L.append(f"| {name} | {hz} | {st['n']} | {st['rate']:.1%} ({st['ci'][0]:.1%}–{st['ci'][1]:.1%}) "
                         f"| {st['p']:.3f} | {note} |")
        if not any_row:
            # the page shows only the method while nothing at all is scored, and goes by these words (Performance.tsx)
            L.append(f"| — | — | 0 | — | — | {'none yet' if priced else 'no evaluated alerts yet'} |")
        L.append("")

    table("Direction hit rate: all", [("High impact, the only calls we make now", calls),
                                      (f"Every impact, as called until {switched}", before)])
    by_impact = once(priced, 10)                 # each impact by itself, so that one never hides another as a repeat
    table("Direction hit rate by impact (medium and low are no longer called)",
          [(k.capitalize(), [r for r in by_impact if r[10] == k]) for k in ("high", "medium", "low")])
    types = sorted({r[0] for r in calls})
    table("Direction hit rate by event type (high impact)", [(t, [r for r in calls if r[0] == t]) for t in types])
    table("Direction hit rate by relation (high impact)",
          [("Direct", [r for r in calls if r[1] == "direct"]),
           ("Second-order (competitor/supplier/customer/peer)", [r for r in calls if r[1] != "direct"])])

    L.extend(["### Latency: publication to our alert", "",
              "| Source | n | p50 | p95 | Note |", "|---|---:|---:|---:|---|"])
    for src in sorted({a[2] for a in alerts}) or ["—"]:
        lat = [a[0] - a[1] for a in alerts if a[2] == src and a[1] is not None]
        if not lat:
            L.append(f"| {src} | 0 | — | — | no alerts yet |")
            continue
        neg = sum(1 for x in lat if x < 0)
        note = ("**too few**" if len(lat) < min_n else "") + (f" {neg} negative (feed time ahead of ours)" if neg else "")
        fm = lambda s: f"{s / 60:.1f} min" if s < 3600 else f"{s / 3600:.1f} h"
        L.append(f"| {src} | {len(lat)} | {fm(percentile(lat, .5))} | {fm(percentile(lat, .95))} | {note.strip()} |")
    L.extend(["", "Latency includes the feed poll interval (default 3 min) and, for BusinessLine, "
              "Gemini classification and any wait for free-tier quota. Items already older than 2 hours "
              "when first seen are archived without alerting, so they don't appear here.", ""])
    return "\n".join(L)
