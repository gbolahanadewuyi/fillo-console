import { useState } from "react";
import { Copy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmWithReason, MIN_REASON_LENGTH } from "@/components/ConfirmWithReason";
import { ErrorReference } from "@/components/ErrorReference";
import { QueryError } from "@/components/QueryError";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { can } from "@/lib/permissions";
import { lagos } from "@/lib/format";
import {
  useCompanyPosProviders,
  useRegeneratePosProviderLink,
  useSavePosProvider,
  useTogglePosProvider,
  type PosProviderConnection,
  type PosProviderKey,
} from "@/hooks/useControlApi";

const PROVIDERS: { key: PosProviderKey; name: string; hint: string }[] = [
  { key: "moniepoint", name: "Moniepoint", hint: "Create the webhook in the company's Moniepoint dashboard with the link below, then paste the secret Moniepoint shows here." },
  { key: "opay", name: "Opay", hint: "Create the webhook in the company's Opay dashboard with the link below, then paste the secret Opay shows here." },
];

const BADGE_CLASS = {
  success: "bg-emerald-500/10 text-emerald-700 border-emerald-500/20",
  warning: "bg-amber-500/10 text-amber-700 border-amber-500/20",
  destructive: "bg-red-500/10 text-red-700 border-red-500/20",
  muted: "bg-muted text-muted-foreground border-border",
} as const;

/** Where a connection stands, in words, from what the company's own payment feed has actually done. */
export function connectionState(c: PosProviderConnection | undefined): { label: string; variant: "success" | "warning" | "muted" | "destructive" } {
  if (!c) return { label: "Not connected", variant: "muted" };
  if (!c.isActive) return { label: "Switched off", variant: "muted" };
  if (!c.secretSet) return { label: "Waiting for the secret", variant: "warning" };
  if (!c.lastWebhookAt) return { label: "Waiting for the first payment", variant: "warning" };
  if (c.lastAttempt && !c.lastAttempt.ok) return { label: "Last delivery refused", variant: "destructive" };
  return { label: "Receiving payments", variant: "success" };
}

/**
 * A company's Moniepoint and Opay payment feeds. Fillo admins connect them, replace the secret, make a new link and switch them off or on, each with a
 * reason that lands in the audit trail; everyone else on the platform can look. Secrets are never shown in full.
 */
