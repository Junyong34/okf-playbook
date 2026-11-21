import { Suspense } from 'react';
import { Outlet } from 'react-router';
import { AppShell } from '@astryxdesign/core/AppShell';
import { BundleProvider } from '@/features/bundles/BundleProvider.tsx';
import { FullPageSpinner } from '@/shared/ui/FullPageSpinner.tsx';
import { AppSideNav } from './AppSideNav.tsx';

export function AppLayout() {
  return (
    <Suspense fallback={<FullPageSpinner label="번들을 읽는 중" />}>
      <BundleProvider>
        <AppShell contentPadding={0} mobileNav={false} sideNav={<AppSideNav />}>
          <Outlet />
        </AppShell>
      </BundleProvider>
    </Suspense>
  );
}
