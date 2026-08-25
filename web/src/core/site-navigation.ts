import type { ThemeNavigationItem } from "@alumnicommons/ui/site-theme";

/** Core's canonical destinations. Themes only receive and present this model. */
export const coreSiteNavigation = Object.freeze([
  {
    key: "core.home",
    href: "/",
    label: "Home",
    slot: "primary",
    surfaces: ["public", "member"],
  },
  {
    key: "core.network",
    href: "/directory",
    label: "Network",
    slot: "network",
    surfaces: ["member"],
    children: [
      {
        key: "core.network.people",
        href: "/directory",
        label: "People",
        slot: "network",
        surfaces: ["member"],
      },
      {
        key: "core.network.posts",
        href: "/content",
        label: "Posts",
        slot: "network",
        surfaces: ["member"],
      },
      {
        key: "core.network.notifications",
        href: "/notifications",
        label: "Notifications",
        slot: "network",
        surfaces: ["member"],
      },
    ],
  },
  {
    key: "core.public.members",
    href: "/directory",
    label: "Members",
    slot: "primary",
    surfaces: ["public"],
  },
  {
    key: "core.public.updates",
    href: "/content",
    label: "Updates",
    slot: "primary",
    surfaces: ["public"],
  },
] satisfies readonly ThemeNavigationItem[]);
