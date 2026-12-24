import { PageLoadingShell } from '@/components/page-loading-shell';
import {
  LibraryBodySkeleton,
  LibraryNavSkeleton,
  SkeletonBlock,
} from '@/components/skeleton';

export default function LibraryLoading() {
  return (
    <PageLoadingShell>
      <div className="layout-content motion-fade-rise text-left">
        <SkeletonBlock className="h-8 w-40 rounded-sm sm:h-9" />
        <SkeletonBlock className="mt-3 h-3 w-56 rounded-sm" />
        <LibraryNavSkeleton />
        <LibraryBodySkeleton variant="grid" />
      </div>
    </PageLoadingShell>
  );
}
