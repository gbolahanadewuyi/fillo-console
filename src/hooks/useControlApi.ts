import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiDownload, apiRequest, apiUpload, extractArray } from "@/services/api";

// ---------- Types ----------

export interface ControlCompany {
  id: string;
  name: string;
  logoUrl?: string | null;
  dashboardLogoUrl?: string | null;
  primaryColor?: string;
  secondaryColor?: string;
  industry?: string | null;
  /** The company's address is <slug>.fillo.cloud. */
  slug?: string | null;
  /** Business type: a retail plant (till) or a depot (tanks and loading). */
  mode?: "RETAIL" | "DEPOT";
  status: "trial" | "active" | "suspended" | "archived" | "past_due" | "canceled";
  subscriptionStatus: string;
  /** A test or demo company: left out of the dashboard unless asked for. */
  isTest?: boolean;
  trialEndsAt?: string | null;
  billingProvider?: string | null;
  stationCount: number;
  userCount: number;
  planName?: string | null;
  createdAt: string;
  lastActivityAt?: string | null;
}

export interface ControlStation {
  id: string;
  companyId: string;
  companyName?: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  status: "active" | "suspended";
  userCount?: number;
  orderCount?: number;
  revenue?: string;
  createdAt: string;
}

export interface ControlUser {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  isOwner?: boolean;
  companyId: string;
  companyName?: string;
  stationId?: string | null;
  stationName?: string | null;
  roleName: string;
  status: "active" | "suspended";
  /** When they last signed in with their password; null when never. */
  lastLoginAt?: string | null;
  /** Seconds spent in the app today (Lagos day), from the app's heartbeat. */
  secondsToday?: number;
  createdAt: string;
}

export interface ControlStats {
  totalCompanies: number;
  activeCompanies: number;
  trialCompanies: number;
  suspendedCompanies: number;
  totalStations: number;
  totalUsers: number;
  activeUsers: number;
  /** Orders created since midnight in Lagos. */
  ordersToday: number;
  /** Payments recorded since midnight in Lagos, before refunds (exact decimal string). */
  paymentsToday: string;
  /** The last 14 Lagos days, oldest first, a zero where nothing was paid. */
  paymentsByDay: { date: string; payments: number }[];
  activeIntegrations: number;
  /** Connections whose own recorded events say they are failing or unreliable. */
  failedIntegrations: number;
}

export interface ControlActivity {
  id: string;
  actorId?: string | null;
  actorName?: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  resourceLabel?: string | null;
  companyId?: string | null;
  companyName?: string | null;
  /** Why the person made this change, when one was recorded. */
  reason?: string | null;
  createdAt: string;
}

export interface IntegrationHealth {
  id: string;
  /** null for platform-level connections such as Fillo's own billing provider. */
  companyId: string | null;
  companyName: string;
  provider: string; // whatsapp | moniepoint | opay | instagram
  status: "healthy" | "degraded" | "error" | "disconnected" | "unknown";
  connectedAt?: string | null;
  lastSuccessAt?: string | null;
  lastFailureAt?: string | null;
  lastFailureDetail?: string | null;
  lastWebhookAt?: string | null;
}

export interface AttentionItem {
  id: string;
  severity: "critical" | "warning";
  kind: "integration" | "rejected_webhooks" | "job" | "outbox" | "company_suspended" | "company_past_due" | "whatsapp_request" | "support_cases" | "trial_ending" | "no_first_order" | "pos_unmatched" | "pos_failed";
  title: string;
  detail: string;
  companyId?: string;
}

export type JobState = "running" | "failed" | "stale" | "never" | "ok";

export interface JobsOverview {
  jobs: { job: string; schedule: string; status: JobState; lastRunAt: string | null; lastSuccessAt: string | null; lastError: string | null }[];
  recentFailures: { id: string; job: string; startedAt: string; error: string | null }[];
  outbox: { pending: number; stuck: number; oldestAt: string | null; lastError: string | null };
}

export interface FeatureFlag {
  key: string;
  label: string;
  description?: string;
  enabledDefault: boolean;
  /** Where the API actually checks this feature. Empty: nothing reads it yet. */
  enforcedAt: string[];
  /** A gated feature starts not launched: off for companies with no plan until the owner launches it. */
  gated: boolean;
  launched: boolean;
  /** Every plan, and whether it includes this feature. */
  plans: { id: string; name: string; isActive: boolean; included: boolean }[];
  overrides: { scopeType: "platform" | "company" | "station"; scopeId: string; scopeLabel?: string; enabled: boolean }[];
}

export interface Plan {
  id: string;
  name: string;
  code: string;
  price: string;
  billingCycle: string;
  stationLimit: number | null;
  userLimit: number | null;
  featureCodes: string[];
  isActive: boolean;
  /** How many companies are on it. */
  companyCount: number;
  createdAt: string;
}

export type FeatureSource = "override" | "plan" | "unrestricted" | "not_launched";

export interface CompanyBilling {
  subscriptionStatus: string;
  trialEndsAt: string | null;
  plan: { id: string; code: string; name: string } | null;
  usage: { stations: { used: number; limit: number | null }; users: { used: number; limit: number | null } };
  features: { key: string; label: string; enabled: boolean; source: FeatureSource; enforced: boolean }[];
  /** Only for roles that handle billing. */
  billing: { provider: string | null; customerId: string | null; subscriptionId: string | null } | null;
}

