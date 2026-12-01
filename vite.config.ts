import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { securityHeaders } from './security-headers.ts';

function netlifyHeaders(headers: Record<string, string>): Plugin {
  return {
    name: 'netlify-headers',
    apply: 'build',
    generateBundle() {
      const lines = Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`);
      this.emitFile({
        type: 'asset',
        fileName: '_headers',
        source: `/*\n${lines.join('\n')}\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n`,
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const headers = securityHeaders(env.VITE_STREAM_URL || undefined);

  return {
    plugins: [react(), netlifyHeaders(headers)],
    server: { port: 5173, strictPort: true },
    preview: { port: 4173, strictPort: true, headers },
    build: {
      // Inlined data URIs would require a looser font and image policy.
      assetsInlineLimit: 0,
    },
    test: {
      environment: 'jsdom',
      include: ['tests/{unit,component}/**/*.test.{ts,tsx}'],
      setupFiles: ['tests/setup.ts'],
      restoreMocks: true,
      coverage: {
        provider: 'v8',
        include: ['src/utils/**', 'src/services/**', 'src/store/**'],
        thresholds: { lines: 90, branches: 85, functions: 90, statements: 90 },
      },
    },
  };
});
