import { SITE } from "./config";

export const NAV = [
  { name: "Trade", path: "/app" },
  { name: "Portfolio", path: "/portfolio" },
  { name: "Analytics", path: "/analytics" },
  { name: "Ledger", path: "/ledger" },
  { name: "Governance", path: "/governance" },
  { name: "Blog", path: "/blog" },
];
export const MORE = [
  { name: "Docs", path: "/docs" },
  { name: "Terms", path: "/terms" },
  { name: "Privacy", path: "/privacy" },
  { name: "X", path: SITE.x, external: true },
  { name: "Discord", path: SITE.discord, external: true },
  { name: "GitHub", path: SITE.github, external: true },
];
