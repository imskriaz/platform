export const banglaLanguageManifest = Object.freeze({
  key: 'bangla',
  name: 'Bangla',
  summary: 'Bangla translations.',
  version: '1.0.0',
  hostApi: 1,
  dependencies: [],
  locale: 'bn',
  flagEmoji: '🇧🇩',
  pathSegment: 'bd',
  catalog: {
    textDomain: 'alumnicommons',
    templateEntry: 'alumnicommons.pot',
    sourceEntry: 'alumnicommons-bn.po',
    translationEntry: 'alumnicommons-bn.mo',
  },
  allowedScopes: ['platform', 'network', 'site'],
} as const);

export const banglaLanguageCatalogURL = new URL('../alumnicommons-bn.mo', import.meta.url);
