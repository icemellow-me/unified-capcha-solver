"""Unified Captcha Plugin — Gateway server (FastAPI).

Routes:
  GET  /                     → human-readable root
  GET  /health               → aggregated health (gateway + every solver)
  POST /<solver>/in.php      → submit captcha, returns task_id
  GET  /<solver>/res.php     → poll for solved token

The route prefix matches the solver name from the registry. This lets the
Chrome extension use the same 2captcha-compatible path shape it already
knows (`/in.php` + `/res.php`), just namespaced per solver.

DO NOT add business logic here — keep it a thin proxy.
"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from typing import Any, Dict, Optional

import httpx
from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse, PlainTextResponse

from .config import settings
from .health import gather_all
from .solver_registry import SolverSpec, build_registry, get_solver, list_solvers

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s :: %(message)s",
)
log = logging.getLogger("unified-captcha-gateway")


# ---------- shared httpx client ----------

_client: Optional[httpx.AsyncClient] = None


def get_client() -> httpx.AsyncClient:
    """Return the shared httpx client (lazy init)."""
    global _client
    if _client is None:
        _client = httpx.AsyncClient(
            timeout=settings.upstream_timeout,
            follow_redirects=True,
        )
    return _client


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Open + close the httpx client used to talk to upstream solvers."""
    global _client
    _client = httpx.AsyncClient(
        timeout=settings.upstream_timeout, follow_redirects=True
    )
    log.info(
        "Gateway starting — %d solver(s) registered: %s",
        len(list_solvers()),
        ", ".join(s.name for s in list_solvers()),
    )
    try:
        yield
    finally:
        await _client.aclose()


app = FastAPI(
    title="Unified Captcha Plugin Gateway",
    description="Proxies 2captcha-compatible requests to upstream solvers",
    version="1.0.0",
    lifespan=lifespan,
)


# ---------- helpers ----------

def check_gateway_auth(request: Request) -> Optional[Response]:
    """Validate `request.query_params.get('key')` against `settings.gateway_api_key`.

    Returns an error Response if unauthorized, None otherwise.
    """
    provided = request.query_params.get("key")
    expected = settings.gateway_api_key
    if not expected or expected == "change-me-to-a-strong-secret":
        # Refuse to operate with placeholder keys.
        return PlainTextResponse(
            "ERROR_GATEWAY_KEY_NOT_CONFIGURED: set GATEWAY_API_KEY in .env",
            status_code=503,
        )
    if provided != expected:
        return PlainTextResponse("ERROR_WRONG_GATEWAY_KEY", status_code=401)
    return None


async def proxy_submit(spec: SolverSpec, body: bytes, content_type: str, key: str) -> Response:
    """Forward a captcha submission upstream."""
    client = get_client()
    try:
        r = await client.post(
            spec.submit_url(),
            content=body,
            headers={"content-type": content_type},
        )
    except httpx.RequestError as e:
        log.error("submit upstream error %s :: %s", spec.name, e)
        return PlainTextResponse(
            f"ERROR_GATEWAY_UPSTREAM_UNREACHABLE: {e}",
            status_code=502,
        )

    log.info("submit %s → %d %s", spec.name, r.status_code, r.text[:60])
    return Response(
        content=r.content,
        status_code=r.status_code,
        media_type=r.headers.get("content-type", "text/plain"),
    )


async def proxy_result(spec: SolverSpec, key: str, task_id: str) -> Response:
    """Forward a captcha result poll upstream."""
    client = get_client()
    try:
        r = await client.get(
            spec.result_url(task_id),
            params={"key": key, "action": "get"},
        )
    except httpx.RequestError as e:
        log.error("result upstream error %s :: %s", spec.name, e)
        return PlainTextResponse(
            f"ERROR_GATEWAY_UPSTREAM_UNREACHABLE: {e}",
            status_code=502,
        )

    log.info("result %s task=%s → %d %s", spec.name, task_id, r.status_code, r.text[:60])
    return Response(
        content=r.content,
        status_code=r.status_code,
        media_type=r.headers.get("content-type", "text/plain"),
    )


# ---------- routes ----------

@app.get("/", response_class=JSONResponse)
async def root() -> Dict[str, Any]:
    """Human-readable root, useful for `curl` debugging."""
    return {
        "service": "unified-captcha-plugin-gateway",
        "version": app.version,
        "solvers": [
            {
                "name": s.name,
                "display": s.display,
                "submit": f"/{s.name}{s.submit_path}",
                "result": f"/{s.name}{s.result_path}",
                "health": f"/health ({s.name})",
            }
            for s in list_solvers()
        ],
        "docs": "/docs (Swagger UI)",
    }


@app.get("/health", response_class=JSONResponse)
async def health() -> Dict[str, Any]:
    """Aggregated readiness — checks every solver up front."""
    return await gather_all()


@app.post("/{solver_name}/in.php", response_class=Response)
async def solve_submit(solver_name: str, request: Request) -> Response:
    """Submit a captcha for any registered solver."""
    spec = get_solver(solver_name)
    if spec is None:
        return PlainTextResponse(
            f"ERROR_UNKNOWN_SOLVER: {solver_name!r}. "
            f"Known: {[s.name for s in list_solvers()]}",
            status_code=404,
        )
    auth_err = check_gateway_auth(request)
    if auth_err is not None:
        return auth_err

    body = await request.body()
    ct = request.headers.get("content-type", "application/x-www-form-urlencoded")
    provided_key = request.query_params.get("key", "")
    return await proxy_submit(spec, body, ct, provided_key)


@app.get("/{solver_name}/res.php", response_class=Response)
async def solve_result(solver_name: str, request: Request) -> Response:
    """Poll for a captcha result."""
    spec = get_solver(solver_name)
    if spec is None:
        return PlainTextResponse(
            f"ERROR_UNKNOWN_SOLVER: {solver_name!r}",
            status_code=404,
        )
    auth_err = check_gateway_auth(request)
    if auth_err is not None:
        return auth_err

    task_id = request.query_params.get("id", request.query_params.get("task_id", ""))
    if not task_id:
        return PlainTextResponse("ERROR_NO_TASK_ID", status_code=400)
    provided_key = request.query_params.get("key", "")
    return await proxy_result(spec, provided_key, task_id)


def main() -> None:
    """Entrypoint for `python -m gateway.server`."""
    import uvicorn
    uvicorn.run(
        "gateway.server:app",
        host=settings.host,
        port=settings.port,
        reload=False,
        log_level="info",
    )


if __name__ == "__main__":
    main()
