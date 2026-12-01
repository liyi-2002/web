import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const blog = defineCollection({
	loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx}' }),
	schema: ({ image }) =>
		z.object({
			title: z.string(),
			catalogTitle: z.string().trim().min(1).optional(),
			description: z.string(),
			section: z.enum(['sharing', 'notes']).default('notes'),
			externalUrl: z.url({ protocol: /^https?$/ }).optional(),
			tags: z.array(z.string()).default([]),
			draft: z.boolean().default(false),
			pubDate: z.coerce.date(),
			updatedDate: z.coerce.date().optional(),
			heroImage: z.optional(image()),
			heroImageAlt: z.string().optional(),
		}).refine(data => !data.externalUrl || data.section === 'sharing', {
			message: '外部原文链接仅用于分享栏目',
			path: ['externalUrl'],
		}),
});

const photography = defineCollection({
	loader: glob({ base: './src/content/photography', pattern: '**/*.json' }),
	schema: ({ image }) => z.object({
		title: z.string().min(1),
		image: image(),
		alt: z.string().min(1),
		description: z.string().default(''),
		date: z.coerce.date(),
		updatedDate: z.coerce.date().optional(),
		tags: z.array(z.string()).default([]),
		camera: z.string().optional(),
		location: z.string().optional(),
		draft: z.boolean().default(false),
	}),
});

export const collections = { blog, photography };
