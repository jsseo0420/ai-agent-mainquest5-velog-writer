// Postgres 연결. DATABASE_URL이 있으면 Neon(서버리스 Postgres), 없으면 로컬 PGlite(파일에 저장되는 내장 Postgres).
// 두 경우 모두 같은 SQL을 쓴다.

type Row = Record<string, unknown>;
type QueryFn = (text: string, params?: unknown[]) => Promise<Row[]>;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  repo_url TEXT NOT NULL,
  owner TEXT NOT NULL,
  repo TEXT NOT NULL,
  topic_hint TEXT,
  status TEXT NOT NULL,
  phase TEXT,
  agent TEXT,
  settings JSONB NOT NULL,
  context JSONB NOT NULL DEFAULT '{}'::jsonb,
  messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  tool_calls INTEGER NOT NULL DEFAULT 0,
  llm_turns INTEGER NOT NULL DEFAULT 0,
  total_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_input_tokens INTEGER NOT NULL DEFAULT 0,
  total_output_tokens INTEGER NOT NULL DEFAULT 0,
  active_ms INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  error TEXT,
  eval_tag TEXT
);
CREATE TABLE IF NOT EXISTS steps (
  id SERIAL PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  kind TEXT NOT NULL,
  agent TEXT,
  phase TEXT,
  name TEXT NOT NULL,
  reason TEXT,
  input JSONB,
  output JSONB,
  status TEXT NOT NULL DEFAULT 'ok',
  duration_ms INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  cost DOUBLE PRECISION NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS steps_run_idx ON steps(run_id, id);
CREATE TABLE IF NOT EXISTS posts (
  id SERIAL PRIMARY KEY,
  run_id TEXT NOT NULL UNIQUE REFERENCES runs(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  refs JSONB NOT NULL DEFAULT '[]'::jsonb,
  checks JSONB NOT NULL DEFAULT '[]'::jsonb,
  edited_by_human BOOLEAN NOT NULL DEFAULT false
);
`;

let queryFn: Promise<QueryFn> | null = null;

async function connect(): Promise<QueryFn> {
  const url = process.env.DATABASE_URL;
  let q: QueryFn;
  if (url) {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(url);
    q = async (text, params = []) => (await sql.query(text, params)) as Row[];
  } else {
    const { PGlite } = await import("@electric-sql/pglite");
    // 로컬 개발용. Vercel처럼 디스크가 사라지는 환경에서는 DATABASE_URL을 꼭 설정한다.
    const dataDir = process.env.VERCEL ? "memory://" : process.env.PGLITE_DIR || "./.data/pglite";
    if (!dataDir.startsWith("memory://")) {
      const { mkdirSync } = await import("fs");
      mkdirSync(dataDir, { recursive: true });
    }
    const db = new PGlite(dataDir);
    await db.waitReady;
    q = async (text, params = []) => (await db.query<Row>(text, params)).rows;
    // PGlite는 한 번에 여러 문장을 query로 못 보내므로 exec 사용
    await db.exec(SCHEMA);
    return q;
  }
  for (const stmt of SCHEMA.split(";").map((s) => s.trim()).filter(Boolean)) {
    await q(stmt);
  }
  return q;
}

export async function query<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  if (!queryFn) {
    queryFn = connect().catch((e) => {
      queryFn = null;
      throw e;
    });
  }
  const q = await queryFn;
  return (await q(text, params)) as T[];
}
