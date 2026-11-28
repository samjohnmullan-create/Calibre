import { describe, expect, it } from 'vitest';
import { eligibleMember, isNewMemberEvent, memberEmailKey, memberEmailConfig } from '@/lib/email-templates/member-policy';
import { formatFounderNumber } from '@/lib/email-templates/founding-member';

describe('member email eligibility', () => {
  it('uses a welcoming sender instead of a no-reply address', () => {
    expect(memberEmailConfig.senderLocalPart).toBe('hello');
  });
  it('routes member feedback to Sam’s confirmed Gmail inbox', () => {
    expect(memberEmailConfig.replyTo).toBe('sam.john.mullan@gmail.com');
  });
  it('requires a verified non-anonymous member with an email', () => {
    const user = { email: 'storyteller@example.com', email_confirmed_at: '2026-11-26T21:05:00Z', is_anonymous: false };
    expect(eligibleMember(user)).toBe(true);
    expect(eligibleMember({ ...user, email_confirmed_at: '' })).toBe(false);
    expect(eligibleMember({ ...user, is_anonymous: true })).toBe(false);
    expect(eligibleMember({ ...user, email: '' })).toBe(false);
  });
  it('does not send retroactive welcome or founder announcements', () => {
    expect(isNewMemberEvent('2026-11-25T00:00:00Z', '2026-11-26T21:00:00Z')).toBe(false);
    expect(isNewMemberEvent('2026-11-26T21:00:00Z', '2026-11-26T21:00:00Z')).toBe(true);
    expect(isNewMemberEvent('invalid', '2026-11-26T21:00:00Z')).toBe(false);
  });
  it('uses one stable key per member and email type across retries', () => {
    expect(memberEmailKey('welcome-member', 'member-1')).toBe('welcome-member:member-1');
    expect(memberEmailKey('welcome-member', 'member-1')).not.toBe(memberEmailKey('founding-member', 'member-1'));
    expect(memberEmailKey('welcome-member', 'member-1')).not.toBe(memberEmailKey('welcome-member', 'member-2'));
  });
  it('preserves founder numbering 001–050 without inventing invalid numbers', () => {
    expect(formatFounderNumber(1)).toBe('001');
    expect(formatFounderNumber(7)).toBe('007');
    expect(formatFounderNumber(50)).toBe('050');
    for (const value of [0, 51, 1.5, undefined, '7']) expect(formatFounderNumber(value)).toBeNull();
  });
});