import { useEffect } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { sendMemberEmails } from '@/lib/ek/member-emails.functions';

export function MemberEmails() {
  const send = useServerFn(sendMemberEmails);
  useEffect(() => {
    // Separate from navigation: email failure never prevents entering a world.
    void send().catch(() => console.warn('Member email could not be sent; it will retry on your next visit.'));
  }, [send]);
  return null;
}