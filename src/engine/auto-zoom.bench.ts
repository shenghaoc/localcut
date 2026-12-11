/**
 * Auto-Zoom R3.4 timing budget: clustering a 1-hour session log (216,000
 * entries) must complete in under 100 ms.
 *
 * Measured as a benchmark, not a CI gate: a single wall-clock sample on a
 * shared CI runner is noisy (122 ms was seen), so the unit suite only checks
 * correctness at this scale (auto-zoom.test.ts). Run with `vp run bench`; the
 * budget is checked against the median of many runs.
 */

import { expect, test } from 'vite-plus/test';
import { clusterEvents, DEFAULT_AUTO_ZOOM_PARAMS } from './auto-zoom';
import { makeOneHourClickLog } from './auto-zoom-fixtures';

const R3_4_BUDGET_MS = 100;

test('clusterEvents on a 216,000-entry (1-hour) log', async ({ bench }) => {
	const entries = makeOneHourClickLog();
	const result = await bench('clusterEvents 216k entries', () => {
		clusterEvents(entries, DEFAULT_AUTO_ZOOM_PARAMS, 0);
	}).run();
	expect(result.latency.p50).toBeLessThan(R3_4_BUDGET_MS);
});
