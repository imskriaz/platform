'use client';

import {
  ApiError,
  type AdminTheme,
  type Post,
  type SiteSettings,
  type SiteDesignSystem,
  type SiteDesignSystemInput,
  type SiteNavigationPlacement,
  type SiteWidgetPlacement,
  type UpdateSitePresentation,
  type UpdateSiteSettingsInput,
  useAdminEnvironment,
  useAdminPosts,
  useAdminThemes,
  useSiteSettings,
  useUpdateAdminThemeState,
  useUpdateSiteSettings,
} from '@platform/api-client';
import { AdminFormControl, Button, cn, composeSiteNavigation, effectiveSiteExtensionRegistry, ErrorState, LoadingState, type ThemeNavigationItem } from '@platform/ui';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ImageIcon,
  Monitor,
  RotateCcw,
  Smartphone,
  Tablet,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { text } from '@/lib/text';
import { AssetPickerDialog } from './AssetPickerDialog';
import { siteSettingsFields } from './settingsFieldDefinitions';
import { useUnsavedChanges } from './useUnsavedChanges';
import { localizeAdminField, useAdminTranslations } from './adminLocalization';
import { siteDesignSystemStyle } from '@/lib/siteDesignSystem';
import { siteApplicationURL } from '@/lib/siteApplicationURL';
import { useSiteTheme } from '@/themes/useSiteTheme';
import { coreSiteNavigation } from '@/core/site-navigation';
import { siteExtensionRegistry, siteWidgets } from '@/extensions/registry';
import { useAppearanceMode, type AppearanceMode } from '@/components/AppearanceMode';

type CustomiserDraft = Omit<UpdateSiteSettingsInput, 'design_system' | 'presentation'> & { design_system: SiteDesignSystemInput; presentation: UpdateSitePresentation };
type CustomiserSection = 'identity' | 'theme' | 'style' | 'appearance' | 'navigation' | 'widgets' | 'pages';

