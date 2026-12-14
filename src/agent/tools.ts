// 에이전트 도구 정의: 입력 스키마 + 설명(상세/짧게) + 실행 함수.
// 모든 GitHub 도구는 실행에 정해진 저장소만 읽는다. 저장소(owner/repo)는 입력으로 받지 않고 서버가 넣는다.
import type { FunctionDeclaration } from "@google/genai";
import { z } from "zod";
import { LIMITS } from "@/lib/config";
import { gh, GitHubNotFoundError, truncate, type GhOptions } from "@/lib/github";
import { verifyReferences } from "@/lib/references";
import { checkPostRules, readRules } from "@/lib/rules";
import type { Evidence, Run } from "@/lib/types";

export interface ToolContext {
  run: Run;
  gh: GhOptions;
}

export interface ToolOutcome {
  output: unknown;
  isError?: boolean;
  /** 단계를 끝내는 제출 도구가 검증을 통과했을 때 */
  terminal?: boolean;
}

interface ToolDef<S extends z.ZodTypeAny> {
  name: string;
  short: string;
  detailed: string;
  schema: S;
  jsonSchema: Record<string, unknown>;
  run: (ctx: ToolContext, input: z.infer<S>) => Promise<ToolOutcome>;
}

const reasonProp = { reason: { type: "string", description: "이 도구를 왜 지금 호출하는지 한 문장 (실행 로그에 표시됨)" } };
const reason = z.string().min(1);
const repoPath = (ctx: ToolContext) => `/repos/${ctx.run.owner}/${ctx.run.repo}`;
const cap = (s: string, n = LIMITS.toolResultMaxChars) => truncate(s ?? "", n);

function define<S extends z.ZodTypeAny>(d: ToolDef<S>): ToolDef<S> {
  return d;
}

const evidenceSchema = z.object({
  type: z.enum(["commit", "file", "issue"]),
  ref: z.string().min(1),
  note: z.string().default(""),
});
const evidenceJson = {
  type: "object",
  properties: {
    type: { type: "string", enum: ["commit", "file", "issue"] },
    ref: { type: "string", description: "커밋 SHA(7자 이상), 파일 경로, 또는 이슈 번호" },
    note: { type: "string", description: "이 근거가 무엇을 보여주는지" },
  },
  required: ["type", "ref", "note"],
};

// ───────────────────────── GitHub 읽기 도구 ─────────────────────────

export const githubGetRepo = define({
  name: "github_get_repo",
  short: "저장소 기본 정보와 README를 가져온다.",
  detailed:
    "이 실행의 GitHub 저장소 기본 정보(설명, 주 언어, 기본 브랜치, 최근 푸시 시각), 루트 파일 목록, README 앞부분을 가져온다. " +
    "조사를 시작할 때 가장 먼저 한 번 호출해 저장소가 어떤 실습인지 파악한다. 같은 실행에서 두 번 부를 필요는 없다. " +
    "다음에는 보통 github_list_commits로 트러블슈팅 흔적을 찾는다.",
  schema: z.object({ reason }),
  jsonSchema: { type: "object", properties: { ...reasonProp }, required: ["reason"] },
  async run(ctx) {
    const info = await gh<Record<string, unknown>>(repoPath(ctx), ctx.gh);
    let readme = "";
    try {
      readme = await gh<string>(`${repoPath(ctx)}/readme`, { ...ctx.gh, accept: "application/vnd.github.raw+json" });
    } catch (e) {
      if (!(e instanceof GitHubNotFoundError)) throw e;
      readme = "(README 없음)";
    }
    let rootFiles: string[] = [];
    try {
      const list = await gh<{ name: string; type: string }[]>(`${repoPath(ctx)}/contents/`, ctx.gh);
      rootFiles = list.map((f) => (f.type === "dir" ? `${f.name}/` : f.name));
    } catch (e) {
      if (!(e instanceof GitHubNotFoundError)) throw e;
    }
    const r = cap(readme, 5000);
    return {
      output: {
        full_name: info.full_name,
        description: info.description,
        language: info.language,
        default_branch: info.default_branch,
        pushed_at: info.pushed_at,
        root_files: rootFiles.slice(0, 60),
        readme: r.text,
        truncated: r.truncated,
      },
    };
  },
});

