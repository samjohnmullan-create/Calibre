import { AuthMessage } from './auth-message';
interface EmailChangeEmailProps { siteName: string; oldEmail: string; email: string; newEmail: string; confirmationUrl: string }
// Preserve the original address across both recipients of secure email-change confirmation.
export const EmailChangeEmail = ({ siteName = 'Forge & Ink', oldEmail, newEmail, confirmationUrl }: EmailChangeEmailProps) => (
  <AuthMessage preview={`Confirm the email address change for ${siteName}.`} title="Confirm your new address."
    message={<>You requested to change your {siteName} email address{oldEmail && newEmail ? <> from <strong>{oldEmail}</strong> to <strong>{newEmail}</strong></> : null}. Confirm this change below.</>}
    action="Confirm email change" confirmationUrl={confirmationUrl}
    safety="If you didn’t request this change, do not confirm it. Sign in to Forge & Ink directly and secure your account." />
);
export default EmailChangeEmail;
