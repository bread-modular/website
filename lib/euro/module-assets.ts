// The pictures and 3D models of the Eurorack modules, in public/module-viewer/.
// Browsers and the Next image optimizer keep a file by its address: when one of
// these changes, raise the version here and rename the files of the module to it.

type ModuleSlug = 'usb-power-15w' | 'multi-mix' | 'mcc';

const VERSIONS: Record<ModuleSlug, string> = {
  'usb-power-15w': '-v2',
  'multi-mix': '',
  'mcc': '-v2',
};

const file = (slug: ModuleSlug) => `${slug}${VERSIONS[slug]}`;

export const moduleModel = (slug: ModuleSlug) => `/module-viewer/${file(slug)}.glb`;
export const modulePoster = (slug: ModuleSlug) => `/module-viewer/posters/${file(slug)}.webp`;
export const moduleExplodedPoster = (slug: ModuleSlug) => `/module-viewer/posters/${file(slug)}-exploded.webp`;
export const moduleSocialImage = (slug: ModuleSlug) => `/module-viewer/posters/${file(slug)}-og.jpg`;
