import { mdsvex } from 'mdsvex';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';

/* A GitHub Pages project site is served from /<repo>, not from the root, and
   SvelteKit's `paths.base` is typed to prove it: "" or a string starting with a
   slash, nothing else. The workflow passes the prefix in as BASE_PATH; stripping
   any leading slashes and putting exactly one back satisfies the type without a
   cast, and an unset variable keeps `npm run dev` at the root. */
const repo = process.env.BASE_PATH?.replace(/^\/+/, '') ?? '';
const base: '' | `/${string}` = repo ? `/${repo}` : '';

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
			paths: { base },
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
