import { AuthMessage } from './auth-message';
interface SignupEmailProps { siteName: string; siteUrl: string; recipient: string; confirmationUrl: string }
export const SignupEmail = ({ siteName = 'Forge & Ink', recipient, confirmationUrl }: SignupEmailProps) => (
  <AuthMessage preview={`Confirm your email to start creating in ${siteName}.`} title="Your story starts here."
    message={<>Thank you for joining {siteName}. Confirm your email address{recipient ? <> (<strong>{recipient}</strong>)</> : null} to finish setting up your account.</>}
    action="Confirm my email" confirmationUrl={confirmationUrl}
    safety="If you didn’t create this account, you can safely ignore this email." />
);
export default SignupEmail;
