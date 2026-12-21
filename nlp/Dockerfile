# Keep the Python version in step with nlp/.python-version, and uv with
# the setup-uv version in .github/workflows/pipeline.yml.
FROM docker.io/library/python:3.13.18-slim-trixie AS build
COPY --from=ghcr.io/astral-sh/uv:0.14.0 /uv /usr/local/bin/uv
WORKDIR /app
# Use the image's Python, so the virtual environment works in the runtime stage.
# The model wheel is a locked dependency, so it is installed here, never at runtime.
ENV UV_PYTHON_DOWNLOADS=never \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --locked --no-dev --no-install-project

FROM docker.io/library/python:3.13.18-slim-trixie
LABEL org.opencontainers.image.source="https://github.com/mucsi96/film-tracker"
LABEL org.opencontainers.image.licenses="PolyForm-Noncommercial-1.0.0"
WORKDIR /app
# The root filesystem is read-only: no bytecode is written at runtime, it was compiled at build.
ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
COPY --from=build /app/.venv /app/.venv
COPY app.py lemmas.py sentences.py ./
EXPOSE 8080
USER 65532:65532
ENTRYPOINT ["python", "app.py"]
