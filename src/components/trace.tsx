"use client";
// 실행 로그(트레이스) 타임라인과 단계별 병목 막대
import { useState } from "react";
import { num, secs, usd } from "./ui";
import type { Step } from "@/lib/types";

const KIND_STYLE: Record<string, { label: string; color: string }> = {
  llm: { label: "LLM", color: "bg-violet-100 text-violet-700" },
  tool: { label: "도구", color: "bg-sky-100 text-sky-700" },
  human: { label: "사람", color: "bg-amber-100 text-amber-800" },
  system: { label: "시스템", color: "bg-zinc-100 text-zinc-600" },
};

const AGENT_LABEL: Record<string, string> = { researcher: "조사", writer: "작성", reviewer: "검토", single: "단일" };

export function Trace({ steps }: { steps: Step[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!steps.length) return <p className="text-sm text-zinc-500">아직 기록이 없습니다.</p>;
  return (
    <ol className="space-y-1">
      {steps.map((s, i) => {
        const k = KIND_STYLE[s.kind] ?? KIND_STYLE.system;
        const isOpen = open === s.id;
        return (
          <li key={s.id} className={`rounded-lg border ${s.status === "error" ? "border-red-200 bg-red-50/40" : s.status === "retry" ? "border-amber-200 bg-amber-50/30" : "border-zinc-100"}`}>
            <button onClick={() => setOpen(isOpen ? null : s.id)} className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm">
              <span className="w-6 shrink-0 pt-0.5 text-right text-xs text-zinc-400 tabular-nums">{i + 1}</span>
              <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs ${k.color}`}>{k.label}</span>
              {s.agent && <span className="shrink-0 rounded bg-zinc-50 px-1.5 py-0.5 text-xs text-zinc-500">{AGENT_LABEL[s.agent] ?? s.agent}</span>}
              <span className="min-w-0 flex-1">
                <span className="font-mono text-xs font-semibold">{s.name}</span>
                {s.reason && <span className="ml-2 text-zinc-600">{s.kind === "llm" ? firstLine(s.reason) : s.reason}</span>}
              </span>
              <span className="shrink-0 text-right text-xs text-zinc-500 tabular-nums">
                {s.duration_ms > 0 && secs(s.duration_ms)}
                {s.cost > 0 && <span className="block">{usd(s.cost)}</span>}
              </span>
            </button>
            {isOpen && (
              <div className="space-y-2 border-t border-zinc-100 px-3 py-2 text-xs">
                {s.kind === "llm" && (
                  <div className="text-zinc-500">
                    입력 토큰 {num(s.input_tokens)} · 캐시 읽기 {num(s.cache_read_tokens)} · 캐시 쓰기 {num(s.cache_write_tokens)} · 출력 {num(s.output_tokens)}
                  </div>
                )}
                {s.reason && s.kind === "llm" && <Block label="생각 요약 / 응답" value={s.reason} />}
                {s.input != null && <Block label="입력" value={s.input} />}
                {s.output != null && <Block label="출력" value={s.output} />}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function firstLine(s: string) {
  const l = s.split("\n").find((x) => x.trim()) ?? "";
  return l.length > 110 ? l.slice(0, 110) + "…" : l;
}

function Block({ label, value }: { label: string; value: unknown }) {
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return (
    <div>
      <div className="mb-0.5 font-medium text-zinc-500">{label}</div>
      <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded bg-zinc-50 p-2 font-mono text-[11px] leading-relaxed">{text}</pre>
    </div>
  );
}

/** 단계(에이전트)별 소요 시간·비용 합계 → 병목 확인 */
export function PhaseBars({ steps }: { steps: Step[] }) {
  const groups = new Map<string, { ms: number; cost: number; tokens: number; llm: number; tools: number }>();
  for (const s of steps) {
    if (s.kind === "human") continue;
    const key = s.agent ? AGENT_LABEL[s.agent] ?? s.agent : s.phase === "approval" ? "저장" : "시스템";
    const g = groups.get(key) ?? { ms: 0, cost: 0, tokens: 0, llm: 0, tools: 0 };
    g.ms += s.duration_ms;
    g.cost += s.cost;
    g.tokens += s.input_tokens + s.output_tokens + s.cache_read_tokens + s.cache_write_tokens;
    if (s.kind === "llm") g.llm += 1;
    if (s.kind === "tool") g.tools += 1;
    groups.set(key, g);
  }
  const rows = [...groups.entries()].filter(([, g]) => g.ms > 0 || g.cost > 0);
  if (!rows.length) return <p className="text-sm text-zinc-500">아직 기록이 없습니다.</p>;
  const maxMs = Math.max(...rows.map(([, g]) => g.ms), 1);
  const maxCost = Math.max(...rows.map(([, g]) => g.cost), 1e-9);
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-zinc-500">
        <tr>
          <th className="pb-2 font-normal">단계</th>
          <th className="pb-2 font-normal">시간</th>
          <th className="pb-2 font-normal">비용</th>
          <th className="pb-2 text-right font-normal">LLM / 도구</th>
          <th className="pb-2 text-right font-normal">토큰</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([k, g]) => (
          <tr key={k}>
            <td className="py-1 pr-2 whitespace-nowrap">{k}</td>
            <td className="w-1/3 py-1 pr-3">
              <div className="flex items-center gap-2">
                <div className="h-2 rounded bg-violet-400" style={{ width: `${(g.ms / maxMs) * 100}%`, minWidth: 2 }} />
                <span className="text-xs tabular-nums text-zinc-600">{secs(g.ms)}</span>
              </div>
            </td>
            <td className="w-1/4 py-1 pr-3">
              <div className="flex items-center gap-2">
                <div className="h-2 rounded bg-emerald-400" style={{ width: `${(g.cost / maxCost) * 100}%`, minWidth: 2 }} />
                <span className="text-xs tabular-nums text-zinc-600">{usd(g.cost)}</span>
              </div>
            </td>
            <td className="py-1 text-right text-xs tabular-nums">{g.llm} / {g.tools}</td>
            <td className="py-1 text-right text-xs tabular-nums">{num(g.tokens)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
