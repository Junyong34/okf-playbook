import { RouterProvider } from 'react-router';
import { Theme } from '@astryxdesign/core/theme';
import { LinkProvider } from '@astryxdesign/core/Link';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { QaSessionsProvider } from '@/features/qa/QaSessionsProvider.tsx';
import { RouterLink } from './RouterLink.tsx';
import { router } from './router.tsx';

export function App() {
  return (
    <Theme theme={neutralTheme} mode="system">
      <LinkProvider component={RouterLink}>
        <QaSessionsProvider>
          <RouterProvider router={router} />
        </QaSessionsProvider>
      </LinkProvider>
    </Theme>
  );
}
