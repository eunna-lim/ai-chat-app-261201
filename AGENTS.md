# AGENTS.md

## Operational Commands

패키지 매니저는 `pnpm`만 사용한다. `npm`, `yarn`, `bun`으로 설치하거나 스크립트를 실행하지 않는다.

- 설치: `pnpm install`
- 개발 서버: `pnpm dev`
- 프로덕션 빌드: `pnpm build`
- 프로덕션 실행: `pnpm start`
- 린트: `pnpm lint`
- 타입체크: `pnpm exec tsc --noEmit`
- UI 추가: `pnpm dlx shadcn@latest add <component>`

테스트 러너, `typecheck`, `format` 스크립트는 없다. 없는 스크립트를 `package.json`에 추가하지 않는다.

## Golden Rules

### Immutable

- LLM(Gemini)과 MCP 호출은 서버에서만 한다. 클라이언트가 직접 호출하는 외부 API는 Supabase Auth와 Data API뿐이고, 키는 publishable 키만 쓴다.
- 비밀값은 `.env.local`에만 둔다. 코드, 로그, 클라이언트 번들에 넣지 않고 커밋하지 않는다. `service_role` 키는 두지 않는다.
- 대화와 MCP 서버 메타는 Supabase Postgres에 둔다. ORM은 쓰지 않는다. 스키마 변경은 `supabase/migrations`에 남기고 Supabase MCP로 적용한다.
- MCP HTTP 헤더 비밀값은 브라우저 `localStorage`에만 둔다. DB, 로그, 내보낸 설정에 넣지 않는다.
- `next.config.ts`의 `cacheComponents`와 `partialPrefetching`을 끄지 않는다.
- UI 프리미티브는 shadcn/ui다. 다른 컴포넌트 라이브러리로 교체하지 않는다.

### Do

- 요청된 MVP 범위만 구현한다.
- 서버 로직은 Route Handler에 둔다. 채팅 스트림 경로는 `app/api/chat/stream`이다.
- 스트림은 요청의 `AbortSignal`로 취소할 수 있게 한다.
- 손으로 작성한 모듈은 한 가지 책임만 갖고, 약 500줄을 넘기면 분리한다.
- 앱 코드의 import는 `@/`를 사용한다.

### Don't

- `GEMINI_API_KEY`, `LLM_MODEL`을 클라이언트 컴포넌트나 `NEXT_PUBLIC_` 변수로 노출하지 않는다.
- `tailwind.config.ts`를 추가하지 않는다. Tailwind v4 테마는 `app/globals.css`다.
- 기본 프리미티브로 Radix를 설치하지 않는다. 이 프로젝트의 베이스는 `@base-ui/react`다.
- 로컬 state와 훅으로 충분한 곳에 전역 스토어를 추가하지 않는다.

## Project Context

MCP Host이자 Client인 AI 채팅 앱이다. 이메일로 로그인한 사용자의 Gemini 응답을 스트리밍하고, 대화와 MCP 서버 메타는 그 사용자 소유로 Supabase에 둔다. MCP HTTP 헤더 비밀값은 브라우저 `localStorage`에 둔다.

Tech stack: Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, shadcn/ui `base-nova`, Supabase Postgres, pnpm, Turbopack.

## Standards & References

- 경로 alias `@/*`는 저장소 루트다. UI, 유틸, 훅 alias는 `components.json`을 따른다.
- 다크 모드는 `.dark` 클래스다. `prefers-color-scheme`만으로 테마를 바꾸지 않는다.
- 폰트 변수명은 유지한다. Sans는 `--font-sans`, Mono는 `--font-geist-mono`.
- 커밋 메시지는 Conventional Commits다. 제목은 명령형으로 쓰고, 이유는 본문에 한 줄로 쓴다.
- 배포 대상은 Vercel이다. SSE가 끊기지 않는 런타임인지 확인하고, 확인하지 못한 채 런타임을 바꾸지 않는다.

Maintenance: 규칙과 코드가 어긋나면 작업 전에 `AGENTS.md` 수정을 제안한다. README의 설치 안내와 충돌하면 이 파일의 명령이 우선이다.

## Context Map

- **[App Router, Route Handler, 스트림](./app/AGENTS.md)** — 페이지, 레이아웃, `app/api` 수정 시.
- **[shadcn/ui와 채팅 셸](./components/AGENTS.md)** — UI 컴포넌트와 Tailwind 스타일 작업 시.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
