#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
qa() { docker compose -f docker-compose.qa.yml "$@"; }
qa up --build -d --wait --wait-timeout 120
qa exec -T analytics node --test
qa exec -T analytics node --input-type=module -e 'import {verify} from "./scripts/qa-flow.mjs"; await verify(3080,process.env.ANALYTICS_QA_ADMIN_PASSWORD)'
docker build -f frontend/Dockerfile --target build -t genieanalytics-qa-tests .
docker run --rm --network none genieanalytics-qa-tests npm test
docker build -f backend/Dockerfile --target integration -t genieanalytics-qa-integration .
docker run --rm --network genieanalytics-qa_default genieanalytics-qa-integration npm test
