"""Solver registry — maps upstream solver endpoints to gateway routes.

Each solver has:
  - upstream_url:        base URL of the running solver (incl. port)
  - upstream_key:        API key the upstream solver accepts
  - submit_path:         endpoint path for POST /in.php-style submit
  - result_path:         endpoint path for GET /res.php-style poll
  - result_query_name:   query parameter name on the result endpoint ('id')

The registry is intentionally a list of dicts, not classes — simplicity beats
premature abstraction here. Each solver mirrors the existing 2captcha-compatible
contract we already proved works in `recaptcha-v2-solver` and `turnstile-solver`.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional

from .config import settings


@dataclass(frozen=True)
class SolverSpec:
    """Single upstream solver's wire-format description."""

    name: str
    display: str
    upstream_url: str
    upstream_key: str
    submit_path: str = "/in.php"     # 2captcha-compatible submit endpoint
    result_path: str = "/res.php"    # 2captcha-compatible poll endpoint
    result_query_name: str = "id"    # task-id query parameter on /res.php
    health_path: str = "/health"     # healthcheck reach probe

    def submit_url(self) -> str:
        return f"{self.upstream_url}{self.submit_path}"

    def result_url(self, task_id: str) -> str:
        return f"{self.upstream_url}{self.result_path}?{self.result_query_name}={task_id}"

    def health_url(self) -> str:
        return f"{self.upstream_url}{self.health_path}"


def build_registry() -> Dict[str, SolverSpec]:
    """Build the solver registry from loaded settings."""
    return {
        "recaptcha": SolverSpec(
            name="recaptcha",
            display="reCAPTCHA v2 (AI solver)",
            upstream_url=settings.recaptcha_url,
            upstream_key=settings.recaptcha_key,
        ),
        "turnstile": SolverSpec(
            name="turnstile",
            display="Cloudflare Turnstile + JS Challenge",
            upstream_url=settings.turnstile_url,
            upstream_key=settings.turnstile_key,
        ),
    }


def get_solver(name: str) -> Optional[SolverSpec]:
    """Look up a solver by name, or None if not registered."""
    return build_registry().get(name)


def list_solvers() -> List[SolverSpec]:
    return list(build_registry().values())