// Paginated envelope mirroring EOP-API
interface Paginated<T> {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

// ---------- Hooks ----------
// These call the control API and nothing else. A failed request is an error the page shows; it is never
// replaced by made-up data, because staff would act on it as if it were true.

function listParams(values: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== "") q.set(key, String(value));
  }
  return q.toString();
}

export function useControlStats() {
  return useQuery({
    queryKey: ["control", "stats"],
    queryFn: () => apiRequest<ControlStats>("GET", "/control/stats"),
    refetchInterval: 30_000,
  });
}

export interface TodaySoFar {
  money: string;
  orders: number;
  activeCompanies: number;
  people: number;
}

/** The dashboard's numbers (see getControlOverview in the API for each definition). */
export interface ControlOverview {
  /** Each organisation counted once (suspended, cancelled, past due, trial, active, in that order), so the parts add up to the total. */
  organisations: { total: number; active: number; trialing: number; pastDue: number; suspended: number; cancelled: number; stations: number; users: number; testExcluded: number };
  adoption: { active7d: number; newThisWeek: number; newLastWeek: number; atRisk: number };
  /** Active users of customers, and those whose account signed in during the last 7 days (Fillo's own staff are not counted). */
  people: { active: number; signedIn7d: number; addedThisWeek: number };
  /** Today so far (Lagos midnight to now) and the same stretch of the same weekday last week. */
  today?: TodaySoFar & { customers: number; sameTimeLastWeek: TodaySoFar };
  trialsEnding7d?: number;
  /** Fillo's monthly recurring revenue from plan prices; only sent to staff who see billing. */
  mrr?: { amount: string; paying: number; noPlan: number };
  usage: {
    /** The last 14 Lagos days, oldest first. Payments are what companies recorded, before refunds. */
    days: { date: string; orders: number; payments: number }[];
    orders7d: number;
    ordersPrev7d: number;
    payments7d: number;
    paymentsPrev7d: number;
    whatsappOrders7d: number;
    /** Completed now and last changed in the window (an order has no completion time of its own). */
    ordersCompleted7d: number;
    ordersCompletedPrev7d: number;
    deliveriesCompleted7d: number;
    deliveriesCompletedPrev7d: number;
  };
}

export function useControlOverview(includeTest = false) {
  return useQuery({
    queryKey: ["control", "overview", includeTest],
    queryFn: () => apiRequest<ControlOverview>("GET", `/control/overview?includeTest=${includeTest}`),
    refetchInterval: 30_000,
  });
}

