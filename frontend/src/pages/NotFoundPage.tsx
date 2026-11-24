import { Link } from 'react-router-dom';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ReactElement } from 'react';

export function NotFoundPage(): ReactElement {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <p className="font-display text-6xl font-extrabold text-primary">404</p>
      <h2 className="mt-4 font-display text-xl font-bold">Page not found</h2>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        The page you are looking for does not exist or was moved.
      </p>
      <Link to="/" className={cn(buttonVariants({ variant: 'default' }), 'mt-6')}>
        Back to dashboard
      </Link>
    </div>
  );
}
