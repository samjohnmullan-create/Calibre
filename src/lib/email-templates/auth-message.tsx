import { Button, Heading, Section, Text } from '@react-email/components';
import type { ReactNode } from 'react';
import { EmailFrame, emailStyles as s } from './brand';

export function AuthMessage({ preview, title, message, action, confirmationUrl, safety, children }: {
  preview: string; title: string; message: ReactNode; action?: string;
  confirmationUrl?: string; safety: string; children?: ReactNode;
}) {
  return <EmailFrame preview={preview} reason="An account-security email from Forge & Ink.">
    <Text style={s.eyebrow}>YOUR FORGE & INK ACCOUNT</Text>
    <Heading style={s.title}>{title}</Heading>
    <Text style={s.text}>{message}</Text>
    {children}
    {action && confirmationUrl && <Section style={{ margin: '28px 0' }}><Button href={confirmationUrl} style={s.button}>{action}</Button></Section>}
    <Text style={s.small}>{safety}</Text>
  </EmailFrame>;
}