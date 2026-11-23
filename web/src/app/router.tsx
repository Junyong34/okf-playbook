import { createBrowserRouter, Navigate, useLocation } from 'react-router';
import { ROUTES } from '@/config/routes.ts';
import { ChatPage } from '@/features/chat/ChatPage.tsx';
import { FullPageSpinner } from '@/shared/ui/FullPageSpinner.tsx';
import { CLAUDE_STATUS_ROUTE, loadClaudeStatus } from '@/lib/claude/status.ts';
import { AppLayout } from './AppLayout.tsx';

function RedirectToChat() {
  const { search } = useLocation();
  return <Navigate replace to={{ pathname: ROUTES.chat, search }} />;
}

export const router = createBrowserRouter([
  {
    path: '/',
    id: CLAUDE_STATUS_ROUTE,
    loader: loadClaudeStatus,
    element: <AppLayout />,
    hydrateFallbackElement: <FullPageSpinner label="화면을 불러오는 중" />,
    children: [
      { index: true, element: <RedirectToChat /> },
      { path: ROUTES.chat, element: <ChatPage /> },
      {
        path: ROUTES.debug,
        lazy: async () => ({ Component: (await import('@/features/debug/DebugPage.tsx')).DebugPage }),
      },
      {
        path: ROUTES.eval,
        lazy: async () => ({ Component: (await import('@/features/eval/EvalPage.tsx')).EvalPage }),
      },
      {
        path: ROUTES.graph,
        lazy: async () => ({ Component: (await import('@/features/graph/GraphPage.tsx')).GraphPage }),
      },
      { path: '*', element: <RedirectToChat /> },
    ],
  },
]);
