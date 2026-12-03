import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Input as PlainInput } from "@/components/ui/input";
import { Textarea as PlainTextarea } from "@/components/ui/textarea";
import { LoreLinkPicker, type LoreLinkPickerHandle } from "../LoreLinkPicker";
import { loreLinkChoices, type LinkEntry } from "@/lib/ek/lore-linking";
import { writingLinks } from "@/lib/ek/writing-links";
import { chooseWritingFieldLink, editWritingField, writingFieldView } from "@/lib/ek/writing-field-text";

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
        <a key={link.start} className="mr-1 break-words text-primary underline"
          href={`/p/${projectId}/lore/${entry.id}`}
          onClick={(e) => e.stopPropagation()}>
          @{entry.name}
        </a>,
      );
    else if (!linksOnly) parts.push("@" + link.label);
    end = link.end;
  }
  if (!linksOnly) parts.push(text.slice(end));
  return <>{parts}</>;
}

type Field = HTMLInputElement | HTMLTextAreaElement;
type ValueProps = {
  value?: string | number | readonly string[];
  defaultValue?: string | number | readonly string[];
  maxLength?: number;
  onValueChange?: (value: string) => void;
  onValueCommit?: (value: string) => void;
};

function useWritingField(p: ValueProps) {
  const { entries } = useContext(WritingLore);
  const picker = useRef<LoreLinkPickerHandle>(null);
  const field = useRef<Field | null>(null);
  const caret = useRef<number | null>(null);
  const [local, setLocal] = useState(String(p.defaultValue ?? ""));
  const canonical = p.value === undefined ? local : String(p.value);
  const current = useRef(canonical);
  current.current = canonical;
  const view = writingFieldView(canonical);
  const [target, setTarget] = useState<{ start: number; end: number; query: string } | null>(null);
  const [notice, setNotice] = useState("");
  useLayoutEffect(() => {
    if (caret.current !== null && field.current) {
      field.current.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
  });

  function inspect(el: Field, value = current.current) {
    const end = el.selectionStart ?? 0;
    const v = writingFieldView(value);
    const match = /(?:^|\s)@([^@\[\]\n]{0,80})$/.exec(v.text.slice(0, end));
    const start = match ? end - match[1].length - 1 : end;
    setTarget(
      match && end === el.selectionEnd && !el.readOnly && !el.disabled &&
      !v.links.some(link => start < link.end && end >= link.start)
        ? { end, start, query: match[1] }
        : null,
    );
  }

  function publish(value: string) {
    current.current = value;
    if (p.value === undefined) setLocal(value);
    p.onValueChange?.(value);
  }
  function allowed(value: string) {
    if (p.maxLength !== undefined && p.maxLength >= 0 && value.length > p.maxLength && value.length > current.current.length) {
      setNotice("This reference exceeds the field’s saved character limit.");
      return false;
    }
    setNotice("");
    return true;
  }

  function change(el: Field) {
    const next = editWritingField(current.current, el.value, el.selectionStart);
    if (!allowed(next)) { setTarget(null); return; }
    publish(next);
    inspect(el, next);
  }

  const menu = target && (
    <div className="absolute z-50 max-w-full" onMouseDown={(e) => e.preventDefault()}>
      <LoreLinkPicker ref={picker}
        items={loreLinkChoices(entries, target.query).filter(c => c.kind === "entry")}
        onChoose={choice => {
          if (choice.kind !== "entry" || field.current?.readOnly || field.current?.disabled) return;
          const next = chooseWritingFieldLink(current.current, target.start, target.end, choice.entry);
          if (!next || !allowed(next.value)) return;
          caret.current = next.caret;
          publish(next.value);
          setTarget(null);
          field.current?.focus();
        }} />
    </div>
  );

  return {
    canonical, value: view.text, field, menu, notice, inspect, change,
    commit: () => { setTarget(null); p.onValueCommit?.(current.current); },
    key(e: KeyboardEvent) {
      if (!target || e.nativeEvent.isComposing) return;
      if (e.key === "Escape" || picker.current?.onKeyDown(e.nativeEvent)) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape") setTarget(null);
      }
    },
  };
}

type TextareaProps = Omit<ComponentProps<"textarea">, "onChange" | "onBlur"> & ValueProps;
type InputProps = Omit<ComponentProps<"input">, "onChange" | "onBlur"> & ValueProps;

function FieldLinks({ value, notice }: { value: string; notice: string }) {
  return <>
    {writingLinks(value).length > 0 && <span className="mt-1 flex flex-wrap gap-1 text-xs"><LinkedWriting text={value} linksOnly /></span>}
    {notice && <span role="status" className="block text-xs text-destructive">{notice}</span>}
  </>;
}

export function Textarea(p: TextareaProps) {
  const { onValueChange, onValueCommit, value, defaultValue, ...native } = p;
  const f = useWritingField(p);
  return (
    <span className="relative block min-w-0">
      <PlainTextarea {...native} value={f.value} ref={el => { f.field.current = el; }}
        onSelect={e => { f.inspect(e.currentTarget); p.onSelect?.(e); }}
        onChange={e => f.change(e.currentTarget)}
        onBlur={f.commit}
        onKeyDown={e => { f.key(e); if (!e.defaultPrevented) p.onKeyDown?.(e); }}
      />
      {f.menu}
      <FieldLinks value={f.canonical} notice={f.notice} />
    </span>
  );
}

export function Input(p: InputProps) {
  const { onValueChange, onValueCommit, value, defaultValue, ...native } = p;
  const f = useWritingField(p);
  if (p.inputMode === "numeric" || (p.type && p.type !== "text"))
    return <PlainInput {...native} value={value} defaultValue={defaultValue}
      onChange={e => onValueChange?.(e.target.value)} onBlur={e => onValueCommit?.(e.target.value)} />;
  return (
    <span className="relative block min-w-0">
      <PlainInput {...native} value={f.value} ref={el => { f.field.current = el; }}
        onSelect={e => { f.inspect(e.currentTarget); p.onSelect?.(e); }}
        onChange={e => f.change(e.currentTarget)}
        onBlur={f.commit}
        onKeyDown={e => { f.key(e); if (!e.defaultPrevented) p.onKeyDown?.(e); }}
      />
      {f.menu}
      <FieldLinks value={f.canonical} notice={f.notice} />
    </span>
  );
}
