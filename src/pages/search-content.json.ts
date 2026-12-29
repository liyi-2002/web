import { getCollection, render } from 'astro:content';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { getContainerRenderer as mdxRenderer } from '@astrojs/mdx/container-renderer';
import { getContainerRenderer as reactRenderer } from '@astrojs/react/container-renderer';
import { getSearchPassages } from '../data/search-passages';

export async function GET() {
	const posts = await getCollection('blog', ({ data }) => !data.draft && !data.externalUrl);
	const index: Record<string, ReturnType<typeof getSearchPassages>> = {};
	let container: AstroContainer | undefined;
	for (const post of posts) {
		// Like MDX, Markdown needs render() to resolve local images and their alt text.
		container ??= await AstroContainer.create({ renderers: await loadRenderers([mdxRenderer(), reactRenderer()]) });
		const { Content } = await render(post);
		const html = await container.renderToString(Content);
		index[`${post.data.section}/${post.id}`] = getSearchPassages(html);
	}
	return Response.json(index);
}
