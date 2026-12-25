import { PageLoadingShell } from '@/components/page-loading-shell';
import { LoadingEllipsis, SkeletonBlock } from '@/components/skeleton';

export default function UpcomingLoading() {
  return (
    <PageLoadingShell>
      <div className="layout-content layout-shell-pad-top text-left">
        <SkeletonBlock className="h-8 w-36 rounded-sm sm:h-9" />
        <LoadingEllipsis className="mt-6" />
      </div>
    </PageLoadingShell>
  );
}
