#!/bin/sh
set -e

echo "🚀 Starting Shotsy container..."

# Start API server in background
echo "📡 Starting API server on port 3000..."
node src/api/server.js &
API_PID=$!

# Give API a moment to start
sleep 2

# Start Nginx in foreground
echo "🌐 Starting Nginx on port 80..."
exec nginx -g "daemon off;"

# Cleanup on exit
trap "kill $API_PID" EXIT