import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { buildSampleDatasets, sampleCatalogue } from './crm/synthetic/samples.js';
import { db } from './db/database.js';
import { seed } from './seed/seeder.js';

/** The sample files are generated, not stored in the repository; the seeder imports some of them. */
function ensureSamples(): void {
    if (!sampleCatalogue().length) buildSampleDatasets();
}

/**
 * Maintenance commands:
 *   migrate   create any missing tables
 *   seed      add the synthetic demo data (refuses if users already exist)
 *   fresh     drop everything, migrate and seed
 *   samples   generate the sample import files in database/sample-data
 */
async function main(command: string | undefined): Promise<void> {
    switch (command) {
        case 'migrate':
            db().migrate();
            console.log(`Database ready: ${path.relative(process.cwd(), config.database) || config.database}`);
            return;
        case 'seed':
            if (Number(db().value('SELECT COUNT(*) FROM users')) > 0) {
                console.error('The database already has data. Run "npm run db:fresh" to rebuild it from scratch.');
                process.exitCode = 1;
                return;
            }
            ensureSamples();
            await seed();
            return;
        case 'fresh': {
            db().wipe();
            db().migrate();
            const imports = path.join(config.storage, 'imports');
            if (existsSync(imports)) rmSync(imports, { recursive: true, force: true });
            ensureSamples();
            console.log('Database rebuilt. Seeding synthetic demo data...');
            await seed();
            return;
        }
        case 'samples':
            for (const entry of buildSampleDatasets()) console.log(`${entry.file}  (${entry.records} records)`);
            return;
        default:
            console.log('Usage: node dist/server/cli.js <migrate|seed|fresh|samples>');
            process.exitCode = command ? 1 : 0;
    }
}

main(process.argv[2]).then(
    () => db().close(),
    (error) => {
        console.error(error);
        process.exit(1);
    },
);
