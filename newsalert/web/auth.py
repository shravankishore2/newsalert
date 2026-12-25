"""Single-user password login with an HMAC-signed session cookie.

The password comes from DASHBOARD_PASSWORD. Sessions are signed with DASHBOARD_SECRET, so logins
survive a restart; without it, with a per-process random key, so restarting the server logs everyone out.
Logouts are remembered in memory only: after a restart, a logged-out cookie works again until it expires.
Failed logins are throttled.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from collections import deque
from typing import Callable

COOKIE = "newsalert_session"


class SessionSigner:
    def __init__(self, key: bytes | None = None, ttl_s: float = 12 * 3600,
                 clock: Callable[[], float] = time.time):
        self.key = key or secrets.token_bytes(32)
        self.ttl_s, self.clock = ttl_s, clock
        self._revoked: dict[str, float] = {}     # logged-out payload -> its expiry

    def _mac(self, payload: bytes) -> str:
        return base64.urlsafe_b64encode(hmac.new(self.key, payload, hashlib.sha256).digest()).decode().rstrip("=")

    def issue(self) -> str:
        payload = base64.urlsafe_b64encode(json.dumps(
            {"exp": self.clock() + self.ttl_s, "n": secrets.token_hex(8)}).encode()).decode().rstrip("=")
        return f"{payload}.{self._mac(payload.encode())}"

    def _expiry(self, cookie: str | None) -> float | None:
        """When a genuine, unexpired, not-logged-out cookie expires; None for anything else."""
        if not cookie or not cookie.isascii() or cookie.count(".") != 1:
            return None
        payload, mac = cookie.split(".")
        if not hmac.compare_digest(mac, self._mac(payload.encode())) or payload in self._revoked:
            return None
        try:
            exp = float(json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))["exp"])
        except (ValueError, KeyError, TypeError):
            return None
        return exp if exp > self.clock() else None

    def valid(self, cookie: str | None) -> bool:
        return self._expiry(cookie) is not None

    def revoke(self, cookie: str | None) -> None:
        """Log a session out on the server, so a copy of its cookie stops working too."""
        exp = self._expiry(cookie)
        if exp is not None:
            now = self.clock()
            self._revoked = {p: e for p, e in self._revoked.items() if e > now}
            self._revoked[cookie.split(".")[0]] = exp


class PasswordCheck:
    """Constant-time password comparison with a lockout after repeated failures.

    The short lockout is per client, so someone guessing can't lock the owner out from another
    address. `max_total` failures an hour across all clients stops guessing from many addresses, but
    only for addresses that have failed recently and haven't logged in: otherwise two addresses at the
    per-client limit could keep that cap full and the owner locked out for as long as they liked.
    """

    def __init__(self, password: str, max_failures: int = 5, window_s: float = 300,
                 lockout_s: float = 60, clock: Callable[[], float] = time.time,
                 max_total: int = 300, total_window_s: float = 3600):
        if not password:
            raise ValueError("DASHBOARD_PASSWORD is empty")
        self._digest = hashlib.sha256(password.encode()).digest()
        self.max_failures, self.window_s, self.lockout_s, self.clock = max_failures, window_s, lockout_s, clock
        self.max_total, self.total_window_s = max_total, total_window_s
        self._failures: dict[str, list[float]] = {}
        self._locked_until: dict[str, float] = {}
        self._all: deque[float] = deque(maxlen=max_total)      # latest failures from anyone
        self._failed: dict[str, float] = {}                    # client -> its latest failure, within total_window_s
        self._trusted: set[str] = set()                        # clients that have logged in since the server started

    def locked_for(self, who: str = "") -> float:
        now = self.clock()
        wait = self._locked_until.get(who, 0.0) - now
        failed_lately = now - self._failed.get(who, now - self.total_window_s) < self.total_window_s
        if len(self._all) == self.max_total and failed_lately and who not in self._trusted:
            wait = max(wait, self._all[0] + self.total_window_s - now)
        return max(0.0, wait)

    def check(self, attempt: str, who: str = "") -> bool:
        if self.locked_for(who) > 0:
            return False
        ok = hmac.compare_digest(hashlib.sha256(attempt.encode("utf-8", "surrogatepass")).digest(), self._digest)
        now = self.clock()
        if ok:
            self._failures.pop(who, None)
            if len(self._trusted) < 1000:
                self._trusted.add(who)
            return True
        self._all.append(now)
        self._failed = {w: t for w, t in self._failed.items() if now - t < self.total_window_s}
        self._failed[who] = now
        # forget clients with nothing recent, so these can't grow without limit
        self._failures = {w: ts for w, ts in self._failures.items() if now - ts[-1] < self.window_s}
        self._locked_until = {w: t for w, t in self._locked_until.items() if t > now}
        recent = [t for t in self._failures.get(who, []) if now - t < self.window_s] + [now]
        if len(recent) >= self.max_failures:
            self._locked_until[who] = now + self.lockout_s
            self._failures.pop(who, None)
        else:
            self._failures[who] = recent
        return False
