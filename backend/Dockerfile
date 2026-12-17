FROM golang:1.22-alpine AS builder

WORKDIR /app
COPY go.mod ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /voltc-server .

FROM alpine:3.20
RUN apk add --no-cache docker-cli
COPY --from=builder /voltc-server /usr/local/bin/voltc-server
EXPOSE 8080
CMD ["/usr/local/bin/voltc-server"]
