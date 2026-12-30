# Stage 1: Build binary Rust release
FROM rust:1.85-bookworm AS builder

WORKDIR /app
COPY Cargo.toml Cargo.lock* ./
COPY src ./src
COPY migrations ./migrations

RUN cargo build --release --locked || cargo build --release

# Stage 2: Runtime Debian slim non-root
FROM debian:bookworm-slim AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --shell /usr/sbin/nologin velora

WORKDIR /app
COPY --from=builder /app/target/release/velora-gov-server /usr/local/bin/velora-gov-server
COPY --from=builder /app/migrations /app/migrations

RUN chown -R velora:velora /app
USER velora

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8080/health || exit 1

ENTRYPOINT ["/usr/local/bin/velora-gov-server"]
