import { Button, Heading, Section, Text } from '@react-email/components';
import type { TemplateEntry } from './registry';
import { EmailFrame, emailStyles as s, siteUrl } from './brand';

interface Props { name?: string }
export function WelcomeMemberEmail({ name }: Props) {
  return <EmailFrame preview="Thank you for joining. Your stories have a home here." reason="You’re receiving this welcome because you created a Forge & Ink account.">
    <Text style={s.eyebrow}>A NOTE FROM SAM</Text>
    <Heading style={s.title}>Welcome to the forge.</Heading>
    <Text style={s.text}>{name?.trim() ? `Hi ${name.trim()},` : 'Hi storyteller,'}</Text>
    <Text style={s.text}>Thank you for joining Forge & Ink. Whether you’re building a world for a novel, a D&D campaign, or a story all your own, I’m glad you’re here.</Text>
    <Text style={s.text}>Your account comes with <strong>50 welcome Spark coins</strong>. Start wherever inspiration takes you: a character in Lore, a chapter in the Writing Studio, or an uploaded map in the Atlas.</Text>
    <Section style={{ margin: '28px 0' }}><Button href={`${siteUrl}/projects`} style={s.button}>Open Forge & Ink</Button></Section>
    <Text style={s.text}>You’ll also find The First Flame on your dashboard. If a place is available, you can choose to claim one of the 50 founding member numbers.</Text>
    <Heading as="h2" style={{ ...s.title, fontSize: '23px', lineHeight: '30px', margin: '28px 0 12px' }}>What are you creating?</Heading>
    <Text style={s.text}>Forge & Ink is about more than tools: I want to build a community where storytellers feel welcome, supported, and heard. Your support means a great deal, especially while we’re finding our feet.</Text>
    <Text style={s.text}>Reply and tell me a little about your world. If anything feels confusing, broken, or missing, I’d love to hear that too. Every piece of feedback is taken seriously, whether it’s a small frustration, a big idea, or something you’re enjoying. I can’t promise every suggestion will become a feature, but your voice matters in shaping Forge & Ink.</Text>
    <Text style={s.text}>Replies come directly to me. You can also send feedback from your account menu or your world sidebar—whichever feels easiest.</Text>
    <Text style={s.text}>Thank you for being here,<br /><strong>Sam</strong><br />Creator of Forge & Ink</Text>
  </EmailFrame>;
}
export const template = {
  component: WelcomeMemberEmail,
  subject: 'Welcome to Forge & Ink — a note from Sam',
  displayName: 'Member welcome',
  previewData: { name: 'Alex' },
} satisfies TemplateEntry;