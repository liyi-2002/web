export const SITE_TITLE = "LiYi's Channel";
export const SITE_DESCRIPTION = 'Notes, projects, and photography by Li Yi.';
export const HOME_BACKDROP = {
	desktop: '/landscape/sunlit-cat.webp',
	mobile: '/landscape/sunlit-cat-mobile.webp',
	width: 3200,
	height: 2222,
	alt: '阳光里，一只黑白猫卧在地毯上',
} as const;

// Shared by static pages and the metadata used during chapter navigation.
export const SITE_SECTIONS = [
	{ key: 'home', label: '主页', href: '/', title: SITE_TITLE, description: SITE_DESCRIPTION },
	{
		key: 'sharing', label: '分享', href: '/sharing/',
		title: `Sharing · ${SITE_TITLE}`,
		description: 'Projects and resources shared by Li Yi.',
	},
	{
		key: 'notes', label: '手记', href: '/notes/',
		title: `Notes · ${SITE_TITLE}`,
		description: 'Personal notes and reflections by Li Yi.',
	},
	{
		key: 'photography', label: '摄影', href: '/photography/',
		title: `Photography · ${SITE_TITLE}`,
		description: 'Photography and visual notes by Li Yi.',
	},
] as const;

export type SectionKey = (typeof SITE_SECTIONS)[number]['key'];
export type ContentSection = Exclude<SectionKey, 'home'>;

export function backdropFor(chapter: string) {
	return chapter === 'home' || chapter === 'photography' ? chapter : 'coast';
}

export function contentAnchor(chapter: string) {
	return chapter === 'home' ? '#profile' : '#chapters';
}