export function PaymentProvidersPanel({ companyId }: { companyId: string }) {
  const { user } = useAuth();
  const editable = can(user?.platformRole, "integration.manage");
  const { data, isLoading, error, refetch } = useCompanyPosProviders(companyId);
  if (error) return <QueryError error={error} what="payment providers" onRetry={() => void refetch()} />;
  if (isLoading) return <p className="text-sm text-muted-foreground">Loading payment providers…</p>;
  return (
    <div className="space-y-4">
      {PROVIDERS.map((p) => (
        <ProviderCard key={p.key} companyId={companyId} provider={p} connection={data?.find((c) => c.provider === p.key.toUpperCase())} editable={editable} />
      ))}
      {!editable && <p className="text-xs text-muted-foreground">Only Fillo admins can change a company's payment providers.</p>}
    </div>
  );
}

function ProviderCard({ companyId, provider, connection, editable }: { companyId: string; provider: (typeof PROVIDERS)[number]; connection?: PosProviderConnection; editable: boolean }) {
  const { toast } = useToast();
  const toggle = useTogglePosProvider();
  const relink = useRegeneratePosProviderLink();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<"link" | "toggle" | null>(null);
  const state = connectionState(connection);

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Link copied" });
    } catch {
      toast({ title: "Could not copy", description: "Select the link and copy it by hand.", variant: "destructive" });
    }
  }

  return (
    <div className="rounded-lg border p-4" data-testid={`provider-${provider.key}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="font-medium">{provider.name}</h3>
          <Badge variant="outline" className={cn("border text-xs font-medium", BADGE_CLASS[state.variant])}>{state.label}</Badge>
        </div>
        {editable && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setEditing(true)}>
              {connection ? "Edit" : "Set up"}
            </Button>
            {connection && (
              <>
                <Button size="sm" variant="outline" onClick={() => setConfirm("link")}>
                  New link
                </Button>
                <Button size="sm" variant="outline" onClick={() => setConfirm("toggle")}>
                  {connection.isActive ? "Switch off" : "Switch on"}
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      {!connection && <p className="mt-2 text-sm text-muted-foreground">{provider.hint}</p>}

      {connection && (
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">Webhook link</dt>
            <dd className="mt-1 flex items-center gap-2">
              <Input readOnly value={connection.webhookUrl} aria-label={`${provider.name} webhook link`} className="font-mono text-xs" />
              <Button type="button" size="icon" variant="outline" aria-label="Copy link" onClick={() => void copy(connection.webhookUrl)}>
                <Copy className="h-4 w-4" />
              </Button>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Secret</dt>
            <dd>{connection.secretSet ? connection.webhookSecretMasked : "Not set yet"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Label</dt>
            <dd>{connection.label || "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Last payment received</dt>
            <dd>{connection.lastWebhookAt ? lagos(connection.lastWebhookAt) : "None yet"}</dd>
          </div>
          {connection.lastAttempt && (
            <div>
              <dt className="text-muted-foreground">Last delivery</dt>
              <dd className={connection.lastAttempt.ok ? undefined : "text-destructive"}>
                {lagos(connection.lastAttempt.at)}
                {connection.lastAttempt.detail ? ` — ${connection.lastAttempt.detail}` : connection.lastAttempt.ok ? " — accepted" : ""}
              </dd>
            </div>
          )}
        </dl>
      )}

      {editing && <SaveDialog companyId={companyId} provider={provider} connection={connection} onClose={() => setEditing(false)} />}

      <ConfirmWithReason
        open={confirm === "link"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`New ${provider.name} link`}
        description={`The link already pasted into the company's ${provider.name} dashboard stops working at once. They must paste the new link there, or no payment will arrive.`}
        confirmLabel="Make a new link"
        destructive
        onConfirm={async (reason) => {
          await relink.mutateAsync({ companyId, provider: provider.key, reason });
          toast({ title: "New link made", description: "Copy it and update the provider's dashboard." });
        }}
      />
      <ConfirmWithReason
        open={confirm === "toggle"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={connection?.isActive ? `Switch off ${provider.name}` : `Switch on ${provider.name}`}
        description={connection?.isActive ? "Payments from this provider stop being recorded until it is switched on again." : "Payments from this provider are recorded again."}
        confirmLabel={connection?.isActive ? "Switch off" : "Switch on"}
        destructive={!!connection?.isActive}
        onConfirm={async (reason) => {
          await toggle.mutateAsync({ companyId, provider: provider.key, isActive: !connection?.isActive, reason });
          toast({ title: connection?.isActive ? `${provider.name} switched off` : `${provider.name} switched on` });
        }}
      />
    </div>
  );
}

function SaveDialog({ companyId, provider, connection, onClose }: { companyId: string; provider: (typeof PROVIDERS)[number]; connection?: PosProviderConnection; onClose: () => void }) {
  const { toast } = useToast();
  const save = useSavePosProvider();
  const [secret, setSecret] = useState("");
  const [label, setLabel] = useState(connection?.label ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<unknown>(null);
  // A new connection may be saved without the secret: the provider only shows it once the link exists, so a placeholder holds until it is pasted.
  const ready = reason.trim().length >= MIN_REASON_LENGTH;

  async function submit() {
    if (!ready || save.isPending) return;
    setError(null);
    try {
      await save.mutateAsync({
        companyId,
        provider: provider.key,
        ...(secret.trim() ? { webhookSecret: secret.trim() } : {}),
        ...(label.trim() ? { label: label.trim() } : {}),
        reason: reason.trim(),
      });
      toast({ title: connection ? `${provider.name} updated` : `${provider.name} connected`, description: connection ? undefined : "Copy the webhook link into the provider's dashboard, then paste its secret here." });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e : new Error("The connection could not be saved."));
    }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !save.isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{connection ? `Edit ${provider.name}` : `Set up ${provider.name}`}</DialogTitle>
          <DialogDescription>{provider.hint}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="pp-secret">{connection?.secretSet ? "New secret (leave blank to keep the current one)" : "Secret (optional until the provider shows it)"}</Label>
            <Input id="pp-secret" type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pp-label">Label (optional)</Label>
            <Input id="pp-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="e.g. Main till" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pp-reason">Reason (kept in the audit trail)</Label>
            <Textarea id="pp-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} />
          </div>
          {!!error && (
            <div role="alert" className="text-sm text-destructive">
              {(error as Error).message}
              <ErrorReference error={error} />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={!ready || save.isPending}>
            {save.isPending ? "Saving…" : connection ? "Save changes" : "Connect"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
