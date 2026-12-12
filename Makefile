.PHONY: build generate test quality quality-go quality-frontend quality-release docker-test
build:
	node scripts/build.mjs
generate:
	cd backend-go && go generate ./internal/contract
	cd frontend && npm run generate
test:
	cd backend-go && go test ./...
	cd frontend && npm test
quality-go:
	cd backend-go && go vet ./... && go test ./...
	cd backend-go && go run ./cmd/eval -mode validate
quality-frontend:
	cd frontend && npm run quality:guard
quality: quality-go quality-frontend
quality-release: quality build
	cd frontend && npm run e2e
docker-test:
	node scripts/docker-acceptance.mjs
