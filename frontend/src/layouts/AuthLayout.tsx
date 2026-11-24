import type { ReactElement } from 'react';
import { GraduationCap } from 'lucide-react';
import { Outlet, useLocation } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { PageTransition } from '@/components/motion/PageTransition';

/**
 * Centered layout for the public auth pages (sign in, sign up, password
 * recovery). No sidebar, no app chrome — just the brand and the form.
 */
export function AuthLayout(): ReactElement {
  const location = useLocation();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <div className="flex size-10 items-center justify-center rounded-xl bg-brand-600 text-white">
          <GraduationCap className="size-6" aria-hidden="true" />
        </div>
        <div className="flex flex-col leading-none">
          <span className="font-display text-xl font-extrabold tracking-tight">DF Learn</span>
          <span className="text-xs font-medium text-muted-foreground">AI-Powered LMS</span>
        </div>
      </div>

      <Card className="w-full max-w-md">
        <CardContent className="pt-6">
          <PageTransition transitionKey={location.pathname}>
            <Outlet />
          </PageTransition>
        </CardContent>
      </Card>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        Secure sign-in protected by DF Learn authentication.
      </p>
    </div>
  );
}
