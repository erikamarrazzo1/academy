import { loadConfig } from '../shared/config.ts';
import { createApplication } from './app.ts';

const config = loadConfig(process.env);
const app = createApplication({ databaseUrl: config.databaseUrl, logger: true });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.close().catch((error: unknown) => {
      console.error('Shutdown failed', error);
      process.exitCode = 1;
    });
  });
}

await app.http.listen({ host: config.host, port: config.port });
app.events.start(1_000);
