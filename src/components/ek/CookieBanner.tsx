import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { needsAnswer, onConsentChange, readChoice, saveChoices, type Purpose } from "@/lib/consent";
import { startGoogleAds } from "@/lib/google-ads";

const PURPOSES: Purpose[] = ["analytics", "advertising"];
export const OPEN_COOKIE_SETTINGS = "ek:cookie-settings";

export function openCookieSettings() { window.dispatchEvent(new Event(OPEN_COOKIE_SETTINGS)); }

export function CookieBanner() {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const [sw, setSw] = useState({ analytics: false, advertising: false });
  const ref = useRef<HTMLDivElement>(null);
  const gpc = typeof navigator !== "undefined" && (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

  useEffect(() => {
    const stop = startGoogleAds();
    void needsAnswer(PURPOSES).then((n) => n && setOpen(true));
    const off = onConsentChange(() => setOpen(false));
    const show = () => {
      setSw({ analytics: readChoice("analytics") === "granted", advertising: readChoice("advertising") === "granted" });
      setSettings(true); setOpen(true);
    };
    window.addEventListener(OPEN_COOKIE_SETTINGS, show);
    return () => { stop(); off(); window.removeEventListener(OPEN_COOKIE_SETTINGS, show); };
  }, []);
  useEffect(() => { if (open) ref.current?.focus(); }, [open, settings]);
  if (!open) return null;

  const all = (c: "granted" | "denied") => { saveChoices({ analytics: c, advertising: c }); setOpen(false); setSettings(false); };
  return <div ref={ref} tabIndex={-1} role="region" aria-label="Cookie choices"
    className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-lg rounded-lg border border-border bg-card p-4 text-card-foreground shadow-lg outline-hidden pb-[max(1rem,env(safe-area-inset-bottom))]">
    {!settings ? <>
      <p className="text-sm leading-relaxed">We count visits without cookies. If you accept, we also measure clicks and use advertising cookies to see whether our ads bring people here. <Link to="/privacy" className="underline">Privacy policy</Link></p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={() => all("denied")}>Reject all</Button>
        <Button variant="outline" onClick={() => all("granted")}>Accept all</Button>
      </div>
      <Button variant="link" size="sm" className="mt-1 px-0" onClick={() => setSettings(true)}>Cookie settings</Button>
    </> : <>
      <h2 className="font-display text-lg">Cookie settings</h2>
      {gpc ? <p className="mt-1 text-xs text-muted-foreground">Your browser's privacy signal is on, so optional tracking stays off.</p> : null}
      <div className="mt-3 space-y-3 text-sm">
        <div className="flex items-center justify-between gap-3"><span><strong>Necessary</strong> — keeps you signed in</span><span className="text-xs text-muted-foreground">Always on</span></div>
        <label className="flex items-center justify-between gap-3"><span><strong>Analytics</strong>, provided by Lovable — clicks and actions</span>
          <Switch disabled={gpc} checked={!gpc && sw.analytics} onCheckedChange={(v) => setSw((s) => ({ ...s, analytics: v }))} /></label>
        <label className="flex items-center justify-between gap-3"><span><strong>Advertising</strong>, provided by Google — measures ad results</span>
          <Switch disabled={gpc} checked={!gpc && sw.advertising} onCheckedChange={(v) => setSw((s) => ({ ...s, advertising: v }))} /></label>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => { setOpen(false); setSettings(false); }}>Close</Button>
        <Button onClick={() => { saveChoices({ analytics: sw.analytics ? "granted" : "denied", advertising: sw.advertising ? "granted" : "denied" }); setOpen(false); setSettings(false); }}>Save</Button>
      </div>
    </>}
  </div>;
}
