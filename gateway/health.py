"""Health checks for the unified gateway.

Performs HTTP GET probes against each upstream solver's /health endpoint
and exposes a unified /health on the gateway itself.
"""
from __future__ import annotations

import asyncio
import logging
from typing import Any, Dict

import httpx

from .config import settings
from .solver_registry import build_registry

log = logging.getLogger(__name__)


async def _probe_one(name: str, url: str, password: str) -> Dict[str, Any]:
    """Probe a single solver's /health endpoint.

    The upstream solvers' /health endpoints don't require auth — they are
    graylog-style readiness probes returning 'ok' plaintext.
    """
    try:
        async with httpx.AsyncClient(timeout=settings.health_timeout) as client:
            r = await client.get(url)
        return {
            "name": name,
            "url": url,
            "ok": r.status_code == 200 and r.text.strip() == "ok",
            "status_code": r.status_code,
            "body": r.text.strip()[:120],
        }
    except Exception as e:
        return {
            "name": name,
            "url": url,
            "ok": False,
            "status_code": 0,
            "error": f"{type(e).__name__}: {e}",
        }


async def gather_all() -> Dict[str, Any]:
    """Probe all registered solvers in parallel."""
    registry = build_registry()
    probes = [
        _probe_one(spec.name, spec.health_url(), spec.upstream_key)
        for spec in registry.values()
    ]
    results = await asyncio.gather(*probes)
    all_ok = all(p["ok"] for p in results)
    return {
        "gateway_ok": True,
        "all_solvers_ok": all_ok,
        "solvers": list(results),
    }


async def probe_blocking() -> Dict[str, Any]:
    """Synchronous wrapper for use at startup."""
    return await gather_all()
