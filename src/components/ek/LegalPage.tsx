import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Brand } from "@/components/ek/Brand";

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="font-display text-xl text-night-text">{title}</h2>
      <div className="space-y-2 text-sm leading-relaxed text-night-text/80">{children}</div>
    </section>
  );
}

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="landing-night min-h-screen bg-night text-night-text">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-6 py-6">
        <Link to="/" aria-label="Forge & Ink home"><Brand /></Link>
        <nav className="flex items-center gap-4 text-sm text-night-text/80"><Link to="/" className="hover:text-starlight">Home</Link><Link to="/pricing" className="hover:text-starlight">Pricing</Link><Link to="/roadmap" className="hidden hover:text-starlight sm:inline">Roadmap</Link><Link to="/auth" className="hover:text-starlight">Sign in</Link></nav>
      </header>
      <main className="mx-auto max-w-3xl space-y-8 px-6 pb-20 pt-6">
        <div>
          <h1 className="font-display text-4xl">{title}</h1>
          <p className="mt-2 text-xs text-night-muted">Last updated: {updated}</p>
        </div>
        {children}
        <nav aria-label="Legal" className="flex flex-wrap gap-x-6 gap-y-2 border-t border-night-border pt-6 text-xs text-night-muted">
          <Link to="/updates" className="hover:text-starlight">What's new</Link>
          <Link to="/terms" className="hover:text-starlight">Terms &amp; Conditions</Link>
          <Link to="/refund" className="hover:text-starlight">Refund Policy</Link>
          <Link to="/privacy" className="hover:text-starlight">Privacy Notice</Link>
        </nav>
      </main>
    </div>
  );
}
