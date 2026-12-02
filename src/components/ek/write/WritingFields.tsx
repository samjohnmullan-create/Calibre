import {
  createContext,
  useContext,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Input as PlainInput } from "@/components/ui/input";
import { Textarea as PlainTextarea } from "@/components/ui/textarea";
import { LoreLinkPicker, type LoreLinkPickerHandle } from "../LoreLinkPicker";
import { loreLinkChoices, type LinkEntry } from "@/lib/ek/lore-linking";
import { writingLinks, writingToken } from "@/lib/ek/writing-links";

export const WritingLore = createContext({ projectId: "", entries: [] as LinkEntry[] });

export function LinkedWriting({ text, linksOnly = false }: { text: string; linksOnly?: boolean }) {
  const { entries, projectId } = useContext(WritingLore);
  const parts: ReactNode[] = [];
  let end = 0;
  for (const link of writingLinks(text)) {
    if (!linksOnly) parts.push(text.slice(end, link.start));
    const entry = entries.find((e) => e.id === link.id);
    if (entry)
      parts.push(
        <a
          key={link.start}
          className="mr-1 text-primary underline"
          href={`/p/${projectId}/lore/${entry.id}`}
        >
          @{entry.name}
        </a>,
      );
    else if (!linksOnly) parts.push(link.label);
    end = link.end;
  }
  if (!linksOnly) parts.push(text.slice(end));
  return <>{parts}</>;
}

type Field = HTMLInputElement | HTMLTextAreaElement;
function useWritingField(initial: string) {
  const { entries } = useContext(WritingLore);
  const picker = useRef<LoreLinkPickerHandle>(null);
  const [target, setTarget] = useState<{
    el: Field;
    start: number;
    end: number;
    query: string;
  } | null>(null);
  const [text, setText] = useState(initial);
  function inspect(el: Field) {
    setText(el.value);
    const end = el.selectionStart ?? 0;
    const match = /(?:^|\s)@([^@\[\]\n]{0,80})$/.exec(el.value.slice(0, end));
    setTarget(
      match && end === el.selectionEnd && !el.readOnly
        ? { el, end, start: end - match[1].length - 1, query: match[1] }
        : null,
    );
  }
  const menu = target && (
    <div className="absolute z-50" onMouseDown={(e) => e.preventDefault()}>
      <LoreLinkPicker
        ref={picker}
        items={loreLinkChoices(entries, target.query).filter((c) => c.kind === "entry")}
        onChoose={(choice) => {
          if (choice.kind !== "entry") return;
          const { el, start, end } = target;
          const token = writingToken(choice.entry) + " ";
          if (
            el.hasAttribute("maxlength") &&
            el.maxLength >= 0 &&
            el.value.length - (end - start) + token.length > el.maxLength
          )
            return;
          el.setRangeText(token, start, end, "end");
          el.dispatchEvent(new Event("input", { bubbles: true }));
          setText(el.value);
          setTarget(null);
          el.focus();
        }}
      />
    </div>
  );
  return {
    text,
    menu,
    inspect,
    close: () => setTarget(null),
    key(e: React.KeyboardEvent) {
      if (!target) return;
      if (e.key === "Escape" || picker.current?.onKeyDown(e.nativeEvent)) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape") setTarget(null);
      }
    },
  };
}

export function Textarea(p: ComponentProps<"textarea">) {
  const f = useWritingField(String(p.value ?? p.defaultValue ?? ""));
  return (
    <span className="relative block">
      <PlainTextarea
        {...p}
        onSelect={(e) => f.inspect(e.currentTarget)}
        onChange={(e) => {
          f.inspect(e.currentTarget);
          p.onChange?.(e);
        }}
        onBlur={(e) => {
          f.close();
          p.onBlur?.(e);
        }}
        onKeyDown={(e) => {
          f.key(e);
          if (!e.defaultPrevented) p.onKeyDown?.(e);
        }}
      />
      {f.menu}
      <LinkedWriting text={String(p.value ?? f.text)} linksOnly />
    </span>
  );
}

export function Input(p: ComponentProps<"input">) {
  const f = useWritingField(String(p.value ?? p.defaultValue ?? ""));
  if (p.inputMode === "numeric" || (p.type && p.type !== "text")) return <PlainInput {...p} />;
  return (
    <span className="relative block">
      <PlainInput
        {...p}
        onSelect={(e) => f.inspect(e.currentTarget)}
        onChange={(e) => {
          f.inspect(e.currentTarget);
          p.onChange?.(e);
        }}
        onBlur={(e) => {
          f.close();
          p.onBlur?.(e);
        }}
        onKeyDown={(e) => {
          f.key(e);
          if (!e.defaultPrevented) p.onKeyDown?.(e);
        }}
      />
      {f.menu}
      <LinkedWriting text={String(p.value ?? f.text)} linksOnly />
    </span>
  );
}
