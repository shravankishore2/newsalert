"""How good the news calls have been, counted live from the alert database.

Same rules as the event study (news/evaluate.py): a call is right if the stock's return minus the
index's has the sign we called, exact ties are left out, and a call without a price at some horizon
isn't counted at that horizon. A stock counts once per direction and trading day, so that five articles on
one story are one call, not five.

Only high-impact news is called (news/models.py), and every number here is about that, whenever it was sent, except two:
`by_strength` also scores the impacts we don't call, and `before` is every call made while all impacts were called.
"""

from __future__ import annotations

import sqlite3
from datetime import datetime
from zoneinfo import ZoneInfo

from ..news.evaluate import first_calls
from ..news.models import CALLED_SINCE, is_call
from ..replay import percentile, wilson

HORIZONS = (("15m", "abn_15m"), ("1h", "abn_1h"), ("close", "abn_close"))


def tally(rows: list[sqlite3.Row], col: str = "abn_close") -> dict:
    used = [r for r in rows if r[col]]                    # neither missing nor an exact tie
    right = sum((r["direction"] == "up") == (r[col] > 0) for r in used)
    lo, hi = wilson(right, len(used)) if used else (None, None)
    return {"n": len(used), "right": right, "ci_low": lo, "ci_high": hi}


def performance(conn: sqlite3.Connection, mode: str, names: dict[str, str], tz: str, latest: int = 8) -> dict:
    rows = conn.execute(
        """SELECT a.id, a.event_type, a.created_at, s.ticker, s.direction, s.strength, s.abn_15m, s.abn_1h, s.abn_close,
                  s.evaluated_at, COALESCE(s.t0, a.created_at) AS start
           FROM news_alert_stocks s JOIN news_alerts a ON a.id = s.news_alert_id
           WHERE a.mode = ? AND s.direction IN ('up', 'down') ORDER BY a.created_at, s.id""", (mode,)).fetchall()
    zone = ZoneInfo(tz)

    def day(r: sqlite3.Row) -> str:
        return datetime.fromtimestamp(r["start"], zone).date().isoformat()

    def once(some: list[sqlite3.Row], *also: str) -> list[sqlite3.Row]:
        return first_calls(some, lambda r: (r["ticker"], r["direction"], day(r), *(r[k] for k in also)))

    def called(r: sqlite3.Row) -> bool:
        return is_call(r["direction"], r["strength"])

    priced = [r for r in rows if any(r[col] is not None for _, col in HORIZONS)]
    counted = [r for r in priced if called(r)]
    calls = once(counted)[::-1]                              # newest first
    scored = [r for r in calls if r["abn_close"]]
    days = sorted({day(r) for r in scored})
    # High impact was chosen because it did best on the calls before the switch, so only those sent after it test the choice.
    switch = CALLED_SINCE.timestamp()
    since = [r for r in scored if r["created_at"] >= switch]
    before = once([r for r in priced if r["created_at"] < switch])

    def groups(some: list[sqlite3.Row], key: str) -> list[dict]:
        some = [r for r in some if r["abn_close"] and r[key]]
        return sorted(({"key": k, **tally([r for r in some if r[key] == k])} for k in {r[key] for r in some}),
                      key=lambda g: (-g["n"], g["key"]))

    speed = []
    for (source,) in conn.execute("SELECT DISTINCT source FROM news_alerts WHERE mode = ? ORDER BY source DESC", (mode,)):
        took = [a - p for a, p in conn.execute("SELECT created_at, published_at FROM news_alerts WHERE mode = ? AND source = ? "
                                               "AND published_at IS NOT NULL AND created_at >= published_at", (mode, source))]
        if took:
            speed.append({"source": source, "n": len(took), "half_s": percentile(took, .5), "most_s": percentile(took, .95)})

    return {"waiting": len(once([r for r in rows if r["evaluated_at"] is None and called(r)])),
            "repeats": len(counted) - len(calls),
            "days": len(days), "first_day": days[0] if days else None, "last_day": days[-1] if days else None,
            "overall": tally(scored),
            "since": {"day": CALLED_SINCE.date().isoformat(), "days": len({day(r) for r in since}), **tally(since)},
            "before": tally(before),
            "by_time": [{"key": k, **tally(calls, col)} for k, col in HORIZONS],
            "by_event": groups(scored, "event_type"),
            # each impact by itself, so that one never hides another as a repeat
            "by_strength": [{**g, "called": is_call("up", g["key"])} for g in groups(once(priced, "strength"), "strength")],
            "latest": [{"id": r["id"], "ticker": r["ticker"], "name": names.get(r["ticker"], ""), "event_type": r["event_type"],
                        "direction": r["direction"], "created_at": r["created_at"], "move": r["abn_close"],
                        "right": (r["direction"] == "up") == (r["abn_close"] > 0)} for r in scored[:latest]],
            "speed": speed}
