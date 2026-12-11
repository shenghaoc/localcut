import { describe, it, expect } from 'vite-plus/test';
import { applyProposal, clusterEvents, DEFAULT_AUTO_ZOOM_PARAMS } from './auto-zoom';
import { makeOneHourClickLog } from './auto-zoom-fixtures';
import type { DomEventLogEntry } from './dom-event-log';

type Entry = DomEventLogEntry;

function makeEntry(t: number, x: number, y: number): Entry {
	return { t, kind: 'click', x, y };
}

describe('clusterEvents', () => {
	it('returns empty array for zero events', () => {
		const result = clusterEvents([], DEFAULT_AUTO_ZOOM_PARAMS, 0);
		expect(result).toEqual([]);
	});

	it('produces one proposal for a single event', () => {
		const entries = [makeEntry(5_000_000, 0.5, 0.5)];
		const result = clusterEvents(entries, DEFAULT_AUTO_ZOOM_PARAMS, 0);
		expect(result).toHaveLength(1);
		const p = result[0]!;
		expect(p.centroidX).toBeCloseTo(0.5, 4);
		expect(p.centroidY).toBeCloseTo(0.5, 4);
		expect(p.cluster.eventCount).toBe(1);
		expect(p.status).toBe('pending');
	});

	it('clusters two events inside 2s and 15% threshold', () => {
		const entries = [makeEntry(1_000_000, 0.5, 0.5), makeEntry(1_500_000, 0.52, 0.51)];
		const result = clusterEvents(entries, DEFAULT_AUTO_ZOOM_PARAMS, 0);
		expect(result).toHaveLength(1);
		expect(result[0]!.cluster.eventCount).toBe(2);
	});

	it('splits two events >2s apart into two clusters', () => {
		const entries = [makeEntry(1_000_000, 0.5, 0.5), makeEntry(3_000_001, 0.5, 0.5)];
		const result = clusterEvents(entries, DEFAULT_AUTO_ZOOM_PARAMS, 0);
		expect(result).toHaveLength(2);
	});

	it('splits two events >15% distance into two clusters', () => {
		// Use events far enough apart in time that proposals don't overlap after merge
		const entries = [
			makeEntry(1_000_000, 0.2, 0.2),
			makeEntry(5_000_000, 0.5, 0.5) // >2s apart AND distance > 0.15
		];
		const result = clusterEvents(entries, DEFAULT_AUTO_ZOOM_PARAMS, 0);
		expect(result).toHaveLength(2);
	});

	it('merges overlapping proposals', () => {
		// Two clusters close enough that zoomOut of A > zoomIn of B by < 50ms
		const entries = [
			makeEntry(1_000_000, 0.2, 0.3),
			makeEntry(2_500_000, 0.8, 0.7) // >2s apart and distant → two clusters, then merged by overlap window
		];
		const result = clusterEvents(entries, DEFAULT_AUTO_ZOOM_PARAMS, 0);
		// With default params, zoomOut of first = cluster.endUs + 1500ms = 1_000_000 + 1_500_000 = 2_500_000
		// zoomIn of second = 2_500_000 - 200_000 = 2_300_000
		// overlap = 2_500_000 - 2_300_000 = 200_000 µs > 50_000 threshold → merged
		expect(result).toHaveLength(1);
		expect(result[0]!.cluster.eventCount).toBe(2);
		expect(result[0]!.centroidX).toBeCloseTo(0.5, 4);
		expect(result[0]!.centroidY).toBeCloseTo(0.5, 4);
	});

	it('is deterministic — same input produces same output', () => {
		const entries = Array.from({ length: 100 }, (_, i) =>
			makeEntry(i * 100_000, Math.sin(i) * 0.3 + 0.5, Math.cos(i) * 0.3 + 0.5)
		);
		const r1 = clusterEvents(entries, DEFAULT_AUTO_ZOOM_PARAMS, 0);
		const r2 = clusterEvents(entries, DEFAULT_AUTO_ZOOM_PARAMS, 0);
		expect(r1).toEqual(r2);
	});

	// Correctness at the R3.4 scale (1-hour log at 60 Hz). The < 100 ms budget is
	// measured by auto-zoom.bench.ts (`vp run bench`), not asserted here: one
	// wall-clock sample on a shared CI runner is too noisy to gate on.
	it('clusters a 216,000-entry (1-hour) log without losing events', () => {
		const entries = makeOneHourClickLog();
		const result = clusterEvents(entries, DEFAULT_AUTO_ZOOM_PARAMS, 0);
		expect(result.length).toBeGreaterThan(0);
		// Every click lands in exactly one proposal (merges sum their counts).
		expect(result.reduce((sum, p) => sum + p.cluster.eventCount, 0)).toBe(entries.length);
		// Proposals cover the log from first to last entry, in order.
		expect(result[0]!.cluster.startUs).toBe(entries[0]!.t);
		expect(result.at(-1)!.cluster.endUs).toBe(entries.at(-1)!.t);
		const mergeThresholdUs = DEFAULT_AUTO_ZOOM_PARAMS.overlapMergeThresholdMs * 1000;
		result.forEach((p, i) => {
			expect(p.zoomInAtUs).toBeLessThanOrEqual(p.cluster.startUs);
			expect(p.zoomOutAtUs).toBeGreaterThan(p.cluster.endUs);
			// Proposals that stay separate are at least the merge threshold apart.
			if (i > 0) {
				expect(p.zoomInAtUs - result[i - 1]!.zoomOutAtUs).toBeGreaterThanOrEqual(mergeThresholdUs);
			}
		});
	});

	// The continuous 1-hour log above collapses into a single proposal, so it
	// cannot check ordering or separation between proposals. Here 216,000
	// clicks arrive as 3,600 one-second bursts. The quiet gap between bursts is
	// wider than lead-in + hold + merge threshold (and the cluster window), so
	// no two bursts can cluster or merge.
	it('keeps 3,600 separated bursts in a 216,000-entry log as separate proposals', () => {
		const { leadInMs, holdMs, overlapMergeThresholdMs, clusterWindowS } = DEFAULT_AUTO_ZOOM_PARAMS;
		const clicksPerBurst = 60;
		const burstCount = 3_600;
		const clickSpacingUs = 1_000_000 / clicksPerBurst; // 60 Hz inside a burst
		const burstSpanUs = (clicksPerBurst - 1) * clickSpacingUs;
		const gapUs = (leadInMs + holdMs + overlapMergeThresholdMs) * 1000 + 1_000_000;
		expect(burstSpanUs + gapUs).toBeGreaterThan(clusterWindowS * 1e6);
		const burstPeriodUs = burstSpanUs + gapUs;

		const entries: Entry[] = [];
		for (let b = 0; b < burstCount; b++) {
			// One fixed position per burst, varied between bursts.
			const x = 0.5 + 0.3 * Math.sin(b);
			const y = 0.5 + 0.3 * Math.cos(b);
			for (let c = 0; c < clicksPerBurst; c++) {
				entries.push(makeEntry(b * burstPeriodUs + c * clickSpacingUs, x, y));
			}
		}
		expect(entries).toHaveLength(216_000);

		const result = clusterEvents(entries, DEFAULT_AUTO_ZOOM_PARAMS, 0);

		expect(result).toHaveLength(burstCount);
		const mergeThresholdUs = overlapMergeThresholdMs * 1000;
		result.forEach((p, b) => {
			expect(p.cluster.eventCount).toBe(clicksPerBurst);
			expect(p.cluster.startUs).toBe(b * burstPeriodUs);
			expect(p.cluster.endUs).toBe(b * burstPeriodUs + burstSpanUs);
			expect(p.centroidX).toBeCloseTo(0.5 + 0.3 * Math.sin(b), 6);
			expect(p.centroidY).toBeCloseTo(0.5 + 0.3 * Math.cos(b), 6);
			if (b > 0) {
				const prev = result[b - 1]!;
				// Ordered, non-overlapping, and further apart than the merge threshold.
				expect(p.zoomInAtUs).toBeGreaterThan(prev.zoomOutAtUs);
				expect(p.zoomInAtUs - prev.zoomOutAtUs).toBeGreaterThan(mergeThresholdUs);
			}
		});
	});
});

describe('applyProposal', () => {
	it('converts proposal times to clip-local keyframe seconds', () => {
		const proposal = clusterEvents(
			[makeEntry(5_000_000, 0.5, 0.5)],
			DEFAULT_AUTO_ZOOM_PARAMS,
			4_000_000
		)[0]!;

		const keyframes = applyProposal(proposal, DEFAULT_AUTO_ZOOM_PARAMS, 4_000_000);

		expect(keyframes.scale?.[0]?.t).toBeCloseTo(0.8, 6);
		expect(keyframes.scale?.[2]?.t).toBeCloseTo(2.5, 6);
	});
});