/** A focused, live surface for the Site's canonical presentation settings. */
export function CustomiserWorkspace() {
  const __ = useAdminTranslations();
  const environment = useAdminEnvironment();
  const settings = useSiteSettings();
  const updateSettings = useUpdateSiteSettings();
  const activeTheme = useSiteTheme();
  const appearance = useAppearanceMode();
  const themes = useAdminThemes({ scope_type: 'site', limit: 50, offset: 0 });
  const updateTheme = useUpdateAdminThemeState({ onSuccess: async () => { await themes.refetch(); setSavedPreviewKey((key) => key + 1); } });
  const pages = useAdminPosts({ post_type: 'page', status: 'published', limit: 200, offset: 0 });
  const [draft, setDraft] = useState<CustomiserDraft | null>(null);
  const [draftIconURL, setDraftIconURL] = useState<string | null>(null);
  const [assetPickerTarget, setAssetPickerTarget] = useState<'logo' | 'icon' | 'cover' | null>(null);
  const [savedPreviewKey, setSavedPreviewKey] = useState(0);
  const [previewMode, setPreviewMode] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [previewInput, setPreviewInput] = useState('');
  const [previewURL, setPreviewURL] = useState('');
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [location, setLocation] = useState<{ section: CustomiserSection | null; subsection: string | null }>({ section: null, subsection: null });
  const [controlsHidden, setControlsHidden] = useState(false);
  const [previewEditing, setPreviewEditing] = useState(false);
  const [previewLoaded, setPreviewLoaded] = useState(0);
  const iconButtonRef = useRef<HTMLButtonElement>(null);
  const logoButtonRef = useRef<HTMLButtonElement>(null);
  const coverButtonRef = useRef<HTMLButtonElement>(null);
  const previewFrameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (settings.data && draft === null) {
      setDraft(toUpdateInput(settings.data));
      setDraftIconURL(settings.data.icon_url);
      if (environment.data?.site_url) {
        const initialPreviewURL = sameOriginSiteURL(environment.data.site_url);
        setPreviewInput(initialPreviewURL);
        setPreviewURL(initialPreviewURL);
      }
    }
  }, [draft, environment.data?.site_url, settings.data]);

  const savedInput = useMemo(
    () => settings.data ? toUpdateInput(settings.data) : null,
    [settings.data],
  );
  const effectiveDesignSystem = useMemo(
    () => draft && settings.data
      ? effectiveDraftDesignSystem(settings.data.design_system, draft.design_system)
      : undefined,
    [draft, settings.data],
  );
  const dirty = Boolean(draft && savedInput && JSON.stringify(draft) !== JSON.stringify(savedInput));
  const extensionRegistry = useMemo(
    () => effectiveSiteExtensionRegistry(siteExtensionRegistry, settings.data?.presentation.active_plugin_keys ?? []),
    [settings.data?.presentation.active_plugin_keys],
  );
  const customStyleCount = draft ? Object.values(draft.design_system).filter((value) => value !== null).length : 0;
  const navigationItems = useMemo(() => {
    const postsPage = pages.data?.items.find((page) => page.id === draft?.presentation.posts_post_id);
    const postsNavigation: ThemeNavigationItem | undefined = postsPage ? { key: 'core.posts', href: `/${postsPage.slug}`, label: postsPage.title || 'Posts', slot: 'primary', surfaces: ['public', 'member'] } : undefined;
    const coreItems: readonly ThemeNavigationItem[] = postsNavigation ? [...coreSiteNavigation, postsNavigation] : coreSiteNavigation;
    return uniqueNavigationItems([
      ...flattenNavigation(composeSiteNavigation(coreItems, extensionRegistry.navigation('public'), 'public')),
      ...flattenNavigation(composeSiteNavigation(coreItems, extensionRegistry.navigation('member'), 'member')),
    ]);
  }, [draft?.presentation.posts_post_id, extensionRegistry, pages.data?.items]);
  const visibleWidgetCount = draft?.presentation?.widgets.filter((widget) => widget.visible).length ?? 0;

  useUnsavedChanges(dirty && !updateSettings.isPending, __('Discard unpublished Site appearance changes?'));

  useEffect(() => {
    if (!previewEditing) return;
    const document_ = previewFrameRef.current?.contentDocument;
    if (!document_) return;
    let selected: HTMLElement | null = null;
    const selectionStyle = document_.createElement('style');
    selectionStyle.dataset.customiserSelection = 'true';
    selectionStyle.textContent = '[data-customiser-selected="true"]{outline:var(--site-focus-width) solid var(--site-focus);outline-offset:-2px;}';
    document_.head?.append(selectionStyle);
    const selectElement = (event: MouseEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      if (selected) delete selected.dataset.customiserSelected;
      selected = target;
      selected.dataset.customiserSelected = 'true';
      if (target.closest('[data-site-brand]')) setLocation({ section: 'identity', subsection: 'logo' });
      else if (target.closest('[data-widget-area]')) setLocation({ section: 'widgets', subsection: target.closest<HTMLElement>('[data-widget-area]')?.dataset.widgetArea ?? activeTheme.widgetAreas[0]?.id ?? null });
      else if (target.closest('nav')) setLocation({ section: 'navigation', subsection: activeTheme.menuLocations[0]?.id ?? null });
      else if (target.closest('button,input,select,textarea,form')) setLocation({ section: 'style', subsection: 'controls' });
      else if (target.closest('header,footer,article')) setLocation({ section: 'style', subsection: 'components' });
      else if (target.closest('h1,h2,h3,h4,p,span')) setLocation({ section: 'style', subsection: 'text' });
      else setLocation({ section: 'style', subsection: 'layout' });
      setControlsHidden(false);
    };
    document_.addEventListener('click', selectElement, true);
    return () => {
      document_.removeEventListener('click', selectElement, true);
      if (selected) delete selected.dataset.customiserSelected;
      selectionStyle.remove();
    };
  }, [activeTheme.menuLocations, activeTheme.widgetAreas, previewEditing, previewLoaded]);

  useEffect(() => {
    const document_ = previewFrameRef.current?.contentDocument;
    if (!document_ || !effectiveDesignSystem) return;
    const styles = siteDesignSystemStyle(effectiveDesignSystem);
    if (!styles) return;
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        for (const [property, value] of Object.entries(styles)) {
          document_.documentElement.style.setProperty(property, String(value));
        }
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, [effectiveDesignSystem, previewLoaded]);

  if (settings.isLoading || environment.isLoading) {
    return <CustomiserState><LoadingState message={__('Loading Customiser…')} /></CustomiserState>;
  }
  if (settings.error || environment.error || !settings.data || !environment.data || !draft || !effectiveDesignSystem) {
    return (
      <CustomiserState>
        <ErrorState
          title={__('Customiser unavailable')}
          onRetry={() => Promise.all([settings.refetch(), environment.refetch()])}
        />
      </CustomiserState>
    );
  }

  const permissionDenied = updateSettings.error instanceof ApiError && updateSettings.error.status === 403;
  const siteName = draft.site_title.trim() || settings.data.site_title;
  const logoURL = effectiveDesignSystem.logo_asset_id
    ? siteApplicationURL(environment.data.site_url, `/api/v1/assets/${effectiveDesignSystem.logo_asset_id}/content`)
    : null;
  const coverURL = draft.presentation.cover_asset_id
    ? siteApplicationURL(environment.data.site_url, `/api/v1/assets/${draft.presentation.cover_asset_id}/content`)
    : null;
  const currentSections = location.section ? customiserSubsections(location.section, activeTheme) : [];
  const navigationPlacements = effectiveNavigationPlacements(navigationItems, draft.presentation.navigation_items, activeTheme.menuLocations.map((item) => item.id));
  const widgetPlacements = effectiveWidgetPlacements(draft.presentation.widgets);

  return (
    <main
      id="admin-main"
      tabIndex={-1}
      className={cn('grid h-[100dvh] min-h-0 overflow-hidden bg-[var(--surface)]', controlsHidden ? 'lg:grid-cols-[0_minmax(0,1fr)]' : 'lg:grid-cols-[300px_minmax(0,1fr)]')}
    >
      <form
        className={cn('flex min-h-0 flex-col overflow-hidden border-r border-[var(--border-strong)] bg-[var(--surface-2)]', controlsHidden && 'lg:hidden')}
        aria-busy={updateSettings.isPending}
        onSubmit={(event) => {
          event.preventDefault();
          if (!dirty || updateSettings.isPending) return;
          updateSettings.mutate(draft, {
            onSuccess: (saved) => {
              setDraft(toUpdateInput(saved));
              setDraftIconURL(saved.icon_url);
              setSavedPreviewKey((key) => key + 1);
            },
          });
        }}
      >
        <header className="flex h-[46px] items-center border-b border-[var(--border-strong)] bg-[var(--surface)]">
          <Link
            href="/admin"
            className="grid h-[45px] w-12 shrink-0 place-items-center border-r border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus)]"
            aria-label={__('Close Customiser')}
          >
            <X size={18} aria-hidden="true" />
          </Link>
          <div className="min-w-0 flex-1 px-3">
            <span className="block text-[11px] leading-4 text-[var(--text-secondary)]">{__('You are customising')}</span>
            <h1 className="block truncate text-sm font-semibold text-[var(--text-primary)]">{siteName}</h1>
          </div>
          <Button
            type="submit"
            size="sm"
            className="mr-3 rounded-none"
            disabled={!dirty || updateSettings.isPending}
          >
            {__(updateSettings.isPending ? 'Publishing…' : dirty ? 'Publish' : 'Published')}
          </Button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--surface-2)]">
          {location.section === null ? (
            <div className="border-t border-[var(--border-strong)]">
              <CustomiserRow label={__('Site identity')} onClick={() => setLocation({ section: 'identity', subsection: null })} />
              <CustomiserRow label={__('Theme')} state={activeTheme.key} onClick={() => setLocation({ section: 'theme', subsection: null })} />
              <CustomiserRow label={__('Appearance')} state={appearance.mode === 'system' ? __('System') : appearance.mode === 'dark' ? __('Dark') : __('Light')} onClick={() => setLocation({ section: 'appearance', subsection: null })} />
              <CustomiserRow label={__('Site style')} state={settings.data.design_system_is_network_default ? __('Default style') : __('{count} custom', { count: customStyleCount })} onClick={() => setLocation({ section: 'style', subsection: null })} />
              {activeTheme.menuLocations.length > 0 && <CustomiserRow label={__('Navigation')} state={__('{count} locations', { count: activeTheme.menuLocations.length })} onClick={() => setLocation({ section: 'navigation', subsection: null })} />}
              {activeTheme.widgetAreas.length > 0 && <CustomiserRow label={__('Widgets')} state={__('{count} active', { count: visibleWidgetCount })} onClick={() => setLocation({ section: 'widgets', subsection: null })} />}
              <CustomiserRow label={__('Site pages')} state={draft.presentation.homepage_mode === 'page' ? __('A selected Home Page') : __('Latest posts')} onClick={() => setLocation({ section: 'pages', subsection: null })} />
            </div>
          ) : location.subsection === null ? (
            <div>
              <CustomiserBack label={__(CUSTOMISER_SECTION_LABELS[location.section])} onClick={() => setLocation({ section: null, subsection: null })} />
              <div className="border-t border-[var(--border-strong)]">
                {currentSections.map((section) => (
                  <CustomiserRow key={section.key} label={__(section.label)} onClick={() => setLocation({ ...location, subsection: section.key })} />
                ))}
              </div>
            </div>
          ) : (
            <div>
              <CustomiserBack
                label={__(currentSections.find((section) => section.key === location.subsection)?.label ?? 'Settings')}
                onClick={() => setLocation({ ...location, subsection: null })}
              />
              <div className="space-y-4 bg-[var(--surface)] p-4">
                {location.section === 'identity' && location.subsection === 'details' && (
                  <>
                    <AdminFormControl field={localizeAdminField(siteSettingsFields.site_title, __)} value={draft.site_title} onChange={(siteTitle) => { setDraft({ ...draft, site_title: text(siteTitle) }); updateSettings.reset(); }} />
                    <AdminFormControl field={localizeAdminField(siteSettingsFields.tagline, __)} value={draft.tagline} onChange={(tagline) => { setDraft({ ...draft, tagline: text(tagline) }); updateSettings.reset(); }} />
                  </>
                )}
                {location.section === 'identity' && location.subsection === 'icon' && (
                  <section aria-labelledby="customiser-site-icon">
                    <h2 id="customiser-site-icon" className="text-sm font-medium text-[var(--text-primary)]">{__('Site icon')}</h2>
                    <div className="mt-1.5 flex items-center gap-3 border border-[var(--border)] bg-[var(--surface-2)] p-3">
                      {draftIconURL ? <Image className="size-12 object-cover" src={draftIconURL} alt="" width={48} height={48} unoptimized /> : <span className="grid size-12 place-items-center border border-dashed border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-secondary)]"><ImageIcon size={20} aria-hidden="true" /></span>}
                      <button ref={iconButtonRef} type="button" className="min-h-10 text-xs font-medium text-[var(--accent-hover)] hover:underline" onClick={() => setAssetPickerTarget('icon')}>{__(draft.icon_asset_id ? 'Change Site icon' : 'Choose Site icon')}</button>
                    </div>
                  </section>
                )}
                {location.section === 'identity' && location.subsection === 'logo' && (
                  <section aria-labelledby="customiser-site-logo">
                    <h2 id="customiser-site-logo" className="text-sm font-medium text-[var(--text-primary)]">{__('Site logo')}</h2>
                    <div className="mt-1.5 flex items-center gap-3 border border-[var(--border)] bg-[var(--surface-2)] p-3">
                      {logoURL ? <Image className="size-14 object-contain" src={logoURL} alt="" width={56} height={56} unoptimized /> : <span className="grid size-14 place-items-center border border-dashed border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-secondary)]"><ImageIcon size={20} aria-hidden="true" /></span>}
                      <div><button ref={logoButtonRef} type="button" className="min-h-10 text-xs font-medium text-[var(--accent-hover)] hover:underline" onClick={() => setAssetPickerTarget('logo')}>{logoURL ? __('Change Site logo') : __('Choose Site logo')}</button>{!settings.data.design_system_is_network_default && draft.design_system.logo_asset_id !== null && <button type="button" className="block min-h-8 text-xs text-[var(--accent-hover)] hover:underline" onClick={() => setDraft({ ...draft, design_system: { ...draft.design_system, logo_asset_id: null } })}>{__('Use default')}</button>}</div>
                    </div>
                  </section>
                )}
                {location.section === 'identity' && location.subsection === 'cover' && (
                  <section aria-labelledby="customiser-site-cover">
                    <h2 id="customiser-site-cover" className="text-sm font-medium text-[var(--text-primary)]">{__('Cover image')}</h2>
                    <div className="mt-1.5 space-y-3 border border-[var(--border)] bg-[var(--surface-2)] p-3">
                      {coverURL ? <Image className="aspect-[16/7] w-full object-cover" src={coverURL} alt="" width={640} height={280} unoptimized /> : <span className="grid aspect-[16/7] w-full place-items-center border border-dashed border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-secondary)]"><ImageIcon size={24} aria-hidden="true" /></span>}
                      <div className="flex flex-wrap gap-3"><button ref={coverButtonRef} type="button" className="min-h-10 text-xs font-medium text-[var(--accent-hover)] hover:underline" onClick={() => setAssetPickerTarget('cover')}>{__(coverURL ? 'Change cover image' : 'Choose cover image')}</button>{coverURL && <button type="button" className="min-h-10 text-xs text-[var(--danger)] hover:underline" onClick={() => { setDraft({ ...draft, presentation: { ...draft.presentation, cover_asset_id: null } }); updateSettings.reset(); }}>{__('Remove cover image')}</button>}</div>
                    </div>
                  </section>
                )}
                {location.section === 'style' && (
                  <DesignSystemControls
                    group={location.subsection}
                    value={effectiveDesignSystem}
                    overrides={draft.design_system}
                    networkDefault={settings.data.design_system_is_network_default}
                    onChange={(key, value) => { setDraft({ ...draft, design_system: { ...draft.design_system, [key]: value } }); updateSettings.reset(); }}
                  />
                )}
                {location.section === 'appearance' && location.subsection === 'mode' && (
                  <section aria-labelledby="customiser-appearance-mode" className="space-y-3">
                    <div>
                      <h2 id="customiser-appearance-mode" className="text-sm font-medium text-[var(--text-primary)]">{__('Color mode')}</h2>
                      <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{__('Choose how this Site looks in this browser. System follows your device preference.')}</p>
                    </div>
                    <div className="space-y-1" role="radiogroup" aria-labelledby="customiser-appearance-mode">
                      {(['system', 'light', 'dark'] as AppearanceMode[]).map((option) => (
                        <label key={option} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[var(--site-control-radius,0.5rem)] border border-[var(--border)] px-3 text-sm text-[var(--text-primary)] hover:bg-[var(--surface-2)]">
                          <input type="radio" name="customiser-appearance-mode" checked={appearance.mode === option} onChange={() => appearance.setMode(option)} />
                          {option === 'system' ? __('System') : option === 'dark' ? __('Dark') : __('Light')}
                        </label>
                      ))}
                    </div>
                  </section>
                )}
                {location.section === 'theme' && (
                  <ThemeControls
                    items={themes.data?.items ?? []}
                    loading={themes.isLoading}
                    pending={updateTheme.isPending}
                    onActivate={(theme) => updateTheme.mutate({ themeKey: theme.theme_key, input: { scope: { scope_type: 'site' }, desired_state: 'enabled', revision: theme.revision } })}
                  />
                )}
                {location.section === 'navigation' && (
                  <NavigationControls
                    items={navigationItems}
                    locationID={location.subsection}
                    placements={navigationPlacements}
                    onChange={(navigation_items) => { setDraft({ ...draft, presentation: { ...draft.presentation, navigation_items } }); updateSettings.reset(); }}
                  />
                )}
                {location.section === 'widgets' && (
                  <WidgetControls
                    areaID={location.subsection}
                    placements={widgetPlacements}
                    onChange={(widgets) => { setDraft({ ...draft, presentation: { ...draft.presentation, widgets } }); updateSettings.reset(); }}
                  />
                )}
                {location.section === 'pages' && (
                  <SitePageControls
                    mode={draft.presentation.homepage_mode}
                    homePageID={draft.presentation.homepage_post_id}
                    postsPageID={draft.presentation.posts_post_id}
                    privacyPageID={draft.presentation.privacy_policy_post_id}
                    pages={pages.data?.items ?? []}
                    loading={pages.isLoading}
                    onChange={(change) => { setDraft({ ...draft, presentation: { ...draft.presentation, ...change } }); updateSettings.reset(); }}
                  />
                )}
                {updateTheme.error && <p className="border-l-4 border-[var(--danger)] bg-[var(--danger-surface)] p-3 text-sm text-[var(--danger)]" role="alert">{__('The Theme could not be activated. Try again.')}</p>}
                {updateSettings.error && <p className="border-l-4 border-[var(--danger)] bg-[var(--danger-surface)] p-3 text-sm text-[var(--danger)]" role="alert">{__(permissionDenied ? 'Your access changed before these settings could be saved.' : 'Changes could not be saved. Check the values and try again.')}</p>}
                {dirty && <button type="button" className="inline-flex min-h-10 items-center gap-1.5 text-sm text-[var(--accent-hover)] hover:underline" onClick={() => { setDraft(savedInput); setDraftIconURL(settings.data.icon_url); updateSettings.reset(); }}><RotateCcw size={15} aria-hidden="true" />{__('Discard changes')}</button>}
              </div>
            </div>
          )}
        </div>

        <footer
          className="flex h-[45px] items-center gap-1 border-t border-[var(--border-strong)] bg-[var(--surface)] px-2"
          aria-label={__('Preview size')}
        >
          <button type="button" className="mr-auto hidden min-h-9 items-center gap-1.5 px-2 text-xs text-[var(--accent-hover)] hover:bg-[var(--surface-2)] lg:inline-flex" onClick={() => setControlsHidden(true)}><PanelLeftClose size={16} aria-hidden="true" />{__('Hide controls')}</button>
          <PreviewModeButton
            active={previewMode === 'desktop'}
            label={__('Desktop preview')}
            onClick={() => setPreviewMode('desktop')}
          >
            <Monitor size={17} aria-hidden="true" />
          </PreviewModeButton>
          <PreviewModeButton
            active={previewMode === 'tablet'}
            label={__('Tablet preview')}
            onClick={() => setPreviewMode('tablet')}
          >
            <Tablet size={17} aria-hidden="true" />
          </PreviewModeButton>
          <PreviewModeButton
            active={previewMode === 'mobile'}
            label={__('Mobile preview')}
            onClick={() => setPreviewMode('mobile')}
          >
            <Smartphone size={17} aria-hidden="true" />
          </PreviewModeButton>
        </footer>
      </form>

      <AssetPickerDialog
        open={assetPickerTarget !== null}
        selectedID={assetPickerTarget === 'logo' ? effectiveDesignSystem.logo_asset_id : assetPickerTarget === 'cover' ? draft.presentation.cover_asset_id : draft.icon_asset_id}
        triggerRef={assetPickerTarget === 'logo' ? logoButtonRef : assetPickerTarget === 'cover' ? coverButtonRef : iconButtonRef}
        title={assetPickerTarget === 'logo' ? __('Choose a Site logo') : assetPickerTarget === 'cover' ? __('Choose a cover image') : __('Choose a Site icon')}
        description={__("Upload a new image or choose one from this Site's Media Library.")}
        selectLabel={assetPickerTarget === 'logo' ? __('Use as Site logo') : assetPickerTarget === 'cover' ? __('Use as cover image') : __('Use as Site icon')}
        crop={assetPickerTarget === 'icon' ? { aspectRatio: 1, outputWidth: 512, outputHeight: 512 } : undefined}
        onClose={() => setAssetPickerTarget(null)}
        onSelect={(asset) => {
          if (assetPickerTarget === 'logo') setDraft({ ...draft, design_system: { ...draft.design_system, logo_asset_id: asset.id } });
          else if (assetPickerTarget === 'cover') setDraft({ ...draft, presentation: { ...draft.presentation, cover_asset_id: asset.id } });
          else { setDraft({ ...draft, icon_asset_id: asset.id }); setDraftIconURL(asset.content_url); }
          updateSettings.reset();
          setAssetPickerTarget(null);
        }}
      />

      <section
        className="relative hidden h-full min-h-0 justify-center overflow-hidden bg-[var(--surface-2)] lg:flex"
        aria-label={__('Site preview')}
      >
        {controlsHidden && <button type="button" className="absolute bottom-3 left-3 z-20 inline-flex min-h-9 items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--accent-hover)] shadow-sm" onClick={() => setControlsHidden(false)}><PanelLeftOpen size={16} aria-hidden="true" />{__('Show controls')}</button>}
        <form
          className="absolute left-3 right-3 top-3 z-10 flex h-10 items-center gap-1 border border-[var(--border-strong)] bg-[var(--surface)] px-1 shadow-sm"
          onSubmit={(event) => {
            event.preventDefault();
            const candidate = previewInput.trim();
            try {
              const base = new URL(previewURL || sameOriginSiteURL(environment.data.site_url));
              const next = new URL(candidate || base.href, base.href);
              if (next.origin !== base.origin) throw new Error('different origin');
              const sitePath = new URL(environment.data.site_url).pathname.replace(/\/$/u, '');
              if (sitePath && next.pathname !== sitePath && !next.pathname.startsWith(`${sitePath}/`)) throw new Error('outside Site');
              setPreviewInput(next.href);
              setPreviewURL(next.href);
              setPreviewError(null);
            } catch {
              setPreviewError(__('Enter a URL from this Site.'));
            }
          }}
        >
          <label className="flex min-h-9 min-w-0 flex-1 items-center gap-2 px-2 text-xs text-[var(--text-secondary)]">
            <ExternalLink size={14} aria-hidden="true" />
            <span className="sr-only">{__('Preview URL')}</span>
            <input value={previewInput} onChange={(event) => setPreviewInput(event.target.value)} className="min-w-0 flex-1 border-0 bg-transparent outline-none" aria-label={__('Preview URL')} />
          </label>
          <Button type="submit" size="sm" variant="outline" className="h-8 min-h-8">{__('Open')}</Button>
          <a href={previewURL || environment.data.site_url} target="_blank" rel="noreferrer" className="grid size-8 place-items-center text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--accent-hover)]" aria-label={__('Open Site in a new tab')}><ExternalLink size={14} aria-hidden="true" /></a>
        </form>
        {previewError && <p className="absolute left-5 right-5 top-20 z-10 border border-[var(--danger-border)] bg-[var(--danger-surface)] px-3 py-2 text-xs text-[var(--danger)]" role="alert">{previewError}</p>}
        <div
          className={cn(
            'h-[calc(100dvh-45px)] w-full bg-[var(--surface)] shadow-sm transition-[width] duration-200 motion-reduce:transition-none',
            previewMode === 'tablet' && 'max-w-[768px]',
            previewMode === 'mobile' && 'max-w-[390px]',
          )}
        >
          <button type="button" aria-pressed={previewEditing} className={cn('absolute right-3 top-16 z-10 flex min-h-9 items-center gap-2 border bg-[var(--surface)] px-2 text-xs text-[var(--text-primary)] shadow-sm', previewEditing ? 'border-[var(--focus)]' : 'border-[var(--border-strong)]')} onClick={() => setPreviewEditing((current) => !current)}><span className={cn('size-2 rounded-full', previewEditing ? 'bg-[var(--focus)]' : 'bg-[var(--border-strong)]')} aria-hidden="true" />{__(previewEditing ? 'Select an element' : 'Edit preview')}</button>
          <iframe
            ref={previewFrameRef}
            key={savedPreviewKey}
            title={__('{site} preview', { site: settings.data.site_title })}
            src={previewURL || environment.data.site_url}
            className="size-full border-0 bg-[var(--surface)] ring-2 ring-inset ring-[var(--focus)]"
            onLoad={() => {
              setPreviewLoaded((current) => current + 1);
              try {
                const loadedURL = previewFrameRef.current?.contentWindow?.location.href;
                if (loadedURL) {
                  setPreviewURL(loadedURL);
                  setPreviewInput(loadedURL);
                }
              } catch {
                setPreviewError(__('This page cannot be edited here.'));
              }
            }}
          />
        </div>
      </section>
    </main>
  );
}


