/** Keep the public cache keys and the CDN target tied to the pinned ORT package. */
export const ORT_RUNTIME_VERSION = '1.31.1';
/**
 * The ORT version the previous deploy pinned. A tab still running the old PWA
 * build keeps requesting `/_ort/<previous>/…` until it updates, so the Worker
 * proxy serves this version too. On every ORT bump, set this to the outgoing
 * `ORT_RUNTIME_VERSION`. Clients only ever request `ORT_RUNTIME_VERSION`.
 */
export const ORT_PREVIOUS_RUNTIME_VERSION = '1.30.0';
export const ORT_PROXY_ROOT = '/_ort/';
export const ORT_WASM_BASE_PATH = `${ORT_PROXY_ROOT}${ORT_RUNTIME_VERSION}/`;
/** jsDelivr path of the `dist/` folder for one ORT version. */
export function ortRuntimeBase(version: string): string {
	return `/npm/onnxruntime-web@${version}/dist/`;
}
export const ORT_RUNTIME_BASE = ortRuntimeBase(ORT_RUNTIME_VERSION);
export const ORT_RUNTIME_CACHE_NAME = `ort-runtime-${ORT_RUNTIME_VERSION}`;
