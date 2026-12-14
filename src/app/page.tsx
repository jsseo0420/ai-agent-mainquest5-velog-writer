"use client";
// S1. 홈: 저장소 URL로 새 실행 시작 + 최근 실행 목록
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, Button, Card, secs, StatusBadge, time, usd } from "@/components/ui";
import type { Run } from "@/lib/types";

type RunRow = Omit<Run, "messages">;

export default function Home() {
  const router = useRouter();
  const [repoUrl, setRepoUrl] = useState("");
  const [topicHint, setTopicHint] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runs, setRuns] = useState<RunRow[] | null>(null);

  useEffect(() => {
    api<{ runs: RunRow[] }>("/api/runs")
      .then((d) => setRuns(d.runs.filter((r) => !r.eval_tag)))
      .catch((e) => setError(e.message));
  }, []);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { run } = await api<{ run: Run }>("/api/runs", { repoUrl, topicHint });
      router.push(`/runs/${run.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <section className="space-y-2">
        <h1 className="text-2xl font-bold">실습 저장소로 벨로그 회고 초안 만들기</h1>
        <p className="text-zinc-600">
          공개 GitHub 저장소 URL을 넣으면 에이전트가 README·커밋을 조사해 트러블슈팅 글감을 찾고, 고른 글감으로 규칙에 맞는 초안을 씁니다.
          <br />
          글감 선택과 최종 승인은 직접 합니다.
        </p>
      </section>

      <Card>
        <form onSubmit={start} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-sm font-medium">GitHub 저장소 URL *</span>
            <input
              required
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              placeholder="https://github.com/owner/repo"
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-brand"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">쓰고 싶은 주제 힌트 (선택)</span>
            <input
              value={topicHint}
              onChange={(e) => setTopicHint(e.target.value)}
              placeholder="예: 배포할 때 환경변수 때문에 막혔던 일"
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-brand"
            />
          </label>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="flex items-center justify-between">
            <p className="text-xs text-zinc-500">제목 머리말 [아이펠 AI에이전트 부트캠프] · 한줄 요약 → 왜 썼는가 → 트러블슈팅 → 해결방법 → 배운점</p>
            <Button disabled={busy}>{busy ? "시작하는 중…" : "에이전트 실행"}</Button>
          </div>
        </form>
      </Card>

      <Card title="최근 실행">
        {!runs ? (
          <p className="text-sm text-zinc-500">불러오는 중…</p>
        ) : runs.length === 0 ? (
          <p className="text-sm text-zinc-500">아직 실행이 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-zinc-500">
                <tr className="border-b border-zinc-100">
                  <th className="py-2 pr-3 font-normal">시작</th>
                  <th className="py-2 pr-3 font-normal">저장소</th>
                  <th className="py-2 pr-3 font-normal">상태</th>
                  <th className="py-2 pr-3 text-right font-normal">소요 시간</th>
                  <th className="py-2 pr-3 text-right font-normal">비용</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="border-b border-zinc-50 hover:bg-zinc-50">
                    <td className="py-2 pr-3 text-zinc-500">{time(r.created_at)}</td>
                    <td className="py-2 pr-3">
                      <Link href={`/runs/${r.id}`} className="font-medium hover:text-brand">
                        {r.owner}/{r.repo}
                      </Link>
                      {r.context?.draft?.title && <div className="truncate text-xs text-zinc-500">{r.context.draft.title}</div>}
                    </td>
                    <td className="py-2 pr-3"><StatusBadge status={r.status} /></td>
                    <td className="py-2 pr-3 text-right tabular-nums">{secs(r.active_ms)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{usd(r.total_cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