function PreviewModeButton({
  active,
  children,
  label,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      className={cn(
        'grid size-9 place-items-center text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus)]',
        active && 'bg-[var(--surface-2)] text-[var(--accent-hover)]',
      )}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function toUpdateInput(settings: SiteSettings): CustomiserDraft {
  return {
    site_title: settings.site_title,
    tagline: settings.tagline,
    administration_email: settings.administration_email,
    phone: settings.phone,
    status: settings.status,
    primary_locale: settings.primary_locale,
    language_paths: settings.language_paths,
    timezone: settings.timezone,
    date_format: settings.date_format,
    icon_asset_id: settings.icon_asset_id,
    browser_locale_fallback: settings.browser_locale_fallback,
    design_system: settings.design_system_overrides,
    presentation: {
      homepage_mode: settings.presentation.homepage_mode,
      homepage_post_id: settings.presentation.homepage_post_id,
      cover_asset_id: settings.presentation.cover_asset_id,
      posts_post_id: settings.presentation.posts_post_id,
      privacy_policy_post_id: settings.presentation.privacy_policy_post_id,
      navigation_items: settings.presentation.navigation_items,
      widgets: settings.presentation.widgets,
      revision: settings.presentation.revision,
    },
  };
}

function CustomiserState({ children }: { children: React.ReactNode }) {
  return (
    <main id="admin-main" tabIndex={-1} className="p-4 sm:p-5">
      <div className="w-full">{children}</div>
    </main>
  );
}

type DesignField = {
  key: keyof SiteDesignSystem;
  label: string;
  group: string;
  kind: 'color' | 'number' | 'select';
  options?: readonly string[];
  min?: number;
  max?: number;
  step?: number;
};

const IDENTITY_SECTIONS = [
  { key: 'details', label: 'Site details' },
  { key: 'logo', label: 'Site logo' },
  { key: 'icon', label: 'Site icon' },
  { key: 'cover', label: 'Cover image' },
] as const;

const STYLE_SECTIONS = [
  { key: 'colors', label: 'Colors' },
  { key: 'text', label: 'Text' },
  { key: 'spacing', label: 'Spacing' },
  { key: 'layout', label: 'Layout' },
  { key: 'shape', label: 'Corners & borders' },
  { key: 'controls', label: 'Buttons & fields' },
  { key: 'components', label: 'Cards & navigation' },
  { key: 'motion', label: 'Animation' },
] as const;

const CUSTOMISER_SECTION_LABELS: Record<CustomiserSection, string> = {
  identity: 'Site identity',
  theme: 'Theme',
  style: 'Site style',
  appearance: 'Appearance',
  navigation: 'Navigation',
  widgets: 'Widgets',
  pages: 'Site pages',
};

function customiserSubsections(section: CustomiserSection, theme: ReturnType<typeof useSiteTheme>): readonly { key: string; label: string }[] {
  if (section === 'identity') return IDENTITY_SECTIONS;
  if (section === 'style') return STYLE_SECTIONS;
  if (section === 'appearance') return [{ key: 'mode', label: 'Color mode' }];
  if (section === 'theme') return [{ key: 'active', label: 'Active Theme' }];
  if (section === 'navigation') return theme.menuLocations.map((location) => ({ key: location.id, label: location.label }));
  if (section === 'widgets') return theme.widgetAreas.map((area) => ({ key: area.id, label: area.label }));
  return [{ key: 'display', label: 'Home, Posts & Privacy' }];
}

const DESIGN_LABELS: Record<string, string> = {
  primary_color: 'Primary color', secondary_color: 'Secondary color', accent_color: 'Accent color',
  background_color: 'Page background', surface_color: 'Surface', text_color: 'Text', muted_text_color: 'Muted text',
  border_color: 'Border', link_color: 'Links', focus_color: 'Focus ring', success_color: 'Success',
  warning_color: 'Warning', danger_color: 'Danger',
};

const DESIGN_FIELDS: readonly DesignField[] = [
  ...['primary_color', 'secondary_color', 'accent_color', 'background_color', 'surface_color', 'text_color', 'muted_text_color', 'border_color', 'link_color', 'focus_color', 'success_color', 'warning_color', 'danger_color'].map((key) => ({ key, label: DESIGN_LABELS[key]!, group: 'colors', kind: 'color' as const })) as DesignField[],
  { key: 'body_font', label: 'Body font', group: 'text', kind: 'select', options: ['system', 'sans', 'serif', 'mono'] },
  { key: 'heading_font', label: 'Heading font', group: 'text', kind: 'select', options: ['system', 'sans', 'serif', 'mono'] },
  { key: 'base_font_size', label: 'Base text size', group: 'text', kind: 'number', min: 14, max: 20 },
  { key: 'heading_scale', label: 'Heading scale', group: 'text', kind: 'number', min: 1.1, max: 1.5, step: .05 },
  { key: 'body_line_height', label: 'Line height', group: 'text', kind: 'number', min: 1.2, max: 2.2, step: .1 },
  { key: 'heading_weight', label: 'Heading weight', group: 'text', kind: 'select', options: ['500', '600', '700', '800'] },
  { key: 'letter_spacing', label: 'Letter spacing', group: 'text', kind: 'number', min: -.05, max: .1, step: .01 },
  { key: 'spacing_scale', label: 'Spacing scale', group: 'spacing', kind: 'number', min: .75, max: 1.5, step: .05 },
  { key: 'page_gutter', label: 'Page gutter', group: 'spacing', kind: 'number', min: 12, max: 64 },
  { key: 'section_gap', label: 'Section gap', group: 'spacing', kind: 'number', min: 8, max: 96 },
  { key: 'component_gap', label: 'Component gap', group: 'spacing', kind: 'number', min: 4, max: 48 },
  { key: 'card_padding', label: 'Card padding', group: 'spacing', kind: 'number', min: 8, max: 48 },
  { key: 'content_width', label: 'Content width', group: 'layout', kind: 'number', min: 640, max: 1600 },
  { key: 'wide_content_width', label: 'Wide content width', group: 'layout', kind: 'number', min: 960, max: 2200 },
  { key: 'header_height', label: 'Header height', group: 'layout', kind: 'number', min: 40, max: 120 },
  { key: 'navigation_width', label: 'Navigation width', group: 'layout', kind: 'number', min: 180, max: 420 },
  { key: 'control_radius', label: 'Control corners', group: 'shape', kind: 'number', min: 0, max: 24 },
  { key: 'card_radius', label: 'Card corners', group: 'shape', kind: 'number', min: 0, max: 32 },
  { key: 'border_width', label: 'Border width', group: 'shape', kind: 'number', min: 0, max: 4 },
  { key: 'shadow_preset', label: 'Shadows', group: 'shape', kind: 'select', options: ['none', 'subtle', 'standard'] },
  { key: 'control_height', label: 'Control height', group: 'controls', kind: 'number', min: 40, max: 64 },
  { key: 'button_size', label: 'Button size', group: 'controls', kind: 'select', options: ['sm', 'md', 'lg'] },
  { key: 'icon_size', label: 'Icon size', group: 'controls', kind: 'number', min: 14, max: 32 },
  { key: 'input_density', label: 'Input density', group: 'controls', kind: 'select', options: ['compact', 'comfortable', 'spacious'] },
  { key: 'focus_ring_width', label: 'Focus ring width', group: 'controls', kind: 'number', min: 1, max: 4 },
  { key: 'card_treatment', label: 'Cards', group: 'components', kind: 'select', options: ['flat', 'bordered', 'elevated'] },
  { key: 'navigation_treatment', label: 'Navigation', group: 'components', kind: 'select', options: ['plain', 'bordered', 'filled'] },
  { key: 'field_treatment', label: 'Fields', group: 'components', kind: 'select', options: ['outline', 'underline', 'filled'] },
  { key: 'button_treatment', label: 'Buttons', group: 'components', kind: 'select', options: ['solid', 'soft', 'outline'] },
  { key: 'motion_preset', label: 'Motion', group: 'motion', kind: 'select', options: ['none', 'reduced', 'standard'] },
  { key: 'transition_duration', label: 'Transition speed', group: 'motion', kind: 'number', min: 0, max: 400 },
];

function DesignSystemControls({ group, value, overrides, networkDefault, onChange }: {
  group: string;
  value: SiteDesignSystem;
  overrides: SiteDesignSystemInput;
  networkDefault: boolean;
  onChange: (key: keyof SiteDesignSystem, value: SiteDesignSystem[keyof SiteDesignSystem] | null) => void;
}) {
  const __ = useAdminTranslations();
  const fields = DESIGN_FIELDS.filter((field) => field.group === group);
  return (
    <div className="space-y-3">
      {fields.map((field) => {
        const current = value[field.key];
        const custom = networkDefault || overrides[field.key] !== null;
        const change = (raw: string) => onChange(field.key, field.kind === 'number' ? Number(raw) : raw);
        return (
          <div key={field.key} className="border-b border-[var(--border)] pb-3 last:border-0">
            <div className="mb-1 flex items-center justify-between gap-2 text-xs"><label htmlFor={`design-${field.key}`} className="font-medium text-[var(--text-primary)]">{__(field.label)}</label><span className="text-[10px] text-[var(--text-secondary)]">{__(custom ? 'Custom' : 'Default')}</span></div>
            {field.kind === 'color' ? <input id={`design-${field.key}`} type="color" value={String(current)} onChange={(event) => change(event.target.value)} className="h-10 w-full cursor-pointer border border-[var(--border-strong)] bg-[var(--surface)] p-1" />
              : field.kind === 'select' ? <select id={`design-${field.key}`} value={String(current)} onChange={(event) => change(event.target.value)} className="h-10 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs">{field.options?.map((option) => <option key={option} value={option}>{__(designOptionLabel(option))}</option>)}</select>
                : <input id={`design-${field.key}`} type="number" min={field.min} max={field.max} step={field.step ?? 1} value={String(current)} onChange={(event) => change(event.target.value)} className="h-10 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs" />}
            {!networkDefault && custom && <button type="button" className="mt-1 min-h-8 text-xs font-medium text-[var(--accent-hover)] hover:underline" onClick={() => onChange(field.key, null)}>{__('Use default')}</button>}
          </div>
        );
      })}
    </div>
  );
}

const DESIGN_OPTION_LABELS: Readonly<Record<string, string>> = {
  system: 'Default', sans: 'Clean', serif: 'Classic', mono: 'Technical',
  none: 'None', subtle: 'Light', standard: 'Regular',
  sm: 'Small', md: 'Medium', lg: 'Large',
  compact: 'Compact', comfortable: 'Comfortable', spacious: 'Spacious',
  flat: 'Flat', bordered: 'Outlined', elevated: 'Raised',
  plain: 'Simple', filled: 'Filled', outline: 'Outlined', underline: 'Underlined',
  solid: 'Solid', soft: 'Soft', reduced: 'Gentle',
};

function designOptionLabel(value: string): string {
  return DESIGN_OPTION_LABELS[value] ?? value;
}

function effectiveDraftDesignSystem(base: SiteDesignSystem, overrides: SiteDesignSystemInput): SiteDesignSystem {
  return Object.fromEntries(Object.entries(base).map(([key, value]) => [key, overrides[key as keyof SiteDesignSystemInput] ?? value])) as SiteDesignSystem;
}

function sameOriginSiteURL(siteURL: string): string {
  const canonical = new URL(siteURL);
  const current = new URL(window.location.href);
  current.pathname = canonical.pathname;
  current.search = '';
  current.hash = '';
  return current.href;
}

function ThemeControls({ items, loading, pending, onActivate }: { items: readonly AdminTheme[]; loading: boolean; pending: boolean; onActivate: (theme: AdminTheme) => void }) {
  const __ = useAdminTranslations();
  if (loading) return <LoadingState message={__('Loading Themes…')} />;
  return <div className="space-y-2">{items.map((theme) => { const active = theme.effective_state === 'enabled'; return <div key={theme.theme_key} className="flex items-center justify-between gap-3 border border-[var(--border)] bg-[var(--surface-2)] p-3"><div className="min-w-0"><strong className="block truncate text-sm">{theme.name}</strong><span className="text-xs text-[var(--text-secondary)]">{active ? __('Active Theme') : `${__('Version')} ${theme.version}`}</span></div>{active ? <span className="text-xs font-semibold text-[var(--text-secondary)]">{__('Active')}</span> : <Button type="button" size="sm" variant="outline" disabled={pending || !theme.available || theme.blockers.length > 0} onClick={() => onActivate(theme)}>{__('Activate')}</Button>}</div>; })}</div>;
}

function NavigationControls({ items, locationID, placements, onChange }: { items: readonly ThemeNavigationItem[]; locationID: string; placements: readonly SiteNavigationPlacement[]; onChange: (items: SiteNavigationPlacement[]) => void }) {
  const __ = useAdminTranslations();
  const visible = placements.filter((placement) => placement.location_id === locationID && items.some((item) => item.key === placement.item_key)).sort((left, right) => left.position - right.position);
  if (visible.length === 0) return <p className="border border-dashed border-[var(--border-strong)] p-4 text-sm text-[var(--text-secondary)]">{__('No navigation items are available for this location.')}</p>;
  return <div className="space-y-2">{visible.map((placement, index) => { const item = items.find((candidate) => candidate.key === placement.item_key); return <div key={placement.item_key} className="flex items-center gap-2 border border-[var(--border)] bg-[var(--surface-2)] p-2"><label className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-sm"><input type="checkbox" checked={placement.visible} onChange={(event) => onChange(placements.map((candidate) => candidate.item_key === placement.item_key ? { ...candidate, visible: event.target.checked } : candidate))} /><span className="truncate">{__(item?.label ?? placement.item_key)}</span></label><OrderButtons index={index} count={visible.length} label={item?.label ?? placement.item_key} onMove={(direction) => onChange(movePlacement(placements, 'item_key', placement.item_key, 'location_id', direction))} /></div>; })}</div>;
}

function WidgetControls({ areaID, placements, onChange }: { areaID: string; placements: readonly SiteWidgetPlacement[]; onChange: (items: SiteWidgetPlacement[]) => void }) {
  const __ = useAdminTranslations();
  const widgets = siteWidgets.filter((widget) => widget.sidebarId === areaID);
  if (widgets.length === 0) return <p className="border border-dashed border-[var(--border-strong)] p-4 text-sm text-[var(--text-secondary)]">{__('No Widgets are available for this area.')}</p>;
  const areaPlacements = placements.filter((placement) => placement.sidebar_id === areaID && widgets.some((widget) => widget.key === placement.widget_key)).sort((left, right) => left.position - right.position);
  return <div className="space-y-2">{widgets.map((widget) => { const placement = areaPlacements.find((candidate) => candidate.widget_key === widget.key) ?? { widget_key: widget.key, sidebar_id: areaID, position: areaPlacements.length, visible: false }; const index = areaPlacements.findIndex((candidate) => candidate.widget_key === widget.key); return <div key={widget.key} className="border border-[var(--border)] bg-[var(--surface-2)] p-3"><div className="flex items-center gap-2"><label className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={placement.visible} onChange={(event) => onChange(upsertPlacement(placements, { ...placement, visible: event.target.checked }, 'widget_key'))} /><span className="truncate">{__(widget.label)}</span></label>{index >= 0 && <OrderButtons index={index} count={areaPlacements.length} label={widget.label} onMove={(direction) => onChange(movePlacement(placements, 'widget_key', widget.key, 'sidebar_id', direction))} />}</div><p className="text-xs leading-5 text-[var(--text-secondary)]">{__(widget.description)}</p></div>; })}</div>;
}

function SitePageControls({ mode, homePageID, postsPageID, privacyPageID, pages, loading, onChange }: { mode: 'latest_posts' | 'page'; homePageID: string | null; postsPageID: string | null; privacyPageID: string | null; pages: readonly Post[]; loading: boolean; onChange: (change: Partial<Pick<UpdateSitePresentation, 'homepage_mode' | 'homepage_post_id' | 'posts_post_id' | 'privacy_policy_post_id'>>) => void }) {
  const __ = useAdminTranslations();
  const availableHomePages = pages.filter((page) => page.id !== postsPageID);
  const availablePostsPages = pages.filter((page) => page.id !== homePageID);
  return <div className="space-y-4"><fieldset className="space-y-1"><legend className="text-xs font-semibold">{__('Home Page')}</legend><label className="flex min-h-10 items-center gap-2 text-sm"><input type="radio" name="homepage-mode" checked={mode === 'latest_posts'} onChange={() => onChange({ homepage_mode: 'latest_posts', homepage_post_id: null })} />{__('Show latest posts')}</label><label className="flex min-h-10 items-center gap-2 text-sm"><input type="radio" name="homepage-mode" checked={mode === 'page'} disabled={loading || availableHomePages.length === 0} onChange={() => onChange({ homepage_mode: 'page', homepage_post_id: homePageID ?? availableHomePages[0]?.id ?? null })} />{__('Show a selected Page')}</label>{mode === 'page' && <PageSelect label={__('Home Page')} value={homePageID} pages={availableHomePages} loading={loading} onChange={(homepage_post_id) => onChange({ homepage_post_id })} />}</fieldset><PageSelect label={__('Posts Page')} value={postsPageID} pages={availablePostsPages} loading={loading} allowEmpty onChange={(posts_post_id) => onChange({ posts_post_id })} /><p className="text-xs leading-5 text-[var(--text-secondary)]">{__('The Posts Page shows the Site blog. It must be different from the Home Page.')}</p><PageSelect label={__('Privacy Policy Page')} value={privacyPageID} pages={pages} loading={loading} allowEmpty onChange={(privacy_policy_post_id) => onChange({ privacy_policy_post_id })} />{!loading && pages.length === 0 && <p className="text-xs leading-5 text-[var(--text-secondary)]">{__('Publish a Page before choosing Site pages.')}</p>}</div>;
}

function PageSelect({ label, value, pages, loading, allowEmpty = false, onChange }: { label: string; value: string | null; pages: readonly Post[]; loading: boolean; allowEmpty?: boolean; onChange: (value: string | null) => void }) {
  const __ = useAdminTranslations();
  return <label className="grid gap-1 text-xs font-semibold">{label}<select className="h-10 border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-sm font-normal" value={value ?? ''} disabled={loading || (!allowEmpty && pages.length === 0)} onChange={(event) => onChange(event.target.value || null)}>{allowEmpty && <option value="">{__('Not selected')}</option>}{pages.map((page) => <option key={page.id} value={page.id}>{page.title || __('Untitled')}</option>)}</select></label>;
}

function OrderButtons({ index, count, label, onMove }: { index: number; count: number; label: string; onMove: (direction: -1 | 1) => void }) {
  const __ = useAdminTranslations();
  return <div className="flex shrink-0"><button type="button" className="grid size-10 place-items-center text-[var(--text-secondary)] hover:bg-[var(--surface)] disabled:opacity-40" aria-label={__('Move {item} up', { item: label })} disabled={index <= 0} onClick={() => onMove(-1)}><ArrowUp size={15} aria-hidden="true" /></button><button type="button" className="grid size-10 place-items-center text-[var(--text-secondary)] hover:bg-[var(--surface)] disabled:opacity-40" aria-label={__('Move {item} down', { item: label })} disabled={index < 0 || index >= count - 1} onClick={() => onMove(1)}><ArrowDown size={15} aria-hidden="true" /></button></div>;
}

function flattenNavigation(items: readonly ThemeNavigationItem[]): ThemeNavigationItem[] {
  return items.flatMap((item) => [item, ...flattenNavigation(item.children ?? [])]);
}

function uniqueNavigationItems(items: readonly ThemeNavigationItem[]): ThemeNavigationItem[] {
  return [...new Map(items.map((item) => [item.key, { ...item, children: undefined }])).values()];
}

function effectiveNavigationPlacements(items: readonly ThemeNavigationItem[], stored: readonly SiteNavigationPlacement[], locationIDs: readonly string[]): SiteNavigationPlacement[] {
  if (locationIDs.length === 0) return [...stored];
  const byKey = new Map(stored.map((item) => [item.item_key, item]));
  const known = items.map((item, index) => { const saved = byKey.get(item.key); return { item_key: item.key, location_id: saved && locationIDs.includes(saved.location_id) ? saved.location_id : locationIDs.includes(item.slot) ? item.slot : locationIDs[0], position: saved?.position ?? index, visible: saved?.visible ?? true }; });
  const unknown = stored.filter((item) => !items.some((candidate) => candidate.key === item.item_key)).map((item, index) => ({ ...item, position: items.length + index }));
  return normalizePlacementPositions([...known, ...unknown], 'location_id');
}

function effectiveWidgetPlacements(stored: readonly SiteWidgetPlacement[]): SiteWidgetPlacement[] {
  const byKey = new Map(stored.map((item) => [item.widget_key, item]));
  const known = siteWidgets.map((widget, index) => byKey.get(widget.key) ?? { widget_key: widget.key, sidebar_id: widget.sidebarId, position: index, visible: false });
  const unknown = stored.filter((item) => !siteWidgets.some((widget) => widget.key === item.widget_key)).map((item, index) => ({ ...item, position: siteWidgets.length + index }));
  return normalizePlacementPositions([...known, ...unknown], 'sidebar_id');
}

function normalizePlacementPositions<T extends { position: number }>(items: readonly T[], locationKey: keyof T): T[] {
  const locations = new Map<string, T[]>();
  for (const item of items) { const key = String(item[locationKey]); const list = locations.get(key) ?? []; list.push(item); locations.set(key, list); }
  return [...locations.values()].flatMap((list) => list.sort((left, right) => left.position - right.position).map((item, position) => ({ ...item, position })));
}

function upsertPlacement<T>(items: readonly T[], item: T, key: keyof T): T[] {
  return items.some((candidate) => candidate[key] === item[key]) ? items.map((candidate) => candidate[key] === item[key] ? item : candidate) : [...items, item];
}

function movePlacement<T extends { position: number }>(items: readonly T[], itemKey: keyof T, value: string, locationKey: keyof T, direction: -1 | 1): T[] {
  const current = items.find((item) => item[itemKey] === value);
  if (!current) return [...items];
  const siblings = items.filter((item) => item[locationKey] === current[locationKey]).sort((left, right) => left.position - right.position);
  const index = siblings.indexOf(current);
  const target = siblings[index + direction];
  if (!target) return [...items];
  return items.map((item) => item === current ? { ...item, position: target.position } : item === target ? { ...item, position: current.position } : item);
}

function CustomiserRow({ label, state, onClick }: { label: string; state?: string; onClick: () => void }) {
  return <button type="button" className="flex min-h-[44px] w-full items-center gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3 text-left text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-2)]" onClick={onClick}><span className="min-w-0 flex-1">{label}</span>{state && <span className="text-[10px] font-normal">{state}</span>}<ChevronRight size={18} aria-hidden="true" /></button>;
}

function CustomiserBack({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" className="flex min-h-[52px] w-full items-center gap-2 bg-[var(--surface)] px-3 text-left text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-2)]" onClick={onClick}><ChevronLeft size={18} aria-hidden="true" /><span>{label}</span></button>;
}
