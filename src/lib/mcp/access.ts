import { defineTool, ToolError, type AuthContext } from "./tool-contract";
import { supabaseForUser } from "./supabase";

import type { AppContext } from "./tool-contract";
export type { AppContext } from "./tool-contract";
export const defineAppTool = defineTool.withAppContext<AppContext>();

export async function canWriteLore(auth: AuthContext): Promise<boolean> {
  const userId = auth.getUserId();
  if (!userId || !auth.getToken()) return false;
  const db = await supabaseForUser(auth);
  const { data, error } = await db.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error) throw new ToolError("Could not check assistant permissions. Please try again.");
  return data === true;
}

export async function openAdminAccount(auth: AuthContext) {
  const userId = auth.getUserId();
  if (!userId) throw new ToolError("Sign in before editing your world.");
  if (!await canWriteLore(auth)) throw new ToolError("Assistant editing is available only to administrators.");
  return { db: await supabaseForUser(auth), userId };
}

/** Fresh role check plus ownership check: admin status never bypasses caller RLS. */
export async function openOwnedWorld(auth: AuthContext, projectId: string) {
  const { db, userId } = await openAdminAccount(auth);
  const { data, error } = await db.from("projects").select("id")
    .eq("id", projectId).eq("owner_id", userId).maybeSingle();
  if (error || !data) throw new ToolError("You can edit only worlds you own.");
  return db;
}
