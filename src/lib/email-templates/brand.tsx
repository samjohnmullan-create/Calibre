import { Body, Container, Head, Html, Img, Preview, Section, Text, Link } from '@react-email/components';
import type { CSSProperties, ReactNode } from 'react';
import logo from '@/assets/brand/forge-and-ink-email-light.png.asset.json';

export const siteUrl = 'https://forgeandink.com';
// Email clients cannot load the workspace stylesheet; use a small shared email palette.
export const emailColors = {
  paper: '#ffffff', basalt: '#111418', ink: '#efedeb', muted: '#b5b8be', crimson: '#f16f70', action: '#bd303d', line: '#343941',
};
export const emailStyles: Record<string, CSSProperties> = {
  body: { backgroundColor: emailColors.paper, color: emailColors.ink, fontFamily: 'Arial, Helvetica, sans-serif', margin: 0 },
  container: { maxWidth: '560px', padding: '32px 24px', backgroundColor: emailColors.basalt, color: emailColors.ink },
  header: { borderBottom: `3px solid ${emailColors.crimson}`, paddingBottom: '24px', marginBottom: '32px' },
  title: { fontFamily: 'Georgia, Times New Roman, serif', fontSize: '32px', lineHeight: '40px', fontWeight: 400, margin: '12px 0 24px' },
  text: { fontSize: '16px', lineHeight: '26px', margin: '0 0 20px' },
  eyebrow: { color: emailColors.crimson, fontSize: '12px', fontWeight: 700, margin: '0 0 8px' },
  button: { backgroundColor: emailColors.action, color: emailColors.paper, padding: '14px 22px', borderRadius: '4px', fontSize: '15px', fontWeight: 700, textDecoration: 'none' },
  link: { color: emailColors.crimson, textDecoration: 'underline' },
  footer: { borderTop: `1px solid ${emailColors.line}`, marginTop: '32px', paddingTop: '20px' },
  small: { color: emailColors.muted, fontSize: '13px', lineHeight: '21px', margin: '0 0 12px' },
};

export function EmailFrame({ preview, reason, children }: { preview: string; reason: string; children: ReactNode }) {
  return <Html lang="en" dir="ltr">
    <Head />
    <Preview>{preview}</Preview>
    <Body style={emailStyles.body}>
      <Container style={emailStyles.container}>
        <Section style={emailStyles.header}>
          <Img src={`${siteUrl}${logo.url}`} width="220" alt="Forge & Ink" style={{ width: '220px', maxWidth: '100%', height: 'auto' }} />
        </Section>
        {children}
        <Section style={emailStyles.footer}>
          <Text style={emailStyles.small}>{reason}</Text>
          <Text style={emailStyles.small}><Link href={siteUrl} style={emailStyles.link}>Forge & Ink</Link> · <Link href={`${siteUrl}/privacy`} style={emailStyles.link}>Privacy</Link></Text>
        </Section>
      </Container>
    </Body>
  </Html>;
}