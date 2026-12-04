# syntax=docker/dockerfile:1
FROM debian:bookworm-slim AS base.stage

# legacy "ENV key value" with the value on continuation lines
ENV BUILD_DEPS \
		autoconf \
		dpkg-dev \
		make
ENV APP_HOME /srv/app
LABEL description A small sample image

ARG APP_VERSION=1.2.3 \
    APP_CHANNEL \
    APP_BUILD_DATE=

ENV LANG=C.UTF-8 \
    # the port the sample server listens on
    PORT=8080 \

    LOG_LEVEL=info

RUN set -eux; \
	apt-get update; \
	apt-get install -y --no-install-recommends $BUILD_DEPS; \
	[ -z "$APP_CHANNEL" ] || echo "channel: $APP_CHANNEL"; \
	rm -rf /var/lib/apt/lists/*

RUN [ -d "$APP_HOME" ] || mkdir -p "$APP_HOME"

USER "$APP_UID"
WORKDIR $APP_HOME
CMD ["sample-server", "--port", "8080"]
