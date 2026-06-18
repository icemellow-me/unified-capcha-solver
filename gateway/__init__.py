"""Package init — exposes the build_registry helper for external callers."""
from .solver_registry import SolverSpec, build_registry, list_solvers, get_solver  # noqa: F401
