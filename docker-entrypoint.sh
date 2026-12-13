#!/bin/sh
set -e

echo "🚀 Iniciando o container do Shotsy..."

# API em background, mas supervisionada: se ela cair, o container sai e o
# restart policy do compose sobe tudo de novo (antes o nginx continuava
# servindo uma API morta).
node src/api/server.js &
API_PID=$!

# Espera a API responder antes de liberar o nginx (evita 502 no primeiro acesso).
i=0
while [ $i -lt 30 ]; do
  if wget -q --spider "http://127.0.0.1:3000/api/health" 2>/dev/null; then
    break
  fi
  sleep 1
  i=$((i + 1))
done

if ! wget -q --spider "http://127.0.0.1:3000/api/health" 2>/dev/null; then
  echo "❌ API não respondeu em 30s; encerrando." >&2
  kill "$API_PID" 2>/dev/null || true
  exit 1
fi

echo "🌐 Iniciando Nginx na porta 80..."
nginx -g "daemon off;" &
NGINX_PID=$!

trap 'kill "$API_PID" "$NGINX_PID" 2>/dev/null || true' INT TERM

# O processo principal é a API: se ela morrer, o container reinicia.
wait "$API_PID"
echo "❌ API encerrou inesperadamente." >&2
kill "$NGINX_PID" 2>/dev/null || true
exit 1
