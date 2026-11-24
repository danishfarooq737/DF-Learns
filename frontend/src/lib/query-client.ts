import { QueryClient } from '@tanstack/react-query';

/** Shared TanStack Query client. Retries once; data is considered fresh for 30 seconds. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});
