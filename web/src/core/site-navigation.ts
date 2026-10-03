import type { ThemeNavigationItem } from "@platform/ui/site-theme";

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
    key: "core.network.notifications",
    href: "/notifications",
    label: "Notifications",
    slot: "network",
    surfaces: ["member"],
  },
  {
    key: "core.me",
    href: "/me",
    label: "My profile",
    slot: "network",
    surfaces: ["member"],
  },
] satisfies readonly ThemeNavigationItem[]);
