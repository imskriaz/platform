"use client";

import React from "react";
import { useApp, scopesFor } from "./store";
import { EmptyState, Btn, LoadingView } from "./ui";
import { MaskedGate, RestrictedGate } from "./gate";

/* public */
import { DirectoryScreen, HomeScreen, LoginScreen, MemberProfileScreen, SearchScreen } from "./screens-public";
import { RegisterScreen } from "./screens-auth";
import { DocumentsScreen, DocumentDetailScreen, EventsScreen, JobsScreen, JobDetailScreen, MentorshipScreen, MentorshipOfferDetailScreen, MyAccountScreen, NotificationsScreen, ProductDetailScreen, ShopScreen } from "./screens-public2";
import { MessagingScreen } from "./screens-messaging";
import { TopicsDirectoryScreen } from "./screens-channels";
import { ArchiveScreen, ElectionScreen, GovernanceScreen, MeetingDetailScreen, MotionDetailScreen, NotFoundScreen, PollDetailScreen, PostScreen, TownhallDetailScreen } from "./screens-governance";
import { BloodBankScreen, CvBankScreen, GroupsScreen } from "./screens-hub";
import { CompaniesScreen, CompanyProfileScreen } from "./screens-companies";

/* new member surfaces */
import { ContactsScreen, CardShareScreen } from "./screens-connections";
import { RewardsScreen } from "./screens-rewards";
import { GamesScreen, GameDetailScreen } from "./screens-games";
import { FundraisingScreen } from "./screens-fundraising";
import { WebmailScreen } from "./screens-webmail";
import { OnboardingScreen } from "./screens-onboarding";
import { EventDetailScreen, GroupDetailScreen, CommitteeDetailScreen } from "./screens-detail";
import { ArticlesScreen, ArticleDetailScreen, ArticleEditorScreen } from "./screens-articles";
import { SupportScreen } from "./screens-support";
import { AssistantScreen } from "./screens-assistant";
import { CoursesScreen, CourseDetailScreen } from "./screens-courses";
import { AdsAdminScreen, CoursesAdminScreen, GamesAdminScreen, PaymentsAdminScreen } from "./screens-modules-admin";

/* public website */
import {
  WebsiteAbout, WebsiteContact, WebsiteDirectory, WebsiteEngage, WebsiteGoverning, WebsiteHome,
  WebsiteJoin, WebsiteLeaderboard, WebsiteLegalPage, WebsiteNews, WebsiteResults,
} from "./screens-website";
import { WebsiteInsights } from "./screens-insights";

/* site admin */
import { CommentsScreen, EditorScreen, IdCardsScreen, MediaScreen, MembersAdminScreen, PostsListScreen, SiteDashboardScreen, TaxonomyScreen } from "./screens-admin";
import { FormEditorScreen, FormsListScreen, FormSubmissionsScreen, PublicFormScreen } from "./screens-forms";

/* network admin */
import { CommitteesAdminScreen, MeetingsAdminScreen, ElectionsAdminScreen, JobsAdminScreen, ApplicationsScreen } from "./screens-governance-admin";
import { CommitteeStructureScreen, MemberTypesScreen, MembershipsScreen, NetworkDashboardScreen, NetworkPeopleScreen, NetworkSitesScreen, ProfileFieldsScreen, RolesScreen } from "./screens-network";
import { AccountsScreen, BudgetsScreen, CompaniesScreen as FinanceCompaniesScreen, FinanceDashboardScreen, FinanceReportsScreen, LedgerScreen, ProposalsScreen } from "./screens-finance";
import { EventsAdminScreen, ExtensionsScreen, MentorshipAdminScreen, PointsAdminScreen, SettingsScreen, ShopAdminScreen, DocumentsAdminScreen } from "./screens-ops";
import { BloodBankAdminScreen, GroupsAdminScreen, ReportsModerationScreen } from "./screens-moderation";
import { SupportAdminScreen } from "./screens-support";
import { ButexSyncAdminScreen } from "./screens-campus";

/* platform admin */
import {
  DatabaseScreen, PlatformDashboardScreen, PlatformLanguagesScreen, PlatformMemberTypesScreen,
  PlatformNetworksScreen, PlatformPluginsScreen, PlatformProfileFieldsScreen, PlatformRolesScreen,
  PlatformSitesScreen, PlatformSettingsScreen, PlatformThemesScreen, PlatformUsersScreen,
  SubscriptionsScreen, TasksScreen,
} from "./screens-platform";