export function useSetCompanyTest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isTest, reason }: { id: string; isTest: boolean; reason: string }) => apiRequest("PATCH", `/control/companies/${id}/test`, { isTest, reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export function useControlCompanies(params: { page?: number; pageSize?: number; search?: string; status?: string; sort?: string }) {
  const { page = 1, pageSize = 20, search = "", status = "", sort = "" } = params;
  return useQuery({
    queryKey: ["control", "companies", page, pageSize, search, status, sort],
    queryFn: () => apiRequest<Paginated<ControlCompany>>("GET", `/control/companies?${listParams({ page, pageSize, search, status, sort })}`),
  });
}

export function useControlCompany(id: string) {
  return useQuery({
    queryKey: ["control", "company", id],
    queryFn: () => apiRequest<ControlCompany>("GET", `/control/companies/${id}`),
    enabled: !!id,
  });
}

export function useControlStations(params: { page?: number; pageSize?: number; search?: string; companyId?: string; sort?: string } = {}) {
  const { page = 1, pageSize = 20, search = "", companyId = "", sort = "" } = params;
  return useQuery({
    queryKey: ["control", "stations", page, pageSize, search, companyId, sort],
    queryFn: () => apiRequest<Paginated<ControlStation>>("GET", `/control/stations?${listParams({ page, pageSize, search, companyId, sort })}`),
  });
}

export function useControlUsers(params: { page?: number; pageSize?: number; search?: string; companyId?: string; status?: string; sort?: string } = {}) {
  const { page = 1, pageSize = 20, search = "", companyId = "", status = "", sort = "" } = params;
  return useQuery({
    queryKey: ["control", "users", page, pageSize, search, companyId, status, sort],
    queryFn: () => apiRequest<Paginated<ControlUser>>("GET", `/control/users?${listParams({ page, pageSize, search, companyId, status, sort })}`),
  });
}

export interface ActivityFilters {
  page?: number;
  pageSize?: number;
  companyId?: string;
  search?: string;
  /** Action name prefix, e.g. "company." */
  action?: string;
  actorId?: string;
  resourceType?: string;
}

export function useControlActivity(filters: ActivityFilters = {}) {
  const { page = 1, pageSize = 20, ...rest } = filters;
  return useQuery({
    queryKey: ["control", "activity", page, pageSize, rest],
    queryFn: () => apiRequest<Paginated<ControlActivity>>("GET", `/control/activity?${listParams({ page, pageSize, ...rest })}`),
  });
}

export function useControlAuditLogs(filters: ActivityFilters = {}) {
  const { page = 1, pageSize = 20, ...rest } = filters;
  return useQuery({
    queryKey: ["control", "audit-logs", page, pageSize, rest],
    queryFn: () => apiRequest<Paginated<ControlActivity>>("GET", `/control/audit-logs?${listParams({ page, pageSize, ...rest })}`),
  });
}

export function useControlIntegrations() {
  return useQuery({
    queryKey: ["control", "integrations"],
    queryFn: async () => extractArray<IntegrationHealth>(await apiRequest<{ data: IntegrationHealth[] } | IntegrationHealth[]>("GET", "/control/integrations"), "integrations"),
  });
}

export function useControlAttention(includeTest = false) {
  return useQuery({
    queryKey: ["control", "attention", includeTest],
    queryFn: async () => (await apiRequest<{ data: AttentionItem[] }>("GET", `/control/attention?includeTest=${includeTest}`)).data,
    refetchInterval: 60_000,
  });
}

export function useControlJobs() {
  return useQuery({
    queryKey: ["control", "jobs"],
    queryFn: () => apiRequest<JobsOverview>("GET", "/control/jobs"),
    refetchInterval: 60_000,
  });
}

export function useControlFeatureFlags() {
  return useQuery({
    queryKey: ["control", "feature-flags"],
    queryFn: async () => extractArray<FeatureFlag>(await apiRequest<{ data: FeatureFlag[] } | FeatureFlag[]>("GET", "/control/feature-flags")),
  });
}

export function useControlPlans() {
  return useQuery({
    queryKey: ["control", "plans"],
    queryFn: async () => extractArray<Plan>(await apiRequest<{ data: Plan[] } | Plan[]>("GET", "/control/plans")),
  });
}

export interface SearchResult {
  type: string;
  id: string;
  label: string;
  subtitle?: string;
  url: string;
}

export function useControlSearch(q: string) {
  return useQuery({
    queryKey: ["control", "search", q],
    queryFn: () => apiRequest<SearchResult[]>("GET", `/control/search?q=${encodeURIComponent(q.trim())}`),
    enabled: q.trim().length >= 2,
  });
}

// ---------- Mutations ----------
// A write that needs a reason carries the one the operator gave (the API refuses a missing one) and records it in the audit trail. Routine writes may leave it out.

export function useSuspendCompany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => apiRequest("POST", `/control/companies/${id}/suspend`, { reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export function useUnsuspendCompany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => apiRequest("POST", `/control/companies/${id}/unsuspend`, { reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export interface AccessFinding {
  code: string;
  severity: "blocking" | "warning" | "info";
  title: string;
  detail: string;
  /** The support action that resolves it, when there is one. */
  action?: "user.unlock" | "user.sendReset" | "user.reactivate" | "invite.resend";
}

export interface UserAccess {
  user: { id: string; name: string; email: string; phone: string | null; status: "active" | "suspended"; isOwner: boolean; roleName: string; stationName: string | null; companyId: string; companyName: string; createdAt: string };
  signIn: { hasLogin: boolean; lastLoginAt: string | null; passwordUpdatedAt: string | null; failedAttempts: number; lockedUntil: string | null };
  invite: { id: string; status: "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED"; expiresAt: string; createdAt: string } | null;
  canSignIn: boolean;
  findings: AccessFinding[];
  recentActivity: { id: string; action: string; label: string | null; createdAt: string }[];
}

export interface ControlInvite {
  id: string;
  email: string;
  /** The name the invitation was created with (an owner's, mostly). Empty on invitations made before names were kept. */
  name?: string | null;
  isOwner?: boolean;
  companyId: string;
  companyName: string;
  roleId?: string;
  roleName: string;
  stationId?: string | null;
  stationName: string | null;
  status: "pending" | "expired" | "accepted" | "revoked";
  expiresAt: string;
  createdAt: string;
}

export function useUserAccess(id: string | undefined) {
  return useQuery({
    queryKey: ["control", "user-access", id],
    queryFn: () => apiRequest<UserAccess>("GET", `/control/users/${id}/access`),
    enabled: !!id,
  });
}

export interface UserUsageDay {
  day: string;
  seconds: number;
  firstSeenAt: string;
  lastSeenAt: string;
}

/** One person's time in the app, day by day (newest first; days with no use are absent). */
export function useUserUsage(id: string | undefined, days = 14) {
  return useQuery({
    queryKey: ["control", "user-usage", id, days],
    queryFn: () => apiRequest<{ days: UserUsageDay[] }>("GET", `/control/users/${id}/usage?days=${days}`),
    enabled: !!id,
  });
}

export type UserActionName = "unlock" | "send-reset" | "reactivate" | "suspend" | "remove";

export function useUserAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: UserActionName; reason?: string }) => apiRequest<{ ok: true }>("POST", `/control/users/${id}/${action}`, { reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export function useControlInvites(params: { page?: number; pageSize?: number; status?: string; companyId?: string; search?: string; sort?: string } = {}) {
  const { page = 1, pageSize = 20, status = "", companyId = "", search = "", sort = "" } = params;
  return useQuery({
    queryKey: ["control", "invites", page, pageSize, status, companyId, search, sort],
    queryFn: () => apiRequest<Paginated<ControlInvite>>("GET", `/control/invites?${listParams({ page, pageSize, status, companyId, search, sort })}`),
  });
}

export function useInviteAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: "resend" | "revoke"; reason?: string }) =>
      apiRequest<{ ok: true; emailSent?: boolean }>("POST", `/control/invites/${id}/${action}`, { reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

/** Removes a finished invitation (accepted, expired or revoked) from the list. A pending one is revoked first. */
export function useDeleteInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => apiRequest<{ ok: true }>("DELETE", `/control/invites/${id}`, { reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export interface ControlOrderRow {
  id: string;
  orderNumber: number;
  companyId: string;
  companyName: string;
  stationName: string;
  customerName: string | null;
  customerPhone: string | null;
  type: string;
  channel: string;
  status: string;
  paymentStatus: string;
  total: string;
  deleted: boolean;
  createdAt: string;
}

export interface ControlOrder {
  id: string;
  orderNumber: number;
  companyId: string;
  companyName: string;
  stationName: string;
  customer: { id: string; name: string; phone: string | null } | null;
  type: string;
  channel: string;
  status: string;
  paymentStatus: string;
  subtotal: string;
  discount: string;
  vatAmount: string;
  total: string;
  paidTotal: string;
  refundedTotal: string;
  balanceDue: string;
  notes: string | null;
  deletedAt: string | null;
  createdBy: string | null;
  createdAt: string;
  invoice: { invoiceNumber: number; createdAt: string } | null;
  intake: { id: string; channel: string; source: string; customerPhone: string | null; messageText: string; status: string; createdAt: string } | null;
  deliveries: { id: string; status: string; createdAt: string; assignedAt: string | null; completedAt: string | null; riderName: string | null }[];
  /** Support cases opened about this order, open ones first. */
  cases: { id: string; title: string; status: "OPEN" | "RESOLVED"; createdAt: string }[];
  lines: { id: string; productId: string; productName: string; quantity: string; unit: string; unitPrice: string; lineTotal: string }[];
  payments: { id: string; amount: string; method: string; reference: string | null; paidAt: string; recordedBy: string | null; pos: { id: string; provider: string; externalReference: string } | null }[];
  refunds: { id: string; amount: string; method: string; reason: string | null; createdAt: string }[];
  movements: { id: string; productName: string; quantity: string; type: string; createdAt: string }[];
  /** `status` is what a status change was to; `note` is a cancellation's reason. */
  timeline: { id: string; action: string; actorName: string | null; createdAt: string; status: string | null; note: string | null }[];
}

export interface ControlPosTransaction {
  id: string;
  companyId: string;
  companyName: string;
  provider: string;
  externalReference: string;
  amount: string;
  fee: string | null;
  status: string;
  paidAt: string;
  matched: boolean;
  matchedOrderId: string | null;
  matchedOrderNumber: number | null;
  matchedAt: string | null;
}

export interface ControlMovement {
  id: string;
  companyId: string;
  companyName: string;
  stationName: string;
  productName: string;
  unit: string;
  quantity: string;
  type: string;
  orderId: string | null;
  orderNumber: number | null;
  note: string | null;
  createdAt: string;
}

export function useControlOrders(params: { page?: number; pageSize?: number; companyId?: string; status?: string; paymentStatus?: string; search?: string; sort?: string } = {}) {
  const { page = 1, pageSize = 20, ...rest } = params;
  return useQuery({
    queryKey: ["control", "orders", page, pageSize, rest],
    queryFn: () => apiRequest<Paginated<ControlOrderRow>>("GET", `/control/orders?${listParams({ page, pageSize, ...rest })}`),
  });
}

export function useControlOrder(id: string | undefined) {
  return useQuery({ queryKey: ["control", "order", id], queryFn: () => apiRequest<ControlOrder>("GET", `/control/orders/${id}`), enabled: !!id });
}

export function useControlPosTransactions(params: { page?: number; pageSize?: number; companyId?: string; matched?: string; status?: string } = {}) {
  const { page = 1, pageSize = 20, ...rest } = params;
  return useQuery({
    queryKey: ["control", "pos-transactions", page, pageSize, rest],
    queryFn: () => apiRequest<Paginated<ControlPosTransaction>>("GET", `/control/pos-transactions?${listParams({ page, pageSize, ...rest })}`),
  });
}

export function useControlMovements(params: { page?: number; pageSize?: number; companyId?: string; type?: string } = {}) {
  const { page = 1, pageSize = 20, ...rest } = params;
  return useQuery({
    queryKey: ["control", "movements", page, pageSize, rest],
    queryFn: () => apiRequest<Paginated<ControlMovement>>("GET", `/control/inventory-movements?${listParams({ page, pageSize, ...rest })}`),
  });
}

export interface ControlCaseRow {
  id: string;
  title: string;
  status: "OPEN" | "RESOLVED";
  companyId: string;
  companyName: string;
  createdBy: string | null;
  noteCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ControlCase {
  id: string;
  title: string;
  status: "OPEN" | "RESOLVED";
  companyId: string;
  companyName: string;
  user: { id: string; name: string | null; email: string | null } | null;
  order: { id: string; orderNumber: number | null } | null;
  posTransaction: { id: string; externalReference: string | null; provider: string | null } | null;
  createdBy: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  notes: { id: string; author: string | null; body: string; createdAt: string }[];
}

export function useControlCases(params: { page?: number; pageSize?: number; companyId?: string; orderId?: string; status?: string; search?: string; sort?: string } = {}) {
  const { page = 1, pageSize = 20, ...rest } = params;
  return useQuery({
    queryKey: ["control", "cases", page, pageSize, rest],
    queryFn: () => apiRequest<Paginated<ControlCaseRow>>("GET", `/control/cases?${listParams({ page, pageSize, ...rest })}`),
  });
}

export function useControlCase(id: string | undefined) {
  return useQuery({ queryKey: ["control", "case", id], queryFn: () => apiRequest<ControlCase>("GET", `/control/cases/${id}`), enabled: !!id });
}

export function useCreateCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { companyId: string; title: string; userId?: string; orderId?: string; posTransactionId?: string; note?: string }) => apiRequest<ControlCase>("POST", "/control/cases", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control", "cases"] }),
  });
}

/** Add a note, or resolve / reopen (the note is optional there). Each answers with the whole case. */
export function useCaseAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, text }: { id: string; action: "note" | "resolve" | "reopen"; text?: string }) =>
      apiRequest<ControlCase>("POST", `/control/cases/${id}/${action === "note" ? "notes" : action}`, action === "note" ? { body: text } : text ? { note: text } : {}),
    onSuccess: (data) => {
      qc.setQueryData(["control", "case", data.id], data);
      void qc.invalidateQueries({ queryKey: ["control", "cases"] });
    },
  });
}

export type WhatsappStatus = "REQUESTED" | "NUMBER_ASSIGNED" | "PENDING_APPROVAL" | "LIVE" | "PAUSED";

export interface ControlWhatsappNumber {
  id: string;
  companyId: string;
  companyName: string;
  status: WhatsappStatus;
  /** Meta's id for the number (digits); empty until Fillo has assigned one. */
  phoneNumberId: string | null;
  /** The number customers dial. */
  displayPhoneNumber: string | null;
  requestedDisplayName: string | null;
  requestedContact: string | null;
  requestedAt: string | null;
  liveAt: string | null;
  /** What the company is told. */
  statusNote: string | null;
  ownToken: boolean;
  updatedAt: string;
}

export function useControlWhatsapp(params: { page?: number; pageSize?: number; status?: string } = {}) {
  const { page = 1, pageSize = 20, status = "" } = params;
  return useQuery({
    queryKey: ["control", "whatsapp", page, pageSize, status],
    queryFn: () => apiRequest<Paginated<ControlWhatsappNumber>>("GET", `/control/whatsapp-numbers?${listParams({ page, pageSize, status })}`),
  });
}

export interface WhatsappPatch {
  status?: Exclude<WhatsappStatus, "REQUESTED">;
  phoneNumberId?: string;
  displayPhoneNumber?: string;
  note?: string | null;
}

export function useUpdateWhatsapp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: WhatsappPatch }) => apiRequest<ControlWhatsappNumber>("PATCH", `/control/whatsapp-numbers/${id}`, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export function useRetryOutbox() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ reason }: { reason?: string }) => apiRequest<{ retried: number }>("POST", "/control/outbox/retry", { reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

/** `enabled: null` removes the company's override, so it follows its plan again. */
export function useSetFeatureLaunched() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, launched, reason }: { key: string; launched: boolean; reason: string }) => apiRequest("PUT", `/control/feature-flags/${key}/launch`, { launched, reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export function useUpdateFeatureFlag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, enabled, scopeId, reason }: { key: string; enabled: boolean | null; scopeId: string; reason: string }) =>
      apiRequest("PUT", `/control/feature-flags/${key}`, { enabled, scopeType: "company", scopeId, reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export function useCompanyBilling(id: string) {
  return useQuery({ queryKey: ["control", "billing", id], queryFn: () => apiRequest<CompanyBilling>("GET", `/control/companies/${id}/billing`), enabled: !!id });
}

export function useAssignPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ companyId, planId, reason }: { companyId: string; planId: string | null; reason: string }) => apiRequest<CompanyBilling>("PUT", `/control/companies/${companyId}/plan`, { planId, reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export function useExtendTrial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ companyId, days, reason }: { companyId: string; days: number; reason: string }) => apiRequest<CompanyBilling>("POST", `/control/companies/${companyId}/trial`, { days, reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export interface PlanPatch {
  name?: string;
  price?: string;
  stationLimit?: number | null;
  userLimit?: number | null;
  featureCodes?: string[];
  isActive?: boolean;
  billingCycle?: "monthly" | "yearly";
}

export interface NewPlanInput {
  name: string;
  price: string;
  stationLimit: number | null;
  userLimit: number | null;
  featureCodes: string[];
  isActive: boolean;
  billingCycle?: "monthly" | "yearly";
}

export function useCreatePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ input, reason }: { input: NewPlanInput; reason: string }) => apiRequest<Plan>("POST", "/control/plans", { ...input, reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export function useUpdatePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch, reason }: { id: string; patch: PlanPatch; reason: string }) => apiRequest<Plan>("PATCH", `/control/plans/${id}`, { ...patch, reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export function useUpdateCompanyBranding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { logoUrl?: string | null; dashboardLogoUrl?: string | null; primaryColor?: string; secondaryColor?: string } }) =>
      apiRequest("PATCH", `/control/companies/${id}/branding`, payload),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["control", "company", v.id] }),
  });
}

