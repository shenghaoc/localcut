import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import worker from './index';
import { dependencies } from '../../package.json';
import {
	ORT_PREVIOUS_RUNTIME_VERSION,
	ORT_RUNTIME_VERSION
} from '../engine/ml/ort/ort-runtime-assets';

function env() {
	return {
		ASSETS: {
			fetch: vi.fn(async () => new Response('asset'))
		}
	};
}

describe('Worker model proxy', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	function stubOk() {
		const fetchSpy = vi.fn(
			async () =>
				new Response('export default {}', { headers: { 'content-type': 'text/javascript' } })
		);
		vi.stubGlobal('fetch', fetchSpy);
		return fetchSpy;
	}

	it.each(['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'])(
		'proxies versioned %s from the pinned runtime package',
		async (file) => {
			const fetchSpy = stubOk();

			const response = await worker.fetch(
				new Request(`https://localcut.test/_ort/${dependencies['onnxruntime-web']}/${file}`),
				env()
			);

			expect(response.status).toBe(200);
			expect(fetchSpy).toHaveBeenCalledWith(
				`https://cdn.jsdelivr.net/npm/onnxruntime-web@${dependencies['onnxruntime-web']}/dist/${file}`,
				{ method: 'GET', headers: {}, redirect: 'follow' }
			);
			expect(response.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
			expect(response.headers.get('Cross-Origin-Opener-Policy')).toBe('same-origin');
			expect(response.headers.get('Cross-Origin-Embedder-Policy')).toBe('require-corp');
			expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
		}
	);

	it('keeps serving the previous runtime version from its own package', async () => {
		expect(ORT_PREVIOUS_RUNTIME_VERSION).not.toBe(ORT_RUNTIME_VERSION);
		const fetchSpy = stubOk();
		const file = 'ort-wasm-simd-threaded.jsep.wasm';

		const response = await worker.fetch(
			new Request(`https://localcut.test/_ort/${ORT_PREVIOUS_RUNTIME_VERSION}/${file}`),
			env()
		);

		expect(response.status).toBe(200);
		expect(fetchSpy).toHaveBeenCalledTimes(1);
		expect(fetchSpy).toHaveBeenCalledWith(
			`https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_PREVIOUS_RUNTIME_VERSION}/dist/${file}`,
			{ method: 'GET', headers: {}, redirect: 'follow' }
		);
	});

	it('rejects unknown ORT runtime files instead of opening the CDN proxy', async () => {
		const fetchSpy = vi.fn();
		vi.stubGlobal('fetch', fetchSpy);

		const response = await worker.fetch(
			new Request(
				`https://localcut.test/_ort/${dependencies['onnxruntime-web']}/not-ort-runtime.js`
			),
			env()
		);

		expect(response.status).toBe(404);
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it.each([
		'/_ort/ort-wasm-simd-threaded.mjs',
		'/_ort/1.26.0/ort-wasm-simd-threaded.wasm',
		`/_ort/${ORT_RUNTIME_VERSION}/`,
		`/_ort/${ORT_RUNTIME_VERSION}/sub/ort-wasm-simd-threaded.wasm`,
		`/_ort/${ORT_PREVIOUS_RUNTIME_VERSION}/not-ort-runtime.js`,
		`/_ort/${ORT_RUNTIME_VERSION}`,
		'/_ort/'
	])('rejects unserved runtime path %s without serving the SPA or proxying', async (path) => {
		const fetchSpy = vi.fn();
		vi.stubGlobal('fetch', fetchSpy);
		const bindings = env();
		const response = await worker.fetch(new Request(`https://localcut.test${path}`), bindings);
		expect(response.status).toBe(404);
		expect(fetchSpy).not.toHaveBeenCalled();
		expect(bindings.ASSETS.fetch).not.toHaveBeenCalled();
	});
});
