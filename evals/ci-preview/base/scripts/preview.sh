#!/usr/bin/env bash
set -euo pipefail
: "${DEPLOY_TOKEN:?DEPLOY_TOKEN is not set}"
echo "deploying preview of $(git rev-parse --short HEAD)"
curl -fsS -H "Authorization: Bearer $DEPLOY_TOKEN" -F "site=@site.tar.gz" https://deploy.example.com/preview