/* design system */
import { DesignSystemScreen } from "./design-system";
import { CustomiserScreen } from "./screens-customiser";
import { networkRoleDefs } from "./data";
import type { Scope } from "./types";

/* ---------------- routing table ---------------- */

type Renderer = (params: { id: string; q: string; tab: string }) => React.ReactNode;

interface Route {
  pattern: RegExp;
  render: Renderer;
  scope?: Scope;
  permission?: string; // required persona capability hint
  allowVisitor?: boolean;
}

/* Same-concern pages merged into one: legacy URLs 301-style into the consolidated page. */
function Redirector({ to }: { to: string }) {
  const { navigate } = useApp();
  React.useEffect(() => { navigate(to); }, [to, navigate]);
  return <LoadingView label="Redirecting…" />;
}

const routes: Route[] = [
  /* public & member */
  { pattern: /^\/$/, render: () => <RootScreen />, allowVisitor: true },
  { pattern: /^\/www\/?$/, render: () => <WebsiteHome />, allowVisitor: true },
  { pattern: /^\/www\/about\/?$/, render: () => <WebsiteAbout />, allowVisitor: true },
  { pattern: /^\/www\/governing\/?$/, render: () => <WebsiteGoverning />, allowVisitor: true },
  { pattern: /^\/www\/engage\/?$/, render: () => <WebsiteEngage />, allowVisitor: true },
  { pattern: /^\/www\/news\/?$/, render: () => <WebsiteNews />, allowVisitor: true },
  { pattern: /^\/www\/directory\/?$/, render: () => <WebsiteDirectory />, allowVisitor: true },
  { pattern: /^\/www\/contact\/?$/, render: () => <WebsiteContact />, allowVisitor: true },
  { pattern: /^\/www\/join\/?$/, render: () => <WebsiteJoin />, allowVisitor: true },
  { pattern: /^\/www\/leaderboard\/?$/, render: () => <WebsiteLeaderboard />, allowVisitor: true },
  { pattern: /^\/www\/results\/?$/, render: () => <WebsiteResults />, allowVisitor: true },
  { pattern: /^\/www\/insights\/?$/, render: () => <WebsiteInsights />, allowVisitor: true },
  { pattern: /^\/www\/privacy\/?$/, render: () => <WebsiteLegalPage kind="privacy" />, allowVisitor: true },
  { pattern: /^\/www\/terms\/?$/, render: () => <WebsiteLegalPage kind="terms" />, allowVisitor: true },
  { pattern: /^\/login$/, render: () => <LoginScreen />, allowVisitor: true },
  { pattern: /^\/register$/, render: () => <RegisterScreen />, allowVisitor: true },
  { pattern: /^\/directory$/, render: () => <DirectoryScreen />, allowVisitor: true },
  { pattern: /^\/network\/contacts$/, render: () => <ContactsScreen />, allowVisitor: true },
  { pattern: /^\/network\/groups\/([^/]+)$/, render: ({ id }) => <GroupDetailScreen id={id} />, allowVisitor: true },
  { pattern: /^\/network\/groups$/, render: () => <GroupsScreen />, allowVisitor: true },
  { pattern: /^\/network\/blood-bank$/, render: () => <BloodBankScreen />, allowVisitor: true },
  { pattern: /^\/network\/cv-bank$/, render: () => <CvBankScreen />, allowVisitor: true },
  /* /network hub merged into /directory (People) — invitations live in Contacts */
  { pattern: /^\/network\/?$/, render: () => <Redirector to="/directory" />, allowVisitor: true },
  /* /association hub merged into /governance — the picker IS the association map */
  { pattern: /^\/association\/?$/, render: () => <Redirector to="/governance" />, allowVisitor: true },
  { pattern: /^\/companies\/([^/]+)$/, render: ({ id }) => <CompanyProfileScreen id={id} />, allowVisitor: true },
  { pattern: /^\/companies$/, render: () => <CompaniesScreen />, allowVisitor: true },
  /* Pages are additive aliases over the company-backed entity store. */
  { pattern: /^\/pages\/([^/]+)$/, render: ({ id }) => <CompanyProfileScreen id={id} />, allowVisitor: true },
  { pattern: /^\/pages$/, render: () => <CompaniesScreen />, allowVisitor: true },
  { pattern: /^\/jobs$/, render: () => <JobsScreen />, allowVisitor: true },
  { pattern: /^\/jobs\/([^/]+)$/, render: ({ id }) => <JobDetailScreen id={id} />, allowVisitor: true },
  { pattern: /^\/events\/([^/]+)$/, render: ({ id }) => <EventDetailScreen id={id} />, allowVisitor: true },
  { pattern: /^\/events$/, render: () => <EventsScreen />, allowVisitor: true },
  /* fundraising is its own concern — campaigns, donors and targets live here, not on events */
  { pattern: /^\/fundraising\/campaign\/([^/]+)\/?$/, render: ({ id }) => <EventDetailScreen id={id} forceFundraising />, allowVisitor: true },
  { pattern: /^\/governance\/townhall\/([^/]+)\/?$/, render: ({ id }) => <TownhallDetailScreen id={id} />, allowVisitor: true },
  { pattern: /^\/fundraising\/?$/, render: () => <FundraisingScreen />, allowVisitor: true },
  { pattern: /^\/mentorship$/, render: () => <MentorshipScreen />, allowVisitor: true },
  { pattern: /^\/mentorship\/([^/]+)$/, render: ({ id }) => <MentorshipOfferDetailScreen id={id} />, allowVisitor: true },
  { pattern: /^\/governance\/committee\/([^/]+)$/, render: ({ id }) => <CommitteeDetailScreen id={id} />, allowVisitor: true },
  { pattern: /^\/governance\/meeting\/([^/]+)$/, render: ({ id }) => <MeetingDetailScreen id={id} />, allowVisitor: true },
  { pattern: /^\/governance\/election\/([^/]+)$/, render: ({ id }) => <ElectionScreen id={id} />, allowVisitor: true },
  { pattern: /^\/governance\/motion\/([^/]+)$/, render: ({ id }) => <MotionDetailScreen id={id} />, allowVisitor: true },
  { pattern: /^\/governance\/poll\/([^/]+)$/, render: ({ id }) => <PollDetailScreen id={id} />, allowVisitor: true },
  { pattern: /^\/governance$/, render: () => <GovernanceScreen />, allowVisitor: true },
  { pattern: /^\/documents$/, render: () => <DocumentsScreen />, allowVisitor: true },
  { pattern: /^\/documents\/([^/]+)$/, render: ({ id }) => <DocumentDetailScreen id={id} />, allowVisitor: true },
  { pattern: /^\/shop$/, render: () => <ShopScreen />, allowVisitor: true },
  { pattern: /^\/shop\/([^/]+)$/, render: ({ id }) => <ProductDetailScreen id={id} />, allowVisitor: true },
  /* cart is a drawer on the shop page now — /cart deep-links open it */
  { pattern: /^\/cart$/, render: () => <Redirector to="/shop?cart=1" />, allowVisitor: true },
  { pattern: /^\/card\/([^/]+)$/, render: ({ id }) => <CardShareScreen id={id} />, allowVisitor: true },
  { pattern: /^\/articles\/new$/, render: () => <ArticleEditorScreen id="new" /> },
  { pattern: /^\/articles\/([^/]+)\/edit$/, render: ({ id }) => <ArticleEditorScreen id={id} /> },
  { pattern: /^\/articles\/([^/]+)$/, render: ({ id }) => <ArticleDetailScreen id={id} />, allowVisitor: true },
  { pattern: /^\/articles$/, render: () => <ArticlesScreen />, allowVisitor: true },
  { pattern: /^\/support\/?$/, render: () => <SupportScreen /> },
  { pattern: /^\/assistant\/?$/, render: () => <AssistantScreen /> },
  /* games arcade is separate from points — one activity among many that earn */
  { pattern: /^\/games\/([^/]+)\/?$/, render: ({ id }) => <GameDetailScreen id={id} />, allowVisitor: true },
  { pattern: /^\/games\/?$/, render: () => <GamesScreen />, allowVisitor: true },
  { pattern: /^\/courses$/, render: () => <CoursesScreen />, allowVisitor: true },
  { pattern: /^\/courses\/([^/]+)$/, render: ({ id }) => <CourseDetailScreen id={id} />, allowVisitor: true },
  { pattern: /^\/rewards\/?$/, render: () => <RewardsScreen /> },
  { pattern: /^\/notifications$/, render: () => <NotificationsScreen /> },
  { pattern: /^\/messaging$/, render: () => <MessagingScreen /> },
  { pattern: /^\/topics\/?$/, render: () => <TopicsDirectoryScreen /> },
  { pattern: /^\/webmail\/?$/, render: () => <WebmailScreen /> },
  { pattern: /^\/onboarding\/?$/, render: () => <OnboardingScreen /> },
  { pattern: /^\/me$/, render: () => <MyAccountScreen /> },
  { pattern: /^\/member\/([^/]+)$/, render: ({ id }) => <MemberProfileScreen id={id} />, allowVisitor: true },
  { pattern: /^\/post\/([^/]+)$/, render: ({ id }) => <PostScreen id={id} kind="post" />, allowVisitor: true },
  { pattern: /^\/page\/([^/]+)$/, render: ({ id }) => <PostScreen id={id} kind="page" />, allowVisitor: true },
  { pattern: /^\/archive\/([^/]+)$/, render: ({ id }) => <ArchiveScreen category={decodeURIComponent(id)} />, allowVisitor: true },
  { pattern: /^\/search$/, render: ({ q }) => (q ? <SearchScreen query={q} /> : <SearchScreen query="" />), allowVisitor: true },
  { pattern: /^\/form\/([^/]+)$/, render: ({ id }) => <PublicFormScreen id={id} />, allowVisitor: true },
  { pattern: /^\/design-system$/, render: () => <DesignSystemScreen />, allowVisitor: true },

  /* site admin */
  { pattern: /^\/admin\/?$/, render: () => <SiteDashboardScreen />, scope: "site" },
  { pattern: /^\/admin\/posts\/new$/, render: () => <EditorScreen id="new" kind="post" />, scope: "site" },
  { pattern: /^\/admin\/pages\/new$/, render: () => <EditorScreen id="new" kind="page" />, scope: "site" },
  { pattern: /^\/admin\/posts\/([^/]+)$/, render: ({ id }) => <EditorScreen id={id} kind="post" />, scope: "site" },
  { pattern: /^\/admin\/pages\/([^/]+)$/, render: ({ id }) => <EditorScreen id={id} kind="page" />, scope: "site" },
  { pattern: /^\/admin\/posts\/categories$/, render: () => <TaxonomyScreen tax="categories" />, scope: "site" },
  { pattern: /^\/admin\/posts\/tags$/, render: () => <TaxonomyScreen tax="tags" />, scope: "site" },
  { pattern: /^\/admin\/posts$/, render: () => <PostsListScreen kind="post" />, scope: "site" },
  { pattern: /^\/admin\/pages$/, render: () => <PostsListScreen kind="page" />, scope: "site" },
  { pattern: /^\/admin\/media$/, render: () => <MediaScreen />, scope: "site" },
  { pattern: /^\/admin\/comments$/, render: () => <CommentsScreen />, scope: "site" },
  { pattern: /^\/admin\/members$/, render: () => <MembersAdminScreen />, scope: "site" },
  { pattern: /^\/admin\/id-cards$/, render: () => <IdCardsScreen />, scope: "site" },
  { pattern: /^\/admin\/forms$/, render: () => <FormsListScreen />, scope: "site" },
  { pattern: /^\/admin\/forms\/new$/, render: () => <FormEditorScreen id="new" />, scope: "site" },
  { pattern: /^\/admin\/forms\/([^/]+)$/, render: ({ id }) => <FormEditorScreen id={id} />, scope: "site" },
  { pattern: /^\/admin\/forms\/([^/]+)\/submissions$/, render: ({ id }) => <FormSubmissionsScreen id={id} />, scope: "site" },
  { pattern: /^\/admin\/events$/, render: () => <EventsAdminScreen />, scope: "site" },
  { pattern: /^\/admin\/documents$/, render: () => <DocumentsAdminScreen />, scope: "site" },
  { pattern: /^\/admin\/points$/, render: () => <PointsAdminScreen />, scope: "site" },
  { pattern: /^\/admin\/blood-bank$/, render: () => <BloodBankAdminScreen />, scope: "site" },
  { pattern: /^\/admin\/support$/, render: () => <SupportAdminScreen />, scope: "site" },
  { pattern: /^\/admin\/butex-sync$/, render: () => <ButexSyncAdminScreen />, scope: "site" },
  { pattern: /^\/admin\/courses$/, render: () => <CoursesAdminScreen />, scope: "site" },
  { pattern: /^\/admin\/games$/, render: () => <GamesAdminScreen />, scope: "site" },
  { pattern: /^\/admin\/ads$/, render: () => <AdsAdminScreen />, scope: "site" },
  { pattern: /^\/admin\/payments$/, render: () => <PaymentsAdminScreen />, scope: "site" },
  { pattern: /^\/admin\/customiser$/, render: () => <CustomiserScreen />, scope: "site" },
  { pattern: /^\/admin\/plugins$/, render: () => <ExtensionsScreen scope="site" family="plugin" />, scope: "site" },
  { pattern: /^\/admin\/themes$/, render: () => <ExtensionsScreen scope="site" family="theme" />, scope: "site" },
  { pattern: /^\/admin\/languages$/, render: () => <ExtensionsScreen scope="site" family="locale" />, scope: "site" },
  { pattern: /^\/admin\/settings$/, render: () => <SettingsScreen section="general" scope="site" />, scope: "site" },
  { pattern: /^\/admin\/settings\/discussion$/, render: () => <SettingsScreen section="discussion" scope="site" />, scope: "site" },
  { pattern: /^\/admin\/settings\/privacy$/, render: () => <SettingsScreen section="privacy" scope="site" />, scope: "site" },

  /* network admin */
  { pattern: /^\/admin\/network\/?$/, render: () => <NetworkDashboardScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/sites$/, render: () => <NetworkSitesScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/people$/, render: () => <NetworkPeopleScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/roles$/, render: () => <RolesScreen scope="network" roleDefs={networkRoleDefs} />, scope: "network" },
  { pattern: /^\/admin\/network\/member-types$/, render: () => <MemberTypesScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/profile-fields$/, render: () => <ProfileFieldsScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/memberships$/, render: () => <MembershipsScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/committees$/, render: () => <CommitteesAdminScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/committee-structure$/, render: () => <CommitteeStructureScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/meetings$/, render: () => <MeetingsAdminScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/elections$/, render: () => <ElectionsAdminScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/finance\/?$/, render: () => <FinanceDashboardScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/finance\/reports$/, render: () => <FinanceReportsScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/finance\/proposals$/, render: () => <ProposalsScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/finance\/budgets$/, render: () => <BudgetsScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/finance\/ledger$/, render: () => <LedgerScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/finance\/accounts$/, render: () => <AccountsScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/finance\/companies$/, render: () => <FinanceCompaniesScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/jobs$/, render: () => <JobsAdminScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/groups$/, render: () => <GroupsAdminScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/reports$/, render: () => <ReportsModerationScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/applications$/, render: () => <ApplicationsScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/mentorship$/, render: () => <MentorshipAdminScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/shop$/, render: () => <ShopAdminScreen />, scope: "network" },
  { pattern: /^\/admin\/network\/plugins$/, render: () => <ExtensionsScreen scope="network" family="plugin" />, scope: "network" },
  { pattern: /^\/admin\/network\/themes$/, render: () => <ExtensionsScreen scope="network" family="theme" />, scope: "network" },
  { pattern: /^\/admin\/network\/languages$/, render: () => <ExtensionsScreen scope="network" family="locale" />, scope: "network" },
  { pattern: /^\/admin\/network\/settings$/, render: () => <SettingsScreen section="general" scope="network" />, scope: "network" },
  { pattern: /^\/admin\/network\/settings\/privacy$/, render: () => <SettingsScreen section="privacy" scope="network" />, scope: "network" },

  /* platform admin */
  { pattern: /^\/admin\/platform\/?$/, render: () => <PlatformDashboardScreen />, scope: "platform" },
  { pattern: /^\/admin\/platform\/networks$/, render: () => <PlatformNetworksScreen />, scope: "platform" },
  { pattern: /^\/admin\/platform\/sites$/, render: () => <PlatformSitesScreen />, scope: "platform" },
  { pattern: /^\/admin\/platform\/users$/, render: () => <PlatformUsersScreen />, scope: "platform" },
  { pattern: /^\/admin\/platform\/roles$/, render: () => <PlatformRolesScreen />, scope: "platform" },
  { pattern: /^\/admin\/platform\/member-types$/, render: () => <PlatformMemberTypesScreen />, scope: "platform" },
  { pattern: /^\/admin\/platform\/profile-fields$/, render: () => <PlatformProfileFieldsScreen />, scope: "platform" },
  { pattern: /^\/admin\/platform\/network-subscriptions$/, render: () => <SubscriptionsScreen />, scope: "platform" },
  { pattern: /^\/admin\/platform\/tasks$/, render: () => <TasksScreen />, scope: "platform" },
  { pattern: /^\/admin\/platform\/database$/, render: () => <DatabaseScreen />, scope: "platform" },
  { pattern: /^\/admin\/platform\/plugins$/, render: () => <PlatformPluginsScreen />, scope: "platform" },
  { pattern: /^\/admin\/platform\/themes$/, render: () => <PlatformThemesScreen />, scope: "platform" },
  { pattern: /^\/admin\/platform\/languages$/, render: () => <PlatformLanguagesScreen />, scope: "platform" },
  { pattern: /^\/admin\/platform\/settings$/, render: () => <PlatformSettingsScreen />, scope: "platform" },
];

