.PHONY: run test test-backend test-frontend benchmark build-frontend

run:
	docker compose up --build

test: test-backend test-frontend

test-backend:
	backend/.venv/Scripts/pytest.exe tests/backend -v

test-frontend:
	cd frontend && npm test

benchmark:
	backend/.venv/Scripts/python.exe benchmarks/benchmark.py 500

build-frontend:
	cd frontend && npm run build
