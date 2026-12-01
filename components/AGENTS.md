# components

## Module Context

채팅 화면의 UI다. `components/ui`는 shadcn이 생성한 프리미티브이고, 그 바깥은 이 앱의 채팅 셸이다.

## Tech Stack & Constraints

- shadcn/ui `base-nova`. 프리미티브는 `@base-ui/react`다.
- 아이콘은 `lucide-react`만 사용한다.
- 스타일은 Tailwind 유틸리티와 `app/globals.css`의 CSS 변수만 사용한다.
- 클래스 조합은 `cn`이다. 앱 코드는 `@/lib/utils`에서 가져온다.

## Implementation Patterns

- 프리미티브 추가는 `pnpm dlx shadcn@latest add <component>`로 한다. 생성 파일의 `data-slot`과 variant 구조를 유지한다.
- 채팅 셸은 세 영역이다. 상단은 모델, MCP 서버 진입, 마이페이지 진입, 본문은 사용자 말풍선, AI 말풍선, MCP 결과 카드, 하단은 입력과 전송이다.
- 입력의 `/`는 프롬프트 힌트다. 슬래시 명령 팔레트를 만들지 않는다.
- 로딩, 빈 상태, 오류는 각각 보이는 상태로 둔다. 오류에는 재시도 액션을 둔다.

## Testing Strategy

테스트 러너는 없다. UI를 바꾸면 `pnpm dev`에서 키보드 조작, 로딩, 오류 상태를 확인한다.

## Local Golden Rules

- Do: 새 색과 둥글기는 기존 CSS 변수(`--primary`, `--radius` 등)를 재사용한다.
- Do: 인터랙티브 요소는 버튼이나 링크로 마크업하고, 키보드로 도달할 수 있게 한다.
- Don't: `components/ui`를 다른 디자인 시스템 코드로 교체하지 않는다.
- Don't: 인라인 스타일이나 임의 색상으로 토큰을 우회하지 않는다.
