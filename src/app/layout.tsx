import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "벨로그 글쓰기 에이전트",
  description: "실습 GitHub 저장소를 읽고 벨로그 회고 초안을 써 주는 에이전트",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <header className="border-b border-zinc-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
            <Link href="/" className="flex items-center gap-2 font-bold">
              <span className="grid h-7 w-7 place-items-center rounded-md bg-brand text-sm text-white">v</span>
              벨로그 글쓰기 에이전트
            </Link>
            <nav className="flex gap-5 text-sm text-zinc-600">
              <Link href="/" className="hover:text-zinc-900">새 실행</Link>
              <Link href="/dashboard" className="hover:text-zinc-900">대시보드</Link>
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8">{children}</main>
        <footer className="border-t border-zinc-200 py-4 text-center text-xs text-zinc-400">
          아이펠 AI에이전트 부트캠프 Main Quest 5
        </footer>
      </body>
    </html>
  );
}
