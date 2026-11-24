import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { ReactElement, ReactNode } from 'react';

interface PageTransitionProps {
  /** Key that changes on navigation (usually the route pathname). */
  transitionKey: string;
  children: ReactNode;
}

/**
 * Shared page-transition wrapper for route content. On navigation the old
 * page fades out and the new page fades/slides in subtly (0.2s, ease-out,
 * no bounce). The first render is instant (initial={false}) so there is no
 * flash on load, and users who prefer reduced motion get plain content
 * with no animation at all. In jsdom (tests) the reduced-motion hook
 * safely reports false, so the wrapper never hides content from tests.
 */
export function PageTransition({ transitionKey, children }: PageTransitionProps): ReactElement {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion === true) {
    return <div>{children}</div>;
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={transitionKey}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
