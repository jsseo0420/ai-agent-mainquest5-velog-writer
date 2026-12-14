"use client";
// S4. 대시보드: 실험 설정별 성능 비교 + 단계별 병목 + 실행별 시간·비용
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, Card, num, secs, StatusBadge, time, usd } from "@/components/ui";
import type { Run } from "@/lib/types";

type Row = Omit<Run, "messages"> & { calls: { tools: number; llm: number; errors: number } };
interface Stats {
  phases: { phase: string; agent: string; kind: string; n: number; ms: number; tokens: number; cost: number }[];
  runs: Row[];
}

const AGENT_LABEL: Record<string, string> = { researcher: "조사", writer: "작성", reviewer: "검토", single: "단일", "-": "시스템/사람" };

const reachedDraft = (r: Row) => ["awaiting_approval", "completed"].includes(r.status);
const rulesOk = (r: Row) => !!r.context.checks?.length && r.context.checks.every((c) => c.passed);
const refsOk = (r: Row) => !!r.context.draft && (r.context.missingRefs?.shas.length ?? 0) + (r.context.missingRefs?.paths.length ?? 0) === 0;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "-");

export default function Dashboard() {
  const [s, setS] = useState<Stats | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<Stats>("/api/stats").then(setS).catch((e) => setErr(e.message));
  }, []);

  const experiments = useMemo(() => {
    if (!s) return [];
    const groups = new Map<string, Row[]>();
    for (const r of s.runs) {
      const tag = r.eval_tag?.split(":")[0] ?? "(일반 실행)";
      groups.set(tag, [...(groups.get(tag) ?? []), r]);
    }
    return [...groups.entries()].map(([tag, rs]) => {
      const done = rs.filter(reachedDraft);
      return {
        tag,
        n: rs.length,
        completion: pct(done.length, rs.length),
        rules: pct(done.filter(rulesOk).length, done.length),
        refs: pct(done.filter(refsOk).length, done.length),
        ms: avg(done.map((r) => r.active_ms)),
        cost: avg(rs.map((r) => r.total_cost)),
        tools: avg(rs.map((r) => r.calls.tools)),
        revisions: avg(done.map((r) => r.context.autoRevisions ?? 0)),
      };
    });
  }, [s]);

  if (err) return <p className="text-red-700">{err}</p>;
  if (!s) return <p className="text-zinc-500">불러오는 중…</p>;

  const agentTotals = new Map<string, { ms: number; cost: number; tokens: number; n: number }>();
  for (const p of s.phases) {
    if (p.kind === "human") continue;
    const k = AGENT_LABEL[p.agent] ?? p.agent;
    const g = agentTotals.get(k) ?? { ms: 0, cost: 0, tokens: 0, n: 0 };
    g.ms += p.ms;
    g.cost += p.cost;
    g.tokens += p.tokens;
    g.n += p.n;
    agentTotals.set(k, g);
  }
  const maxMs = Math.max(...[...agentTotals.values()].map((g) => g.ms), 1);
  const totalCost = s.runs.reduce((a, r) => a + r.total_cost, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <h1 className="text-xl font-bold">대시보드</h1>
        <p className="text-sm text-zinc-500">실행 {s.runs.length}개 · 누적 비용 {usd(totalCost)}</p>
      </div>

      <Card title="실험 설정별 성능" right={<span className="text-xs text-zinc-500">npm run eval 결과 (eval_tag 기준)</span>}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-zinc-500">
              <tr className="border-b border-zinc-100">
                <th className="py-2 pr-3 font-normal">설정</th>
                <th className="py-2 pr-3 text-right font-normal">실행</th>
                <th className="py-2 pr-3 text-right font-normal">작업 완료율</th>
                <th className="py-2 pr-3 text-right font-normal">규칙 준수율</th>
                <th className="py-2 pr-3 text-right font-normal">근거 정확</th>
                <th className="py-2 pr-3 text-right font-normal">평균 시간</th>
                <th className="py-2 pr-3 text-right font-normal">평균 비용</th>
                <th className="py-2 pr-3 text-right font-normal">평균 도구 호출</th>
                <th className="py-2 text-right font-normal">평균 자동 수정</th>
              </tr>
            </thead>
            <tbody>
              {experiments.map((e) => (
                <tr key={e.tag} className="border-b border-zinc-50">
                  <td className="py-2 pr-3 font-mono text-xs">{e.tag}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{e.n}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{e.completion}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{e.rules}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{e.refs}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{secs(e.ms)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{usd(e.cost)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{e.tools.toFixed(1)}</td>
                  <td className="py-2 text-right tabular-nums">{e.revisions.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="에이전트별 누적 시간·비용 (병목)">
        <div className="space-y-2">
          {[...agentTotals.entries()].map(([k, g]) => (
            <div key={k} className="flex items-center gap-3 text-sm">
              <span className="w-24 shrink-0">{k}</span>
              <div className="flex-1">
                <div className="h-3 rounded bg-violet-400" style={{ width: `${(g.ms / maxMs) * 100}%`, minWidth: 2 }} />
              </div>
              <span className="w-24 text-right tabular-nums text-zinc-600">{secs(g.ms)}</span>
              <span className="w-20 text-right tabular-nums text-zinc-600">{usd(g.cost)}</span>
              <span className="w-28 text-right tabular-nums text-xs text-zinc-500">{num(g.tokens)} 토큰</span>
            </div>
          ))}
        </div>
      </Card>

      <Card title="전체 실행">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-zinc-500">
              <tr className="border-b border-zinc-100">
                <th className="py-2 pr-3 font-normal">시작</th>
                <th className="py-2 pr-3 font-normal">저장소</th>
                <th className="py-2 pr-3 font-normal">설정</th>
                <th className="py-2 pr-3 font-normal">상태</th>
                <th className="py-2 pr-3 text-right font-normal">시간</th>
                <th className="py-2 pr-3 text-right font-normal">비용</th>
                <th className="py-2 pr-3 text-right font-normal">LLM/도구</th>
                <th className="py-2 font-normal">실패 이유</th>
              </tr>
            </thead>
            <tbody>
              {s.runs.map((r) => (
                <tr key={r.id} className="border-b border-zinc-50 align-top">
                  <td className="py-2 pr-3 whitespace-nowrap text-zinc-500">{time(r.created_at)}</td>
                  <td className="py-2 pr-3"><Link href={`/runs/${r.id}`} className="hover:text-brand">{r.owner}/{r.repo}</Link></td>
                  <td className="py-2 pr-3 font-mono text-xs">{r.eval_tag ?? "-"}</td>
                  <td className="py-2 pr-3"><StatusBadge status={r.status} /></td>
                  <td className="py-2 pr-3 text-right tabular-nums">{secs(r.active_ms)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{usd(r.total_cost)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{r.calls.llm}/{r.calls.tools}</td>
                  <td className="py-2 text-xs text-red-700">{r.status === "failed" ? r.context.failureReason ?? r.error : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
