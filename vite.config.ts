import { mdsvex } from 'mdsvex';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig({
	// jax-js lazily imports its wasm/webgpu backends, so the worker needs code
	// splitting. Vite's default worker format is iife, which cannot split: the
	// dev server works and `vite build` fails.
	worker: { format: 'es' },
	optimizeDeps: { include: ['@jax-js/jax'] },
	server: { port: Number(process.env.PORT) || 5173 },
	plugins: [
		tailwindcss(),
		sveltekit({
			// A GitHub Pages project site is served from /<repo>, not from the root.
			// The deploy workflow passes that prefix in as BASE_PATH; an empty value
			// keeps `npm run dev` and `npm run preview` at the root, where they are
			// easier to reason about.
			paths: { base: process.env.BASE_PATH ?? '' },
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			preprocess: [mdsvex({ extensions: ['.svx', '.md'] })],
			extensions: ['.svelte', '.svx', '.md']
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: 'chromium', headless: true }]
					},
					include: ['src/**/*.svelte.{test,spec}.{js,ts}'],
					exclude: ['src/lib/server/**']
				}
			},

			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
