from pathlib import Path

import httpx
import pytest


async def test_real_network_is_blocked():
    """Proves the conftest guard is active: an unmocked request cannot go out."""
    async with httpx.AsyncClient() as http:
        with pytest.raises(Exception, match="network access attempted"):
            await http.get("https://api.dhan.co/v2/marketfeed/ltp")


def test_local_files_are_gitignored():
    ignored = (Path(__file__).parent.parent / ".gitignore").read_text().splitlines()
    assert {"config.local.yaml", ".env"} <= set(ignored)
