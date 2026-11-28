import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Link2, Trash2, UserMinus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { planFor, planLimitMessage } from "@/lib/ek/plans";
import { joinUrl, ROLE_LABEL, type MemberRole } from "@/lib/ek/collaborators";
import { toast } from "sonner";

type Member = { user_id: string; role: MemberRole; display_name: string | null; email: string | null };

export function Collaborators({ projectId, ownerId }: { projectId: string; ownerId: string }) {
  const qc = useQueryClient();
  const [role, setRole] = useState<"editor" | "viewer">("editor");
  const [busy, setBusy] = useState(false);
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: async () => (await supabase.auth.getSession()).data.session?.user.id ?? null });
  const isOwner = me === ownerId;
  const membersKey = ["members", projectId];
  const invitesKey = ["project-invites", projectId];
  const { data: members = [] } = useQuery({ queryKey: membersKey, queryFn: async () => {
    const { data, error } = await supabase.rpc("list_project_members", { _project: projectId }); if (error) throw error; return data as Member[];
  } });
  const { data: tier = 0 } = useQuery({ queryKey: ["tier", ownerId], enabled: isOwner, queryFn: async () => {
    const { data } = await supabase.rpc("user_tier", { _user: ownerId }); return (data as number) ?? 0;
  } });
  const { data: invites = [] } = useQuery({ queryKey: invitesKey, enabled: isOwner, queryFn: async () => {
    const { data, error } = await supabase.from("project_invites").select("code, role, expires_at")
      .eq("project_id", projectId).eq("revoked", false).is("accepted_by", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false });
    if (error) throw error; return data;
  } });
  const limit = planFor(tier).editors;
  const used = members.filter((m) => m.role !== "owner").length;
  const refresh = () => { qc.invalidateQueries({ queryKey: membersKey }); qc.invalidateQueries({ queryKey: invitesKey }); };
  const copy = async (code: string) => { await navigator.clipboard.writeText(joinUrl(window.location.origin, code)); toast.success("Invite link copied"); };

  async function createInvite() {
    setBusy(true);
    const { data, error } = await supabase.rpc("create_project_invite", { _project: projectId, _role: role });
    setBusy(false);
    if (error) return toast.error(planLimitMessage(error.message) ?? error.message);
    refresh(); try { await copy(data as string); } catch { toast.success("Invite created"); }
  }
  async function run(p: PromiseLike<{ error: { message: string } | null }>, ok: string) {
    const { error } = await p; if (error) return toast.error(error.message); toast.success(ok); refresh();
  }

  return (
    <section>
      <h2 className="text-xl font-semibold">Collaborators</h2>
      <p className="mt-1 text-sm text-muted-foreground">Editors can change lore, maps and chapters. Viewers can read everything.
        {isOwner && <> {limit === 0 ? " Collaborators need a Smith plan or higher." : ` ${used} of ${limit === Infinity ? "unlimited" : limit} used on ${planFor(tier).label}.`}</>}</p>
      <ul className="mt-4 divide-y rounded-lg border bg-card/60">
        {members.map((m) => (
          <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1"><p className="truncate font-medium">{m.display_name || m.email || "Member"}{m.user_id === me && <span className="text-muted-foreground"> (you)</span>}</p>
              {m.email && m.display_name && <p className="truncate text-xs text-muted-foreground">{m.email}</p>}</div>
            {isOwner && m.role !== "owner" ? (
              <>
                <Select value={m.role} onValueChange={(v) => run(supabase.rpc("set_project_member_role", { _project: projectId, _user: m.user_id, _role: v }), "Role updated")}>
                  <SelectTrigger className="h-9 w-28" aria-label="Role"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="editor">Editor</SelectItem><SelectItem value="viewer">Viewer</SelectItem></SelectContent>
                </Select>
                <Button variant="ghost" size="icon" aria-label="Remove member" onClick={() => run(supabase.rpc("remove_project_member", { _project: projectId, _user: m.user_id }), "Removed")}><UserMinus className="h-4 w-4" /></Button>
              </>
            ) : <span className="rounded-full border px-2.5 py-0.5 text-xs">{ROLE_LABEL[m.role]}</span>}
          </li>
        ))}
      </ul>
      {isOwner && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <Select value={role} onValueChange={(v) => setRole(v as "editor" | "viewer")}>
              <SelectTrigger className="h-11 w-32" aria-label="Invite role"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="editor">Editor</SelectItem><SelectItem value="viewer">Viewer</SelectItem></SelectContent>
            </Select>
            <Button className="h-11" disabled={busy || used >= limit} onClick={createInvite}><Link2 className="h-4 w-4" />{busy ? "Creating…" : "Create invite link"}</Button>
          </div>
          {invites.length > 0 && <ul className="space-y-2">{invites.map((i) => (
            <li key={i.code} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
              <span className="flex-1 truncate">{ROLE_LABEL[i.role as MemberRole]} link · expires {new Date(i.expires_at).toLocaleDateString()}</span>
              <Button variant="ghost" size="icon" aria-label="Copy invite link" onClick={() => copy(i.code)}><Copy className="h-4 w-4" /></Button>
              <Button variant="ghost" size="icon" aria-label="Revoke invite" onClick={() => run(supabase.rpc("revoke_project_invite", { _code: i.code }), "Invite revoked")}><Trash2 className="h-4 w-4" /></Button>
            </li>))}</ul>}
          <p className="text-xs text-muted-foreground">Each link works once and expires after 7 days.</p>
        </div>
      )}
      {!isOwner && me && <Button variant="ghost" className="mt-3 text-destructive" onClick={async () => {
        const { error } = await supabase.rpc("remove_project_member", { _project: projectId, _user: me });
        if (error) return toast.error(error.message); window.location.assign("/projects");
      }}>Leave this world</Button>}
    </section>
  );
}
