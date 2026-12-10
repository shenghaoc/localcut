/**
 * Toolchain pin guard.
 *
 * Usage:  node scripts/check-toolchain-pins.mjs   (after `vp install` / `pnpm install`)
 *         pnpm run check:pins
 *
 * vite-plus pins its own Vite core, Vitest and @vitest/browser-playwright to
 * exact versions. pnpm-workspace.yaml repeats those pins as catalog lines (the
 * `vite` line is an npm alias to @voidzero-dev/vite-plus-core), so an update
 * that bumps one line without the others leaves the toolchain inconsistent.
 * The Browser Tests workflow derives its Playwright container tag from the
 * @playwright/test pin, so every installed `playwright` must match that pin too.
 *
 * Checks, against the installed node_modules/vite-plus/package.json:
 *   - catalog `vite-plus`                   == installed vite-plus version
 *   - catalog `vite`                        == vite-plus dependencies.vite
 *   - catalog `vitest`                      == vite-plus dependencies.vitest
 *   - catalog `@vitest/browser-playwright`  == vite-plus peerDependencies
 *   - each consumer's resolved `playwright` == package.json @playwright/test
 *
 * Run it before any `vp` command in CI: on a core mismatch `vp run` fails at
 * task planning, before any package.json script starts.
 *
 * Exit codes: 0 = consistent, 1 = pin mismatch, 2 = cannot read inputs.
 * Node built-ins only, so it runs before (and independently of) the toolchain.
 */

import console from 'node:console';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const WORKSPACE_FILE = 'pnpm-workspace.yaml';
// The project-local binary, so the fix can only apply the installed vite-plus's
// pins (a global `vp` of another version is never involved).
const MIGRATE_CMD = 'pnpm exec vp migrate --no-interactive --no-agent --no-editor --no-hooks';
/** Catalog keys derived from vite-plus, in the order they are printed. */
const CATALOG_KEYS = ['vite', 'vitest', 'vite-plus', '@vitest/browser-playwright'];
/** Packages that load `playwright` (directly or as a peer) in tests. */
const PLAYWRIGHT_CONSUMERS = ['@playwright/test', '@vitest/browser-playwright', 'vite-plus'];

function fail(code, lines) {
	console.error(lines.join('\n'));
	process.exit(code);
}

function readJson(path) {
	return JSON.parse(readFileSync(path, 'utf8'));
}

