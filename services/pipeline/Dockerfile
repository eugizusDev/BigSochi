# syntax=docker/dockerfile:1.7
#
# Multi-stage build for the BigSochi pipeline worker (Python 3.13 + uv).
#
# Stage order:
#   builder - install deps into an isolated .venv, compile bytecode
#   runner  - slim runtime image, non-root, no build tooling
#
# Why ghcr.io/astral-sh/uv for the builder:
#   The official Astral image has uv pre-installed on Python 3.13 bookworm-slim,
#   removing the need to install uv manually or trust a curl | sh invocation.

# -- STAGE 1: builder ---------------------------------------------------------
FROM ghcr.io/astral-sh/uv:python3.13-bookworm-slim AS builder

WORKDIR /app

# UV_LINK_MODE=copy: uv defaults to hard-linking packages from its cache into
# the venv. Docker overlay filesystems are on different devices, so hard-linking
# across layers fails. Copy mode avoids the cross-device link error.
#
# UV_COMPILE_BYTECODE=1: compile .py to .pyc during install for faster cold starts.
#
# UV_PYTHON_DOWNLOADS=never: use the Python provided by the base image only.
# Downloading a separate Python interpreter inside Docker wastes bandwidth and
# creates a version drift risk.
ENV UV_LINK_MODE=copy \
    UV_COMPILE_BYTECODE=1 \
    UV_PYTHON_DOWNLOADS=never

# Step 1: install third-party dependencies without the project source.
# This layer is cached as long as pyproject.toml and uv.lock do not change,
# even when application source files change.
RUN --mount=type=cache,target=/root/.cache/uv \
    --mount=type=bind,source=uv.lock,target=uv.lock \
    --mount=type=bind,source=pyproject.toml,target=pyproject.toml \
    uv sync --frozen --no-dev --no-install-project

# Step 2: copy source and install the project itself.
# Separated from step 1 so a source-only change does not re-download packages.
COPY pyproject.toml uv.lock ./
COPY pipeline ./pipeline

RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev

# -- STAGE 2: runner ----------------------------------------------------------
FROM python:3.13-slim AS runner

WORKDIR /app

# Non-root user for least-privilege runtime.
# -g 0 assigns the root group so volume mounts with default gid=0 are readable.
RUN useradd -r -u 1001 -g 0 appuser

# Copy only the virtualenv - no uv binary needed at runtime.
# The venv is self-contained: all binaries are inside .venv/bin.
COPY --from=builder --chown=appuser:root /app/.venv /app/.venv

# Copy application source.
COPY --from=builder --chown=appuser:root /app/pipeline ./pipeline

# Activate the venv by prepending its bin/ to PATH.
# This is safer than running `source activate` which is shell-specific.
ENV PATH="/app/.venv/bin:$PATH"

# Runtime config is injected via environment variables.
# DATABASE_URL is required - the worker validates it at startup via pydantic.
# OPENAI_API_KEY / ANTHROPIC_API_KEY are set only in the compose profile
# that enables LLM features (not in the default idle worker mode).

USER appuser

# Idle by default; compose can override to run `python -m pipeline.etl.seed`.
CMD ["python", "-m", "pipeline.worker"]
