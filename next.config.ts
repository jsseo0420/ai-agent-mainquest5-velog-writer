import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite(로컬 DB)는 WASM 파일을 쓰므로 번들하지 않고 그대로 불러온다
  serverExternalPackages: ["@electric-sql/pglite"],
  // 규칙 파일 읽기 도구가 서버에서 rules/ 폴더를 읽을 수 있게 배포 결과에 포함
  outputFileTracingIncludes: {
    "/api/**": ["./rules/**"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
