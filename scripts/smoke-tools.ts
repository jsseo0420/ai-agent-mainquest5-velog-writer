// LLM 없이 도구만 시험한다: npm run test:tools
// GitHub 읽기 도구, 규칙 검사, 근거 검증, 실패 처리(404, 잘못된 입력)를 확인한다.
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS } from "../src/lib/config";
import { parseRepoUrl } from "../src/lib/github";
import { extractShas, verifyReferences } from "../src/lib/references";
import { checkPostRules } from "../src/lib/rules";
import type { Run } from "../src/lib/types";
import { TOOLSETS, type ToolContext } from "../src/agent/tools";

const owner = process.argv[2] ?? "jsseo0420";
const repo = process.argv[3] ?? "ai-agent-mainquest1-health";

const run = { id: "smoke", owner, repo, settings: DEFAULT_SETTINGS, context: {} } as unknown as Run;
const ctx: ToolContext = { run, gh: { onRetry: (e) => console.log("  retry", e) } };
const tool = (name: string) => [...TOOLSETS.single, ...TOOLSETS.researcher, ...TOOLSETS.reviewer].find((t) => t.name === name)!;

async function call(name: string, input: Record<string, unknown>) {
  const t = tool(name);
  const parsed = t.schema.safeParse(input);
  if (!parsed.success) return { isError: true, output: parsed.error.issues };
  try {
    return await t.run(ctx, parsed.data);
  } catch (e) {
    return { isError: true, output: (e as Error).message };
  }
}

async function main() {
  console.log("1. URL 파싱");
  assert.deepEqual(parseRepoUrl("https://github.com/a/b.git"), { owner: "a", repo: "b" });
  assert.deepEqual(parseRepoUrl("a/b"), { owner: "a", repo: "b" });
  assert.equal(parseRepoUrl("https://gitlab.com/a/b"), null);

  console.log("2. 규칙 검사");
  const good = checkPostRules(
    "[아이펠 AI에이전트 부트캠프] 테스트",
    "## 한줄 요약\n요약\n\n## 왜 썼는가\n.\n## 트러블슈팅\n.\n## 해결방법\n.\n## 배운점\n.",
  );
  assert.ok(good.every((c) => c.passed), JSON.stringify(good));
  const bad = checkPostRules("테스트", "## 왜 썼는가\n.\n## 배운점\n.\n## 트러블슈팅\n.");
  assert.deepEqual(bad.filter((c) => !c.passed).map((c) => c.id), ["title_prefix", "starts_with_summary", "has_sections"]);
  const order = checkPostRules("[아이펠 AI에이전트 부트캠프] x", "## 한줄 요약\nx\n## 배운점\n## 왜 썼는가\n## 트러블슈팅\n## 해결방법");
  assert.equal(order.find((c) => c.id === "section_order")?.passed, false);

  console.log("3. 본문 SHA 추출");
  assert.deepEqual(extractShas("커밋 `8d95703`과 https://github.com/a/b/commit/abcdef1234 참고, `npm` 무시"), ["8d95703", "abcdef1234"]);

  console.log(`4. GitHub 도구 (${owner}/${repo})`);
  const info = await call("github_get_repo", { reason: "t" });
  assert.ok(!info.isError, JSON.stringify(info.output));
  console.log("   repo:", (info.output as { full_name: string }).full_name, "root files:", (info.output as { root_files: string[] }).root_files.length);

  const commits = await call("github_list_commits", { reason: "t", per_page: 5 });
  assert.ok(!commits.isError);
  const first = (commits.output as { commits: { sha: string; message: string }[] }).commits[0];
  console.log("   최신 커밋:", first.sha, first.message.split("\n")[0]);

  const commit = await call("github_get_commit", { reason: "t", sha: first.sha });
  assert.ok(!commit.isError);
  console.log("   변경 파일 수:", (commit.output as { files_total: number }).files_total);

  const readme = await call("github_get_file", { reason: "t", path: "README.md" });
  console.log("   README.md:", readme.isError ? "없음" : `${(readme.output as { size: number }).size} bytes`);

  console.log("5. 실패 처리");
  const missing = await call("github_get_file", { reason: "t", path: "no/such/file.md" });
  assert.ok(missing.isError, "없는 파일은 오류여야 함");
  console.log("   없는 파일 →", String(missing.output).slice(0, 60));
  const badSha = await call("github_get_commit", { reason: "t", sha: "zzz" });
  assert.ok(badSha.isError, "잘못된 SHA는 스키마 오류여야 함");
  console.log("   잘못된 SHA → 스키마 오류");

  console.log("6. 근거 검증");
  const v = await verifyReferences(owner, repo, [first.sha, "1234567"], ["README.md", "no/such.md"]);
  console.log("  ", v);
  assert.deepEqual(v.missing_shas, ["1234567"]);
  assert.deepEqual(v.missing_paths, ["no/such.md"]);

  console.log("7. 제출 도구: 없는 근거로 글감 제출 → 거절");
  const sub = await call("submit_topics", {
    reason: "t",
    plan_summary: "t",
    topics: [
      { title: "a", problem: "p", cause: "c", solution: "s", evidence: [{ type: "commit", ref: "1234567", note: "" }] },
      { title: "b", problem: "p", cause: "c", solution: "s", evidence: [{ type: "commit", ref: first.sha, note: "" }] },
    ],
  });
  assert.ok(sub.isError && !("terminal" in sub && sub.terminal));
  console.log("   거절됨:", JSON.stringify(sub.output).slice(0, 80));

  console.log("8. 규칙 읽기 도구");
  const rules = await call("get_writing_rules", { reason: "t", kind: "all" });
  assert.ok(!rules.isError);
  console.log("  ", Object.keys((rules.output as { rules: object }).rules));

  console.log("\n✅ 모든 도구 시험 통과");
}

main().catch((e) => {
  console.error("❌", e);
  process.exit(1);
});
