import { AuthMessage } from './auth-message';
interface RecoveryEmailProps { siteName: string; confirmationUrl: string }
export const RecoveryEmail = ({ siteName = 'Forge & Ink', confirmationUrl }: RecoveryEmailProps) => (
  <AuthMessage preview={`Reset the password for your ${siteName} account.`} title="Choose a new password."
    message={<>We received a request to reset your {siteName} password. Use the secure link below to choose a new one.</>}
    action="Reset my password" confirmationUrl={confirmationUrl}
    safety="If you didn’t request this, you can safely ignore this email. Your password will stay unchanged." />
);
export default RecoveryEmail;
