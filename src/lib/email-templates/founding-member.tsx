import { Button, Heading, Link, Section, Text } from '@react-email/components';
import type { TemplateEntry } from './registry';
import { EmailFrame, emailStyles as s, siteUrl } from './brand';

export function formatFounderNumber(value: unknown): string | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 50
    ? String(value).padStart(3, '0') : null;
}
interface Props { name?: string; founderNumber?: number }
export function FoundingMemberEmail({ name, founderNumber }: Props) {
  const number = formatFounderNumber(founderNumber);
  return <EmailFrame preview={number ? `Your permanent place: Founder #${number}. Thank you for being here at the beginning.` : 'Welcome to The First Flame. Thank you for being here at the beginning.'} reason="You’re receiving this confirmation because you claimed a First Flame founding membership.">
    <Text style={s.eyebrow}>THE FIRST FLAME</Text>
    <Heading style={s.title}>{number ? `Founder #${number}` : 'A founding storyteller.'}</Heading>
    <Text style={s.text}>{name?.trim() ? `Hi ${name.trim()},` : 'Hi storyteller,'}</Text>
    <Text style={s.text}>You’re one of Forge & Ink’s first 50 founding members. {number ? <>Your permanent number is <strong>#{number}</strong>, and your First Flame badge is now part of your account.</> : 'Your First Flame badge is now part of your account.'}</Text>
    <Text style={s.text}>Thank you for taking a chance on something early. I’m building Forge & Ink for storytellers like you—not just as a set of tools, but as a community where people feel welcome, supported, and heard. Your support means a great deal, and being here at the beginning helps shape what we become.</Text>
    <Heading as="h2" style={{ ...s.title, fontSize: '23px', lineHeight: '30px', margin: '28px 0 12px' }}>What would make it feel like home?</Heading>
    <Text style={s.text}>If there’s one tool you wish you had, or one thing that got in your way, reply and tell me. Replies come directly to me, and every piece of feedback is taken seriously. Small frustrations count just as much as big ideas, and knowing what you enjoy matters too. I can’t promise every suggestion will become a feature, but your voice matters in shaping Forge & Ink.</Text>
    <Text style={s.text}>You can also send feedback from your account menu or the bottom of your world sidebar. The <Link href={`${siteUrl}/roadmap`} style={s.link}>public roadmap</Link> shows where Forge & Ink is heading.</Text>
    <Section style={{ margin: '28px 0' }}><Button href={`${siteUrl}/projects`} style={s.button}>Return to your worlds</Button></Section>
    <Text style={s.text}>Thanks for helping shape the forge,<br /><strong>Sam</strong><br />Creator of Forge & Ink</Text>
  </EmailFrame>;
}
export const template = {
  component: FoundingMemberEmail,
  subject: (data: Record<string, unknown>) => {
    const number = formatFounderNumber(data['founderNumber']);
    return number ? `You are Founder #${number} — The First Flame` : 'Welcome to The First Flame — Forge & Ink';
  },
  displayName: 'Founding member confirmation',
  previewData: { name: 'Alex', founderNumber: 7 },
} satisfies TemplateEntry;