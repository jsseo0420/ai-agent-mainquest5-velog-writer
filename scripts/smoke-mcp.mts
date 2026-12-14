// MCP 서버 시험: npm run test:mcp — 서버를 띄우고 클라이언트로 도구 목록과 검사 도구를 호출한다
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({ command: process.execPath, args: ["--import", "tsx", "mcp/server.mts"] });
const client = new Client({ name: "smoke", version: "1.0.0" });
await client.connect(transport);
const { tools } = await client.listTools();
console.log("도구:", tools.map((t) => t.name).join(", "));
const r = await client.callTool({ name: "check_post_rules", arguments: { title: "제목", body_markdown: "## 한줄 요약\n요약" } });
console.log((r.content as { text: string }[])[0].text);
await client.close();
