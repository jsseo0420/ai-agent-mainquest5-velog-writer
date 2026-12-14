// 근거 검증: 글에 나온 커밋 SHA와 파일 경로가 실제 저장소에 있는지 확인 (환각 방지)
import { gh, GitHubNotFoundError, type GhOptions } from "./github";
import type { Evidence } from "./types";

/** 본문에서 커밋 SHA 후보를 뽑는다: 백틱 안의 7~40자리 16진수, 또는 /commit/<sha> 링크 */
export function extractShas(body: string): string[] {
  const found = new Set<string>();
  for (const m of body.matchAll(/`([0-9a-f]{7,40})`/gi)) found.add(m[1].toLowerCase());
  for (const m of body.matchAll(/\/commit\/([0-9a-f]{7,40})/gi)) found.add(m[1].toLowerCase());
  return [...found];
}

export interface VerifyResult {
  missing_shas: string[];
  missing_paths: string[];
  checked: number;
  all_found: boolean;
}

export async function verifyReferences(
  owner: string,
  repo: string,
  shas: string[],
  paths: string[],
  opts: GhOptions = {},
): Promise<VerifyResult> {
  const uniqShas = [...new Set(shas.map((s) => s.trim().toLowerCase()).filter(Boolean))].slice(0, 15);
  const uniqPaths = [...new Set(paths.map((p) => p.trim().replace(/^\.?\//, "")).filter(Boolean))].slice(0, 15);
  const missing_shas: string[] = [];
  const missing_paths: string[] = [];

  const exists = async (p: string) => {
    try {
      await gh(p, opts);
      return true;
    } catch (e) {
      if (e instanceof GitHubNotFoundError) return false;
      throw e;
    }
  };

  for (const sha of uniqShas) {
    if (!/^[0-9a-f]{7,40}$/.test(sha) || !(await exists(`/repos/${owner}/${repo}/commits/${sha}`))) missing_shas.push(sha);
  }
  for (const p of uniqPaths) {
    const enc = p.split("/").map(encodeURIComponent).join("/");
    if (!(await exists(`/repos/${owner}/${repo}/contents/${enc}`))) missing_paths.push(p);
  }
  return {
    missing_shas,
    missing_paths,
    checked: uniqShas.length + uniqPaths.length,
    all_found: missing_shas.length === 0 && missing_paths.length === 0,
  };
}

/** 초안의 근거 목록 + 본문 SHA를 합쳐 검증 대상으로 만든다 */
export function referenceTargets(body: string, refs: Evidence[]): { shas: string[]; paths: string[] } {
  const shas = new Set(extractShas(body));
  const paths = new Set<string>();
  for (const r of refs) {
    if (r.type === "commit") shas.add(r.ref.toLowerCase());
    if (r.type === "file") paths.add(r.ref);
  }
  return { shas: [...shas], paths: [...paths] };
}

export function evidenceUrl(owner: string, repo: string, e: Evidence): string {
  const base = `https://github.com/${owner}/${repo}`;
  if (e.type === "commit") return `${base}/commit/${e.ref}`;
  if (e.type === "issue") return `${base}/issues/${e.ref.replace(/^#/, "")}`;
  return `${base}/blob/HEAD/${e.ref.replace(/^\.?\//, "")}`;
}
