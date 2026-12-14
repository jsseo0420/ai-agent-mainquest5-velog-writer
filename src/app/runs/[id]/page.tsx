"use client";
// S2. 실행 상세: 단계 진행, 실시간 트레이스, 사람 개입 패널
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api, Button, Card, num, secs, StatusBadge, usd } from "@/components/ui";
import { Trace, PhaseBars } from "@/components/trace";
import { ACTIVE_STATUSES, type Post, type Run, type Step, type Topic } from "@/lib/types";

interface Detail {
  run: Omit<Run, "messages">;
  steps: Step[];
  post: Post | null;
}

const STAGES = [
  { key: "research", label: "수집" },
  { key: "topic", label: "글감 선택" },
  { key: "write", label: "작성" },
  { key: "review", label: "검토" },
  { key: "approval", label: "승인" },
];

function stageIndex(run: Detail["run"]): number {
  switch (run.status) {
    case "queued":
    case "researching":
      return run.agent === "single" ? 2 : 0;
    case "awaiting_topic":
      return 1;
    case "writing":
      return run.phase === "review" ? 3 : 2;
    case "awaiting_approval":
      return 4;
    case "completed":
      return 5;
    default:
      return run.phase === "research" ? 0 : run.phase === "review" ? 3 : 2;
  }
}

