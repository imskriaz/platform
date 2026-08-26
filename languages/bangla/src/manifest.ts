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
    textDomain: 'platform',
    templateEntry: 'platform.pot',
    sourceEntry: 'platform-bn.po',
    translationEntry: 'platform-bn.mo',
  },
  allowedScopes: ['platform', 'network', 'site'],
} as const);

export const banglaLanguageCatalogURL = new URL('../platform-bn.mo', import.meta.url);
