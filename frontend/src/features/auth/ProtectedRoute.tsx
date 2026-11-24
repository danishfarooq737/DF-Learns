import type { ReactElement, ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/features/auth/auth-context';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import type { UserRole } from '@/types/api';

interface ProtectedRouteProps {
  children: ReactNode;
  /** When given, only these roles may see the route. */
  roles?: UserRole[];
}

/**
 * Guards a route: while the session is loading it shows a skeleton,
 * unauthenticated users are sent to sign-in (remembering where they were
 * headed), and users with the wrong role see an access-denied state.
 */
export function ProtectedRoute({ children, roles }: ProtectedRouteProps): ReactElement {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="space-y-4" aria-label="Loading">
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/auth/sign-in" state={{ from: location.pathname }} replace />;
  }

  if (roles !== undefined && user !== null && !roles.includes(user.role)) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Access denied"
        description="Your account does not have permission to view this page. If you think this is a mistake, contact your administrator."
      />
    );
  }

  return <>{children}</>;
}
