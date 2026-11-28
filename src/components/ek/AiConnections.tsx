import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Eye, EyeOff, Unplug, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Status = "checking" | "ready" | "unreachable";

function claudeCommand(url: string) {
  return `claude mcp add --scope user --transport http forge-and-ink '${url.replace(/'/g, "'\\''")}'`;
}

export function AiConnections() {
  const [url, setUrl] = useState("https://forgeandink.com/mcp");
  const [status, setStatus] = useState<Status>("checking");
  useEffect(() => {
    const u = new URL("/mcp", window.location.origin).toString();
    setUrl(u);
    // Only checks that the sign-in protected service answers; it can't see which assistants you've connected.
    fetch(u, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: "{}" })
      .then((r) => setStatus(r.status === 401 || r.ok ? "ready" : "unreachable"))
      .catch(() => setStatus("unreachable"));
  }, []);
  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); toast.success(`${what} copied`); } catch { toast.error("Couldn't copy — select it instead"); }
  }
  const claudeLink = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent("Forge & Ink")}&connectorUrl=${encodeURIComponent(url)}`;
  const step = "list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground";

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Connect an AI assistant</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          You can let ChatGPT, Claude or another AI assistant read your worlds, so you can ask it things like
          "who rules Brindle?" or "which characters never appear in my book?". This uses MCP, a standard way for
          assistants to plug into apps. You sign in once and approve; the assistant then reads with your permissions.
        </p>
      </div>

      <div className="space-y-2 rounded-md border bg-card/60 p-3">
        <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Connection address</div>
        <div className="flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 break-all text-sm">{url}</code>
          <Button size="sm" variant="outline" onClick={() => copy(url, "Address")}><Copy className="mr-1 h-4 w-4" />Copy</Button>
        </div>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
          {status === "checking" && <><Loader2 className="h-3.5 w-3.5 animate-spin" />Checking the connection service…</>}
          {status === "ready" && <><Check className="h-3.5 w-3.5 text-primary" />Connection service is online and asking for sign-in. This doesn't show whether an assistant is connected.</>}
          {status === "unreachable" && <>The connection service didn't answer from here. If you're in the preview, try the published site.</>}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-md border bg-card/60 p-3">
          <h3 className="mb-1 flex items-center gap-1.5 font-medium"><Eye className="h-4 w-4" />What it can read</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Worlds you own or were invited to</li>
            <li>Lore entries, categories, tags and relationships</li>
            <li>Map names, scales, nesting and placed markers</li>
            <li>Calendars, eras and timeline events</li>
            <li>Your books, chapter outlines and chapter text</li>
          </ul>
        </div>
        <div className="rounded-md border bg-card/60 p-3">
          <h3 className="mb-1 flex items-center gap-1.5 font-medium"><EyeOff className="h-4 w-4" />What stays private</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Other people's worlds you haven't been invited to</li>
            <li>Sections and markers hidden from your role</li>
            <li>Hidden sections inside entries and chapters</li>
            <li>File locations and artwork for regular accounts</li>
            <li>Your password, payments and coins</li>
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Regular accounts are read-only. Administrators can create and edit lore, relationships, map details, books, chapters, calendars and events in worlds they own. They can also view and upload PNG, JPEG or WebP images up to 4 MB. Existing map images must be replaced in Forge &amp; Ink to protect their placement and scale. No assistant can delete content, generate Spark artwork or spend coins.</p>
        </div>
      </div>

      <Tabs defaultValue="chatgpt">
        <TabsList className="flex h-auto w-full flex-wrap justify-start">
          <TabsTrigger value="chatgpt">ChatGPT</TabsTrigger>
          <TabsTrigger value="claude">Claude</TabsTrigger>
          <TabsTrigger value="code">Claude Code</TabsTrigger>
          <TabsTrigger value="other">Other</TabsTrigger>
        </TabsList>
        <TabsContent value="chatgpt" className="space-y-3 rounded-md border bg-card/60 p-3">
          <ol className={step}>
            <li>In ChatGPT open <a className="underline" href="https://chatgpt.com/#settings/Connectors/Advanced" target="_blank" rel="noreferrer">Settings → Apps → Advanced</a> and turn on Developer mode. If you can't, ask your ChatGPT admin.</li>
            <li>Open the <a className="underline" href="https://chatgpt.com/plugins#settings/Connectors?create-connector=true&redirectAfter=%2Fplugins" target="_blank" rel="noreferrer">New app dialog</a>.</li>
            <li>Name it "Forge & Ink" and paste the address above.</li>
            <li>Tick "I understand and want to continue" (ChatGPT shows this for every custom app) and press Create.</li>
            <li>Sign in to Forge & Ink when asked and press Approve.</li>
            <li>In a chat, turn on Forge & Ink from the + menu and ask about your world.</li>
          </ol>
          <p className="text-xs text-muted-foreground"><strong>After updates:</strong> open ChatGPT's apps page, choose Forge & Ink and press Refresh under Information.</p>
        </TabsContent>
        <TabsContent value="claude" className="space-y-3 rounded-md border bg-card/60 p-3">
          <Button asChild size="sm"><a href={claudeLink} target="_blank" rel="noreferrer"><ExternalLink className="mr-1 h-4 w-4" />Open Claude with this filled in</a></Button>
          <ol className={step}>
            <li>Check the name and address, then press Add.</li>
            <li>If the form doesn't open, go to Claude's Connectors page, choose "Add custom connector" and paste the address above.</li>
            <li>Press Connect, sign in to Forge & Ink and press Approve.</li>
            <li>Turn the connector on from the chat's tools menu and ask about your world.</li>
          </ol>
          <p className="text-xs text-muted-foreground"><strong>After updates:</strong> open Connectors, select Forge & Ink and refresh its tools.</p>
        </TabsContent>
        <TabsContent value="code" className="space-y-3 rounded-md border bg-card/60 p-3">
          <p className="text-sm text-muted-foreground">Run this once in a terminal:</p>
          <div className="flex flex-wrap items-center gap-2 rounded-md border bg-background/60 p-2">
            <code className="min-w-0 flex-1 break-all text-xs">{claudeCommand(url)}</code>
            <Button size="sm" variant="outline" onClick={() => copy(claudeCommand(url), "Command")}><Copy className="mr-1 h-4 w-4" />Copy</Button>
          </div>
          <ol className={step}>
            <li>Start Claude Code and type <code>/mcp</code>.</li>
            <li>Choose forge-and-ink and sign in when asked.</li>
          </ol>
          <p className="text-xs text-muted-foreground"><strong>After updates:</strong> start a new Claude Code session.</p>
        </TabsContent>
        <TabsContent value="other" className="space-y-3 rounded-md border bg-card/60 p-3">
          <ol className={step}>
            <li>Open the assistant's connector or MCP server settings.</li>
            <li>Add a remote MCP server named "Forge & Ink" with the address above.</li>
            <li>Sign in to Forge & Ink when asked and press Approve.</li>
            <li>Turn the connection on and ask about your world.</li>
          </ol>
          <p className="text-xs text-muted-foreground"><strong>After updates:</strong> refresh or reconnect the server in its settings.</p>
        </TabsContent>
      </Tabs>

      <div className="rounded-md border bg-card/60 p-3">
        <h3 className="mb-1 flex items-center gap-1.5 font-medium"><Unplug className="h-4 w-4" />Disconnecting</h3>
        <p className="text-sm text-muted-foreground">
          Remove Forge & Ink from the assistant: in ChatGPT, Settings → Apps → Forge & Ink → Delete; in Claude, Settings → Connectors → Forge & Ink → Remove;
          in Claude Code run <code className="break-all">claude mcp remove forge-and-ink</code>. Signing out of Forge & Ink doesn't disconnect it, so remove it there.
        </p>
      </div>
    </section>
  );
}