// ── Company onboarding (staff create a company, set its address and business type) ──────────────────────────
export interface CreateCompanyInput {
  name: string;
  slug: string;
  mode: "RETAIL" | "DEPOT";
  planId: string;
  startAs: "TRIAL" | "ACTIVE";
  trialDays?: number;
  owner: { name: string; email: string };
  standardRoles: boolean;
  roles?: { name: string; permissions: string[]; spendingLimit?: string; dailySpendingLimit?: string }[];
  stationName?: string;
  reason?: string;
}

export interface CreatedCompany {
  company: { id: string; name: string; slug: string };
  invite: { id: string; email: string; expiresAt: string; emailSent: boolean };
  address: string;
}

export function useCreateCompany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCompanyInput) => apiRequest<CreatedCompany>("POST", "/control/companies", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export type SlugCheck = { available: true } | { available: false; reason: "invalid" | "reserved" | "taken" };

/** Whether an address is free, asked as the person types (the caller debounces and passes "" to skip). */
export function useCheckSlug(slug: string) {
  return useQuery({
    queryKey: ["control", "slug-check", slug],
    queryFn: () => apiRequest<SlugCheck>("GET", `/control/slugs/check?slug=${encodeURIComponent(slug)}`),
    enabled: slug.length > 0,
    staleTime: 10_000,
  });
}

export function useSetCompanySlug() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, slug, reason }: { id: string; slug: string; reason: string }) => apiRequest("PATCH", `/control/companies/${id}/slug`, { slug, reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export function useSetCompanyMode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, mode, reason }: { id: string; mode: "RETAIL" | "DEPOT"; reason: string }) => apiRequest("PATCH", `/control/companies/${id}/mode`, { mode, reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export interface AddressCheck {
  slug: string | null;
  url: string | null;
  live: boolean;
  status: number | null;
  error: string | null;
}

export function useAddressCheck(id: string) {
  return useMutation({ mutationFn: () => apiRequest<AddressCheck>("GET", `/control/companies/${id}/address-check`) });
}

/** A company's order editing rules, as its owner sees them. */
export interface OrderEditingSetting {
  lockAfterHours: number;
  hardLockAfterDays: number;
  cashierEditMinutes: number;
  cashierCorrectionMinutes: number;
}

export function useCompanySettings(id: string) {
  return useQuery({ queryKey: ["control", "company-settings", id], queryFn: () => apiRequest<Record<string, unknown>>("GET", `/control/companies/${id}/settings`) });
}

export function useSetCompanySetting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, key, value, reason }: { id: string; key: string; value: unknown; reason?: string }) => apiRequest("PATCH", `/control/companies/${id}/settings/${key}`, { value, reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export interface OrderEditPayload {
  lines: { productId: string; quantity: string }[];
  reason: string;
  reduction?: { kind: "REFUND" | "CORRECTION" };
}

/** Correcting a company's order as Fillo: past any lock, with a reason, recorded as done by Fillo. */
export function useOverrideOrder(orderId: string) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ["control"] });
  return {
    edit: useMutation({ mutationFn: (body: OrderEditPayload) => apiRequest("PATCH", `/control/orders/${orderId}`, body), onSuccess: done }),
    correctPayment: useMutation({
      mutationFn: ({ paymentId, ...body }: { paymentId: string; amount: string; method: string; reason: string }) => apiRequest("POST", `/control/orders/${orderId}/payments/${paymentId}/correct`, body),
      onSuccess: done,
    }),
    changeCustomer: useMutation({
      mutationFn: (body: { customerPhone: string; customerName?: string; reason: string }) => apiRequest("PATCH", `/control/orders/${orderId}/customer`, body),
      onSuccess: done,
    }),
  };
}

