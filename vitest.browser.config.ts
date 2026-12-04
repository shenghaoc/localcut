import { defineConfig } from 'vite-plus';
import { playwright } from 'vite-plus/test/browser-playwright';
import solid from '@solidjs/vite-plugin';

export default defineConfig({
	plugins: [solid()],
	test: {
		browser: {
			enabled: true,
			provider: playwright(),
			headless: true,
			instances: [{ browser: 'chromium' }]
		},
		include: ['src/**/*.browser.test.{ts,tsx}'],
		exclude: [
			'**/*.e2e.*',
			'tests/e2e/**',
			'dist/**',
			'dev-dist/**',
			'playwright-report/**',
			'test-results/**'
		],
		// JUnit XML for any GitHub Actions test reporter (see vitest.config.ts
		// comment).
		reporters: process.env.CI ? ['default', 'junit'] : 'default',
		outputFile: { junit: 'test-results/junit-browser.xml' }
	}
});
