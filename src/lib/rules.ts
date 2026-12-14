// 벨로그 글쓰기 규칙: 규칙 파일 읽기 + 결정적(코드) 규칙 검사
import { promises as fs } from "fs";
import path from "path";
import { TITLE_PREFIX } from "./config";
import type { RuleCheck } from "./types";

const RULE_FILES = { title: "벨로그 제목.md", body: "벨로그 내용.md" } as const;

/** rules/ 폴더의 규칙 파일만 읽는다 (다른 경로는 읽을 수 없음) */
export async function readRules(kind: "title" | "body" | "all"): Promise<Record<string, string>> {
  const dir = path.join(process.cwd(), "rules");
  const keys = kind === "all" ? (["title", "body"] as const) : ([kind] as const);
  const out: Record<string, string> = {};
  for (const k of keys) {
    out[RULE_FILES[k]] = (await fs.readFile(path.join(dir, RULE_FILES[k]), "utf8")).trim();
  }
  return out;
}

export const REQUIRED_SECTIONS: { id: string; label: string; re: RegExp }[] = [
  { id: "why", label: "왜 썼는가", re: /왜\s*(썼|썻)는가/ },
  { id: "trouble", label: "트러블슈팅", re: /트러블\s*슈팅/ },
  { id: "solution", label: "해결방법", re: /해결\s*방법/ },
  { id: "learned", label: "배운점", re: /배운\s*점/ },
];

interface Heading {
  line: number;
  text: string;
}

function headings(body: string): Heading[] {
  return body
    .split(/\r?\n/)
    .map((text, line) => ({ line, text }))
    .filter((h) => /^#{1,6}\s+/.test(h.text))
    .map((h) => ({ line: h.line, text: h.text.replace(/^#{1,6}\s+/, "").trim() }));
}

/** 벨로그 규칙 검사. 모델 판단이 아니라 코드로 검사하므로 결과를 그대로 믿을 수 있다 */
export function checkPostRules(title: string, body: string): RuleCheck[] {
  const checks: RuleCheck[] = [];
  const t = title.trim();

  checks.push({
    id: "title_prefix",
    label: `제목이 ${TITLE_PREFIX}로 시작`,
    passed: t.startsWith(TITLE_PREFIX),
    detail: t.startsWith(TITLE_PREFIX) ? "통과" : `제목 맨 앞이 "${t.slice(0, 20)}…" 입니다`,
  });

  const lines = body.split(/\r?\n/);
  const firstLine = lines.find((l) => l.trim() !== "")?.trim() ?? "";
  const startsWithSummary = /^#{1,6}\s+.*한\s*줄\s*요약/.test(firstLine);
  checks.push({
    id: "starts_with_summary",
    label: "본문이 '한줄 요약' 섹션으로 시작",
    passed: startsWithSummary,
    detail: startsWithSummary ? "통과" : `본문 첫 줄이 "${firstLine.slice(0, 30)}" 입니다`,
  });

  const hs = headings(body);
  if (startsWithSummary) {
    const summaryLine = lines.findIndex((l) => l.trim() === firstLine);
    const next = hs.find((h) => h.line > summaryLine);
    const content = lines.slice(summaryLine + 1, next ? next.line : undefined).join("\n").trim();
    checks.push({
      id: "summary_not_empty",
      label: "한줄 요약 내용이 있음",
      passed: content.length > 0,
      detail: content.length > 0 ? "통과" : "한줄 요약 섹션이 비어 있습니다",
    });
  }

  const positions = REQUIRED_SECTIONS.map((s) => ({ ...s, line: hs.find((h) => s.re.test(h.text))?.line ?? -1 }));
  const missing = positions.filter((p) => p.line < 0).map((p) => p.label);
  checks.push({
    id: "has_sections",
    label: "왜 썼는가·트러블슈팅·해결방법·배운점 섹션이 모두 있음",
    passed: missing.length === 0,
    detail: missing.length === 0 ? "통과" : `없는 섹션: ${missing.join(", ")}`,
  });

  if (missing.length === 0) {
    const ordered = positions.every((p, i) => i === 0 || p.line > positions[i - 1].line);
    checks.push({
      id: "section_order",
      label: "섹션 순서가 왜 썼는가 → 트러블슈팅 → 해결방법 → 배운점",
      passed: ordered,
      detail: ordered ? "통과" : `현재 순서: ${[...positions].sort((a, b) => a.line - b.line).map((p) => p.label).join(" → ")}`,
    });
  }
  return checks;
}

export const allPassed = (checks: RuleCheck[]) => checks.every((c) => c.passed);
