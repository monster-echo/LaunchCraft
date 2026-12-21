import type { ListingProject, ScreenshotSlot } from '../types/storeListing';

export const frameStyles = {
  ocean: { zh: '海蓝', en: 'Ocean', from: '#256DFF', to: '#1232AF' },
  midnight: { zh: '午夜', en: 'Midnight', from: '#16395E', to: '#09192B' },
  iris: { zh: '鸢尾', en: 'Iris', from: '#625CFF', to: '#390CAE' },
  ember: { zh: '暮色', en: 'Sunset', from: '#F4693C', to: '#B31D63' },
  forest: { zh: '松林', en: 'Forest', from: '#07886D', to: '#044246' },
};
export type FrameStyle = keyof typeof frameStyles;
export const frameStyleKeys = Object.keys(frameStyles) as FrameStyle[];

export function frameBackground(style: FrameStyle) {
  const { from, to } = frameStyles[style];
  return `linear-gradient(155deg,${from},${to})`;
}

// Only seed artwork settings, never copy demonstration assets or store claims.
export function styleNewProject(project: ListingProject, style: FrameStyle): ListingProject {
  const seed = (slots: ScreenshotSlot[], apple = false): ScreenshotSlot[] =>
    slots.map((slot) => ({
      ...slot,
      overlay: {
        enabled: true,
        position: 'top',
        fontFamily: 'display',
        fontWeight: 800,
        headlineSizeScale: 1.2,
        textAlign: 'center',
        textColor: '#FFFFFF',
        scrimOpacity: 0,
        deviceBezel: apple ? 'iphone_16_pro' : 'android_modern',
        frameStyle: style,
      },
    }));
  return {
    ...project,
    apple: { ...project.apple, screenshots: seed(project.apple.screenshots, true) },
    googlePlay: { ...project.googlePlay, screenshots: seed(project.googlePlay.screenshots) },
    harmonyOs: { ...project.harmonyOs, screenshots: seed(project.harmonyOs.screenshots) },
  };
}
