// @ts-check

import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';

export default defineConfig({
	site: 'https://liyizju.com',
	trailingSlash: 'always',
	markdown: {
		shikiConfig: {
			themes: { dark: 'github-dark', light: 'github-light' },
			defaultColor: 'dark',
		},
	},
	redirects: {
		'/about': '/photography/',
		'/content': '/sharing/',
		'/content/[...slug]': '/notes/[...slug]',
		// Keep old bookmarks and RSS links usable after these posts were retired.
		'/sharing/bioinformatics-file-formats': '/sharing/',
		'/sharing/chip-seq': '/sharing/',
		'/sharing/evo-2': '/sharing/',
		'/sharing/rna-seq': '/sharing/',
	},
	integrations: [react(), mdx(), sitemap()],
});
