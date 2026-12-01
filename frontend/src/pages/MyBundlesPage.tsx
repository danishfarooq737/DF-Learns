import type { ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Package } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { listMyBundles } from '@/services/bundle.service';

/** Formats a price: 0 shows as Free, otherwise a dollar amount. */
function formatPrice(price: number): string {
  return price === 0 ? 'Free' : `$${price}`;
}

/**
 * The student's own bundles: every bundle they enrolled in, with the
 * courses inside it. Enrolling in a bundle enrolled them in each of
 * those courses, so they appear in My Learning too.
 */
export function MyBundlesPage(): ReactElement {
  const bundlesQuery = useQuery({
    queryKey: ['bundles', 'my'],
    queryFn: listMyBundles,
    retry: false,
  });

  const bundles = bundlesQuery.data?.bundles ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">My bundles</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Bundles you enrolled in — each one gave you access to all of its courses.
        </p>
      </div>

      {bundlesQuery.isPending ? (
        <div className="space-y-3" aria-label="Loading bundles">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-20 w-full" />
          ))}
        </div>
      ) : bundlesQuery.isError ? (
        <EmptyState
          icon={Package}
          title="Could not load your bundles"
          description="Something went wrong. Please try again."
          action={<Button onClick={() => void bundlesQuery.refetch()}>Retry</Button>}
        />
      ) : bundles.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No bundles yet"
          description="You have not enrolled in any bundle. Browse the course catalog to find one."
        />
      ) : (
        <ul className="space-y-3">
          {bundles.map((bundle) => (
            <li key={bundle.id} className="rounded-xl border bg-card p-4 shadow-sm">
              <p className="font-medium">{bundle.name}</p>
              <p className="text-sm text-muted-foreground">{bundle.description}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {formatPrice(bundle.price)} · {bundle.courses.length} courses
              </p>
              <ul className="mt-2 space-y-1">
                {bundle.courses.map((course) => (
                  <li key={course.id} className="text-sm">
                    {course.title}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
