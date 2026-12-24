import { PageLoadingShell } from '@/components/page-loading-shell';
import {
  LibraryBodySkeleton,
  LibraryNavSkeleton,
  SkeletonBlock,
} from '@/components/skeleton';

export default function LibraryDiaryLoading() {
  return (
    <PageLoadingShell>
      <div className="layout-content motion-fade-rise text-left">
        <SkeletonBlock className="h-8 w-28 rounded-sm sm:h-9" />
        <SkeletonBlock className="mt-3 h-3 w-48 rounded-sm" />
        <LibraryNavSkeleton />
        <LibraryBodySkeleton variant="diary" />
      </div>
    </PageLoadingShell>
  );
}
