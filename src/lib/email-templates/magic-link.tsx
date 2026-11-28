import { AuthMessage } from './auth-message';
interface MagicLinkEmailProps { siteName: string; confirmationUrl: string }
export const MagicLinkEmail = ({ siteName = 'Forge & Ink', confirmationUrl }: MagicLinkEmailProps) => (
  <AuthMessage preview={`Your secure sign-in link for ${siteName}.`} title="Back to your stories."
    message={<>Use the button below to sign in to {siteName}. This link is temporary and should not be shared.</>}
    action="Sign in" confirmationUrl={confirmationUrl}
    safety="If you didn’t request this sign-in link, you can safely ignore this email." />
);
export default MagicLinkEmail;
