.PHONY: help install lint typecheck import-lint alembic-heads test test-integration frontend-build frontend-test frontend-a11y docker-build ci up down logs migrate seed-metadata dev-api dev-web

help:
	@echo "Aperture targets:"
	@echo "  make install           - sync backend (uv) and frontend (pnpm) deps"
	@echo "  make lint              - lint backend + frontend"
	@echo "  make typecheck         - mypy + tsc"
	@echo "  make import-lint       - import-linter contracts"
	@echo "  make alembic-heads     - single Alembic head gate"
	@echo "  make test              - unit tests (no Postgres required)"
	@echo "  make test-integration  - Postgres integration (compose/CI db)"
	@echo "  make frontend-build    - Next.js production build"
	@echo "  make frontend-a11y     - axe scan shell (needs prior frontend-build)"
	@echo "  make docker-build      - build backend Docker image"
	@echo "  make ci                - full local parity with GitHub CI jobs"
	@echo "  make up                - docker compose up --build -d"
	@echo "  make down              - docker compose down"
	@echo "  make logs              - docker compose logs -f"
	@echo "  make migrate           - alembic upgrade head"
	@echo "  make seed-metadata     - offline fixture seed for catalog (no TMDb key)"
	@echo "  make dev-api           - FastAPI on host (needs DATABASE_URL / Compose db)"
	@echo "  make dev-web           - run Next.js locally"

install:
	cd backend && uv sync --all-extras
	cd frontend && pnpm install

lint:
	cd backend && uv run ruff check app tests scripts migrations
	cd backend && uv run ruff format --check app tests scripts migrations
	cd frontend && pnpm lint
	cd frontend && pnpm format:check

typecheck:
	cd backend && uv run mypy app
	cd frontend && pnpm exec tsc --noEmit

import-lint:
	cd backend && uv run lint-imports

alembic-heads:
	cd backend && uv run python scripts/check_alembic_heads.py

test:
	cd backend && uv run pytest -m 'not integration'

test-integration:
	@if [ -x /usr/local/sbin/aperture-branch-env.py ]; then \
	  python3 /usr/local/sbin/aperture-branch-env.py ensure-test-db; \
	  cd backend && DATABASE_URL=postgresql+asyncpg://aperture:aperture@localhost:5432/aperture_test REDIS_URL=redis://127.0.0.1:6379/15 uv run pytest -m integration; \
	else \
	  cd backend && uv run pytest -m integration; \
	fi

frontend-build:
	cd frontend && API_URL=http://localhost:8000 NEXT_PUBLIC_API_URL=http://localhost:8000 pnpm build

frontend-test:
	cd frontend && pnpm test

frontend-a11y:
	cd frontend && pnpm exec playwright install chromium
	cd frontend && pnpm a11y

docker-build:
	docker build -f backend/docker/Dockerfile -t aperture-api:local backend

# Mirrors required GitHub checks: Backend + Frontend + Docker (integration needs Postgres).
ci: lint typecheck import-lint alembic-heads test test-integration frontend-test frontend-build frontend-a11y docker-build

dev-api:
	cd backend && uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

dev-web:
	@set -a; \
	  [ -f .env ] && . ./.env; \
	  set +a; \
	  export API_URL="$${API_URL:-$${NEXT_PUBLIC_API_URL:-http://localhost:8000}}"; \
	  export NEXT_PUBLIC_API_URL="$${NEXT_PUBLIC_API_URL:-http://localhost:8000}"; \
	  cd frontend && pnpm dev

up:
	docker compose up --build -d

down:
	docker compose down

logs:
	docker compose logs -f

migrate:
	cd backend && uv run alembic upgrade head

seed-metadata:
	cd backend && uv run python -m app.metadata.cli seed --source fixtures
