import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

// No recipient, template, badge number or identity is accepted from the browser.
export const sendMemberEmails = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { memberEmailConfig, eligibleMember, isNewMemberEvent, memberEmailKey } = await import('@/lib/email-templates/member-policy');
    if (!memberEmailConfig.replyTo) return { status: 'awaiting_reply_address' as const };
    const { data: { user }, error } = await context.supabase.auth.getUser();
    if (error || !user || user.id !== context.userId || !eligibleMember(user)) return { status: 'ineligible' as const };
    const { data: profile, error: profileError } = await context.supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle();
    if (profileError) throw new Error('Could not prepare your member email.');
    const { data: founder, error: founderError } = await context.supabase.from('founding_members').select('founder_number, claimed_at').eq('user_id', user.id).maybeSingle();
    if (founderError) throw new Error('Could not check your founding membership.');
    const { sendTemplateEmail } = await import('@/lib/email-templates/send-email');
    const name = profile?.display_name?.trim() || undefined;
    if (isNewMemberEvent(user.created_at, memberEmailConfig.enabledAfter)) {
      // Ensure the promised existing welcome grant has succeeded before the email.
      const { error: welcomeError } = await context.supabase.rpc('claim_welcome');
      if (welcomeError) throw new Error('Could not confirm your welcome coins.');
      await sendTemplateEmail('welcome-member', user.email ?? '', {
        templateData: { name }, replyTo: memberEmailConfig.replyTo,
        idempotencyKey: memberEmailKey('welcome-member', user.id),
      });
    }
    if (founder && isNewMemberEvent(founder.claimed_at, memberEmailConfig.enabledAfter)) {
      await sendTemplateEmail('founding-member', user.email ?? '', {
        templateData: { name, founderNumber: founder.founder_number }, replyTo: memberEmailConfig.replyTo,
        idempotencyKey: memberEmailKey('founding-member', user.id),
      });
    }
    return { status: 'processed' as const };
  });