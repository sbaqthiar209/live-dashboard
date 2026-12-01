import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchSourceCatalog } from '../services/sourceCatalogClient.ts';
import type { Resource, SourceCatalog } from '../types/api.ts';
import type { SourceCatalogState } from './sourceCatalogContext.ts';

/** Loads the catalogue once, cancels on unmount and offers a reload. */
export function useSourceCatalogLoader(): SourceCatalogState {
  const [request, setRequest] = useState(0);
  const [catalog, setCatalog] = useState<Resource<SourceCatalog>>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    void fetchSourceCatalog({ signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      if (!result.ok) setCatalog({ status: 'error', error: result.error });
      else if (result.data.size === 0) setCatalog({ status: 'empty' });
      else setCatalog({ status: 'ready', data: result.data });
    });
    return () => controller.abort();
  }, [request]);

  const reload = useCallback(() => {
    setCatalog({ status: 'loading' });
    setRequest((value) => value + 1);
  }, []);

  return useMemo(() => ({ catalog, reload }), [catalog, reload]);
}
