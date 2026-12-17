FROM alpine:3.20

# Install TinyCC, GCC, musl-dev, and all pre-installed C utility & scientific libraries
RUN apk add --no-cache \
    tcc \
    tcc-dev \
    gcc \
    g++ \
    musl-dev \
    binutils \
    make \
    ncurses-dev \
    zlib-dev \
    gmp-dev \
    sqlite-dev \
    gsl-dev \
    opencl-headers \
    ocl-icd-dev \
    libgomp \
    coreutils

# Ensure tcc can find musl headers cleanly and create unprivileged workspace
RUN mkdir -p /workspace && chown 65534:65534 /workspace

# Default to unprivileged nobody user
USER 65534:65534
WORKDIR /workspace

CMD ["/bin/sh"]
