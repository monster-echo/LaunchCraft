import type { StoreTemplate } from '../types/storeListing';

export type VisualStyle = { id: string; zh: string; en: string; recipe: string };
export const showcaseStyles: VisualStyle[] = [
  {
    id: 'travel',
    zh: '旅行画报',
    en: 'Travel editorial',
    recipe:
      'Airy blue and snow white palette. Oversized elegant white italic serif headline over a scenic photographic backdrop. Layer a large, readable product screenshot below.',
  },
  {
    id: 'run',
    zh: '运动海报',
    en: 'Bold motion',
    recipe:
      'Energetic tangerine and charcoal. Use a condensed heavy italic headline and diagonal graphic accents behind the product, with strong contrast.',
  },
  {
    id: 'cook',
    zh: '自然生活',
    en: 'Fresh everyday',
    recipe:
      'Sunny yellow background with bold black rounded type, warm natural photography, generous breathing room and a single dominant screenshot.',
  },
  {
    id: 'calm',
    zh: '柔和渐变',
    en: 'Soft gradients',
    recipe:
      'Blush, peach and lavender light, soft translucent gradients, elegant dark serif headline, spacious centered layout.',
  },
  {
    id: 'music',
    zh: '霓虹节奏',
    en: 'Neon rhythm',
    recipe:
      'Dark vivid concert lighting, fluorescent lime yellow on black, bold sans serif headline, one high contrast subject. Keep effects behind the UI.',
  },
  {
    id: 'finance',
    zh: '极简金融',
    en: 'Clean finance',
    recipe:
      'Restrained precision typography, lavender, black typography and lilac gradients, crisp hierarchy, generous negative space and an unobstructed view of the UI.',
  },
];
export function templateStyle(template: StoreTemplate): VisualStyle {
  const name = template.realListing?.trackName || template.sourceAppName;
  return {
    id: template.id,
    zh: name || template.name,
    en: name || template.nameEn || template.name,
    recipe: [
      template.compositionSpec?.en || template.layoutNotes,
      template.typographyStyle,
      template.backdropSpec?.en,
      template.palette?.length ? 'Accent colors ' + template.palette.slice(0, 5).join(', ') : '',
      'Adapt this visual hierarchy only. Never import another product’s content, brand, or claims.',
    ]
      .filter(Boolean)
      .join(' ')
      .slice(0, 1000),
  };
}