/** What deleting a company would remove, shown before anyone confirms. */
export interface DeletionPreview {
  id: string;
  name: string;
  slug: string | null;
  items: { label: string; count: number }[];
}

export function useDeletionPreview(id: string, enabled: boolean) {
  return useQuery({ queryKey: ["control", "deletion-preview", id], queryFn: () => apiRequest<DeletionPreview>("GET", `/control/companies/${id}/deletion-preview`), enabled, staleTime: 0, gcTime: 0 });
}

export function useDeleteCompany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, confirmName, reason }: { id: string; confirmName: string; reason: string }) => apiRequest("POST", `/control/companies/${id}/delete`, { confirmName, reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

// ── Setting a company up on its behalf: its roles and the people it invites ────────────────────────────────
export interface CompanyRole {
  id: string;
  name: string;
  isSystemRole: boolean;
  spendingLimit: string | null;
  dailySpendingLimit?: string | null;
  permissions: string[];
}

export function useCompanyRoles(id: string) {
  return useQuery({ queryKey: ["control", "company-roles", id], queryFn: () => apiRequest<CompanyRole[]>("GET", `/control/companies/${id}/roles`), select: (roles) => (Array.isArray(roles) ? roles : []) });
}

export function usePermissionCatalogue(enabled = true) {
  return useQuery({ queryKey: ["control", "permissions"], queryFn: () => apiRequest<{ key: string; label: string }[]>("GET", "/control/permissions"), enabled, staleTime: 5 * 60_000 });
}

/** Change a company's existing role: its name, what it may do and its spending limits. */
export function useUpdateCompanyRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ companyId, roleId, ...body }: { companyId: string; roleId: string; name?: string; permissions?: string[]; spendingLimit?: string | null; dailySpendingLimit?: string | null; reason?: string }) =>
      apiRequest<CompanyRole>("PATCH", `/control/companies/${companyId}/roles/${roleId}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

/** Move a person to another role. */
export function useUpdateCompanyUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ companyId, userId, ...body }: { companyId: string; userId: string; roleId?: string; stationId?: string; reason?: string }) =>
      apiRequest<{ id: string }>("PATCH", `/control/companies/${companyId}/users/${userId}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

/** Opens a company's own app as one of its roles, to help: returns the link that enters it. */
export function useStartSupportSession() {
  return useMutation({
    mutationFn: ({ companyId, ...body }: { companyId: string; roleId: string; stationId?: string; reason: string }) =>
      apiRequest<{ sessionId: string; expiresAt: string; url: string }>("POST", `/control/companies/${companyId}/support-session`, body),
  });
}

export function useCreateCompanyRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name: string; permissions: string[]; spendingLimit?: string; dailySpendingLimit?: string; reason?: string }) => apiRequest<CompanyRole>("POST", `/control/companies/${id}/roles`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export function useInvitePerson() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; email: string; roleId: string; stationId: string; reason?: string }) =>
      apiRequest<{ id: string; email: string; roleName: string; emailSent: boolean }>("POST", `/control/companies/${id}/people`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

// ── Importing a company's customers, suppliers and riders from a sheet ──────────────────────────────────────
export type ImportKind = "customers" | "suppliers" | "riders" | "products";

export interface ImportResult {
  kind: ImportKind;
  dryRun: boolean;
  total: number;
  created: number;
  /** `row` is the row in the uploaded file (the headings are row 1). */
  skipped: { row: number; name: string; reason: string }[];
  /** Headings in the file the records have no use for. */
  ignoredColumns?: string[];
}

/** Checks (dryRun) or imports an uploaded .xlsx or .csv. The reason travels in a header so it never lands in a URL. */
export function useImportFile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, kind, file, dryRun, reason }: { id: string; kind: ImportKind; file: Blob; dryRun: boolean; reason?: string }) =>
      apiUpload<ImportResult>(`/control/companies/${id}/import/${kind}/file?dryRun=${dryRun}`, file, reason ? { "X-Import-Reason": encodeURIComponent(reason) } : {}),
    onSuccess: (_d, v) => {
      if (!v.dryRun) qc.invalidateQueries({ queryKey: ["control"] });
    },
  });
}

