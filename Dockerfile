# syntax=docker/dockerfile:1

# 依赖阶段固定运行在构建机原生架构（amd64）上，
# 通过 pip 的 --platform 参数直接下载目标架构的 wheel，
# 因此 arm64 构建不需要 QEMU 全程模拟，速度接近 amd64。
FROM --platform=$BUILDPLATFORM python:3.12-slim AS deps
ARG TARGETARCH
WORKDIR /build
COPY requirements.txt ./
RUN case "$TARGETARCH" in \
        amd64) platform=manylinux2014_x86_64 ;; \
        arm64) platform=manylinux2014_aarch64 ;; \
        *) echo "unsupported arch: $TARGETARCH" >&2; exit 1 ;; \
    esac; \
    pip install --no-cache-dir --target /build/site-packages \
        --platform "$platform" --python-version 3.12 \
        --implementation cp --only-binary=:all: \
        -r requirements.txt

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DATA_DIR=/data \
    SEED_FILE=/app/seed.xlsx \
    TZ=Asia/Shanghai

WORKDIR /app

COPY --from=deps /build/site-packages /usr/local/lib/python3.12/site-packages
COPY app ./app
COPY seed.xlsx ./seed.xlsx

VOLUME ["/data"]

EXPOSE 8000

CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
