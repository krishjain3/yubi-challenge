.PHONY: help run stop clean logs
.DEFAULT_GOAL := help

ifeq ($(OS),Windows_NT)
  CHECK_DOCKER = powershell -NoProfile -Command "if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Write-Error 'Docker CLI not found. Install Docker Desktop: winget install -e --id Docker.DockerDesktop'; exit 1 }; docker info *> $$null; if ($$LASTEXITCODE -ne 0) { Write-Error 'Docker engine is not running. Start Docker Desktop and wait until Engine is running.'; exit 1 }"
else
  CHECK_DOCKER = sh -c 'command -v docker >/dev/null 2>&1 || { echo "ERROR: Docker CLI not found. Please install Docker."; exit 1; }; docker info >/dev/null 2>&1 || { echo "ERROR: Docker daemon is not running. Start Docker and retry."; exit 1; }'
endif

help: ## Show available VoiceGuard AI commands
	@echo "VoiceGuard AI - Available Make Targets:"
	@echo "  make run    - Build images, start PostgreSQL/Redis/Backend/Frontend, and run automatic sample evaluation"
	@echo "  make stop   - Stop all running VoiceGuard Docker Compose services (preserves DB volume)"
	@echo "  make clean  - Stop services and remove containers and volumes (RESETS persisted PostgreSQL data)"
	@echo "  make logs   - Stream logs from all VoiceGuard Docker Compose services"
	@echo "  make help   - Show this help message"

run: ## Build and start all services and execute sample evaluation end-to-end
	@$(CHECK_DOCKER)
	@echo "Starting VoiceGuard AI end-to-end via Docker Compose..."
	docker compose up --build

stop: ## Stop VoiceGuard AI Docker Compose services cleanly
	@$(CHECK_DOCKER)
	docker compose down

clean: ## Stop services and remove project containers and database volumes (resets data)
	@$(CHECK_DOCKER)
	@echo "Removing VoiceGuard containers and persisted PostgreSQL volume..."
	docker compose down -v --remove-orphans

logs: ## Stream Docker Compose logs
	@$(CHECK_DOCKER)
	docker compose logs -f
