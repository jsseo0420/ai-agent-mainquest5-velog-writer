// GitHub REST API 읽기 전용 클라이언트.
// - 실행에 정해진 저장소(owner/repo) 하나만 읽을 수 있다 (에이전트는 저장소를 바꿀 수 없음)
// - 5xx·네트워크 오류는 최대 2회 재시도, 사용량 한도는 즉시 중단, 404는 에이전트에게 오류로 전달

const API = "https://api.github.com";

/** 재시도해도 소용없는 오류 — 실행을 멈춰야 함 */
export class GitHubRateLimitError extends Error {}
/** 대상이 없음 — 에이전트가 다른 경로를 찾도록 도구 오류로 돌려줌 */
export class GitHubNotFoundError extends Error {}
export class GitHubError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export interface RetryEvent {
  attempt: number;
  error: string;
}

export interface GhOptions {
  onRetry?: (e: RetryEvent) => void;
  accept?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const RETRY_DELAYS = [1000, 3000];

export async function gh<T = unknown>(path: string, opts: GhOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: opts.accept ?? "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "velog-writer-agent",
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${API}${path}`, { headers, cache: "no-store" });
    } catch (e) {
      if (attempt < RETRY_DELAYS.length) {
        opts.onRetry?.({ attempt: attempt + 1, error: `network: ${(e as Error).message}` });
        await sleep(RETRY_DELAYS[attempt]);
        continue;
      }
      throw new GitHubError(`GitHub 연결 실패: ${(e as Error).message}`, 0);
    }
    if (res.ok) {
      return (opts.accept?.includes("raw") ? await res.text() : await res.json()) as T;
    }
    const remaining = res.headers.get("x-ratelimit-remaining");
    if (res.status === 429 || (res.status === 403 && remaining === "0")) {
      const reset = res.headers.get("x-ratelimit-reset");
      const when = reset ? new Date(Number(reset) * 1000).toLocaleTimeString("ko-KR") : "잠시 후";
      throw new GitHubRateLimitError(`GitHub API 사용량 한도 초과. ${when}에 다시 시도하세요.`);
    }
    if (res.status === 404 || res.status === 422 || res.status === 409) {
      throw new GitHubNotFoundError(`찾을 수 없음 (${res.status}): ${path}`);
    }
    if (res.status >= 500 && attempt < RETRY_DELAYS.length) {
      opts.onRetry?.({ attempt: attempt + 1, error: `HTTP ${res.status}` });
      await sleep(RETRY_DELAYS[attempt]);
      continue;
    }
    throw new GitHubError(`GitHub 오류 HTTP ${res.status}: ${path}`, res.status);
  }
}

/** "https://github.com/owner/repo(.git)(/...)" 또는 "owner/repo" → {owner, repo} */
export function parseRepoUrl(input: string): { owner: string; repo: string } | null {
  const s = input.trim().replace(/\.git$/, "").replace(/\/+$/, "");
  const m =
    s.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)/i) ?? s.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (!m) return null;
  return { owner: m[1], repo: m[2] };
}

export function truncate(s: string, max: number): { text: string; truncated: boolean } {
  if (s.length <= max) return { text: s, truncated: false };
  return { text: s.slice(0, max) + `\n…(${s.length - max}자 생략)`, truncated: true };
}