/** The template people fill in, as Excel or CSV. */
export const downloadImportTemplate = (kind: ImportKind, format: "xlsx" | "csv") => apiDownload(`/control/import/template/${kind}?format=${format}`);

// ── Correcting what staff set up: an invitation, a station, the owner ────────────────────────────────────────
/** Corrects a pending invitation and, unless `resend` is false, sends it again. */
export function useUpdateInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; email?: string; roleId?: string; stationId?: string; resend: boolean; reason?: string }) =>
      apiRequest<{ ok: true; emailSent: boolean }>("PATCH", `/control/invites/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export function useUpdateCompanyStation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ companyId, stationId, ...body }: { companyId: string; stationId: string; name?: string; address?: string; phone?: string; reason?: string }) =>
      apiRequest<{ id: string; name: string }>("PATCH", `/control/companies/${companyId}/stations/${stationId}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export function useUpdateOwner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ companyId, ...body }: { companyId: string; name?: string; phone?: string | null; email?: string; reason?: string }) =>
      apiRequest<{ id: string; name: string; email: string; phone: string | null; emailChanged: boolean }>("PATCH", `/control/companies/${companyId}/owner`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

// ── Opening stock, entered for a company at onboarding ───────────────────────────────────────────────────────
export interface OpeningStockOptions {
  mode: string;
  station: { id: string; name: string };
  /** The company uses delivery cylinders, so gas can be entered on them too. */
  cylinderStock: boolean;
  /** Active products the company has at all, with or without stock. */
  activeProducts: number;
  /** The opening stock standing now, per product, and whether it can still be replaced. */
  current: { productId: string; product: string; unit: "KG" | "LITER" | "UNIT"; category: string; main: number; cylinders: number; unitCost: string | null; correctable: boolean; why: string | null }[];
  /** Opening stock already recorded at this station, newest first. */
  recorded: { id: string; product: string; unit: "KG" | "LITER" | "UNIT"; location: "MAIN" | "CYLINDERS"; quantity: string; unitCost: string | null; note: string | null; recordedBy: string | null; recordedAt: string }[];
  /** Products with no stock history at the station yet. */
  products: { id: string; name: string; category: string; unit: "KG" | "LITER" | "UNIT"; purchasePrice: string }[];
}

export function useOpeningStockOptions(companyId: string, stationId: string) {
  return useQuery({
    queryKey: ["control", "opening-stock", companyId, stationId],
    enabled: !!stationId,
    queryFn: () => apiRequest<OpeningStockOptions>("GET", `/control/companies/${companyId}/opening-stock?stationId=${encodeURIComponent(stationId)}`),
  });
}

export function useRecordOpeningStock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ companyId, ...body }: { companyId: string; stationId: string; reason: string; note?: string; lines: { productId: string; quantity: string; unitCost?: string; cylinderQuantity?: string }[] }) =>
      apiRequest<unknown[]>("POST", `/control/companies/${companyId}/opening-stock`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export function useCorrectOpeningStock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ companyId, ...body }: { companyId: string; stationId: string; productId: string; quantity: string; cylinderQuantity?: string; unitCost?: string; reason: string }) =>
      apiRequest<unknown[]>("POST", `/control/companies/${companyId}/opening-stock/correct`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}


