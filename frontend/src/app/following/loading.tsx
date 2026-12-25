import { PageLoadingShell } from '@/components/page-loading-shell';
import { ActivityFeedSkeleton, SkeletonBlock } from '@/components/skeleton';

export default function FollowingLoading() {
  return (
    <PageLoadingShell>
      <div className="layout-content text-left">
        <SkeletonBlock className="h-8 w-36 rounded-sm sm:h-9" />
        <ActivityFeedSkeleton />
      </div>
    </PageLoadingShell>
  );
}
