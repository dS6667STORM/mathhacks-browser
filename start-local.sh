#!/bin/sh
cd "$(dirname "$0")"
[ -d node_modules ] || npm install --omit=dev || exit 1
HOST=127.0.0.1 PORT=3000 node server.js
