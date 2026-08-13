'use client';

import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, GripVertical } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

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
 * Canonical WordPress-style editor canvas for Roles, Posts, Pages, Users, and
 * future record editors. Panels can be reordered by pointer or keyboard and
 * moved between the main canvas and sidebar without remounting their content.
 */
export function AdminEditor({
  panels,
  ariaLabel,
  heading,
  onLayoutChange,
}: {
  panels: AdminEditorPanelSpec[];
  ariaLabel: string;
  heading?: React.ReactNode;
  onLayoutChange?: (placement: PanelPlacement[]) => void;
}) {
  const panelByID = useMemo(() => new Map(panels.map((panel) => [panel.id, panel])), [panels]);
  const [order, setOrder] = useState(() => panels.map((panel) => panel.id));
  const [regions, setRegions] = useState<Record<string, AdminEditorRegion>>(() =>
    Object.fromEntries(panels.map((panel) => [panel.id, panel.region ?? 'content'])),
  );
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(panels.map((panel) => [panel.id, Boolean(panel.initiallyCollapsed)])),
  );
  const [draggingID, setDraggingID] = useState<string | null>(null);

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
        aria-label={region === 'content' ? `${ariaLabel} content` : `${ariaLabel} sidebar`}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (draggingID) move(draggingID, region);
          setDraggingID(null);
        }}
      >
        {regionPanels.map((panel, panelIndex) => (
          <article
            key={panel.id}
            className="border border-[var(--border-strong)] bg-white"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (draggingID && draggingID !== panel.id) move(draggingID, region, panel.id);
              setDraggingID(null);
            }}
          >
            <header className="flex min-h-10 items-center border-b border-[var(--border)] bg-white">
              {!panel.immovable && (
                <div className="flex shrink-0">
                  <button
                    type="button"
                    draggable
                    aria-label={`Drag ${panel.title} panel. Use Alt plus arrow keys to reorder or move it between columns.`}
                    className="grid min-h-10 w-8 cursor-grab place-items-center text-[var(--text-secondary)] hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-600)] active:cursor-grabbing"
                    onDragStart={() => setDraggingID(panel.id)}
                    onDragEnd={() => setDraggingID(null)}
                    onKeyDown={(event) => {
                      if (!event.altKey) return;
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
                    <GripVertical size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${panel.title} panel up`}
                    disabled={panelIndex === 0}
                    className="grid min-h-10 w-8 place-items-center text-[var(--text-secondary)] hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-600)]"
                    onClick={() => moveBy(panel.id, -1)}
                  >
                    <ChevronUp size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${panel.title} panel down`}
                    disabled={panelIndex === regionPanels.length - 1}
                    className="grid min-h-10 w-8 place-items-center text-[var(--text-secondary)] hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-600)]"
                    onClick={() => moveBy(panel.id, 1)}
                  >
                    <ChevronDown size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${panel.title} panel ${region === 'content' ? 'to the sidebar' : 'to the content column'}`}
                    className="grid min-h-10 w-8 place-items-center text-[var(--text-secondary)] hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-600)]"
                    onClick={() => move(panel.id, region === 'content' ? 'sidebar' : 'content')}
                  >
                    {region === 'content'
                      ? <ChevronRight size={16} aria-hidden="true" />
                      : <ChevronLeft size={16} aria-hidden="true" />}
                  </button>
                </div>
              )}
              <button
                type="button"
                aria-expanded={!collapsed[panel.id]}
                className="flex min-h-10 min-w-0 flex-1 items-center justify-between gap-2 px-3 text-left text-[13px] font-semibold hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-600)]"
                onClick={() => setCollapsed((current) => ({ ...current, [panel.id]: !current[panel.id] }))}
              >
                <span className="truncate">{panel.title}</span>
                {collapsed[panel.id]
                  ? <ChevronDown size={16} aria-hidden="true" />
                  : <ChevronUp size={16} aria-hidden="true" />}
              </button>
            </header>
            {!collapsed[panel.id] && (
              <div>
                {panel.description && (
                  <p className="border-b border-[var(--border)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                    {panel.description}
                  </p>
                )}
                {panel.content}
              </div>
            )}
          </article>
        ))}
        {regionPanels.length === 0 && (
          <div className="grid min-h-20 place-items-center border border-dashed border-[var(--border-strong)] text-xs text-[var(--text-secondary)]">
            Drop a panel here
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="min-w-0" aria-label={ariaLabel}>
      {heading && <div className="mb-4 min-w-0">{heading}</div>}
      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_280px]">
        {renderRegion('content')}
        {renderRegion('sidebar')}
      </div>
    </div>
  );
}