function unquote(value) {
	const m = /^(['"])(.*)\1$/.exec(value);
	return m ? m[2] : value;
}

/** Minimal reader for the top-level `catalog:` map (two-space-indented scalars). */
function readCatalog(yaml) {
	const catalog = {};
	let inCatalog = false;
	for (const raw of yaml.split(/\r?\n/)) {
		// Blank lines and full-line comments (even at column 0) do not end a section.
		if (/^\s*(#|$)/.test(raw)) continue;
		const line = raw.replace(/\s+#.*$/, '');
		if (/^\S/.test(line)) {
			inCatalog = /^catalog:\s*$/.test(line);
			continue;
		}
		if (!inCatalog) continue;
		const m = /^ {2}([^\s:][^:]*?|'[^']+'|"[^"]+"):\s*(.+?)\s*$/.exec(line);
		if (m) catalog[unquote(m[1])] = unquote(m[2]);
	}
	return catalog;
}

/** Quote keys the same way the workspace file does (YAML needs it for `@`). */
function yamlKey(key) {
	return /^[A-Za-z0-9._-]+$/.test(key) ? key : `'${key}'`;
}

function installedPackageJson(name, fromDir = root) {
	const path = join(fromDir, 'node_modules', name, 'package.json');
	return existsSync(path) ? realpathSync(path) : null;
}

const missing = [];
const vitePlusPath = installedPackageJson('vite-plus');
if (!vitePlusPath) missing.push('node_modules/vite-plus/package.json');
if (!existsSync(join(root, WORKSPACE_FILE))) missing.push(WORKSPACE_FILE);
if (missing.length > 0) {
	fail(2, [
		`check-toolchain-pins: cannot read ${missing.join(', ')}.`,
		'Run `vp install` (or `pnpm install`) first.'
	]);
}

const catalog = readCatalog(readFileSync(join(root, WORKSPACE_FILE), 'utf8'));
const vitePlus = readJson(vitePlusPath);
const pkg = readJson(join(root, 'package.json'));

const expected = {
	'vite-plus': vitePlus.version,
	vite: vitePlus.dependencies?.vite,
	vitest: vitePlus.dependencies?.vitest,
	'@vitest/browser-playwright': vitePlus.peerDependencies?.['@vitest/browser-playwright']
};
const undeclared = CATALOG_KEYS.filter((key) => !expected[key]);
if (undeclared.length > 0) {
	fail(2, [
		`check-toolchain-pins: vite-plus@${vitePlus.version} does not declare ${undeclared.join(', ')}.`,
		'Its package layout changed; update scripts/check-toolchain-pins.mjs.'
	]);
}

const problems = [];

// A stale install would make the expected values below wrong, so report it alone.
if (catalog['vite-plus'] !== expected['vite-plus']) {
	fail(1, [
		`check-toolchain-pins: catalog pins vite-plus ${catalog['vite-plus'] ?? '(missing)'}, ` +
			`but node_modules has vite-plus@${expected['vite-plus']}.`,
		'Run `vp install` (or `pnpm install`) so node_modules matches the lockfile, then rerun.'
	]);
}

const catalogDrift = CATALOG_KEYS.filter((key) => catalog[key] !== expected[key]);
for (const key of catalogDrift) {
	problems.push(
		`  ${key}: catalog has ${catalog[key] ?? '(missing)'}, vite-plus@${expected['vite-plus']} needs ${expected[key]}`
	);
}

const playwrightPin =
	pkg.devDependencies?.['@playwright/test'] ?? pkg.dependencies?.['@playwright/test'];
const playwrightDrift = [];
if (!playwrightPin || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(playwrightPin)) {
	problems.push(
		`  @playwright/test: package.json must pin an exact version (found ${playwrightPin ?? '(missing)'}); ` +
			'the Browser Tests container tag is derived from it.'
	);
} else {
	for (const consumer of PLAYWRIGHT_CONSUMERS) {
		const consumerPath = installedPackageJson(consumer);
		if (!consumerPath) continue;
		let version;
		try {
			const req = createRequire(consumerPath);
			version = readJson(req.resolve('playwright/package.json')).version;
		} catch {
			// A consumer without playwright in reach is not a version mismatch.
			continue;
		}
		if (version !== playwrightPin) playwrightDrift.push(`${consumer} -> playwright@${version}`);
	}
	if (playwrightDrift.length > 0) {
		problems.push(
			`  playwright: @playwright/test is pinned to ${playwrightPin}, but ${playwrightDrift.join(', ')}`
		);
	}
}

if (problems.length === 0) {
	console.log(
		`check-toolchain-pins: OK (vite-plus ${expected['vite-plus']}, ${expected.vite.replace(/^npm:/, '')}, ` +
			`vitest ${expected.vitest}, playwright ${playwrightPin})`
	);
	process.exit(0);
}

const out = ['check-toolchain-pins: toolchain pins are inconsistent.', '', ...problems];
if (catalogDrift.length > 0) {
	out.push(
		'',
		`Fix in one step (rewrites the catalog from the installed vite-plus, then reinstalls):`,
		`  ${MIGRATE_CMD}`,
		'',
		`Or replace the catalog block in ${WORKSPACE_FILE} with these lines and run \`vp install\`:`,
		'catalog:',
		...CATALOG_KEYS.map((key) => `  ${yamlKey(key)}: ${expected[key]}`)
	);
}
if (playwrightDrift.length > 0) {
	out.push(
		'',
		`Every installed playwright must equal the @playwright/test pin (${playwrightPin}).`,
		'Run `pnpm dedupe` so all consumers share one playwright, then commit pnpm-lock.yaml.',
		`If an override or a direct \`playwright\` dependency forces another version, align it with ${playwrightPin}.`
	);
}
fail(1, out);