export const githubListCommits = define({
  name: "github_list_commits",
  short: "커밋 목록을 가져온다.",
  detailed:
    "저장소의 커밋 목록을 최신순으로 가져온다(SHA 7자, 메시지, 날짜). 트러블슈팅 흔적(fix, error, bug, revert, 오류, 수정, 해결 같은 단어, " +
    "같은 파일을 반복 수정한 흔적)을 찾을 때 쓴다. path를 주면 그 파일을 바꾼 커밋만 본다. " +
    "커밋의 실제 변경 내용이 필요하면 이 결과의 sha로 github_get_commit을 호출한다.",
  schema: z.object({
    reason,
    per_page: z.number().int().min(1).max(50).default(30),
    path: z.string().optional(),
  }),
  jsonSchema: {
    type: "object",
    properties: {
      ...reasonProp,
      per_page: { type: "integer", minimum: 1, maximum: 50, description: "가져올 개수 (기본 30)" },
      path: { type: "string", description: "이 파일을 바꾼 커밋만 보고 싶을 때 파일 경로" },
    },
    required: ["reason"],
  },
  async run(ctx, input) {
    const qs = new URLSearchParams({ per_page: String(input.per_page ?? 30) });
    if (input.path) qs.set("path", input.path);
    const list = await gh<{ sha: string; commit: { message: string; author: { date: string } | null } }[]>(
      `${repoPath(ctx)}/commits?${qs}`,
      ctx.gh,
    );
    return {
      output: {
        count: list.length,
        commits: list.map((c) => ({
          sha: c.sha.slice(0, 7),
          message: c.commit.message.slice(0, 300),
          date: c.commit.author?.date ?? null,
        })),
      },
    };
  },
});

export const githubGetCommit = define({
  name: "github_get_commit",
  short: "커밋 하나의 변경 내용을 가져온다.",
  detailed:
    "커밋 하나의 메시지와 바뀐 파일 목록, 파일별 변경 내용(diff, 길면 잘림)을 가져온다. github_list_commits에서 트러블슈팅으로 보이는 " +
    "커밋을 골라 무엇이 문제였고 어떻게 고쳤는지 확인할 때 쓴다. 근거로 쓸 커밋은 반드시 이 도구로 내용을 확인한다.",
  schema: z.object({ reason, sha: z.string().regex(/^[0-9a-fA-F]{7,40}$/, "sha는 7~40자리 16진수") }),
  jsonSchema: {
    type: "object",
    properties: { ...reasonProp, sha: { type: "string", description: "커밋 SHA (7자 이상)" } },
    required: ["reason", "sha"],
  },
  async run(ctx, input) {
    const c = await gh<{
      sha: string;
      commit: { message: string; author: { date: string } | null };
      stats?: { additions: number; deletions: number };
      files?: { filename: string; status: string; additions: number; deletions: number; patch?: string }[];
    }>(`${repoPath(ctx)}/commits/${input.sha}`, ctx.gh);
    let budget = 6000;
    const files = (c.files ?? []).slice(0, 15).map((f) => {
      const p = cap(f.patch ?? "", Math.max(0, Math.min(1500, budget)));
      budget -= p.text.length;
      return { filename: f.filename, status: f.status, additions: f.additions, deletions: f.deletions, patch: p.text };
    });
    return {
      output: {
        sha: c.sha.slice(0, 7),
        message: c.commit.message.slice(0, 1000),
        date: c.commit.author?.date ?? null,
        stats: c.stats,
        files_total: c.files?.length ?? 0,
        files,
      },
    };
  },
});

