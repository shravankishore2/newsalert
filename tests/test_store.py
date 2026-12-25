"""Price tables: stored by stock and time, and the one-off rebuild of older databases."""

import sqlite3
import time
from types import SimpleNamespace

import pytest

from newsalert.__main__ import cmd_evaluate_news
from newsalert.config import load_config
from newsalert.store import Store

OLD_LAYOUT = """
CREATE TABLE quotes (symbol TEXT NOT NULL, ts INTEGER NOT NULL, price REAL NOT NULL, PRIMARY KEY (symbol, ts));
CREATE TABLE bars (symbol TEXT NOT NULL, ts INTEGER NOT NULL, close REAL NOT NULL, PRIMARY KEY (symbol, ts));
CREATE INDEX bars_ts ON bars(ts);
"""


def test_new_databases_store_prices_by_stock_and_time(tmp_path):
    s = Store(tmp_path / "a.db")
    assert s.clustered("quotes") and s.clustered("bars") and s.clustered("nope") is None
    assert s.cluster_prices("quotes") is None                       # nothing to do


def test_cluster_prices_rebuilds_an_old_database_without_losing_rows(tmp_path):
    db = tmp_path / "old.db"
    c = sqlite3.connect(db)
    c.executescript(OLD_LAYOUT)
    rows = [(f"S{i % 7}", 1_790_000_000 + 60 * i, 100 + i / 10) for i in range(2000)]   # arrival order, interleaved
    c.executemany("INSERT INTO quotes VALUES (?,?,?)", rows)
    c.executemany("INSERT INTO bars VALUES (?,?,?)", rows)
    c.commit()
    c.close()
    s = Store(db)                                                    # opening keeps the old tables as they are
    assert s.clustered("quotes") is False and s.clustered("bars") is False
    before = s.prices_between("quotes", "S3", 0, 2**40)
    assert s.cluster_prices("quotes") == 2000 and s.cluster_prices("bars") == 2000
    assert s.clustered("quotes") and s.clustered("bars")
    assert s.prices_between("quotes", "S3", 0, 2**40) == before
    assert sorted(s.conn.execute("SELECT symbol, ts, price FROM quotes")) == sorted(rows)
    assert s.conn.execute("SELECT name FROM sqlite_master WHERE name='bars_ts'").fetchone()     # index kept
    assert s.cluster_prices("quotes") is None                       # second run: already done
    s.insert_quote("S1", 1, 5.0)
    s.insert_bars([("S1", 1, 5.0)])
    assert s.prices_between("quotes", "S1", 0, 2) == [(1, 5.0)]


@pytest.mark.parametrize("old_layout", [True, False])
def test_nightly_evaluate_deletes_only_prices_past_the_limit(tmp_path, old_layout, capsys):
    db, now = tmp_path / "a.db", int(time.time())
    if old_layout:
        c = sqlite3.connect(db)
        c.executescript(OLD_LAYOUT)
        c.close()
    s = Store(db)
    s.insert_quotes([(sym, now - d * 86400, 1.0) for sym in ("A", "B", "C") for d in (200, 121, 119, 1)])
    s.insert_bars([("A", now - 200 * 86400, 1.0)])                   # the replay archive is never touched
    cfg = {**load_config(), "db_path": str(db)}
    args = SimpleNamespace(out=str(tmp_path / "R.md"), min_sample=1)
    assert cfg["quotes_keep_days"] == 120
    cmd_evaluate_news(args, {**cfg, "quotes_keep_days": 0})          # 0: keep everything
    assert s.conn.execute("SELECT count(*) FROM quotes").fetchone()[0] == 12
    with pytest.raises(SystemExit):                                  # a slip like "1" must not empty the table
        cmd_evaluate_news(args, {**cfg, "quotes_keep_days": 1})
    cmd_evaluate_news(args, cfg)
    assert "deleted 6 live prices" in capsys.readouterr().out
    left = s.conn.execute("SELECT symbol, ts FROM quotes ORDER BY symbol, ts").fetchall()
    assert left == [(sym, now - d * 86400) for sym in ("A", "B", "C") for d in (119, 1)]
    assert s.conn.execute("SELECT count(*) FROM bars").fetchone()[0] == 1
