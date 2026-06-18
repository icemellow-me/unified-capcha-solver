"""Unified Captcha Plugin — Gateway configuration loader.

Reads settings from environment variables (with .env file fallback).
No real API keys ever live in this file — only env var references.
"""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

# Load .env from project root if present (no-op if missing)
_PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(_PROJECT_ROOT / ".env", override=False)


def _require(key: str, default: str | None = None) -> str:
    """Read an env var. If default is None and key is missing, raise."""
    val = os.environ.get(key, default)
    if val is None:
        raise RuntimeError(
            f"Required env var {key!r} is not set. "
            f"Check your .env file (see .env.example)."
        )
    return val


def _int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or raw == "":
        return default
    try:
        return int(raw)
    except ValueError:
        raise RuntimeError(f"Env var {name!r} must be an integer, got {raw!r}")


class Settings:
    """Runtime config for the unified gateway."""

    # ----- Gateway service -----
    host: str = os.environ.get("GATEWAY_HOST", "0.0.0.0")
    port: int = _int("GATEWAY_PORT", 8888)
    gateway_api_key: str = _require(
        "GATEWAY_API_KEY",
        # Default only for local dev — refuses to start if `crud-key`
        default="change-me-to-a-strong-secret",
    )

    # ----- Upstream reCAPTCHA solver -----
    recaptcha_url: str = os.environ.get(
        "RECAPTCHA_SOLVER_URL", "http://172.17.0.2:8866"
    )
    recaptcha_key: str = _require(
        "RECAPTCHA_UPSTREAM_KEY",
        # Default only for local dev — produces visible auth errors upstream
        default="replace-with-recaptcha-solver-key",
    )

    # ----- Upstream Turnstile solver -----
    turnstile_url: str = os.environ.get(
        "TURNSTILE_SOLVER_URL", "http://172.17.0.2:8877"
    )
    turnstile_key: str = _require(
        "TURNSTILE_UPSTREAM_KEY",
        default="replace-with-turnstile-solver-key",
    )

    # ----- Timeouts -----
    upstream_timeout: float = float(os.environ.get("UPSTREAM_HTTP_TIMEOUT", "30"))
    health_timeout: float = float(os.environ.get("HEALTH_CHECK_TIMEOUT", "5"))


settings = Settings()
