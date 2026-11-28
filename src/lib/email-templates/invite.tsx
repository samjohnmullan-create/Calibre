import { AuthMessage } from './auth-message';
interface InviteEmailProps { siteName: string; siteUrl: string; confirmationUrl: string }
export const InviteEmail = ({ siteName = 'Forge & Ink', confirmationUrl }: InviteEmailProps) => (
  <AuthMessage preview={`You’ve been invited to create an account with ${siteName}.`} title="An invitation to the forge."
    message={<>You’ve been invited to join {siteName}. Accept the invitation below to create your account.</>}
    action="Accept invitation" confirmationUrl={confirmationUrl}
    safety="If you weren’t expecting this invitation, you can safely ignore this email." />
);
export default InviteEmail;
