"use client";
import type { RunStatus } from "@/lib/types";

export const STATUS_LABEL: Record<RunStatus, string> = {
  queued: "대기",
  researching: "조사 중",
  awaiting_topic: "글감 선택 대기",
  writing: "작성 중",
  awaiting_approval: "승인 대기",
  completed: "완료",
  failed: "실패",
  cancelled: "중단",
};

const STATUS_COLOR: Record<RunStatus, string> = {
  queued: "bg-zinc-100 text-zinc-600",
  researching: "bg-blue-50 text-blue-700",
  awaiting_topic: "bg-amber-50 text-amber-700",
  writing: "bg-blue-50 text-blue-700",
  awaiting_approval: "bg-amber-50 text-amber-700",
  completed: "bg-emerald-50 text-emerald-700",
  failed: "bg-red-50 text-red-700",
  cancelled: "bg-zinc-100 text-zinc-500",
};

export function StatusBadge({ status }: { status: RunStatus }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_COLOR[status]}`}>{STATUS_LABEL[status]}</span>;
}

export const usd = (n: number) => `$${(n ?? 0).toFixed(n >= 1 ? 2 : 4)}`;
export const secs = (ms: number) =>
  ms >= 60_000 ? `${Math.floor(ms / 60_000)}분 ${Math.round((ms % 60_000) / 1000)}초` : `${((ms ?? 0) / 1000).toFixed(1)}초`;
export const num = (n: number) => (n ?? 0).toLocaleString("ko-KR");
export const time = (s: string) => new Date(s).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

export function Card({ title, children, right, className = "" }: { title?: string; children: React.ReactNode; right?: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-zinc-200 bg-white p-5 ${className}`}>
      {(title || right) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          {title && <h2 className="font-semibold">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Button({ variant = "primary", className = "", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" }) {
  const v =
    variant === "primary"
      ? "bg-brand text-white hover:brightness-95"
      : variant === "danger"
        ? "border border-red-200 text-red-600 hover:bg-red-50"
        : "border border-zinc-300 text-zinc-700 hover:bg-zinc-50";
  return <button {...p} className={`rounded-lg px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${v} ${className}`} />;
}

export async function api<T = unknown>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(
    url,
    body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data as T;
}
