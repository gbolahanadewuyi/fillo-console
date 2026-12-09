/**
 * What each platform role may do in the console.
 *
 * The API is the authority: it checks the role on every request (EOP-API control-routes.ts: reads are open
 * to every platform role, tenant-changing writes need admin or owner, feature flags need owner). This file
 * mirrors that so the console never shows a button that will be refused, and keeps people out of pages that
 * are not theirs. Hiding something here never replaces the server-side check.
 */
import type { PlatformRole } from "@/contexts/AuthContext";

export type Action =
  | "company.create"
  | "company.suspend"
  | "company.unsuspend"
  | "company.test"
  | "company.branding"
  | "company.override"
  | "company.delete"
  | "flag.update"
  | "outbox.retry"
  | "user.assist"
  | "user.suspend"
  | "user.remove"
  | "company.support"
  | "case.write"
  | "billing.manage"
  | "whatsapp.manage"
  | "integration.manage"
  | "invite.delete"
  | "whatsnew.write";

const ADMIN: PlatformRole[] = ["platform_owner", "platform_admin"];

/** Unlocking, reset emails, reactivating a person and invitations: the everyday support work. */
const SUPPORT: PlatformRole[] = ["platform_owner", "platform_admin", "platform_support"];

const ACTION_ROLES: Record<Action, readonly PlatformRole[]> = {
  /** Create a company, change its address or its business type. */
  "company.create": ADMIN,
  "company.suspend": ADMIN,
  "company.unsuspend": ADMIN,
  /** Mark a company as a test or demo company, so its numbers are left out of the dashboard. */
  "company.test": ADMIN,
  "company.branding": ADMIN,
  /** Change a company's settings, or correct one of its orders past any lock, when it asks for help. */
  "company.override": ADMIN,
  /** Delete a company and everything it owns, for good. Only the platform owner. */
  "company.delete": ["platform_owner"],
  "flag.update": ["platform_owner"],
  "outbox.retry": ADMIN,
  "user.assist": SUPPORT,
  "user.suspend": ADMIN,
  "user.remove": ADMIN,
  /** Open a company's own app as one of its roles. */
  "company.support": ADMIN,
  "case.write": SUPPORT,
  /** Connect, change, switch off or re-link a company's Moniepoint or Opay feed: it decides whose payments the company trusts. */
  "integration.manage": ADMIN,
  "invite.delete": ADMIN,
  /** Write, publish and take back the "What's new" notes every company's staff see. */
  "whatsnew.write": ADMIN,
  /** Assign a WhatsApp number to a company and move its setup along. */
  "whatsapp.manage": SUPPORT,
  /** Assign a plan, extend a trial, edit a plan: finance handles billing; support does not. */
  "billing.manage": ["platform_owner", "platform_admin", "platform_finance"],
};

export function can(role: PlatformRole | undefined, action: Action): boolean {
  return !!role && ACTION_ROLES[action].includes(role);
}

export type PageKey =
  | "dashboard"
  | "reports"
  | "companies"
  | "stations"
  | "users"
  | "orders"
  | "payments"
  | "stock"
  | "whatsapp"
  | "platform"
  | "integrations"
  | "feature-flags"
  | "whats-new"
  | "plans"
  | "settings"
  | "activity"
  | "audit-logs"
  | "cases"
  | "support";

export const PAGE_PATHS: Record<PageKey, string> = {
  dashboard: "/",
  reports: "/reports",
  companies: "/companies",
  stations: "/stations",
  users: "/users",
  orders: "/orders",
  payments: "/payments",
  stock: "/stock",
  whatsapp: "/whatsapp",
  platform: "/platform",
  integrations: "/integrations",
  "feature-flags": "/feature-flags",
  "whats-new": "/whats-new",
  plans: "/plans",
  settings: "/settings",
  activity: "/activity",
  "audit-logs": "/audit-logs",
  cases: "/cases",
  support: "/support",
};

const EVERYONE: readonly PlatformRole[] = ["platform_owner", "platform_admin", "platform_support", "platform_finance"];

/** Finance sees plans and billing, not platform internals; support sees what it needs to investigate. */
const PAGE_ROLES: Record<PageKey, readonly PlatformRole[]> = {
  dashboard: EVERYONE,
  reports: EVERYONE,
  companies: EVERYONE,
  stations: EVERYONE,
  users: EVERYONE,
  orders: EVERYONE,
  payments: EVERYONE,
  stock: EVERYONE,
  whatsapp: EVERYONE,
  platform: EVERYONE,
  integrations: EVERYONE,
  activity: EVERYONE,
  "audit-logs": EVERYONE,
  cases: EVERYONE,
  support: EVERYONE,
  "feature-flags": ["platform_owner", "platform_admin", "platform_support"],
  "whats-new": EVERYONE,
  plans: ["platform_owner", "platform_admin", "platform_finance"],
  settings: ADMIN,
};

export function canViewPage(role: PlatformRole | undefined, page: PageKey): boolean {
  return !!role && PAGE_ROLES[page].includes(role);
}

/** The page a URL belongs to (`/companies/abc` belongs to companies), or undefined for unknown paths. */
export function pageForPath(pathname: string): PageKey | undefined {
  const keys = Object.keys(PAGE_PATHS) as PageKey[];
  return keys
    .filter((k) => (PAGE_PATHS[k] === "/" ? pathname === "/" : pathname === PAGE_PATHS[k] || pathname.startsWith(PAGE_PATHS[k] + "/")))
    .sort((a, b) => PAGE_PATHS[b].length - PAGE_PATHS[a].length)[0];
}