/** A company's Moniepoint or Opay connection as the company sees it: secrets masked, the webhook link in full. */
export interface PosProviderConnection {
  id: string;
  provider: "MONIEPOINT" | "OPAY";
  webhookUrl: string;
  merchantAccountId: string;
  secretSet: boolean;
  webhookSecretMasked: string | null;
  apiKeyMasked: string | null;
  label: string | null;
  isActive: boolean;
  lastWebhookAt: string | null;
  lastAttempt: { ok: boolean; detail: string | null; at: string } | null;
  updatedAt: string;
}

export type PosProviderKey = "moniepoint" | "opay";

export function useCompanyPosProviders(companyId: string) {
  return useQuery({
    queryKey: ["control", "pos-providers", companyId],
    queryFn: async () => extractArray<PosProviderConnection>(await apiRequest<{ data: PosProviderConnection[] } | PosProviderConnection[]>("GET", `/control/companies/${companyId}/pos-providers`), "payment providers"),
    enabled: !!companyId,
  });
}

/** Connect a provider, or change its secret, label or account. Leaving the secret out keeps the one saved. */
export function useSavePosProvider() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ companyId, provider, ...body }: { companyId: string; provider: PosProviderKey; webhookSecret?: string; label?: string; merchantAccountId?: string; reason: string }) =>
      apiRequest<PosProviderConnection>("PUT", `/control/companies/${companyId}/pos-providers/${provider}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

/** A new webhook link: the one already pasted into the provider's dashboard stops working. */
export function useRegeneratePosProviderLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ companyId, provider, reason }: { companyId: string; provider: PosProviderKey; reason: string }) =>
      apiRequest<PosProviderConnection>("POST", `/control/companies/${companyId}/pos-providers/${provider}/regenerate-token`, { reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

export function useTogglePosProvider() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ companyId, provider, isActive, reason }: { companyId: string; provider: PosProviderKey; isActive: boolean; reason: string }) =>
      apiRequest<PosProviderConnection>("PATCH", `/control/companies/${companyId}/pos-providers/${provider}/toggle`, { isActive, reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control"] }),
  });
}

/** A note shown to company staff in the app's "What's new". `publishedAt: null` is a draft. */
export interface WhatsNewNote {
  id: string;
  title: string;
  body: string;
  imageUrl: string | null;
  linkUrl: string | null;
  linkLabel: string | null;
  permissionKeys: string[];
  publishedAt: string | null;
  createdAt: string;
}

export interface WhatsNewInput {
  title?: string;
  body?: string;
  imageUrl?: string | null;
  linkUrl?: string | null;
  linkLabel?: string | null;
  permissionKeys?: string[];
  publish?: boolean;
}

export function useControlWhatsNew() {
  return useQuery({ queryKey: ["control", "whats-new"], queryFn: async () => (await apiRequest<{ items: WhatsNewNote[] }>("GET", "/control/whats-new")).items });
}

export function useSaveWhatsNew() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: WhatsNewInput }) => (id ? apiRequest("PATCH", `/control/whats-new/${id}`, input) : apiRequest("POST", "/control/whats-new", input)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control", "whats-new"] }),
  });
}

export function useDeleteWhatsNew() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/control/whats-new/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["control", "whats-new"] }),
  });
}

/** A Reports tab over Lagos days "YYYY-MM-DD" (see control-report-service in the API for each definition). */
export type ReportTab = "usage" | "companies" | "engagement" | "revenue";
export interface ReportRange {
  from: string;
  to: string;
}
export interface UsageRow {
  placed: number;
  completed: number;
  cancelled: number;
  open: number;
  whatsapp: number;
  money: string;
  refunds: string;
  deliveries: number;
  averageOrder: string;
}
export interface UsageReport {
  range: ReportRange;
  days: (UsageRow & { date: string })[];
  total: UsageRow;
  before: UsageRow;
}
export interface CompaniesReport {
  range: ReportRange;
  rows: {
    id: string;
    name: string;
    plan: string | null;
    status: string;
    trialEndsAt: string | null;
    orders: number;
    money: string;
    averageOrder: string;
    people: number;
    activePeople: number;
    lastOrderAt: string | null;
    lastSignInAt: string | null;
    features: ("whatsapp" | "deliveries" | "pos" | "cash" | "accounting")[];
  }[];
}
export interface EngagementReport {
  range: ReportRange;
  dataSince: string | null;
  days: { date: string; people: number; minutesPerPerson: number; companies: number }[];
  people: number;
  minutesPerPersonDay: number;
  /** Null for a range shorter than a week, where a drop means nothing. */
  quietCompanies: { id: string; name: string; before: number; now: number }[] | null;
  quietPeople: { id: string; name: string; companyId: string; company: string; lastSignInAt: string | null }[];
}
export interface RevenueReport {
  range: ReportRange;
  mrr: { amount: string; paying: number; noPlan: number };
  paying: number;
  trialing: number;
  pastDue: number;
  cancelled: number;
  suspended: number;
  newCompanies: number;
  trialsEnding: { id: string; name: string; trialEndsAt: string }[];
  plans: { id: string; name: string; price: string; billingCycle: string; paying: number; monthly: string }[];
}
type ReportOf = { usage: UsageReport; companies: CompaniesReport; engagement: EngagementReport; revenue: RevenueReport };

export function useControlReport<T extends ReportTab>(tab: T, range: ReportRange, includeTest: boolean, enabled = true) {
  return useQuery({
    queryKey: ["control", "report", tab, range.from, range.to, includeTest],
    queryFn: () => apiRequest<ReportOf[T]>("GET", `/control/reports/${tab}?dateFrom=${range.from}&dateTo=${range.to}&includeTest=${includeTest}`),
    enabled,
  });
}
