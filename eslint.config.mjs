import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["components/**/*.{ts,tsx}", "hooks/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@modelcontextprotocol/client",
              message: "MCP 클라이언트는 서버 Route Handler에서만 사용합니다.",
            },
            {
              name: "@modelcontextprotocol/client/stdio",
              message: "STDIO transport는 서버 모듈에서만 import합니다.",
            },
          ],
          patterns: [
            {
              group: ["@/lib/mcp/stdio-transport", "@/lib/mcp/session"],
              message: "STDIO와 MCP 세션은 서버 모듈에서만 import합니다.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
