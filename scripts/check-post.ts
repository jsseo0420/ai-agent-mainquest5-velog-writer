// 벨로그 글 파일 검사: npx tsx scripts/check-post.ts posts/글.md [--repo owner/repo]
// 파일 첫 줄의 "# 제목"을 제목으로, 나머지를 본문으로 보고 규칙을 검사한다.
// --repo를 주면 본문의 커밋 SHA가 그 공개 저장소에 실제로 있는지도 확인한다.
import { promises as fs } from "fs";
import { extractShas, verifyReferences } from "../src/lib/references";
import { checkPostRules } from "../src/lib/rules";

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("사용법: npx tsx scripts/check-post.ts <파일> [--repo owner/repo]");
  const repoArg = process.argv.indexOf("--repo");
  const text = (await fs.readFile(file, "utf8")).replace(/^﻿/, "");
  const lines = text.split(/\r?\n/);
  const titleIdx = lines.findIndex((l) => /^#\s+/.test(l));
  if (titleIdx < 0) throw new Error("첫 줄에 '# 제목'이 없습니다");
  const title = lines[titleIdx].replace(/^#\s+/, "").trim();
  const body = lines.slice(titleIdx + 1).join("\n").trim();

  const checks = checkPostRules(title, body);
  for (const c of checks) console.log(`${c.passed ? "✓" : "✗"} ${c.label}${c.passed ? "" : ` — ${c.detail}`}`);
  let ok = checks.every((c) => c.passed);

  if (repoArg > 0) {
    const [owner, repo] = (process.argv[repoArg + 1] ?? "").split("/");
    const v = await verifyReferences(owner, repo, extractShas(body), []);
    console.log(v.all_found ? `✓ 본문 커밋 SHA ${v.checked}개 모두 ${owner}/${repo}에 있음` : `✗ 저장소에 없는 커밋: ${v.missing_shas.join(", ")}`);
    ok &&= v.all_found;
  }
  console.log(ok ? "\n통과" : "\n고칠 점이 있습니다");
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(2);
});
