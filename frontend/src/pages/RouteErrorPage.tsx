import { Link, useNavigate, useRouteError } from 'react-router-dom';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ReactElement } from 'react';

export function RouteErrorPage(): ReactElement {
  const navigate = useNavigate();
  const routeError = useRouteError();
  const errorMessage =
    routeError instanceof Error ? routeError.message : 'An unexpected error occurred';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <h1 className="font-display text-2xl font-bold">Something went wrong</h1>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground" role="alert">
        {errorMessage}
      </p>
      <div className="mt-6 flex gap-3">
        <Button onClick={() => navigate(0)}>Try again</Button>
        <Link to="/" className={cn(buttonVariants({ variant: 'outline' }))}>
          Back to dashboard
        </Link>
      </div>
    </div>
  );
}
