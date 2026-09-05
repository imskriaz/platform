import re

p = "/home/z/my-project/src/proto/site-shell.tsx"
s = open(p).read()

start = s.index("/* ---------------- site header ---------------- */")
end = s.index("function SearchInputInline")

new_section = '''/* ---------------- site header ---------------- */

/* LinkedIn-style vertical nav item: icon above label */
interface NavEntry {
  key: string;
  to: string;
  label: string;
  icon: React.ElementType;
  mega?: PickerTab[];
  megaLabel?: string;
  badge?: number;
}

function MegaMenu({ tabs, activeKey, label, onPick, trigger }: {
  tabs: PickerTab[]; activeKey: string; label: string; onPick: (to: string) => void;
  trigger: (open: boolean) => React.ReactNode;
}) {
  const { path } = useApp();
  const [open, setOpen] = useState(false);
  const [panelStyle, setPanelStyle] = useState<React.CSSProperties>({});
  const wrapRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);

  const openNow = () => {
    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; }
    const el = wrapRef.current?.querySelector<HTMLElement>("[data-nav-trigger]");
    if (el) {
      const r = el.getBoundingClientRect();
      const w = Math.min(392, window.innerWidth - 16);
      const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
      setPanelStyle({ position: "fixed", top: r.bottom + 4, left, width: w });
    }
    setOpen(true);
  };
  const closeSoon = (delay = 180) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), delay);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const onScroll = () => setOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("scroll", onScroll); };
  }, []);

  /* close on route change */
  const [routeTick, setRouteTick] = useState(path);
  if (routeTick !== path) { setRouteTick(path); setOpen(false); }

  return (
    <div ref={wrapRef} className="relative flex"
      onMouseEnter={openNow} onMouseLeave={() => closeSoon()}>
      {trigger(open)}
      {open && (
        <div role="menu" aria-label={`${label} sections`} className="anim-pop z-[60] overflow-hidden rounded-[var(--st-radius-card)] border shadow-[var(--st-shadow-md)]"
          style={{ ...panelStyle, borderColor: "var(--st-border)", background: "var(--st-surface)" }}
          onMouseEnter={openNow} onMouseLeave={() => closeSoon()}>
          <div className="flex items-center justify-between border-b px-3.5 py-2.5" style={{ borderColor: "var(--st-border)" }}>
            <p className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{label}</p>
            <span className="text-[11px] font-semibold text-[var(--st-muted)]">Fast pick</span>
          </div>
          <div className="grid grid-cols-2 gap-1 p-2">
            {tabs.map((t) => {
              const isActive = t.key === activeKey;
              return (
                <button key={t.key} type="button" role="menuitem" onClick={() => { onPick(t.to); setOpen(false); }}
                  className="t-anim flex items-start gap-2.5 rounded-[var(--st-radius-ctl)] p-2.5 text-left hover:bg-[var(--st-surface-2)]"
                  style={isActive ? { background: "var(--st-accent-subtle)" } : undefined}>
                  <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]"
                    style={{ background: isActive ? "var(--st-accent)" : "var(--st-surface-2)", color: isActive ? "#fff" : "var(--st-accent-strong)" }}>
                    <t.icon size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{t.label}</span>
                      {t.count && <span className="font-mono-technical text-[10.5px] font-bold text-[var(--st-muted)]">{t.count}</span>}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-[var(--st-text-2)]">{t.hint}</span>
                  </span>
                  {isActive && <span aria-hidden className="mt-1.5 text-[var(--st-accent)]">●</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function NavItem({ icon: Icon, label, active, badge, onClick }: {
  icon: React.ElementType; label: string; active?: boolean; badge?: number; onClick?: () => void;
}) {
  return (
    <button type="button" data-nav-trigger onClick={onClick} aria-current={active ? "page" : undefined}
      aria-label={badge ? `${label}, ${badge} unread` : label}
      className="t-anim relative flex h-[calc(var(--st-header-h)-1px)] w-[74px] shrink-0 flex-col items-center justify-center gap-[3px]"
      style={{ color: active ? "var(--st-text)" : "var(--st-text-2)" }}
      title={label}>
      <span className="relative">
        <Icon size={19} aria-hidden style={active ? { color: "var(--st-accent)" } : undefined} />
        {badge != null && badge > 0 && <BadgeCount>{badge}</BadgeCount>}
      </span>
      <span className="hidden text-[11px] font-semibold leading-none sm:block">{label}</span>
      {active && <span aria-hidden className="absolute inset-x-3.5 bottom-0 h-[2.5px] rounded-full" style={{ background: "var(--st-accent)" }} />}
    </button>
  );
}

function NotificationNavItem() {
  const { noticeList, navigate, markNoticeRead } = useApp();
  const unread = noticeList.filter((n) => !n.read).length;
  return (
    <Menu width={340} align="end" trigger={
      <span className="flex">
        <NavItem icon={Bell} label="Notifications" badge={unread} />
      </span>
    }>
      {(close) => (
        <div className="max-h-[380px] overflow-y-auto">
          <div className="flex items-center justify-between border-b px-3.5 py-2.5" style={{ borderColor: "var(--st-border)" }}>
            <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Notifications</p>
            <Btn variant="quiet" size="sm" onClick={() => { navigate("/notifications"); close(); }}>See all</Btn>
          </div>
          {noticeList.slice(0, 6).map((n) => (
            <button key={n.id} type="button" onClick={() => { markNoticeRead(n.id); close(); }}
              className="t-anim flex w-full gap-3 border-b px-3.5 py-3 text-left last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
              <Avatar name={n.title.split(" ")[0]} hue={n.hue} size={34} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold" style={{ color: n.read ? "var(--st-text-2)" : "var(--st-text)" }}>{n.title}</span>
                <span className="mt-0.5 line-clamp-2 block text-[12px] text-[var(--st-text-2)]">{n.body}</span>
                <span className="mt-1 block text-[11px] text-[var(--st-muted)]">{n.date}</span>
              </span>
              {!n.read && <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />}
            </button>
          ))}
        </div>
      )}
    </Menu>
  );
}

export function SiteHeader() {
  const { path, navigate, signedIn, t, noticeList, currentMember, locale, unreadMessages, setChatOpen } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [q, setQ] = useState("");

  const [prevPath, setPrevPath] = useState(path);
  if (prevPath !== path) {
    setPrevPath(path);
    setMobileOpen(false);
    setSearchOpen(false);
  }

  const unread = noticeList.filter((n) => !n.read).length;
  const t9 = (k: string) => t(k).text;
  const isActive = (to: string) => {
    if (to === "/") return path === "/" || path.startsWith("/post") || path.startsWith("/page") || path.startsWith("/archive");
    if (to === "/network") return sectionFor(path) === "network";
    if (to === "/association") return sectionFor(path) === "association";
    return path.split("?")[0].startsWith(to);
  };
  const section = sectionFor(path);
  const networkActiveKey = NETWORK_TABS.find((tb) => tb.match.some((m) => path.split("?")[0].startsWith(m)))?.key ?? "peoples";
  const associationActiveKey = ASSOCIATION_TABS.find((tb) => {
    const base = path.split("?")[0];
    const tabParam = path.split("?")[1] ? new URLSearchParams(path.split("?")[1]).get("tab") ?? "" : "";
    if (tb.key === "membership") return base === "/me" && ["", "membership", "profile"].includes(tabParam);
    if (tb.key === "transactions") return base === "/me" && tabParam === "payments";
    return tb.match.some((m) => base.startsWith(m));
  })?.key ?? "governance";

  const navEntries: NavEntry[] = [
    { key: "home", to: "/", label: "Home", icon: Home },
    { key: "network", to: "/network", label: "Network", icon: Users, mega: NETWORK_TABS, megaLabel: "Network", badge: signedIn ? 2 : 0 },
    { key: "association", to: "/association", label: "Association", icon: Landmark, mega: ASSOCIATION_TABS, megaLabel: "Association" },
  ];

  return (
    <header className="sticky top-0 z-50 w-full border-b backdrop-blur-md" style={{ borderColor: "var(--st-border)", background: "color-mix(in srgb, var(--st-surface) 90%, transparent)" }}>
      <a href="#main" className="skip-link">Skip to content</a>
      <div className="mx-auto flex h-[var(--st-header-h)] items-center gap-2 px-[var(--st-gutter)] lg:px-6" style={{ maxWidth: "var(--st-wide-w)" }}>
        <a href="#/" className="t-anim flex shrink-0 items-center gap-2.5" aria-label={`${activeSite.name} home`}>
          <span aria-hidden className="grid h-9 w-9 place-items-center rounded-[10px] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
            <GraduationCap size={19} />
          </span>
          <span className="hidden leading-tight xl:block">
            <span className="block text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{activeSite.name}</span>
            <span className="block text-[11px] font-medium" style={{ color: "var(--st-muted)" }}>{activeNetwork.short} · {activeSite.chapter}</span>
          </span>
        </a>

        <GlobalSearch />

        {/* primary nav — icon above label, mega menus on hover */}
        <nav aria-label="Primary" className="ml-auto hidden items-center gap-0.5 md:flex">
          {navEntries.map((n) => n.mega ? (
            <MegaMenu key={n.key} tabs={n.mega} label={n.megaLabel ?? n.label} activeKey={n.key === "network" ? networkActiveKey : associationActiveKey} onPick={navigate}
              trigger={(open) => (
                <NavItem icon={n.icon} label={n.label} active={isActive(n.to) || open} badge={n.badge} onClick={() => navigate(n.to)} />
              )} />
          ) : (
            <NavItem key={n.key} icon={n.icon} label={n.label} active={isActive(n.to)} onClick={() => navigate(n.to)} />
          ))}

          {signedIn && (
            <>
              <NavItem icon={MessageSquare} label="Messaging" badge={unreadMessages} active={path.split("?")[0] === "/messaging"}
                onClick={() => setChatOpen(true, null)} />
              <NotificationNavItem />
            </>
          )}
        </nav>

        <div className="ml-auto flex items-center gap-1 md:ml-1">
          <button type="button" aria-label="Search" className="t-anim grid h-10 w-10 place-items-center rounded-full text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)] md:hidden" onClick={() => setSearchOpen((o) => !o)}>
            <Search size={19} aria-hidden />
          </button>
          <AppearanceMenu />
          {signedIn ? (
            <>
              <PersonaMenu />
              <HighlightMenu />
            </>
          ) : <Btn variant="primary" size="sm" className="ml-1" onClick={() => navigate("/login")}>{t9("nav.signin")}</Btn>}
          <button type="button" aria-label="Menu" aria-expanded={mobileOpen} className="t-anim grid h-10 w-10 place-items-center rounded-[var(--st-radius-ctl)] text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)] md:hidden" onClick={() => setMobileOpen((o) => !o)}>
            <LayoutGrid size={19} aria-hidden />
          </button>
        </div>
      </div>

      {section === "network" && <div className="mx-auto px-[var(--st-gutter)] lg:px-6" style={{ maxWidth: "var(--st-wide-w)" }}><NetworkSubheader /></div>}
      {section === "association" && <div className="mx-auto px-[var(--st-gutter)] lg:px-6" style={{ maxWidth: "var(--st-wide-w)" }}><AssociationSubheader /></div>}

      {searchOpen && (
        <div className="border-t px-[var(--st-gutter)] py-2.5 md:hidden" style={{ borderColor: "var(--st-border)" }}>
          <form role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) { navigate(`/search?q=${encodeURIComponent(q)}`); setQ(""); setSearchOpen(false); } }}>
            <SearchInputInline value={q} onChange={setQ} placeholder="Search people, jobs, companies…" />
          </form>
        </div>
      )}

      {mobileOpen && (
        <nav aria-label="Mobile" className="anim-pop border-t md:hidden" style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
          <div className="flex max-h-[70dvh] flex-col overflow-y-auto px-2 py-2">
            {navEntries.map((n) => (
              <button key={n.to} type="button" onClick={() => { navigate(n.to); setMobileOpen(false); }}
                className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 text-[14px] font-semibold"
                style={{ color: isActive(n.to) ? "var(--st-accent-strong)" : "var(--st-text-2)", background: isActive(n.to) ? "var(--st-accent-subtle)" : undefined }}>
                <n.icon size={18} aria-hidden /> {n.label}
              </button>
            ))}
            <p className="px-3 pb-1 pt-3 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Network</p>
            {NETWORK_TABS.map((t2) => (
              <button key={t2.key} type="button" onClick={() => { navigate(t2.to); setMobileOpen(false); }}
                className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 pl-6 text-[13.5px] font-semibold text-[var(--st-text-2)]">
                <t2.icon size={15} aria-hidden /> {t2.label}
              </button>
            ))}
            <p className="px-3 pb-1 pt-3 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Association</p>
            {ASSOCIATION_TABS.map((t2) => (
              <button key={t2.key} type="button" onClick={() => { navigate(t2.to); setMobileOpen(false); }}
                className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 pl-6 text-[13.5px] font-semibold text-[var(--st-text-2)]">
                <t2.icon size={15} aria-hidden /> {t2.label}
              </button>
            ))}
            {signedIn ? (
              <>
                <div className="my-2 border-t" style={{ borderColor: "var(--st-border)" }} />
                <button type="button" onClick={() => { navigate("/messaging"); setMobileOpen(false); }} className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 text-[14px] font-semibold text-[var(--st-text-2)]">
                  <MessageSquare size={18} aria-hidden /> Messaging {unreadMessages > 0 && <Pill tone="danger">{unreadMessages}</Pill>}
                </button>
                <button type="button" onClick={() => { navigate("/notifications"); setMobileOpen(false); }} className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 text-[14px] font-semibold text-[var(--st-text-2)]">
                  <Bell size={18} aria-hidden /> Notifications {unread > 0 && <Pill tone="danger">{unread}</Pill>}
                </button>
                <button type="button" onClick={() => { navigate("/me"); setMobileOpen(false); }} className="t-anim flex min-h-11 items-center gap-3 rounded-[var(--st-radius-ctl)] px-3 text-[14px] font-semibold text-[var(--st-text-2)]">
                  <Settings size={18} aria-hidden /> {locale === "bn" ? "আমার অ্যাকাউন্ট" : "My account"}
                </button>
              </>
            ) : (
              <div className="p-3">
                <Btn variant="primary" block onClick={() => { navigate("/login"); setMobileOpen(false); }}>{t9("nav.signin")}</Btn>
              </div>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}

'''

s = s[:start] + new_section + s[end:]
open(p, "w").write(s)
print("replaced header; new length:", len(s))
