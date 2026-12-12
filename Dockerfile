# Pin published multi-platform manifests; refresh digests deliberately on update.
FROM node:22-bookworm-slim@sha256:de170b39439eb0e5a3444ad7d60b015614a381e10fecae2e30ec9e735122f38d AS ui
WORKDIR /source/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
COPY backend-go/internal/examples/samples.json /source/backend-go/internal/examples/samples.json
RUN npm run build

FROM golang:1.26-bookworm@sha256:5f68ec6805843bd3981a951ffada82a26a0bd2631045c8f7dba483fa868f5ec5 AS server
ARG GOPROXY=https://proxy.golang.org,direct
WORKDIR /source/backend-go
COPY backend-go/go.mod backend-go/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY backend-go/ ./
COPY --from=ui /source/frontend/dist ./cmd/server/web/dist
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /specspar ./cmd/server

FROM server AS verification
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    go vet ./... && go test ./... && \
    go test -race ./internal/rehearsal ./internal/rehearsalhttp ./internal/infrastructure/sqlite ./internal/infrastructure/privatefiles

FROM server AS protocol-fixture-build
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go build -trimpath -o /protocol-fixture ./cmd/testprovider

# Explicit test-only target; never included in the production image.
FROM debian:bookworm-slim@sha256:7ff6ba31527b9e336162fa061746c366c4b2032f4d2cff2078bea43f78efe3f8 AS protocol-fixture
COPY --from=protocol-fixture-build /protocol-fixture /usr/local/bin/protocol-fixture
USER 10001:10001
ENTRYPOINT ["protocol-fixture"]

FROM debian:bookworm-slim@sha256:7ff6ba31527b9e336162fa061746c366c4b2032f4d2cff2078bea43f78efe3f8 AS production
COPY --from=server /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
RUN groupadd -g 10001 studio && useradd -r -u 10001 -g studio studio \
    && mkdir /data && chown studio:studio /data
COPY --from=server /specspar /usr/local/bin/specspar
USER studio
ENV STUDIO_DATA_DIR=/data
EXPOSE 8787
VOLUME /data
ENTRYPOINT ["specspar"]
CMD ["-listen", "0.0.0.0:8787"]
