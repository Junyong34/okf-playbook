# 청크 크기 경고 기준만 올렸다

Status: needs-triage

## 문제

`web/vite.config.ts`는 `build.chunkSizeWarningLimit: 2000`으로 경고를 숨긴다. 지운 주석은 "첫 화면 청크 대부분은 Astryx 컴포넌트다. 로컬 시연용이라 경고 기준만 올린다"였다. 배포용 서버(AGENTS.md "다음")로 가면 첫 화면이 큰 청크를 그대로 받는다.

## 할 일

- `pnpm build:web`의 청크 크기를 확인한다.
- Astryx를 `build.rollupOptions.output.manualChunks`로 나누거나, 상담 화면이 쓰지 않는 컴포넌트를 지연 로딩한다.
- 경고 기준을 기본값으로 되돌린다.
