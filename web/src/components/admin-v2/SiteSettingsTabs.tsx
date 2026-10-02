'use client';

import { Tabs, TabsList, TabsTrigger } from '@platform/ui';
import { useNavigate } from 'react-router';
import { useSiteHref } from '@/components/SitePathProvider';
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
  const navigate = useNavigate();
  const siteHref = useSiteHref();
  return (
    <Tabs value={value} onValueChange={(next) => {
      const section = SETTINGS_SECTIONS.find((candidate) => candidate.key === next);
      if (section) navigate(siteHref(section.path));
    }}>
      <TabsList aria-label={__('Site settings sections')}>
        {SETTINGS_SECTIONS.map((section) => <TabsTrigger key={section.key} value={section.key}>{__(section.label)}</TabsTrigger>)}
      </TabsList>
    </Tabs>
  );
}
