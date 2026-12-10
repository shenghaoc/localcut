/**
 * Shared synthetic input for the Auto-Zoom R3.4 scale case: a 1-hour session
 * log at one entry per rendered frame (60 Hz). Used by the correctness test in
 * auto-zoom.test.ts and the timing benchmark in auto-zoom.bench.ts, so both
 * measure the same input.
 */

import type { DomEventLogEntry } from './dom-event-log';

/** 1 hour × 60 Hz (R3.4). */
export const ONE_HOUR_LOG_ENTRY_COUNT = 216_000;

const ONE_HOUR_US = 3_600_000_000;

/** Click entries spread uniformly over 1 hour, tracing a slow circle. */
export function makeOneHourClickLog(): DomEventLogEntry[] {
	return Array.from({ length: ONE_HOUR_LOG_ENTRY_COUNT }, (_, i) => ({
		t: i * (ONE_HOUR_US / ONE_HOUR_LOG_ENTRY_COUNT),
		kind: 'click' as const,
		x: Math.sin(i * 0.01) * 0.3 + 0.5,
		y: Math.cos(i * 0.01) * 0.3 + 0.5
	}));
}
