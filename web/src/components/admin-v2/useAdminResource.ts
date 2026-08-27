'use client';

import { useCallback, useEffect, useState } from 'react';

export type AdminResource<T> = {
  data: T | null;
  error: Error | null;
  loading: boolean;
  reload: () => void;
};

export function useAdminResource<T>(
  load: () => Promise<T>,
  dependencies: readonly unknown[],
): AdminResource<T> {
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setData(null);

    load().then(
      (next) => {
        if (!active) return;
        setData(next);
        setLoading(false);
      },
      (reason: unknown) => {
        if (!active) return;
        setError(reason instanceof Error ? reason : new Error('The request failed.'));
        setLoading(false);
      },
    );

    return () => {
      active = false;
    };
    // Callers provide the complete request identity as dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller owns the complete request identity.
  }, [...dependencies, version]);

  const reload = useCallback(() => setVersion((current) => current + 1), []);
  return { data, error, loading, reload };
}
