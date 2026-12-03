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
type ValueProps = {
  value?: string | number | readonly string[];
  defaultValue?: string | number | readonly string[];
  onValueChange?: (value: string) => void;
  onValueBlur?: (value: string) => void;
  maxLength?: number;
};

function projectField(raw: string) {
  let display = "",
    end = 0;
  const links = writingLinks(raw).map((link) => {
    display += raw.slice(end, link.start);
    const start = display.length;
    display += "@" + link.label;
    end = link.end;
    return { start, end: display.length, token: raw.slice(link.start, link.end) };
  });
  return { display: display + raw.slice(end), links };
}

// Keep IDs on untouched mentions. Editing inside a name turns it into ordinary text.
function replaceRange(
  model: ReturnType<typeof projectField>,
  start: number,
  end: number,
  insert: string,
) {
  function part(from: number, to: number) {
    let text = "",
      cursor = from;
    for (const link of model.links) {
      if (link.start < from || link.end > to) continue;
      text += model.display.slice(cursor, link.start) + link.token;
      cursor = link.end;
    }
    return text + model.display.slice(cursor, to);
  }
  return part(0, start) + insert + part(end, model.display.length);
}

function useWritingField(p: ValueProps) {
  const { entries } = useContext(WritingLore);
  const picker = useRef<LoreLinkPickerHandle>(null);
  const [local, setLocal] = useState(String(p.defaultValue ?? ""));
  const raw = String(p.value ?? local);
  const model = projectField(raw);
  const [target, setTarget] = useState<{
    el: Field;
    start: number;
    end: number;
    query: string;
  } | null>(null);
  const [focused, setFocused] = useState(false);
  function save(next: string) {
    if (p.maxLength != null && next.length > p.maxLength && next.length > raw.length) return false;
    setLocal(next);
    p.onValueChange?.(next);
    return true;
  }
  function inspect(el: Field, current = model) {
    const end = el.selectionStart ?? 0;
    const match = /(?:^|\s)@([^@\[\]\n]{0,80})$/.exec(el.value.slice(0, end));
    const start = match ? end - match[1].length - 1 : -1;
    setTarget(
      match &&
        !el.readOnly &&
        end === el.selectionEnd &&
        !current.links.some((link) => link.start === start)
        ? { el, start, end, query: match[1] }
        : null,
    );
  }
  function change(el: Field) {
    const next = el.value,
      old = model.display;
    let left = 0,
      right = 0;
    const caret = el.selectionEnd ?? next.length;
    while (
      right < next.length - caret &&
      right < old.length &&
      old[old.length - 1 - right] === next[next.length - 1 - right]
    )
      right++;
    while (left < old.length - right && left < next.length - right && old[left] === next[left])
      left++;
    const value = replaceRange(
      model,
      left,
      old.length - right,
      next.slice(left, next.length - right),
    );
    if (save(value)) inspect(el, projectField(value));
  }
  const menu = target && (
    <div className="absolute z-50" onMouseDown={(e) => e.preventDefault()}>
      <LoreLinkPicker
        ref={picker}
        items={loreLinkChoices(entries, target.query).filter((c) => c.kind === "entry")}
        onChoose={(choice) => {
          if (choice.kind !== "entry") return;
          const { el, start, end } = target;
          if (!save(replaceRange(model, start, end, writingToken(choice.entry) + " "))) return;
          el.setRangeText("@" + choice.entry.name + " ", start, end, "end");
          setTarget(null);
          el.focus();
        }}
      />
    </div>
  );
  return {
    raw,
    model,
    change,
    inspect,
    menu,
    focused,
    setFocused,
    blur() {
      setTarget(null);
      setFocused(false);
      p.onValueBlur?.(raw);
    },
    key(e: React.KeyboardEvent) {
      if (target && (e.key === "Escape" || picker.current?.onKeyDown(e.nativeEvent))) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape") setTarget(null);
      }
    },
  };
}

type WriteProps<T extends "input" | "textarea"> = Omit<ComponentProps<T>, "onChange" | "onBlur"> &
  ValueProps;

export function Textarea({
  onValueChange,
  onValueBlur,
  defaultValue,
  ...p
}: WriteProps<"textarea">) {
  const f = useWritingField({ ...p, defaultValue, onValueChange, onValueBlur });
  return (
    <span className="relative block">
      <PlainTextarea
        {...p}
        value={f.model.display}
        onFocus={() => f.setFocused(true)}
        onChange={(e) => f.change(e.currentTarget)}
        onSelect={(e) => f.inspect(e.currentTarget)}
        onBlur={f.blur}
        onKeyDown={(e) => {
          f.key(e);
          if (!e.defaultPrevented) p.onKeyDown?.(e);
        }}
      />
      {f.menu}
      {!f.focused && <LinkedWriting text={f.raw} linksOnly />}
    </span>
  );
}
export function Input({ onValueChange, onValueBlur, defaultValue, ...p }: WriteProps<"input">) {
  const f = useWritingField({ ...p, defaultValue, onValueChange, onValueBlur });
  if ((p.type && p.type !== "text") || p.inputMode === "numeric")
    return (
      <PlainInput
        {...p}
        defaultValue={defaultValue}
        onChange={(e) => onValueChange?.(e.target.value)}
        onBlur={(e) => onValueBlur?.(e.target.value)}
      />
    );
  return (
    <span className="relative block">
      <PlainInput
        {...p}
        value={f.model.display}
        onFocus={() => f.setFocused(true)}
        onChange={(e) => f.change(e.currentTarget)}
        onSelect={(e) => f.inspect(e.currentTarget)}
        onBlur={f.blur}
        onKeyDown={(e) => {
          f.key(e);
          if (!e.defaultPrevented) p.onKeyDown?.(e);
        }}
      />
      {f.menu}
      {!f.focused && <LinkedWriting text={f.raw} linksOnly />}
    </span>
  );
}
