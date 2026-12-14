import { Node, mergeAttributes, useEditor, useEditorState, EditorContent, ReactRenderer, type Editor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Mention from "@tiptap/extension-mention";
import Placeholder from "@tiptap/extension-placeholder";
import { exitSuggestion } from "@tiptap/suggestion";
import { PluginKey } from "@tiptap/pm/state";
import { useEffect, useRef, useState } from "react";
import { Bold, Italic, Heading2, List, Quote, Minus, AtSign, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { LoreEntry } from "@/lib/ek/api";
import { loreLinkChoices, type LinkChoice } from "@/lib/ek/lore-linking";
import { LoreLinkPicker, type LoreLinkPickerHandle } from "./LoreLinkPicker";
import { CreateLinkedLore } from "./CreateLinkedLore";
import { MentionPreview } from "./MentionPreview";

/** Secret / spoiler block: kept in canon but blurred until hovered or edited. */
export const SecretBlock = Node.create({
  name: "secret", group: "block", content: "block+", defining: true,
  parseHTML: () => [{ tag: "div[data-secret]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-secret": "", class: "secret-block" }), 0],
});

const loreMentionKey = new PluginKey("loreMention");

function canShowLoreSuggestions(editor: Editor) {
  return editor.isEditable && editor.isFocused && editor.view.hasFocus() && editor.view.dom.getClientRects().length > 0;
}

export function extractMentions(doc: JSONContent | null | undefined): string[] {
  const ids = new Set<string>();
  const walk = (n?: JSONContent) => {
    if (!n) return;
    if (n.type === "mention" && n.attrs?.id) ids.add(String(n.attrs.id));
    n.content?.forEach(walk);
  };
  walk(doc ?? undefined);
  return [...ids];
}
export function extractText(doc: JSONContent | null | undefined, limit = 20000): string {
  const parts: string[] = [];
  const walk = (n?: JSONContent) => {
    if (!n) return;
    if (n.text) parts.push(n.text);
    if (n.type === "mention") parts.push(String(n.attrs?.label ?? ""));
    n.content?.forEach(walk);
    if (n.type === "paragraph" || n.type === "heading") parts.push("\n");
  };
  walk(doc ?? undefined);
  return parts.join("").slice(0, limit);
}

export function LoreEditor({ projectId, content, onChange, entries, onOpenMention, placeholder, readOnly = false, onEditorReady, onIllustrate }: {
  projectId: string;
  content: JSONContent | null; onChange: (doc: JSONContent) => void;
  entries: (Pick<LoreEntry, "id" | "name" | "type"> & Partial<Pick<LoreEntry,"properties">>)[]; onOpenMention: (id: string) => void; placeholder?: string;
  /** Reader mode: the same document rendered without the toolbar or editing. */
  readOnly?: boolean;
  onIllustrate?: () => void;
  onEditorReady?: (editor: NonNullable<ReturnType<typeof useEditor>> | null) => void;
}) {
  const entriesRef = useRef(entries); entriesRef.current = entries;
  const openRef = useRef(onOpenMention); openRef.current = onOpenMention;
  const changeRef = useRef(onChange); changeRef.current = onChange;
  const emittedContent = useRef<JSONContent | null>(null);
  const [hover, setHover] = useState<{ id: string; rect: DOMRect } | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [creating, setCreating] = useState<{ name: string; link: (attrs: { id: string; label: string }) => void } | null>(null);

  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editable: !readOnly,
    extensions: [
      StarterKit.configure({ link: false }),
      SecretBlock,
      Placeholder.configure({ placeholder: placeholder ?? "Start with a thought… type @ to link lore" }),
      Mention.configure({
        HTMLAttributes: { class: "mention" },
        renderText: ({ node }) => node.attrs.label,
        renderHTML: ({ node, options }) => ["span", { ...options.HTMLAttributes, "data-id": node.attrs.id }, `${node.attrs.label}`],
        suggestion: {
          pluginKey: loreMentionKey,
          allowSpaces: true,
          // Restoring saved @ text must not open a picker in an unfocused or collapsed editor.
          shouldShow: ({ editor }) => canShowLoreSuggestions(editor),
          items: ({ query }) => loreLinkChoices(entriesRef.current, query),
          render: () => {
            let popup: ReactRenderer<LoreLinkPickerHandle> | null = null;
            let visibilityObserver: MutationObserver | null = null;
            const place = (rect?: (() => DOMRect | null) | null) => {
              const r = rect?.(); const el = popup?.element; if (!r || !el) return;
              const width = el.getBoundingClientRect().width;
              const height = el.getBoundingClientRect().height;
              el.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`;
              el.style.top = `${Math.max(8, r.bottom + height + 6 > window.innerHeight ? r.top - height - 6 : r.bottom + 6)}px`;
            };
            const dispose = () => {
              visibilityObserver?.disconnect(); visibilityObserver = null;
              popup?.element.remove(); popup?.destroy(); popup = null;
            };
            return {
              onStart: (p) => {
                popup = new ReactRenderer(LoreLinkPicker, { editor: p.editor, props: {
                  items: p.items, onChoose: (choice: LinkChoice) => {
                    if (choice.kind === "entry") p.command({ id: choice.entry.id, label: choice.entry.name });
                    else { setCreating({ name: choice.name, link: p.command }); exitSuggestion(p.editor.view, loreMentionKey); }
                  },
                } });
                popup.element.className = "fixed z-[100]";
                document.body.appendChild(popup.element); place(p.clientRect);
                // Page switches and native disclosures can hide a mounted editor without a blur transaction.
                // Watch only its ancestors while the picker is open; rechecking visibility leaves drafts and undo intact.
                visibilityObserver = new MutationObserver(() => {
                  if (!p.editor.isDestroyed && loreMentionKey.getState(p.editor.state)?.active && !canShowLoreSuggestions(p.editor)) {
                    p.editor.view.dispatch(p.editor.state.tr.setMeta("addToHistory", false));
                  }
                });
                for (let ancestor: HTMLElement | null = p.editor.view.dom; ancestor; ancestor = ancestor.parentElement) {
                  visibilityObserver.observe(ancestor, { attributes: true, attributeFilter: ["hidden", "open", "class", "style", "contenteditable"] });
                }
              },
              onUpdate: (p) => {
                popup?.updateProps({ items: p.items, onChoose: (choice: LinkChoice) => {
                  if (choice.kind === "entry") p.command({ id: choice.entry.id, label: choice.entry.name });
                  else { setCreating({ name: choice.name, link: p.command }); exitSuggestion(p.editor.view, loreMentionKey); }
                } }); place(p.clientRect);
              },
              onKeyDown: ({ event, view }) => {
                if (event.key === "Escape") { exitSuggestion(view, loreMentionKey); return true; }
                return popup?.ref?.onKeyDown(event) ?? false;
              },
              onExit: dispose,
            };
          },
        },
      }),
    ],
    content: content ?? undefined,
    editorProps: {
      attributes: { class: readOnly ? "prose-lore" : "prose-lore min-h-[40vh]" },
      handleClickOn: (_v, _p, node) => {
        if (node.type.name === "mention") { openRef.current(node.attrs.id); return true; }
        return false;
      },
    },
    onUpdate: ({ editor }) => {
      const doc = editor.getJSON();
      emittedContent.current = doc;
      changeRef.current(doc);
    },
  });

  const selected = useEditorState({ editor, selector: ({ editor: e }) => ({ hasSelection: !!e && !e.state.selection.empty, bold: e?.isActive("bold"), italic: e?.isActive("italic"), heading: e?.isActive("heading", { level: 2 }), list: e?.isActive("bulletList"), quote: e?.isActive("blockquote"), secret: e?.isActive("secret") }) });
  useEffect(() => {
    // Local typing already updated the document; only compare external restores.
    if (content === emittedContent.current) return;
    if (editor && content && JSON.stringify(editor.getJSON()) !== JSON.stringify(content)) editor.commands.setContent(content, { emitUpdate: false });
  }, [editor, content]);
  useEffect(() => () => editor?.destroy(), [editor]);
  useEffect(() => { if (editor && editor.isEditable === readOnly) editor.setEditable(!readOnly, false); }, [editor, readOnly]);
  useEffect(() => { onEditorReady?.(editor); return () => onEditorReady?.(null); }, [editor, onEditorReady]);
  if (!editor) return <div className={readOnly ? "min-h-24" : "min-h-[40vh]"} />;
  const tools = [
    { label: "Bold", icon: Bold, active: selected?.bold, run: () => editor.chain().focus().toggleBold().run() },
    { label: "Italic", icon: Italic, active: selected?.italic, run: () => editor.chain().focus().toggleItalic().run() },
    { label: "Heading", icon: Heading2, active: selected?.heading, run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { label: "List", icon: List, active: selected?.list, run: () => editor.chain().focus().toggleBulletList().run() },
    { label: "Quote", icon: Quote, active: selected?.quote, run: () => editor.chain().focus().toggleBlockquote().run() },
    { label: "Secret / spoiler", icon: EyeOff, active: selected?.secret, run: () => (editor.isActive("secret") ? editor.chain().focus().lift("secret").run() : editor.chain().focus().wrapIn("secret").run()) },
    { label: "Divider", icon: Minus, run: () => editor.chain().focus().setHorizontalRule().run() },
    { label: "Link lore", icon: AtSign, run: () => editor.chain().focus().insertContent("@").run() },
  ];
  return (
    <div className="min-w-0">
      {!readOnly && <TooltipProvider><div className="sticky top-0 z-10 mb-3 flex min-w-0 gap-1 overflow-x-auto overscroll-x-contain border-y bg-background py-1 sm:mb-5" role="toolbar" aria-label="Text formatting">
        {onIllustrate && selected?.hasSelection && <Button type="button" variant="spark" className="min-h-11 shrink-0" onMouseDown={e=>e.preventDefault()} onClick={onIllustrate}>Illustrate selection</Button>}
        {tools.map(t => <Tooltip key={t.label}><TooltipTrigger asChild><Button type="button" variant="ghost" size="icon" aria-label={t.label} aria-pressed={t.active ?? false} className={cn("h-11 w-11 shrink-0 md:h-10 md:w-10", t.active ? "bg-accent text-accent-foreground" : "text-muted-foreground")} onClick={t.run}><t.icon /></Button></TooltipTrigger><TooltipContent>{t.label}</TooltipContent></Tooltip>)}
      </div></TooltipProvider>}
      <div onMouseOver={(e) => { const m = (e.target as HTMLElement).closest?.(".mention") as HTMLElement | null; if (m?.dataset.id) { clearTimeout(hideTimer.current); setHover({ id: m.dataset.id, rect: m.getBoundingClientRect() }); } }}
        onMouseOut={(e) => { if ((e.target as HTMLElement).closest?.(".mention")) { clearTimeout(hideTimer.current); hideTimer.current = setTimeout(() => setHover(null), 250); } }}>
        <EditorContent editor={editor} />
      </div>
      {hover && <MentionPreview projectId={projectId} entryId={hover.id} rect={hover.rect} onOpen={(id) => { setHover(null); openRef.current(id); }}
        onEnter={() => clearTimeout(hideTimer.current)} onLeave={() => setHover(null)} />}
      {creating && <CreateLinkedLore projectId={projectId} initialName={creating.name} entries={entries}
        onCancel={() => { setCreating(null); editor.commands.focus(); }}
        onLink={(entry) => { creating.link({ id: entry.id, label: entry.name }); setCreating(null); }} />}
    </div>
  );
}
