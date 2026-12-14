"use client";
// S3. 결과: DB에 저장된 최종본을 직접 보여준다 (에이전트의 "완료" 메시지가 아니라 실제 결과물)
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api, Button, Card, time } from "@/components/ui";
import type { Post, Run } from "@/lib/types";

export default function ResultPage() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<{ run: Omit<Run, "messages">; post: Post | null } | null>(null);
  const [tab, setTab] = useState<"preview" | "markdown">("preview");
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    api<{ run: Omit<Run, "messages">; post: Post | null }>(`/api/runs/${id}`).then(setD);
  }, [id]);

  if (!d) return <p className="text-zinc-500">불러오는 중…</p>;
  const { run, post } = d;
  if (!post)
    return (
      <Card title="아직 저장된 결과물이 없습니다">
        <p className="text-sm text-zinc-600">초안을 승인하면 최종본이 저장됩니다.</p>
        <Link href={`/runs/${id}`} className="mt-3 inline-block text-sm text-brand underline">실행 화면으로</Link>
      </Card>
    );

  async function copy(text: string, label: string) {
    await navigator.clipboard.writeText(text);
    setCopied(label);
    setTimeout(() => setCopied(null), 1500);
  }

  function download() {
    const blob = new Blob([`# ${post!.title}\n\n${post!.body}\n`], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${run.repo}-velog.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const base = `https://github.com/${run.owner}/${run.repo}`;
  const refUrl = (e: { type: string; ref: string }) =>
    e.type === "commit" ? `${base}/commit/${e.ref}` : e.type === "issue" ? `${base}/issues/${e.ref.replace(/^#/, "")}` : `${base}/blob/HEAD/${e.ref}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href={`/runs/${id}`} className="text-sm text-zinc-500 hover:text-zinc-800">← 실행 {id}</Link>
          <h1 className="mt-1 text-xl font-bold">최종 결과물</h1>
          <p className="text-xs text-zinc-500">
            {time(post.created_at)} 저장 · {post.edited_by_human ? "사람이 직접 고친 뒤 승인" : "초안 그대로 승인"}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => copy(post.title, "제목")}>{copied === "제목" ? "복사됨 ✓" : "제목 복사"}</Button>
          <Button onClick={() => copy(post.body, "본문")}>{copied === "본문" ? "복사됨 ✓" : "본문 마크다운 복사"}</Button>
          <Button variant="ghost" onClick={download}>.md 다운로드</Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-4 flex gap-1 text-xs">
            <button onClick={() => setTab("preview")} className={`rounded px-2 py-1 ${tab === "preview" ? "bg-zinc-800 text-white" : "bg-zinc-100"}`}>미리보기</button>
            <button onClick={() => setTab("markdown")} className={`rounded px-2 py-1 ${tab === "markdown" ? "bg-zinc-800 text-white" : "bg-zinc-100"}`}>마크다운 원문</button>
          </div>
          <h2 className="mb-4 text-2xl font-bold">{post.title}</h2>
          {tab === "preview" ? (
            <article className="prose-velog">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{post.body}</ReactMarkdown>
            </article>
          ) : (
            <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg bg-zinc-50 p-4 font-mono text-xs leading-relaxed">{post.body}</pre>
          )}
        </Card>
        <div className="space-y-6">
          <Card title="규칙 검사">
            <ul className="space-y-1 text-sm">
              {post.checks.map((c) => (
                <li key={c.id} className={c.passed ? "text-emerald-700" : "text-red-700"}>
                  {c.passed ? "✓" : "✗"} {c.label}
                </li>
              ))}
            </ul>
          </Card>
          <Card title="근거">
            {post.refs.length === 0 ? (
              <p className="text-sm text-zinc-500">근거 목록 없음</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {post.refs.map((e, i) => (
                  <li key={i}>
                    <a href={refUrl(e)} target="_blank" rel="noreferrer" className="font-mono text-xs text-brand underline">
                      {e.type} {e.ref}
                    </a>
                    <div className="text-xs text-zinc-500">{e.note}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="벨로그에 올리기">
            <ol className="list-decimal space-y-1 pl-4 text-sm text-zinc-600">
              <li>제목 복사 → 벨로그 새 글 제목에 붙여넣기</li>
              <li>본문 마크다운 복사 → 본문에 붙여넣기</li>
              <li>태그·시리즈 지정 후 출간</li>
            </ol>
          </Card>
        </div>
      </div>
    </div>
  );
}
