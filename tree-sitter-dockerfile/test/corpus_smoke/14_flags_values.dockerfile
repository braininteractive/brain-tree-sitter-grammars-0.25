FROM alpine:3.20 AS build
COPY --link --chmod=755 build.sh /usr/local/bin/build.sh
COPY --parents src/a/b.txt /work/ 
RUN --mount=type=cache,target=/root/.cache --mount=type=secret,id=token,required \
    build.sh --out /out

FROM alpine:3.20
ENV PATH=$PATH:"/opt/sample/bin" CC="$PREFIX"gcc
LABEL org.example.authors=['Sample Team'] org.example.title="sample"
ENV STAMP="$(date)" WIN_DIR=C:\\sample\\bin
VOLUME [ /data ]
VOLUME ["/logs", "/cache"]
RUN grep -oP "v\K[0-9]+" /etc/versions | sed 's/a\=b/c/' > /tmp/v
HEALTHCHECK --interval=30s CMD [ -f /tmp/v ] || exit 1
ENTRYPOINT ["/usr/local/bin/build.sh"]
