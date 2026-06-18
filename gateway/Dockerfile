#!/usr/bin/env bash
# Unified Captcha Plugin gateway container.
FROM python:3.11-slim

# Faster rebuilds + smaller image
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# Install deps first for cache friendliness
COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# Copy source last (most mutations happen here)
COPY . /app/gateway/

EXPOSE 8888

# Module entrypoint — uses python -m so path resolution is robust
CMD ["python", "-m", "gateway.server"]