export default function RunPage() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const advancing = useRef(false);

  const load = useCallback(async () => {
    try {
      setD(await api<Detail>(`/api/runs/${id}`));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  // 자동으로 진행되는 상태면 advance를 반복 호출 (요청 1번 = 최대 약 45초 진행 후 저장)
  const drive = useCallback(async () => {
    if (advancing.current) return;
    advancing.current = true;
    try {
      for (let i = 0; i < 40; i++) {
        const { run } = await api<{ run: Detail["run"] }>(`/api/runs/${id}/advance`, {});
        await load();
        if (!ACTIVE_STATUSES.includes(run.status)) break;
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      advancing.current = false;
    }
  }, [id, load]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const status = d?.run.status;
  useEffect(() => {
    if (!status || !ACTIVE_STATUSES.includes(status)) return;
    const t = setTimeout(drive, 0);
    return () => clearTimeout(t);
  }, [status, drive]);

  // 진행 중에는 2초마다 트레이스 새로고침
  useEffect(() => {
    if (!status || !ACTIVE_STATUSES.includes(status)) return;
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [status, load]);

  async function act(path: string, body: unknown = {}) {
    setError(null);
    try {
      await api(`/api/runs/${id}/${path}`, body);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!d) return <p className="text-zinc-500">{error ?? "불러오는 중…"}</p>;
  const { run, steps, post } = d;
  const si = stageIndex(run);
  const active = ACTIVE_STATUSES.includes(run.status);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold">
              <a href={run.repo_url} target="_blank" rel="noreferrer" className="hover:text-brand">
                {run.owner}/{run.repo}
              </a>
            </h1>
            <StatusBadge status={run.status} />
            {active && <span className="animate-pulse text-xs text-blue-600">● 진행 중</span>}
          </div>
          <p className="mt-1 text-sm text-zinc-500">
            실행 {run.id}
            {run.topic_hint && ` · 주제 힌트: ${run.topic_hint}`}
          </p>
        </div>
        <div className="grid grid-cols-4 gap-4 text-right text-sm">
          <Stat label="소요 시간" value={secs(run.active_ms)} />
          <Stat label="비용" value={usd(run.total_cost)} />
          <Stat label="토큰" value={num(run.total_input_tokens + run.total_output_tokens)} />
          <Stat label="스텝" value={num(steps.length)} />
        </div>
      </div>

      <ol className="flex items-center gap-2 text-sm">
        {STAGES.map((s, i) => (
          <li key={s.key} className="flex items-center gap-2">
            <span
              className={`rounded-full px-3 py-1 ${
                i < si
                  ? "bg-emerald-50 text-emerald-700"
                  : i === si && run.status === "failed"
                    ? "bg-red-100 text-red-700"
                    : i === si && run.status !== "completed" && run.status !== "cancelled"
                      ? "bg-brand text-white"
                      : "bg-zinc-100 text-zinc-400"
              }`}
            >
              {i < si ? "✓ " : ""}
              {s.label}
            </span>
            {i < STAGES.length - 1 && <span className="text-zinc-300">→</span>}
          </li>
        ))}
      </ol>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3 lg:order-1 order-2">
          <Card title="실행 로그 (트레이스)" right={<span className="text-xs text-zinc-500">스텝을 누르면 입력·출력을 볼 수 있습니다</span>}>
            <Trace steps={steps} />
          </Card>
          <Card title="단계별 시간·비용">
            <PhaseBars steps={steps} />
          </Card>
        </div>
        <div className="space-y-6 lg:col-span-2 lg:order-2 order-1">
          <ActionPanel run={run} post={post} act={act} />
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function ActionPanel({ run, post, act }: { run: Detail["run"]; post: Post | null; act: (path: string, body?: unknown) => Promise<void> }) {
  const c = run.context;
  if (run.status === "awaiting_topic") return <TopicPicker run={run} act={act} />;
  if (run.status === "awaiting_approval") return <ApprovalPanel run={run} act={act} />;
  if (run.status === "completed")
    return (
      <Card title="✅ 완료">
        <p className="text-sm text-zinc-600">승인된 최종본이 저장되었습니다.</p>
        {post && <p className="mt-2 font-medium">{post.title}</p>}
        <Link href={`/runs/${run.id}/result`} className="mt-4 inline-block rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white">
          결과물 보기 · 복사
        </Link>
      </Card>
    );
  if (run.status === "failed")
    return (
      <Card title="⚠️ 실패">
        <p className="text-sm text-red-700">{c.failureReason ?? run.error}</p>
        <p className="mt-2 text-xs text-zinc-500">마지막으로 저장된 스텝부터 이어서 실행할 수 있습니다.</p>
        <div className="mt-4 flex gap-2">
          {c.resumeStatus && <Button onClick={() => act("resume")}>이어서 실행</Button>}
          <Link href="/" className="rounded-lg border border-zinc-300 px-4 py-2 text-sm">새로 실행</Link>
        </div>
      </Card>
    );
  if (run.status === "cancelled")
    return (
      <Card title="중단됨">
        <p className="text-sm text-zinc-600">이 실행은 중단되었습니다.</p>
      </Card>
    );
  return (
    <Card title="에이전트가 일하는 중">
      <p className="text-sm text-zinc-600">
        {run.agent === "researcher" && "조사 에이전트가 저장소를 살펴보며 트러블슈팅 글감을 찾고 있습니다."}
        {run.agent === "writer" && "작성 에이전트가 고른 글감으로 초안을 쓰고 있습니다."}
        {run.agent === "reviewer" && "검토 에이전트가 규칙과 근거를 확인하고 있습니다."}
        {run.agent === "single" && "단일 에이전트가 조사부터 작성까지 진행 중입니다."}
        {!run.agent && "실행을 준비하고 있습니다."}
      </p>
      <p className="mt-2 text-xs text-zinc-500">
        도구 호출 {run.tool_calls}회 · LLM 호출 {run.llm_turns}회 (이번 단계)
        {(c.autoRevisions ?? 0) > 0 && ` · 자동 수정 ${c.autoRevisions}회차`}
      </p>
      <Button variant="danger" className="mt-4" onClick={() => act("cancel")}>
        중단
      </Button>
    </Card>
  );
}

function TopicPicker({ run, act }: { run: Detail["run"]; act: (path: string, body?: unknown) => Promise<void> }) {
  const topics = run.context.topics ?? [];
  const [sel, setSel] = useState<string>(topics[0]?.id ?? "custom");
  const [note, setNote] = useState("");
  const [edit, setEdit] = useState<Partial<Topic>>({});
  const [custom, setCustom] = useState({ title: "", problem: "", cause: "", solution: "" });
  const [busy, setBusy] = useState(false);
  const chosen = topics.find((t) => t.id === sel);

  async function submit() {
    setBusy(true);
    await act("topic", sel === "custom" ? { custom, note } : { topicId: sel, note, edits: Object.keys(edit).length ? edit : undefined });
    setBusy(false);
  }

  return (
    <Card title="✋ 글감을 골라 주세요">
      {run.context.plan && <p className="mb-3 text-xs text-zinc-500">조사 요약: {run.context.plan}</p>}
      {run.context.insufficient && (
        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">에이전트 메모: {run.context.insufficient}</p>
      )}
      <div className="space-y-2">
        {topics.map((t) => (
          <label key={t.id} className={`block cursor-pointer rounded-lg border p-3 text-sm ${sel === t.id ? "border-brand bg-emerald-50/40" : "border-zinc-200"}`}>
            <div className="flex items-start gap-2">
              <input type="radio" checked={sel === t.id} onChange={() => { setSel(t.id); setEdit({}); }} className="mt-1" />
              <div className="space-y-1">
                <div className="font-medium">{t.title}</div>
                <div><b className="text-zinc-500">문제</b> {t.problem}</div>
                <div><b className="text-zinc-500">원인</b> {t.cause}</div>
                <div><b className="text-zinc-500">해결</b> {t.solution}</div>
                <div className="flex flex-wrap gap-1 pt-1">
                  {t.evidence.map((e, i) => (
                    <a key={i} href={evUrl(run, e)} target="_blank" rel="noreferrer" title={e.note} className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs hover:bg-zinc-200">
                      {e.type === "commit" ? "⎇" : e.type === "file" ? "📄" : "#"} {e.ref}
                    </a>
                  ))}
                </div>
              </div>
            </div>
          </label>
        ))}
        <label className={`block cursor-pointer rounded-lg border p-3 text-sm ${sel === "custom" ? "border-brand bg-emerald-50/40" : "border-zinc-200"}`}>
          <div className="flex items-center gap-2">
            <input type="radio" checked={sel === "custom"} onChange={() => setSel("custom")} />
            <span className="font-medium">직접 입력</span>
          </div>
        </label>
      </div>

      {sel === "custom" ? (
        <div className="mt-3 space-y-2">
          {(["title", "problem", "cause", "solution"] as const).map((k) => (
            <input key={k} value={custom[k]} onChange={(e) => setCustom({ ...custom, [k]: e.target.value })} placeholder={{ title: "글감 제목", problem: "어떤 문제였나", cause: "원인", solution: "해결 방법" }[k]} className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-sm" />
          ))}
        </div>
      ) : (
        chosen && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-zinc-600">선택한 글감 내용 고치기</summary>
            <div className="mt-2 space-y-2">
              {(["title", "problem", "cause", "solution"] as const).map((k) => (
                <textarea key={k} defaultValue={chosen[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} rows={k === "title" ? 1 : 2} className="w-full rounded-lg border border-zinc-300 px-3 py-1.5" />
              ))}
            </div>
          </details>
        )
      )}
      <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="작성 에이전트에게 덧붙일 메모 (선택). 예: 처음엔 버전 문제인 줄 알았던 과정도 넣어줘" rows={2} className="mt-3 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm" />
      <div className="mt-3 flex justify-between">
        <Button variant="ghost" onClick={() => act("cancel")}>중단</Button>
        <Button disabled={busy || (sel === "custom" && !custom.title)} onClick={submit}>
          {busy ? "시작하는 중…" : "이 글감으로 작성"}
        </Button>
      </div>
    </Card>
  );
}

function ApprovalPanel({ run, act }: { run: Detail["run"]; act: (path: string, body?: unknown) => Promise<void> }) {
  const draft = run.context.draft!;
  const [mode, setMode] = useState<"preview" | "edit">("preview");
  const [title, setTitle] = useState(draft.title);
  const [body, setBody] = useState(draft.body);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const checks = run.context.checks ?? [];
  const missing = run.context.missingRefs;
  const revLeft = 3 - (run.context.humanRevisions ?? 0);

  async function go(path: string, b: unknown) {
    setBusy(true);
    await act(path, b);
    setBusy(false);
  }

  return (
    <Card title="✋ 초안을 확인하고 승인해 주세요">
      <ul className="mb-3 space-y-1 text-xs">
        {checks.map((c) => (
          <li key={c.id} className={c.passed ? "text-emerald-700" : "text-red-700"}>
            {c.passed ? "✓" : "✗"} {c.label}
            {!c.passed && ` — ${c.detail}`}
          </li>
        ))}
        <li className={missing && (missing.shas.length || missing.paths.length) ? "text-red-700" : "text-emerald-700"}>
          {missing && (missing.shas.length || missing.paths.length) ? `✗ 저장소에 없는 근거: ${[...missing.shas, ...missing.paths].join(", ")}` : "✓ 근거(커밋·파일)가 모두 저장소에 있음"}
        </li>
      </ul>
      {(run.context.reviewNotes?.length ?? 0) > 0 && (
        <details className="mb-3 text-xs text-amber-800">
          <summary className="cursor-pointer">검토 에이전트 메모 {run.context.reviewNotes!.length}건</summary>
          <ul className="mt-1 list-disc pl-4">{run.context.reviewNotes!.map((n, i) => <li key={i}>{n}</li>)}</ul>
        </details>
      )}
      <div className="mb-2 flex gap-1 text-xs">
        <button onClick={() => setMode("preview")} className={`rounded px-2 py-1 ${mode === "preview" ? "bg-zinc-800 text-white" : "bg-zinc-100"}`}>미리보기</button>
        <button onClick={() => setMode("edit")} className={`rounded px-2 py-1 ${mode === "edit" ? "bg-zinc-800 text-white" : "bg-zinc-100"}`}>직접 고치기</button>
      </div>
      {mode === "preview" ? (
        <div className="max-h-[480px] overflow-y-auto rounded-lg border border-zinc-200 p-4">
          <h2 className="mb-2 text-lg font-bold">{title}</h2>
          <div className="prose-velog text-sm">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{body}</ReactMarkdown>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium" />
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={18} className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs" />
        </div>
      )}
      <div className="mt-4 space-y-3">
        <Button className="w-full" disabled={busy} onClick={() => go("decision", { action: "approve", title, body })}>
          {title !== draft.title || body !== draft.body ? "고친 내용으로 승인·저장" : "승인하고 저장"}
        </Button>
        <div className="flex gap-2">
          <input value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="수정 요청 (예: 해결방법에 코드 예시를 넣어줘)" className="flex-1 rounded-lg border border-zinc-300 px-3 py-2 text-sm" />
          <Button variant="ghost" disabled={busy || !feedback.trim() || revLeft <= 0} onClick={() => go("decision", { action: "revise", feedback })}>
            수정 요청 ({revLeft})
          </Button>
        </div>
        <Button variant="danger" className="w-full" disabled={busy} onClick={() => go("decision", { action: "reject" })}>
          반려
        </Button>
      </div>
    </Card>
  );
}

function evUrl(run: Detail["run"], e: { type: string; ref: string }) {
  const base = `https://github.com/${run.owner}/${run.repo}`;
  if (e.type === "commit") return `${base}/commit/${e.ref}`;
  if (e.type === "issue") return `${base}/issues/${e.ref.replace(/^#/, "")}`;
  return `${base}/blob/HEAD/${e.ref}`;
}
