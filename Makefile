.PHONY: run test test-backend test-frontend build-backend build-frontend

run:
	docker compose up --build

test: test-backend test-frontend

test-backend:
	cd backend && ./mvnw test

test-frontend:
	cd frontend && npm test

build-backend:
	cd backend && ./mvnw -DskipTests package

build-frontend:
	cd frontend && npm run build
