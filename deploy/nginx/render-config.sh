#!/bin/sh
set -eu

: "${ANALYTICS_TLS_ENABLED:=false}"
: "${ANALYTICS_SSL_DIR:=/etc/letsencrypt/live/acs.fixfibra.net.br}"
: "${ANALYTICS_SSL_CERT_FILE:=fullchain.pem}"
: "${ANALYTICS_SSL_KEY_FILE:=privkey.pem}"
: "${ANALYTICS_SERVER_NAME:=_}"
: "${ANALYTICS_UPSTREAM_HOST:=172.17.0.1}"
: "${ANALYTICS_API_PORT:=3085}"

case "$ANALYTICS_API_PORT" in
  ''|*[!0-9]*) echo "ANALYTICS_API_PORT deve ser numérica" >&2; exit 1 ;;
esac
case "$ANALYTICS_TLS_ENABLED" in
  true) template=/opt/genieanalytics-nginx/production.conf
       test -r "$ANALYTICS_SSL_DIR/$ANALYTICS_SSL_CERT_FILE" || { echo "Certificado ausente: $ANALYTICS_SSL_DIR/$ANALYTICS_SSL_CERT_FILE" >&2; exit 1; }
       test -r "$ANALYTICS_SSL_DIR/$ANALYTICS_SSL_KEY_FILE" || { echo "Chave TLS ausente: $ANALYTICS_SSL_DIR/$ANALYTICS_SSL_KEY_FILE" >&2; exit 1; } ;;
  false) template=/opt/genieanalytics-nginx/production-http.conf ;;
  *) echo "ANALYTICS_TLS_ENABLED deve ser true ou false" >&2; exit 1 ;;
esac

envsubst '${ANALYTICS_SSL_DIR} ${ANALYTICS_SSL_CERT_FILE} ${ANALYTICS_SSL_KEY_FILE} ${ANALYTICS_SERVER_NAME} ${ANALYTICS_UPSTREAM_HOST} ${ANALYTICS_API_PORT}' \
  < "$template" > /etc/nginx/conf.d/default.conf
nginx -t
