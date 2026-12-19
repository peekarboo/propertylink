import { config } from './config.js';
import { db } from './db/database.js';
import { createApp } from './http/app.js';
import { startWorker, stopWorker } from './services/jobs.js';

if (!config.key) {
    console.error('APP_KEY is not set. Run "npm run setup" (or copy .env.example to .env and set APP_KEY).');
    process.exit(1);
}

db();
startWorker();

const server = createApp().listen(config.port, config.host, () => {
    console.log(`PropertyLink is running at ${config.url}`);
});

function shutdown(): void {
    stopWorker();
    server.close(() => {
        db().close();
        process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
