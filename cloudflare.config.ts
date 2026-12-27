import { defineConfig } from 'cf/config';

export default defineConfig({
	worker: {
		name: 'charactersheet',
		compatibilityDate: '2025-09-27',
		compatibilityFlags: ['nodejs_compat'],
		workersDev: true,
		previewUrls: true,
		observability: {
			enabled: true
		}
	}
});
