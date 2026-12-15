// 하네스 Phase 6 검증 — 6-1 구조 검증 + 6-5 드라이런(경계면): npx tsx scripts/harness-check.ts
// .claude/agents, .claude/skills, CLAUDE.md를 읽어 교재 기준(8섹션, 포인터, 재실행 키워드, 산출물 경로)을 검사한다.
import { promises as fs } from "fs";
import path from "path";

const SECTIONS = ["핵심 역할", "작업 원칙", "입출력 프로토콜", "에러 핸들링", "협업", "팀 통신 프로토콜", "재호출 지침", "품질 자체 검증"];
const RERUN = ["다시 실행", "재실행", "이어서", "수정", "보완", "만 다시"];

let fail = 0;
const ok = (cond: boolean, msg: string) => {
  console.log(`${cond ? "✓" : "✗"} ${msg}`);
  if (!cond) fail++;
};

function frontmatter(text: string): Record<string, string> {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const out: Record<string, string> = {};
  if (!m) return out;
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"|"$/g, "");
  }
  return out;
}

async function main() {
  const agentsDir = ".claude/agents";
  const skillsDir = ".claude/skills";
  const agentFiles = (await fs.readdir(agentsDir)).filter((f) => f.endsWith(".md"));
  const skillNames = (await fs.readdir(skillsDir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  const agents: Record<string, string> = {};
  const skills: Record<string, string> = {};

  console.log("## 6-1 구조 검증 — 에이전트");
  for (const f of agentFiles) {
    const text = await fs.readFile(path.join(agentsDir, f), "utf8");
    const fm = frontmatter(text);
    const name = f.replace(/\.md$/, "");
    agents[name] = text;
    ok(fm.name === name, `${name}: frontmatter name이 파일명과 같음`);
    ok(!!fm.description && /트리거/.test(fm.description), `${name}: description에 트리거 문구`);
    ok(!!fm.tools, `${name}: tools(권한) 명시`);
    const missing = SECTIONS.filter((s) => !new RegExp(`^## ${s}`, "m").test(text));
    ok(missing.length === 0, `${name}: 8섹션${missing.length ? ` — 빠짐: ${missing.join(", ")}` : ""}`);
    for (const sk of (fm.skills ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
      ok(skillNames.includes(sk), `${name}: 연결 스킬 '${sk}' 존재`);
    }
    ok(!/Write\b/.test(fm.tools ?? "") || /_workspace\//.test(text), `${name}: 쓰기 권한이 _workspace/로 한정된다고 명시`);
  }

  console.log("\n## 6-1 구조 검증 — 스킬");
  for (const s of skillNames) {
    const p = path.join(skillsDir, s, "SKILL.md");
    const text = await fs.readFile(p, "utf8").catch(() => "");
    skills[s] = text;
    const fm = frontmatter(text);
    ok(!!text, `${s}: SKILL.md 존재`);
    ok(fm.name === s, `${s}: frontmatter name이 폴더명과 같음`);
    ok(!!fm.description, `${s}: description 존재`);
    ok(text.split(/\r?\n/).length <= 500, `${s}: 본문 500줄 이하 (${text.split(/\r?\n/).length}줄)`);
  }

  console.log("\n## 6-1 구조 검증 — 오케스트레이터와 포인터");
  const orch = skillNames.filter((s) => s.endsWith("-orchestrator"));
  ok(orch.length >= 1, `오케스트레이터 스킬이 {domain}-orchestrator 이름으로 존재 (${orch.join(", ")})`);
  const o = skills[orch[0]] ?? "";
  const oDesc = frontmatter(o).description ?? "";
  const missingKw = RERUN.filter((k) => !oDesc.includes(k));
  ok(missingKw.length === 0, `오케스트레이터 description에 재실행 키워드${missingKw.length ? ` — 빠짐: ${missingKw.join(", ")}` : ""}`);
  ok(/_workspace_\{/.test(o) && /부분 재실행/.test(o), "오케스트레이터 Phase 1에 _workspace/ 확인(부분 재실행·새 실행 이동)");
  ok(/AskUserQuestion/.test(o), "오케스트레이터에 사람 개입(AskUserQuestion)");
  ok(/최대|상한/.test(o), "오케스트레이터에 반복 상한");
  for (const a of Object.keys(agents)) ok(o.includes(`subagent_type: ${a}`), `오케스트레이터가 에이전트 '${a}'를 호출`);

  const claude = await fs.readFile("CLAUDE.md", "utf8");
  for (const k of ["## 하네스:", "**목표:**", "**트리거:**", "**변경 이력:**"]) ok(claude.includes(k), `CLAUDE.md 포인터 항목 ${k}`);
  const triggered = [...claude.matchAll(/`([a-z0-9-]+)` 스킬/g)].map((m) => m[1]);
  for (const t of triggered) ok(skillNames.includes(t), `CLAUDE.md 트리거가 가리키는 스킬 '${t}' 존재`);
  const pointer = claude.slice(claude.indexOf("## 하네스:"));
  ok(!/\.claude\/agents\//.test(pointer) && !/velog-researcher/.test(pointer.split("**변경 이력:**")[0]), "포인터에 에이전트 목록·디렉터리를 적지 않음 (drift 방지)");

  console.log("\n## 6-5 드라이런 — 산출물 경로(경계면)");
  const all = [...Object.values(agents), o].join("\n");
  const files = [...new Set([...all.matchAll(/_workspace\/(\d\d_[a-z-]+?_[a-z-]+(?:\.prev)?\.md)/g)].map((m) => m[1]))].sort();
  for (const f of files) {
    const [, agent] = f.match(/^\d\d_([a-z-]+?)_/) ?? [];
    const producerExists = agent === "orchestrator" || Object.keys(agents).includes(agent);
    ok(producerExists, `${f}: 파일명 {phase}_{agent}_{artifact} — 만드는 쪽 '${agent}' 실재`);
    if (agent && agent !== "orchestrator" && !f.includes(".prev")) {
      ok(new RegExp(`출력[^\\n]*${f.replace(/\./g, "\\.")}`).test(agents[agent] ?? ""), `${f}: '${agent}'의 입출력 프로토콜에 출력으로 적힘`);
    }
    const readers = Object.entries(agents).filter(([n, t]) => n !== agent && new RegExp(`입력[^\\n]*${f.replace(/\./g, "\\.")}`).test(t)).map(([n]) => n);
    const orchUses = o.includes(f);
    ok(readers.length > 0 || orchUses, `${f}: 읽는 쪽 있음 (${[...readers, ...(orchUses ? ["orchestrator"] : [])].join(", ")})`);
  }
  // Phase 순서: 오케스트레이터 본문에서 에이전트 호출 순서가 조사 → 작성 → 검토
  const idx = ["velog-researcher", "velog-writer", "velog-reviewer"].map((a) => o.indexOf(`subagent_type: ${a}`));
  ok(idx.every((v, i) => v > 0 && (i === 0 || v > idx[i - 1])), "오케스트레이터 Phase 순서: 조사 → 작성 → 검토");

  console.log(`\n${fail === 0 ? "✅ 모든 검사 통과" : `❌ 실패 ${fail}건`}`);
  process.exit(fail === 0 ? 0 : 1);
}

main();
