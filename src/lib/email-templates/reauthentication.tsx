import { Text } from '@react-email/components';
import { AuthMessage } from './auth-message';
import { emailStyles as s } from './brand';
interface ReauthenticationEmailProps { token: string }
export const ReauthenticationEmail = ({ token }: ReauthenticationEmailProps) => (
  <AuthMessage preview="Your temporary Forge & Ink security code." title="Confirm it’s you."
    message="Enter this code in Forge & Ink to confirm your identity. Never share it with anyone."
    safety="This code is temporary. If you didn’t request it, you can safely ignore this email.">
    <Text style={{ ...s.text, fontFamily: 'Courier New, monospace', fontSize: '32px', fontWeight: 700, margin: '28px 0', overflowWrap: 'anywhere' }}>{token}</Text>
  </AuthMessage>
);
export default ReauthenticationEmail;
