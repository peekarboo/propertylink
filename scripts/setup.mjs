#!/usr/bin/env node
/**
 * One-command setup: creates .env with a fresh APP_KEY, builds the app, generates
 * the sample import files, creates the SQLite database and seeds the synthetic demo data. Safe to run again: existing
 * settings and data are kept (use `npm run db:fresh` to rebuild the data).
 *
 * Needs only Node.js 22.5+ and the npm packages (`npm install` first).
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 5)) {
    console.error(`PropertyLink needs Node.js 22.5 or newer (found ${process.versions.node}).`);
    process.exit(1);
}

function run(command, args) {
    console.log(`\n> ${[command, ...args].join(' ')}`);
    const result = spawnSync(command, args, { stdio: 'inherit', shell: process.platform === 'win32' });
    if (result.status !== 0) process.exit(result.status ?? 1);
}

// 1. Environment file with a generated encryption key.
if (!existsSync('.env')) {
    copyFileSync('.env.example', '.env');
    console.log('Created .env from .env.example');
}
const env = readFileSync('.env', 'utf8');
if (/^APP_KEY=\s*$/m.test(env)) {
    writeFileSync('.env', env.replace(/^APP_KEY=\s*$/m, `APP_KEY=base64:${randomBytes(32).toString('base64')}`));
    console.log('Generated APP_KEY in .env');
}

// 2. Dependencies (installed from the configured npm registry or mirror).
if (!existsSync('node_modules')) run('npm', ['install']);

// 3. Build the front end and the server.
run('npm', ['run', 'build']);

// 4. Synthetic sample import files (generated, not stored in the repository).
run('npm', ['run', '-s', 'samples']);

// 5. Database: create tables, then seed demo data if the database is empty.
const node = [process.execPath, '--experimental-sqlite', '--disable-warning=ExperimentalWarning'];
run(node[0], [...node.slice(1), 'dist/server/cli.js', 'migrate']);
const check = spawnSync(node[0], [...node.slice(1), 'dist/server/cli.js', 'seed'], { stdio: 'inherit' });
if (check.status !== 0) console.log('Skipped seeding: the database already has data.');

console.log('\nSetup complete. Start PropertyLink with:  npm start');
