import { createContext, useContext } from 'react';
import type { Resource, SourceCatalog } from '../types/api.ts';

export interface SourceCatalogState {
  readonly catalog: Resource<SourceCatalog>;
  readonly reload: () => void;
}

/** Context suits this data: it changes once or twice per session and many places read it. */
export const SourceCatalogContext = createContext<SourceCatalogState>({
  catalog: { status: 'loading' },
  reload: () => undefined,
});

export const useSourceCatalog = (): SourceCatalogState => useContext(SourceCatalogContext);

export function useSourceName(): (id: string) => string {
  const { catalog } = useSourceCatalog();
  return (id) => (catalog.status === 'ready' ? (catalog.data.get(id)?.name ?? id) : id);
}
