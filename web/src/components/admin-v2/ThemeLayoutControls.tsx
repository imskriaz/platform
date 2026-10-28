import { Button, Input, NativeSelect, type SiteThemeDefinition } from '@platform/ui';
import { THEME_LAYOUT_VIEWPORTS, THEME_PART_SLOTS, THEME_RESPONSIVE_FIELDS, emptyThemeLayout, type ThemeLayout, type ThemeResponsiveLayout } from '@platform/extensions/theme-layout';
import { useAdminTranslations } from './adminLocalization';

const PART_LABELS = { header: 'Header', footer: 'Footer', navigation: 'Navigation' } as const;
const VIEWPORT_LABELS = { mobile: 'Mobile', tablet: 'Tablet', desktop: 'Desktop' } as const;
const FIELD_LABELS = { page_gutter: 'Page gutter', header_height: 'Header height', content_width: 'Content width', navigation_width: 'Navigation width' } as const;

export function ThemeLayoutControls({ section, layout, theme, version, onChange }: {
  section: 'parts' | 'responsive'; layout: ThemeLayout; theme: SiteThemeDefinition; version?: string;
  onChange: (layout: ThemeLayout) => void;
}) {
  const __ = useAdminTranslations();
  const stale = layout.theme_key !== null && (layout.theme_key !== theme.key || layout.theme_version !== version);
  const own = (next: ThemeLayout): ThemeLayout => ({ ...next, theme_key: theme.key, theme_version: version ?? null });
  if (stale) return <div className="grid gap-3"><p role="status">{__('These layout choices belong to another Theme release. Reset them to edit the active Theme.')}</p><Button type="button" variant="outline" className="min-h-11" onClick={() => onChange(emptyThemeLayout())}>{__('Reset Theme layout')}</Button></div>;
  if (!version) return <p role="status">{__('Loading the active Theme release…')}</p>;
  if (section === 'parts') return <div className="grid gap-3">
    {THEME_PART_SLOTS.map((slot) => {
      const parts = theme.templateParts?.filter((part) => part.slot === slot) ?? [];
      const selected = layout.parts.find((part) => part.slot === slot)?.template_key ?? '';
      return <label key={slot} className="grid gap-1">{__(PART_LABELS[slot])}<NativeSelect className="min-h-11" value={selected} onChange={(event) => onChange(own({ ...layout, parts: [...layout.parts.filter((part) => part.slot !== slot), ...(event.target.value ? [{ slot, template_key: event.target.value }] : [])] }))}>
        <option value="">{__('Default')}</option>
        {selected && !parts.some((part) => part.templateKey === selected) && <option value={selected}>{__('Unavailable template part')}</option>}
        {parts.map((part) => {
          const name = part.templateKey.slice(slot.length + 1).replaceAll('-', ' ');
          return <option key={part.templateKey} value={part.templateKey}>{__(name.charAt(0).toUpperCase() + name.slice(1))}</option>;
        })}
      </NativeSelect>{!parts.length && <span className="text-sm text-[var(--text-secondary)]">{__('This Theme supplies its default part. Compose its areas below.')}</span>}</label>;
    })}
  </div>;
  return <div className="grid gap-3">{THEME_LAYOUT_VIEWPORTS.map((viewport) => {
    const item = layout.responsive.find((entry) => entry.viewport === viewport);
    return <fieldset key={viewport} className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-[var(--site-card-radius)] border border-[var(--border)] p-3"><legend>{__(VIEWPORT_LABELS[viewport])}</legend>{Object.entries(THEME_RESPONSIVE_FIELDS).map(([field, [minimum, maximum]]) => {
      const key = field as keyof typeof THEME_RESPONSIVE_FIELDS;
      return <label key={field} className="grid min-w-0 gap-1">{__(FIELD_LABELS[key])}<Input className="min-h-11" type="number" min={minimum} max={maximum} step={1} value={item?.[key] ?? ''} placeholder={__('Default')} onChange={(event) => {
        const changed: ThemeResponsiveLayout = { viewport, page_gutter: null, header_height: null, content_width: null, navigation_width: null, ...item, [key]: event.target.value === '' ? null : Number(event.target.value) };
        const remaining = layout.responsive.filter((entry) => entry.viewport !== viewport);
        onChange(own({ ...layout, responsive: [...remaining, ...(Object.keys(THEME_RESPONSIVE_FIELDS).some((field) => changed[field as keyof typeof THEME_RESPONSIVE_FIELDS] !== null) ? [changed] : [])] }));
      }} /></label>;
    })}</fieldset>;
  })}<Button type="button" variant="outline" className="min-h-11" disabled={!layout.responsive.length} onClick={() => onChange({ ...layout, responsive: [] })}>{__('Use default responsive layout')}</Button></div>;
}
