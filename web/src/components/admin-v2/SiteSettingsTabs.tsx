'use client';

import { Tabs, TabsList, TabsTrigger } from '@platform/ui';
import { SiteLink } from '@/components/SitePathProvider';
import { useAdminTranslations } from './adminLocalization';

export type SiteSettingsSection = 'general' | 'writing' | 'reading' | 'discussion' | 'media' | 'permalinks' | 'privacy' | 'language';

const SETTINGS_SECTIONS: readonly { key: SiteSettingsSection; label: string; path: string }[] = [
  { key: 'general', label: 'General', path: '/admin/settings' },
  { key: 'writing', label: 'Writing', path: '/admin/settings/writing' },
  { key: 'reading', label: 'Reading', path: '/admin/settings/reading' },
  { key: 'discussion', label: 'Discussion', path: '/admin/settings/discussion' },
  { key: 'media', label: 'Media', path: '/admin/settings/media' },
  { key: 'permalinks', label: 'Permalinks', path: '/admin/settings/permalinks' },
  { key: 'privacy', label: 'Privacy', path: '/admin/settings/privacy' },
  { key: 'language', label: 'Language', path: '/admin/settings/language' },
];

export function SiteSettingsTabs({ value }: { value: SiteSettingsSection }) {
  const __ = useAdminTranslations();
  return (
    <Tabs value={value} onValueChange={() => undefined} aria-label={__('Site settings sections')}>
      <TabsList>
        {SETTINGS_SECTIONS.map((section) => (
          <TabsTrigger asChild key={section.key} value={section.key}>
            <SiteLink href={section.path} aria-current={value === section.key ? 'page' : undefined}>{__(section.label)}</SiteLink>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
