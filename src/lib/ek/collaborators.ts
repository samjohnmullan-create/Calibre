/** World collaboration: roles and the pending-invite key used across sign-in. */
export const JOIN_KEY = "fi.pendingJoin";
export type MemberRole = "owner" | "editor" | "viewer";
export const ROLE_LABEL: Record<MemberRole, string> = { owner: "Owner", editor: "Editor", viewer: "Viewer" };
export const canEdit = (role: string | null | undefined) => role === "owner" || role === "editor";
export const joinUrl = (origin: string, code: string) => `${origin}/join/${code}`;
