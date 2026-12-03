import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { can } from "@/lib/permissions";
import { useControlWhatsNew, useDeleteWhatsNew, useSaveWhatsNew, type WhatsNewNote } from "@/hooks/useControlApi";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { QueryError } from "@/components/QueryError";
import { ConfirmAction } from "@/components/ConfirmAction";

interface Draft {
  title: string;
  body: string;
  linkUrl: string;
  linkLabel: string;
  imageUrl: string;
  permissionKeys: string;
}

const EMPTY: Draft = { title: "", body: "", linkUrl: "", linkLabel: "", imageUrl: "", permissionKeys: "" };

const toDraft = (n: WhatsNewNote): Draft => ({ title: n.title, body: n.body, linkUrl: n.linkUrl ?? "", linkLabel: n.linkLabel ?? "", imageUrl: n.imageUrl ?? "", permissionKeys: n.permissionKeys.join(", ") });

export function toInput(d: Draft) {
  return {
    title: d.title.trim(),
    body: d.body.trim(),
    linkUrl: d.linkUrl.trim() || null,
    linkLabel: d.linkUrl.trim() ? d.linkLabel.trim() || null : null,
    imageUrl: d.imageUrl.trim() || null,
    permissionKeys: d.permissionKeys.split(/[,\s]+/).filter(Boolean),
  };
}

/**
 * The notes every company's staff see under "What's new" in the app. Write one in plain words, keep it as a draft or publish it, take it back
 * or delete it. Nothing here needs a release. Anyone on the platform team can read; writing is for admins.
 */
export default function WhatsNew() {
  const { user } = useAuth();
  const { data, isLoading, error, refetch } = useControlWhatsNew();
  const save = useSaveWhatsNew();
  const remove = useDeleteWhatsNew();
  const { toast } = useToast();
  const writer = can(user?.platformRole, "whatsnew.write");
  const [editing, setEditing] = useState<{ id?: string; draft: Draft } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "publish" | "unpublish" | "delete"; note: WhatsNewNote } | null>(null);

  async function submit(publish: boolean) {
    if (!editing) return;
    setFormError(null);
    try {
      const wasPublished = !!data?.find((n) => n.id === editing.id)?.publishedAt;
      await save.mutateAsync({ id: editing.id, input: { ...toInput(editing.draft), ...(publish || wasPublished ? { publish: publish || wasPublished } : {}) } });
      toast({ title: publish ? "Published" : "Saved" });
      setEditing(null);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "The note could not be saved.");
    }
  }

  async function runConfirm() {
    if (!confirm) return;
    if (confirm.kind === "delete") await remove.mutateAsync(confirm.note.id);
    else await save.mutateAsync({ id: confirm.note.id, input: { publish: confirm.kind === "publish" } });
    toast({ title: confirm.kind === "delete" ? "Deleted" : confirm.kind === "publish" ? "Published" : "Taken back to draft" });
  }

  const set = (field: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setEditing((cur) => (cur ? { ...cur, draft: { ...cur.draft, [field]: e.target.value } } : cur));
  const draft = editing?.draft ?? EMPTY;
  const incomplete = !draft.title.trim() || !draft.body.trim() || (!!draft.linkUrl.trim() && !draft.linkLabel.trim());

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">What&apos;s new</h1>
          <p className="text-sm text-muted-foreground">Notes about new features that company staff see in their app.</p>
        </div>
        {writer && <Button onClick={() => { setFormError(null); setEditing({ draft: EMPTY }); }}>Write a note</Button>}
      </div>

      {error ? (
        <QueryError error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : !data?.length ? (
        <p className="py-8 text-center text-sm text-muted-foreground">No notes yet.</p>
      ) : (
        <div className="grid gap-3">
          {data.map((note) => (
            <Card key={note.id}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-base">{note.title}</CardTitle>
                  <Badge variant={note.publishedAt ? "default" : "outline"}>{note.publishedAt ? "Published" : "Draft"}</Badge>
                </div>
                <CardDescription>
                  {note.publishedAt ? new Date(note.publishedAt).toLocaleDateString() : "Not shown to anyone yet"}
                  {note.permissionKeys.length > 0 && ` · Only people who can: ${note.permissionKeys.join(", ")}`}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm">{note.body}</p>
                {note.linkUrl && <p className="text-xs text-muted-foreground">Button: {note.linkLabel} → {note.linkUrl}</p>}
                {writer && (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => { setFormError(null); setEditing({ id: note.id, draft: toDraft(note) }); }}>Edit</Button>
                    <Button size="sm" variant="outline" onClick={() => setConfirm({ kind: note.publishedAt ? "unpublish" : "publish", note })}>{note.publishedAt ? "Take back" : "Publish"}</Button>
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setConfirm({ kind: "delete", note })}>Delete</Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{editing?.id ? "Edit note" : "Write a note"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label htmlFor="wn-title">Title</Label><Input id="wn-title" value={draft.title} onChange={set("title")} maxLength={100} /></div>
            <div className="space-y-1.5"><Label htmlFor="wn-body">What changed, in plain words</Label><Textarea id="wn-body" rows={4} value={draft.body} onChange={set("body")} maxLength={600} /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="wn-link">Button goes to (page of the app)</Label><Input id="wn-link" placeholder="/cash" value={draft.linkUrl} onChange={set("linkUrl")} /></div>
              <div className="space-y-1.5"><Label htmlFor="wn-label">Button says</Label><Input id="wn-label" placeholder="Open Cash" value={draft.linkLabel} onChange={set("linkLabel")} maxLength={40} /></div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="wn-image">Picture address (https, optional)</Label><Input id="wn-image" value={draft.imageUrl} onChange={set("imageUrl")} /></div>
            <div className="space-y-1.5"><Label htmlFor="wn-perms">Only show to people who hold one of these permissions (optional)</Label><Input id="wn-perms" placeholder="cash.view, cash.manage" value={draft.permissionKeys} onChange={set("permissionKeys")} /></div>
            {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" disabled={incomplete || save.isPending} onClick={() => submit(false)}>{data?.find((n) => n.id === editing?.id)?.publishedAt ? "Save changes" : "Save as draft"}</Button>
            {!data?.find((n) => n.id === editing?.id)?.publishedAt && <Button disabled={incomplete || save.isPending} onClick={() => submit(true)}>Publish now</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {confirm && (
        <ConfirmAction
          open
          onOpenChange={(o) => !o && setConfirm(null)}
          title={confirm.kind === "delete" ? `Delete "${confirm.note.title}"?` : confirm.kind === "publish" ? `Publish "${confirm.note.title}"?` : `Take back "${confirm.note.title}"?`}
          description={confirm.kind === "delete" ? "It is removed for good, including who has read it." : confirm.kind === "publish" ? "Staff in every company that can see it are told straight away." : "Nobody sees it any more. You can publish it again later."}
          confirmLabel={confirm.kind === "delete" ? "Delete" : confirm.kind === "publish" ? "Publish" : "Take back"}
          destructive={confirm.kind === "delete"}
          onConfirm={runConfirm}
        />
      )}
    </div>
  );
}
