// 벨로그 규칙 MCP 서버 (확장): 웹앱과 같은 규칙·검사 코드를 MCP 도구로 노출한다.
// Claude Code 등 MCP 클라이언트에서 벨로그 글을 쓸 때도 같은 규칙으로 쓰고 검사할 수 있다.
// 실행: npm run mcp  (stdio)
// Claude Code 등록: claude mcp add velog-rules -- npx tsx mcp/server.mts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { verifyReferences } from "../src/lib/references";
import { checkPostRules, readRules } from "../src/lib/rules";

const server = new McpServer({ name: "velog-rules", version: "1.0.0" });

server.registerTool(
  "get_writing_rules",
  {
    title: "벨로그 글쓰기 규칙 읽기",
    description: "아이펠 AI에이전트 부트캠프 벨로그 글의 제목·본문 규칙을 읽는다. 벨로그 글을 쓰기 전에 호출한다.",
    inputSchema: { kind: z.enum(["title", "body", "all"]).default("all").describe("읽을 규칙 종류") },
    annotations: { readOnlyHint: true },
  },
  async ({ kind }) => ({ content: [{ type: "text", text: JSON.stringify(await readRules(kind ?? "all"), null, 2) }] }),
);

server.registerTool(
  "check_post_rules",
  {
    title: "벨로그 초안 규칙 검사",
    description: "초안 제목과 마크다운 본문이 규칙(제목 머리말, 한줄 요약으로 시작, 왜 썼는가·트러블슈팅·해결방법·배운점 섹션과 순서)을 지키는지 코드로 검사한다.",
    inputSchema: { title: z.string(), body_markdown: z.string() },
    annotations: { readOnlyHint: true },
  },
  async ({ title, body_markdown }) => {
    const checks = checkPostRules(title, body_markdown);
    return { content: [{ type: "text", text: JSON.stringify({ passed: checks.every((c) => c.passed), checks }, null, 2) }] };
  },
);

server.registerTool(
  "verify_references",
  {
    title: "근거 검증",
    description: "글에 쓴 커밋 SHA와 파일 경로가 공개 GitHub 저장소에 실제로 있는지 확인한다 (읽기 전용).",
    inputSchema: {
      owner: z.string(),
      repo: z.string(),
      shas: z.array(z.string()).default([]),
      paths: z.array(z.string()).default([]),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ owner, repo, shas, paths }) => {
    try {
      const r = await verifyReferences(owner, repo, shas ?? [], paths ?? []);
      return { content: [{ type: "text", text: JSON.stringify(r, null, 2) }] };
    } catch (e) {
      return { isError: true, content: [{ type: "text", text: (e as Error).message }] };
    }
  },
);

await server.connect(new StdioServerTransport());
