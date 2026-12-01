# app

## Module Context

App Router 화면과 서버 Route Handler가 있는 곳이다. LLM과 MCP 호출은 이 디렉터리의 서버 코드에서만 나간다.

## Tech Stack & Constraints

- Next.js 16, `cacheComponents`와 `partialPrefetching`이 켜져 있다.
- 전역 스타일은 `app/globals.css` 하나다. Tailwind 진입점은 `@import "tailwindcss"`, `tw-animate-css`, `shadcn/tailwind.css`다.
- 서버 환경 변수는 `GEMINI_API_KEY`, `LLM_MODEL`이다. 브라우저와 서버의 Supabase 클라이언트는 `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`만 읽는다.

## Implementation Patterns

- 채팅 스트림 Route Handler는 `app/api/chat/stream`에 두고 SSE로 토큰을 보낸다. 채팅 스트림과 MCP Route Handler는 `getClaims()`로 세션을 확인하고, 없으면 401을 반환한다.
- 로그인하지 않은 페이지 요청은 `proxy.ts`가 `/login`으로 보낸다. 세션 쿠키 갱신도 여기서 한다. 페이지 컴포넌트는 쿠키를 읽지 않는다.
- 업스트림 401, 403, 429, 5xx는 하나의 에러 코드와 메시지로 변환한다. 원문 비밀값을 응답에 넣지 않는다.
- `cookies`, `headers`, `searchParams`처럼 요청 시점에만 알 수 있는 값은 Cache Components 규칙에 맞는 경계 안에서 읽는다. 페이지 전체를 동적 렌더로 돌리는 우회를 추가하지 않는다.
- 루트 레이아웃의 Geist 변수 클래스(`--font-sans`, `--font-geist-mono`)를 제거하지 않는다.

## Testing Strategy

테스트 러너는 없다. Route Handler를 바꾸면 `pnpm exec tsc --noEmit`, `pnpm lint`, 그리고 해당 경로의 수동 요청으로 확인한다.

## Local Golden Rules

- Do: 스트림 응답은 클라이언트 연결이 끊기면 업스트림 fetch도 중단한다.
- Do: MCP 서버 메타를 저장할 때 토큰과 비밀값은 제외한다. 헤더 값은 `localStorage`에만 둔다.
- Don't: 클라이언트 컴포넌트에서 Gemini SDK나 MCP 엔드포인트를 호출하지 않는다. Supabase Auth와 Data API는 예외다.
- Don't: `app/globals.css`의 shadcn 토큰 블록을 컴포넌트 로컬 스타일로 덮어쓰지 않는다.