/* ---------------- router ---------------- */

/** visitors land on the public website; members land on the app feed */
function RootScreen() {
  const { persona } = useApp();
  return persona === "visitor" ? <WebsiteHome /> : <HomeScreen />;
}

/* ---------------- document title sync (production tab titles) ---------------- */

const TITLE_MAP: [RegExp, string][] = [
  [/^\/$/, "Home"],
  [/^\/www\/?$/, "Public website"],
  [/^\/www\/about/, "About"],
  [/^\/www\/governing/, "Governing documents"],
  [/^\/www\/engage/, "Engage"],
  [/^\/www\/news/, "News"],
  [/^\/www\/directory/, "Alumni directory"],
  [/^\/www\/contact/, "Contact"],
  [/^\/www\/join/, "Join the association"],
  [/^\/www\/leaderboard/, "Leaderboard"],
  [/^\/www\/insights/, "Insights"],
  [/^\/www\/(privacy|terms)/, "Legal"],
  [/^\/login/, "Sign in"],
  [/^\/register/, "Create an account"],
  [/^\/directory/, "People"],
  [/^\/network\/contacts/, "Contact book"],
  [/^\/network\/groups/, "Groups"],
  [/^\/network\/blood-bank/, "Blood bank"],
  [/^\/network\/cv-bank/, "CV bank"],
  [/^\/network/, "People"],
  [/^\/companies/, "Companies"],
  [/^\/pages/, "Pages"],
  [/^\/jobs/, "Jobs"],
  [/^\/events/, "Events"],
  [/^\/fundraising/, "Fundraising"],
  [/^\/mentorship/, "Mentorship"],
  [/^\/governance/, "Governance"],
  [/^\/documents/, "Documents"],
  [/^\/shop/, "Shop"],
  [/^\/cart/, "Cart"],
  [/^\/articles/, "Articles"],
  [/^\/support/, "Support"],
  [/^\/saved/, "My items"],
  [/^\/assistant/, "AI assistant"],
  [/^\/courses/, "Courses"],
  [/^\/rewards/, "Points & awards"],
  [/^\/games/, "Games"],
  [/^\/notifications/, "Notifications"],
  [/^\/messaging/, "Messaging"],
  [/^\/topics/, "Topics directory"],
  [/^\/webmail/, "Webmail"],
  [/^\/onboarding/, "Welcome"],
  [/^\/me(\/|\?|$)/, "My account"],
  [/^\/member\//, "Member profile"],
  [/^\/post\//, "Post"],
  [/^\/page\//, "Page"],
  [/^\/archive\//, "Archive"],
  [/^\/search/, "Search"],
  [/^\/form\//, "Form"],
  [/^\/design-system/, "Design system"],
  [/^\/admin\/network\/finance/, "Finance"],
  [/^\/admin\/network/, "Network admin"],
  [/^\/admin\/platform/, "Platform admin"],
  [/^\/admin/, "Site admin"],
];

function titleFor(p: string): string {
  const clean = p.split("?")[0];
  for (const [re, name] of TITLE_MAP) if (re.test(clean)) return name;
  return "Riverside Alumni Platform";
}

export function Router() {
  const { path, navigate, persona, setPersona, site, siteVisibility } = useApp();

  /* keep the browser tab title in sync with the active screen */
  React.useEffect(() => {
    document.title = `${titleFor(path)} — RUAA`;
  }, [path]);

  const parsed = React.useMemo(() => {
    const [p, query] = path.split("?");
    const params = new URLSearchParams(query ?? "");
    for (const r of routes) {
      const m = p.match(r.pattern);
      if (m) {
        return { route: r, id: m[1] ?? "", q: params.get("q") ?? "", tab: params.get("tab") ?? "" };
      }
    }
    return null;
  }, [path]);

  if (!parsed) return <NotFoundScreen />;

  const { route, id, q, tab } = parsed;

  /* ---------- site privacy: restricted & masked private modes ---------- */
  const vis = siteVisibility(site.id);
  const isLoginPage = path.split("?")[0] === "/login";
  if (persona === "visitor" && !isLoginPage && vis !== "public") {
    /* masked: inert blurred skeleton + login modal above — real content is never mounted,
     * so HTML editing / devtools cannot recover it */
    if (vis === "masked") return <MaskedGate wide={route.allowVisitor && (path.split("?")[0].startsWith("/www") || path === "/")} />;
    /* restricted: plain members-only wall for the whole site */
    return <RestrictedGate />;
  }

  /* visitor on a members-only route → login */
  if (!route.allowVisitor && persona === "visitor") {
    return (
      <LoginGate onSignIn={() => setPersona("member")} />
    );
  }

  /* scope guard: a persona without the scope sees a permission screen, except admins see their own scope redirect */
  if (route.scope) {
    const allowed = scopesFor(persona);
    if (!allowed.includes(route.scope)) {
      return (
        <ScopeDenied scope={route.scope} onSwitch={() => setPersona(route.scope === "platform" ? "platform-admin" : route.scope === "network" ? "network-admin" : "site-admin")} />
      );
    }
  }

  return <>{route.render({ id, q, tab })}</>;
}

function LoginGate({ onSignIn }: { onSignIn: () => void }) {
  return (
    <LoginGateInner onSignIn={onSignIn} />
  );
}

function LoginGateInner({ onSignIn }: { onSignIn: () => void }) {
  const { navigate } = useApp();
  return (
    <div className="st-surface flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-6 shadow-[var(--st-shadow-md)]" style={{ borderColor: "var(--st-border)" }}>
        <p className="text-[16px] font-bold" style={{ color: "var(--st-text)" }}>Sign in to continue</p>
        <p className="mt-1.5 text-[13px]" style={{ color: "var(--st-text-2)" }}>This area is for members. Signing in continues where you left off.</p>
        <div className="mt-4 flex flex-col gap-2">
          <Btn variant="primary" block onClick={onSignIn}>Sign in as member</Btn>
          <Btn variant="secondary" block onClick={() => navigate("/login")}>Use the sign-in page</Btn>
          <Btn variant="quiet" block onClick={() => navigate("/")}>Back to the site</Btn>
        </div>
      </div>
    </div>
  );
}

function ScopeDenied({ scope, onSwitch }: { scope: Scope; onSwitch: () => void }) {
  const { navigate } = useApp();
  return (
    <div className="adm-surface flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-6 text-center shadow-[var(--st-shadow)]" style={{ borderColor: "var(--st-border)" }}>
        <span aria-hidden className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[var(--st-warning-subtle)] text-[var(--st-warning)]">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>
        </span>
        <p className="mt-3 text-[16px] font-bold" style={{ color: "var(--st-text)" }}>You don't have {scope} administration access</p>
        <p className="mt-1.5 text-[13px]" style={{ color: "var(--st-text-2)" }}>This workspace belongs to the {scope} scope. Switch persona to preview it, or return to a workspace you can access.</p>
        <div className="mt-4 flex justify-center gap-2">
          <Btn variant="primary" onClick={onSwitch}>Preview as {scope} admin</Btn>
          <Btn variant="secondary" onClick={() => navigate("/")}>Back to site</Btn>
        </div>
      </div>
    </div>
  );
}

export const __routerUnused = { LoadingView };
