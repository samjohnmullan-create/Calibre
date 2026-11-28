// The confirmed, monitored inbox is separate from the verified-domain sender.
export const memberEmailConfig: { senderLocalPart: string; replyTo: string | null; enabledAfter: string } = {
  senderLocalPart: 'hello',
  replyTo: 'sam.john.mullan@gmail.com',
  enabledAfter: '2026-11-26T21:04:53Z',
};

export function eligibleMember(user: { email?: string; email_confirmed_at?: string; is_anonymous?: boolean }): boolean {
  return !!user.email && !!user.email_confirmed_at && user.is_anonymous !== true;
}
export function isNewMemberEvent(at: string, enabledAfter: string): boolean {
  const event = Date.parse(at);
  const start = Date.parse(enabledAfter);
  return Number.isFinite(event) && Number.isFinite(start) && event >= start;
}
export const memberEmailKey = (template: 'welcome-member' | 'founding-member', userId: string) => `${template}:${userId}`;