export const githubGetFile = define({
  name: "github_get_file",
  short: "파일 내용을 가져온다.",
  detailed:
    "저장소의 파일 내용을 가져온다(길면 잘림). 경로가 폴더면 그 안의 파일 목록을 돌려준다. 트러블슈팅 기록이 있을 법한 문서" +
    "(docs/, TROUBLESHOOTING.md, 회고, 노트)나 문제가 된 코드 파일을 확인할 때 쓴다. 없는 경로면 오류가 오므로 github_get_repo의 root_files를 참고한다.",
  schema: z.object({ reason, path: z.string().min(1) }),
  jsonSchema: {
    type: "object",
    properties: { ...reasonProp, path: { type: "string", description: "저장소 루트 기준 경로. 예: src/app/page.tsx" } },
    required: ["reason", "path"],
  },
  async run(ctx, input) {
    const p = input.path.replace(/^\.?\//, "").split("/").map(encodeURIComponent).join("/");
    const data = await gh<unknown>(`${repoPath(ctx)}/contents/${p}`, ctx.gh);
    if (Array.isArray(data)) {
      return { output: { path: input.path, type: "dir", entries: data.map((f: { name: string; type: string }) => (f.type === "dir" ? `${f.name}/` : f.name)).slice(0, 100) } };
    }
    const f = data as { size: number; content?: string; encoding?: string };
    const text = f.content && f.encoding === "base64" ? Buffer.from(f.content, "base64").toString("utf8") : "";
    const t = cap(text);
    return { output: { path: input.path, type: "file", size: f.size, content: t.text, truncated: t.truncated } };
  },
});

export const githubListIssues = define({
  name: "github_list_issues",
  short: "이슈와 PR 목록을 가져온다.",
  detailed:
    "저장소의 이슈와 PR(열림·닫힘 모두) 제목과 본문 앞부분을 가져온다. 이슈에 오류 보고나 해결 과정이 적혀 있으면 좋은 근거가 된다. " +
    "실습 저장소는 이슈가 없는 경우가 많으므로, 결과가 비어 있으면 다시 부르지 말고 커밋으로 돌아간다.",
  schema: z.object({ reason, per_page: z.number().int().min(1).max(30).default(20) }),
  jsonSchema: {
    type: "object",
    properties: { ...reasonProp, per_page: { type: "integer", minimum: 1, maximum: 30 } },
    required: ["reason"],
  },
  async run(ctx, input) {
    const list = await gh<{ number: number; title: string; state: string; body: string | null; pull_request?: unknown }[]>(
      `${repoPath(ctx)}/issues?state=all&per_page=${input.per_page ?? 20}`,
      ctx.gh,
    );
    return {
      output: {
        count: list.length,
        items: list.map((i) => ({ number: i.number, is_pr: !!i.pull_request, state: i.state, title: i.title, body: (i.body ?? "").slice(0, 500) })),
      },
    };
  },
});

// ───────────────────────── 규칙·검증 도구 ─────────────────────────

export const getWritingRules = define({
  name: "get_writing_rules",
  short: "벨로그 글쓰기 규칙을 읽는다.",
  detailed:
    "서버의 rules/ 폴더에서 벨로그 제목·본문 규칙 파일을 읽는다. 글을 쓰기 전에 반드시 한 번 호출해 규칙을 확인한다. kind로 title, body, all 중 고른다.",
  schema: z.object({ reason, kind: z.enum(["title", "body", "all"]).default("all") }),
  jsonSchema: {
    type: "object",
    properties: { ...reasonProp, kind: { type: "string", enum: ["title", "body", "all"] } },
    required: ["reason"],
  },
  async run(_ctx, input) {
    return { output: { rules: await readRules(input.kind ?? "all") } };
  },
});

export const checkPostRulesTool = define({
  name: "check_post_rules",
  short: "초안이 규칙을 지키는지 검사한다.",
  detailed:
    "초안 제목과 본문이 벨로그 규칙(제목 머리말, '한줄 요약'으로 시작, 왜 썼는가·트러블슈팅·해결방법·배운점 섹션과 순서)을 지키는지 코드로 검사한다. " +
    "초안을 쓴 직후와 고친 직후에 반드시 호출한다. passed가 false인 항목은 detail을 보고 고친다.",
  schema: z.object({ reason, title: z.string(), body_markdown: z.string() }),
  jsonSchema: {
    type: "object",
    properties: { ...reasonProp, title: { type: "string" }, body_markdown: { type: "string" } },
    required: ["reason", "title", "body_markdown"],
  },
  async run(_ctx, input) {
    const checks = checkPostRules(input.title, input.body_markdown);
    return { output: { passed: checks.every((c) => c.passed), checks } };
  },
});

export const verifyReferencesTool = define({
  name: "verify_references",
  short: "커밋 SHA와 파일 경로가 실제로 있는지 확인한다.",
  detailed:
    "초안에 나온 커밋 SHA와 파일 경로가 실제 저장소에 있는지 GitHub에서 확인한다. 없는 근거(missing_shas, missing_paths)가 있으면 " +
    "그 내용을 고치거나 지우라고 알려야 한다. 검토할 때 check_post_rules와 함께 반드시 호출한다.",
  schema: z.object({ reason, shas: z.array(z.string()).default([]), paths: z.array(z.string()).default([]) }),
  jsonSchema: {
    type: "object",
    properties: {
      ...reasonProp,
      shas: { type: "array", items: { type: "string" }, description: "확인할 커밋 SHA 목록" },
      paths: { type: "array", items: { type: "string" }, description: "확인할 파일 경로 목록" },
    },
    required: ["reason", "shas", "paths"],
  },
  async run(ctx, input) {
    return { output: await verifyReferences(ctx.run.owner, ctx.run.repo, input.shas ?? [], input.paths ?? [], ctx.gh) };
  },
});

// ───────────────────────── 제출 도구 (단계를 끝냄) ─────────────────────────

const topicSchema = z.object({
  title: z.string().min(1),
  problem: z.string().min(1),
  cause: z.string().min(1),
  solution: z.string().min(1),
  evidence: z.array(evidenceSchema).min(1, "글감마다 근거가 1개 이상 필요"),
});

export const submitTopics = define({
  name: "submit_topics",
  short: "글감 후보를 제출한다.",
  detailed:
    "조사를 마치고 글감 후보 2~3개를 제출한다. 이 도구를 부르면 조사 단계가 끝나고 사람이 글감을 고른다. 글감마다 문제·원인·해결과 " +
    "실제로 확인한 근거(커밋 SHA, 파일 경로, 이슈 번호)를 붙인다. 서버가 근거가 실제로 있는지 확인하고, 없으면 오류를 돌려준다. " +
    "근거가 있는 트러블슈팅을 2개 이상 찾지 못했다면 topics를 비우고 insufficient에 이유를 적는다. 없는 내용을 지어내지 않는다.",
  schema: z.object({
    reason,
    plan_summary: z.string().default(""),
    insufficient: z.string().optional(),
    topics: z.array(topicSchema).max(3).default([]),
  }),
  jsonSchema: {
    type: "object",
    properties: {
      ...reasonProp,
      plan_summary: { type: "string", description: "어떤 순서로 무엇을 조사했는지 2~3문장" },
      insufficient: { type: "string", description: "글감이 부족할 때만: 부족한 이유와 사람에게 필요한 정보" },
      topics: {
        type: "array",
        maxItems: 3,
        items: {
          type: "object",
          properties: {
            title: { type: "string", description: "글감 한 줄 제목" },
            problem: { type: "string", description: "어떤 문제가 있었나" },
            cause: { type: "string", description: "원인은 무엇이었나" },
            solution: { type: "string", description: "어떻게 해결했나" },
            evidence: { type: "array", items: evidenceJson },
          },
          required: ["title", "problem", "cause", "solution", "evidence"],
        },
      },
    },
    required: ["reason", "plan_summary", "topics"],
  },
  async run(ctx, input) {
    if (!input.topics.length && !input.insufficient) {
      return { isError: true, output: { error: "topics가 비어 있으면 insufficient에 이유를 적어야 합니다." } };
    }
    if (input.topics.length === 1 && !input.insufficient) {
      return { isError: true, output: { error: "글감은 2~3개가 필요합니다. 더 찾을 수 없다면 insufficient에 이유를 적으세요." } };
    }
    const all = input.topics.flatMap((t) => t.evidence);
    const v = await verifyReferences(
      ctx.run.owner,
      ctx.run.repo,
      all.filter((e) => e.type === "commit").map((e) => e.ref),
      all.filter((e) => e.type === "file").map((e) => e.ref),
      ctx.gh,
    );
    if (!v.all_found) {
      return {
        isError: true,
        output: { error: "저장소에 없는 근거가 있습니다. 실제로 확인한 근거로 고쳐서 다시 제출하세요.", ...v },
      };
    }
    return { terminal: true, output: { accepted: true, topics: input.topics.length } };
  },
});

export const submitDraft = define({
  name: "submit_draft",
  short: "완성한 초안을 제출한다.",
  detailed:
    "완성한 벨로그 초안(제목, 마크다운 본문, 근거 목록)을 제출한다. 제출 전에 check_post_rules로 규칙을 확인한다. " +
    "이 도구를 부르면 작성 단계가 끝난다. references에는 본문에서 언급한 커밋·파일·이슈를 모두 넣는다.",
  schema: z.object({ reason, title: z.string().min(1), body_markdown: z.string().min(1), references: z.array(evidenceSchema).default([]) }),
  jsonSchema: {
    type: "object",
    properties: {
      ...reasonProp,
      title: { type: "string" },
      body_markdown: { type: "string", description: "벨로그에 붙여 넣을 마크다운 본문 (제목 제외)" },
      references: { type: "array", items: evidenceJson },
    },
    required: ["reason", "title", "body_markdown", "references"],
  },
  async run() {
    return { terminal: true, output: { accepted: true } };
  },
});

export const submitReview = define({
  name: "submit_review",
  short: "검토 결과를 제출한다.",
  detailed:
    "검토 결과를 제출한다. check_post_rules와 verify_references를 호출한 뒤에 부른다. 규칙 위반, 없는 근거, 글감과 맞지 않는 내용, " +
    "근거 없이 단정한 문장이 있으면 approved=false로 하고 issues에 작성자가 바로 고칠 수 있게 구체적으로 적는다.",
  schema: z.object({ reason, approved: z.boolean(), issues: z.array(z.string()).default([]) }),
  jsonSchema: {
    type: "object",
    properties: {
      ...reasonProp,
      approved: { type: "boolean" },
      issues: { type: "array", items: { type: "string" }, description: "고칠 점 목록 (승인이면 빈 배열)" },
    },
    required: ["reason", "approved", "issues"],
  },
  async run() {
    return { terminal: true, output: { accepted: true } };
  },
});

// ───────────────────────── 에이전트별 도구 묶음 ─────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyTool = ToolDef<any>;

const GITHUB_TOOLS: AnyTool[] = [githubGetRepo, githubListCommits, githubGetCommit, githubGetFile, githubListIssues];

export const TOOLSETS: Record<"researcher" | "writer" | "reviewer" | "single", AnyTool[]> = {
  researcher: [...GITHUB_TOOLS, submitTopics],
  writer: [getWritingRules, checkPostRulesTool, githubGetCommit, githubGetFile, submitDraft],
  // 검토 에이전트도 커밋 diff를 직접 볼 수 있어야 본문의 코드·오류 메시지가 실제로 있는지 대조할 수 있다 (실패 사례 F1 개선)
  reviewer: [checkPostRulesTool, verifyReferencesTool, githubGetCommit, submitReview],
  single: [...GITHUB_TOOLS, getWritingRules, checkPostRulesTool, verifyReferencesTool, submitDraft],
};

export const TERMINAL_TOOLS = new Set(["submit_topics", "submit_draft", "submit_review"]);

/** API에 보낼 도구 정의 (설명 방식은 실험 설정에 따라) */
export function toApiTools(tools: AnyTool[], style: "detailed" | "short"): FunctionDeclaration[] {
  return tools.map((t) => ({
    name: t.name,
    description: style === "detailed" ? t.detailed : t.short,
    parametersJsonSchema: t.jsonSchema,
  }));
}

export type { Evidence };
