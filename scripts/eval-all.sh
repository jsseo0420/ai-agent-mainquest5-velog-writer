#!/usr/bin/env bash
# 모든 실험 설정을 배포 URL에서 차례로 실행한다: bash scripts/eval-all.sh [base_url]
BASE=${1:-https://ai-agent-mainquest5-velog-writer.vercel.app}
export EVAL_SECRET=$(node --env-file=.env.local -e 'process.stdout.write(process.env.EVAL_SECRET_PROD || process.env.EVAL_SECRET || "")')
for c in baseline E1-single E2-short-desc E3-all-lite E3-all-flash E4-no-review E5-base-prompt; do
  echo "===== $c $(date +%H:%M:%S)"
  npx tsx scripts/eval.ts --config "$c" --base "$BASE"
done
npx tsx scripts/eval-report.ts
echo "===== 끝 $(date +%H:%M:%S)"
