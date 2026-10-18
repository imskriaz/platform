'use client';

import { cn } from '@platform/ui';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAdminTranslations } from './adminLocalization';

export type AdminEditorRegion = 'content' | 'sidebar';

export type AdminEditorPanelSpec = {
  id: string;
  title: string;
  content: React.ReactNode;
  region?: AdminEditorRegion;
  description?: string;
  initiallyCollapsed?: boolean;
  immovable?: boolean;
};

type PanelPlacement = { id: string; region: AdminEditorRegion };

/**
 * Canonical editor canvas for Roles, Posts, Pages, Users, and
 * future record editors. Panels can be reordered by pointer or keyboard and
 * moved between the main canvas and sidebar without remounting their content.
 */
export function AdminEditor({
  panels,
  ariaLabel,
  heading,
  onLayoutChange,
  layout = 'panels',
}: {
  panels: AdminEditorPanelSpec[];
  ariaLabel: string;
  heading?: React.ReactNode;
  onLayoutChange?: (placement: PanelPlacement[]) => void;
  layout?: 'panels' | 'canvas';
}) {
  const __ = useAdminTranslations();
  const panelByID = useMemo(() => new Map(panels.map((panel) => [panel.id, panel])), [panels]);
  const [order, setOrder] = useState(() => panels.map((panel) => panel.id));
  const [regions, setRegions] = useState<Record<string, AdminEditorRegion>>(() =>
    Object.fromEntries(panels.map((panel) => [panel.id, panel.region ?? 'content'])),
  );
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(panels.map((panel) => [panel.id, Boolean(panel.initiallyCollapsed)])),
  );
  const [draggingID, setDraggingID] = useState<string | null>(null);
  const [dragOverID, setDragOverID] = useState<string | null>(null);

  useEffect(() => {
    const currentIDs = new Set(panels.map((panel) => panel.id));
    setOrder((current) => {
      const next = [
        ...current.filter((id) => currentIDs.has(id)),
        ...panels.map((panel) => panel.id).filter((id) => !current.includes(id)),
      ];
      return next.length === current.length && next.every((id, index) => id === current[index])
        ? current
        : next;
    });
    setRegions((current) => {
      const next = Object.fromEntries(panels.map((panel) => [
        panel.id,
        current[panel.id] ?? panel.region ?? 'content',
      ]));
      return Object.keys(next).length === Object.keys(current).length
        && Object.entries(next).every(([id, value]) => current[id] === value)
        ? current
        : next;
    });
    setCollapsed((current) => {
      const next = Object.fromEntries(panels.map((panel) => [
        panel.id,
        current[panel.id] ?? Boolean(panel.initiallyCollapsed),
      ]));
      return Object.keys(next).length === Object.keys(current).length
        && Object.entries(next).every(([id, value]) => current[id] === value)
        ? current
        : next;
    });
  }, [panels]);

  const visibleOrder = order.filter((id) => panelByID.has(id));

  function commit(nextOrder: string[], nextRegions = regions) {
    setOrder(nextOrder);
    setRegions(nextRegions);
    onLayoutChange?.(nextOrder
      .filter((id) => panelByID.has(id))
      .map((id) => ({ id, region: nextRegions[id] ?? 'content' })));
  }

  function move(id: string, region: AdminEditorRegion, beforeID?: string) {
    const panel = panelByID.get(id);
    if (!panel || panel.immovable) return;
    const nextOrder = visibleOrder.filter((candidate) => candidate !== id);
    const beforeIndex = beforeID ? nextOrder.indexOf(beforeID) : -1;
    nextOrder.splice(beforeIndex >= 0 ? beforeIndex : nextOrder.length, 0, id);
    commit(nextOrder, { ...regions, [id]: region });
  }

  function moveBy(id: string, direction: -1 | 1) {
    const region = regions[id] ?? 'content';
    const siblings = visibleOrder.filter((candidate) => (regions[candidate] ?? 'content') === region);
    const currentIndex = siblings.indexOf(id);
    const target = siblings[currentIndex + direction];
    if (!target) return;
    const nextOrder = [...visibleOrder];
    const from = nextOrder.indexOf(id);
    const to = nextOrder.indexOf(target);
    [nextOrder[from], nextOrder[to]] = [nextOrder[to], nextOrder[from]];
    commit(nextOrder);
  }

  function renderRegion(region: AdminEditorRegion) {
    const regionPanels = visibleOrder
      .filter((id) => (regions[id] ?? 'content') === region)
      .map((id) => panelByID.get(id))
      .filter((panel): panel is AdminEditorPanelSpec => Boolean(panel));
    return (
      <section
        className="min-w-0 space-y-3"
        aria-label={region === 'content' ? `${ariaLabel} ${__('content')}` : `${ariaLabel} ${__('sidebar')}`}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (draggingID) move(draggingID, region);
          setDraggingID(null);
          setDragOverID(null);
        }}
      >
        {regionPanels.map((panel, panelIndex) => (
          <article
            key={panel.id}
            className={cn(
              'border border-[var(--border-strong)] bg-[var(--surface)] transition-[box-shadow,opacity] duration-150',
              draggingID === panel.id
                && 'relative z-10 opacity-80 shadow-[0_12px_28px_rgba(15,23,42,0.24)]',
              dragOverID === panel.id && draggingID !== panel.id
                && 'shadow-[0_8px_20px_rgba(34,113,177,0.28)] ring-2 ring-inset ring-[var(--teal-600)]',
            )}
            onDragEnter={() => {
              if (draggingID && draggingID !== panel.id) setDragOverID(panel.id);
            }}
            onDragOver={(event) => {
              event.preventDefault();
              if (draggingID && draggingID !== panel.id) {
                event.dataTransfer.dropEffect = 'move';
                setDragOverID(panel.id);
              }
            }}
            onDragLeave={(event) => {
              const nextTarget = event.relatedTarget;
              if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
                setDragOverID((current) => current === panel.id ? null : current);
              }
            }}
            onDrop={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (draggingID && draggingID !== panel.id) move(draggingID, region, panel.id);
              setDraggingID(null);
              setDragOverID(null);
            }}
          >
            <header className="flex min-h-10 items-center border-b border-[var(--border)] bg-[var(--surface)]">
              <button
                type="button"
                draggable={!panel.immovable}
                aria-label={`${panel.title} ${__('panel header.')}${panel.immovable ? '' : ` ${__('Drag to reorder. Use Alt plus arrow keys to reorder or move it between columns.')}`}`}
                aria-expanded={!collapsed[panel.id]}
                className={cn(
                  'flex min-h-10 min-w-0 flex-1 items-center px-3 text-left text-[13px] font-semibold hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-600)]',
                  !panel.immovable && 'cursor-grab active:cursor-grabbing',
                )}
                onClick={() => setCollapsed((current) => ({ ...current, [panel.id]: !current[panel.id] }))}
                onDragStart={(event) => {
                  if (panel.immovable) {
                    event.preventDefault();
                    return;
                  }
                  const article = event.currentTarget.closest('article');
                  if (article) event.dataTransfer.setDragImage(article, 16, 16);
                  event.dataTransfer.effectAllowed = 'move';
                  setDraggingID(panel.id);
                  setDragOverID(null);
                }}
                onDragEnd={() => {
                  setDraggingID(null);
                  setDragOverID(null);
                }}
                onKeyDown={(event) => {
                  if (panel.immovable || !event.altKey) return;
                  if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    moveBy(panel.id, -1);
                  } else if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    moveBy(panel.id, 1);
                  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                    event.preventDefault();
                    move(panel.id, region === 'content' ? 'sidebar' : 'content');
                  }
                }}
              >
                <span className="truncate">{__(panel.title)}</span>
              </button>
              {!panel.immovable && (
                <div className="flex shrink-0">
                  <button
                    type="button"
                    aria-label={`${__('Move')} ${__(panel.title)} ${__('panel up')}`}
                    disabled={panelIndex === 0}
                    className="grid min-h-11 w-11 place-items-center text-[var(--text-secondary)] hover:bg-[var(--surface-2)] disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-600)]"
                    onClick={() => moveBy(panel.id, -1)}
                  >
                    <ChevronUp size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`${__('Move')} ${__(panel.title)} ${__('panel down')}`}
                    disabled={panelIndex === regionPanels.length - 1}
                    className="grid min-h-11 w-11 place-items-center text-[var(--text-secondary)] hover:bg-[var(--surface-2)] disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-600)]"
                    onClick={() => moveBy(panel.id, 1)}
                  >
                    <ChevronDown size={15} aria-hidden="true" />
                  </button>
                </div>
              )}
              <button
                type="button"
                aria-label={`${__(collapsed[panel.id] ? 'Expand' : 'Collapse')} ${panel.title} ${__('panel')}`}
                aria-expanded={!collapsed[panel.id]}
                className="grid min-h-11 w-11 shrink-0 place-items-center text-[var(--text-secondary)] hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-600)]"
                onClick={() => setCollapsed((current) => ({ ...current, [panel.id]: !current[panel.id] }))}
              >
                {collapsed[panel.id]
                  ? <ChevronDown size={15} aria-hidden="true" />
                  : <ChevronUp size={15} aria-hidden="true" />}
              </button>
            </header>
            {!collapsed[panel.id] && (
              <div>
                {panel.description && (
                  <p className="border-b border-[var(--border)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                    {__(panel.description)}
                  </p>
                )}
                {panel.content}
              </div>
            )}
          </article>
        ))}
        {regionPanels.length === 0 && (
          <div className="grid min-h-20 place-items-center border border-dashed border-[var(--border-strong)] text-xs text-[var(--text-secondary)]">
            {__('Drop a panel here')}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="min-w-0" aria-label={ariaLabel}>
      {heading && <div className="min-w-0">{heading}</div>}
      {layout === 'canvas' ? <div className="min-w-0">{panels.map((panel) => <div key={panel.id}>{panel.content}</div>)}</div> : <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_var(--site-navigation-width)]">
        {renderRegion('content')}
        {renderRegion('sidebar')}
      </div>}
    </div>
  );
}
