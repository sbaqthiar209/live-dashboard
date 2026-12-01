import { Dashboard } from './components/Dashboard.tsx';
import { SourceCatalogContext } from './hooks/sourceCatalogContext.ts';
import { StreamContext } from './hooks/streamContext.ts';
import { useLiveStream } from './hooks/useLiveStream.ts';
import { useSourceCatalogLoader } from './hooks/useSourceCatalogLoader.ts';

export function App() {
  const stream = useLiveStream();
  const sources = useSourceCatalogLoader();
  return (
    <StreamContext value={stream}>
      <SourceCatalogContext value={sources}>
        <Dashboard />
      </SourceCatalogContext>
    </StreamContext>
  );
}
