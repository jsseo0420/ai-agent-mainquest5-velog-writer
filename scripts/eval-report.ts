// eval/results/*.json → docs/experiments.md, docs/failures.md의 자동 표 구간을 갱신한다: npm run eval:report
import { promises as fs } from "fs";
import path from "path";

/* eslint-disable @typescript-eslint/no-explicit-any */
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}% (${n}/${d})` : "-");
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

async function replaceBlock(file: string, marker: string, content: string) {
  let text = await fs.readFile(file, "utf8").catch(() => "");
  const start = `<!-- ${marker}:start -->`;
  const end = `<!-- ${marker}:end -->`;
  const block = `${start}\n${content}\n${end}`;
  text = text.includes(start) ? text.replace(new RegExp(`${start}[\\s\\S]*?${end}`), block) : `${text}\n${block}\n`;
  await fs.writeFile(file, text);
}

async function main() {
  const dir = path.join("eval", "results");
  const files = (await fs.readdir(dir).catch(() => [])).filter((f) => f.endsWith(".json") && f !== "analysis.json").sort();
  const sets = await Promise.all(files.map(async (f) => JSON.parse(await fs.readFile(path.join(dir, f), "utf8"))));
  if (!sets.length) return console.log("결과 없음. 먼저 npm run eval 을 실행하세요.");

  const rows = sets.map((s: any) => {
    const r: any[] = s.results;
    const draftCases = r.filter((x) => x.expect === "draft");
    const drafts = r.filter((x) => x.reached_draft);
    const tm = r.filter((x) => x.topic_match !== null && x.topic_match !== undefined);
    return `| ${s.config} | ${s.label} | ${pct(r.filter((x) => x.success).length, r.length)} | ${pct(draftCases.filter((x) => x.status === "completed").length, draftCases.length)} | ${pct(drafts.filter((x) => x.rules_ok).length, drafts.length)} | ${pct(drafts.filter((x) => x.refs_ok).length, drafts.length)} | ${pct(tm.filter((x) => x.topic_match).length, tm.length)} | ${(avg(drafts.map((x) => x.active_ms)) / 1000).toFixed(0)}초 | $${avg(r.map((x) => x.cost ?? 0)).toFixed(3)} | ${avg(r.map((x) => x.tool_calls ?? 0)).toFixed(1)} | ${avg(drafts.map((x) => x.auto_revisions ?? 0)).toFixed(1)} |`;
  });
  const table = [
    "| 설정 | 설명 | 기대대로 끝남 | 작업 완료율 (draft 시나리오) | 규칙 준수율 | 근거 정확 | 글감 적합(자동) | 평균 시간 | 평균 비용 | 평균 도구 호출 | 평균 자동 수정 |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
    ...rows,
    "",
    `_자동 생성: ${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })} · 결과 파일 eval/results/*.json_`,
  ].join("\n");
  await replaceBlock(path.join("docs", "experiments.md"), "auto-table", table);

  const detail = sets
    .map((s: any) =>
      [
        `#### ${s.config}`,
        "| 시나리오 | 저장소 | 결과 | 상태 | 글감 | 시간 | 비용 | 도구 | 실패 이유 |",
        "|---|---|---|---|---|---|---|---|---|",
        ...s.results.map((x: any) => `| ${x.scenario} | ${x.repo} | ${x.success ? "✓" : "✗"} | ${x.status} | ${(x.topic ?? "-").replace(/\|/g, "/")} | ${((x.active_ms ?? 0) / 1000).toFixed(0)}초 | $${(x.cost ?? 0).toFixed(3)} | ${x.tool_calls ?? "-"} | ${(x.failure ?? "").replace(/\|/g, "/")} |`),
      ].join("\n"),
    )
    .join("\n\n");
  await replaceBlock(path.join("docs", "experiments.md"), "auto-detail", detail);

  const failures = sets.flatMap((s: any) => s.results.filter((x: any) => !x.success || (x.reached_draft && (!x.rules_ok || !x.refs_ok))).map((x: any) => ({ ...x, config: s.config })));
  const ftable = [
    "| 설정 | 시나리오 | 실행 ID | 상태 | 자동 분류 | 실패 이유 / 증상 | 도구 순서 |",
    "|---|---|---|---|---|---|---|",
    ...failures.map((x: any) => `| ${x.config} | ${x.scenario} | ${x.run_id ?? "-"} | ${x.status} | ${classify(x)} | ${(x.failure ?? (x.rules_ok === false ? "규칙 위반 남음" : x.refs_ok === false ? "없는 근거 남음" : "")).replace(/\|/g, "/")} | ${(x.tool_sequence ?? []).join(" → ").slice(0, 160)} |`),
  ].join("\n");
  await replaceBlock(path.join("docs", "failures.md"), "auto-failures", failures.length ? ftable : "_실패한 실행 없음_");
  console.log(`표 갱신: 설정 ${sets.length}개, 실패 ${failures.length}건`);
}

function classify(x: any): string {
  const f = String(x.failure ?? "");
  if (/중간 포기|호출하지 않고 멈춤/.test(f)) return "중간 포기";
  if (/불필요한 반복|LLM 호출 한도/.test(f)) return "불필요한 반복";
  if (/한도 초과|사용량/.test(f)) return "외부 오류/한도";
  if (x.reached_draft && x.refs_ok === false) return "환각된 근거";
  if (x.reached_draft && x.rules_ok === false) return "형식 위반";
  if (x.expect === "insufficient" && x.status === "completed") return "억지 글감 (환각 위험)";
  if (x.topic_match === false) return "잘못된 글감 선택";
  return "기타";
}

main();
