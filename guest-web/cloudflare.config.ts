import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './worker/index.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'curzaoke',
    compatibilityDate: '2026-12-21',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint,
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*'],
    },
    observability: {
      enabled: true,
      logs: {
        enabled: true,
        headSamplingRate: 1,
      },
      traces: {
        enabled: true,
        headSamplingRate: 0.01,
      },
    },
    env: {
      DB: bindings.d1({
        name: 'curzaoke-db',
        id: 'ceaa810b-d2c3-4537-8553-851b87e01f41',
      }),
      CATALOG_KV: bindings.kv({
        id: '0c17698c4abd4b6d877c006b9d94989a',
      }),
      DJ_ADMIN_KEY: bindings.secret(),
    },
  },
});
