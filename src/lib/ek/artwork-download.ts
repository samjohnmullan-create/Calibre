import { useEffect, useState } from "react";

/** Prepare artwork before a click so mobile browsers retain user activation. */
export function usePreparedArtwork<T>(source: string | undefined, prepare: (source: string) => Promise<T>) {
  const [result, setResult] = useState<{ source: string; value?: T; error?: string }>();
  useEffect(() => {
    if (!source) return;
    let active = true;
    void prepare(source).then(
      value => { if (active) setResult({ source, value }); },
      error => { if (active) setResult({ source, error: error instanceof Error ? error.message : "Could not prepare the image download." }); },
    );
    return () => { active = false; };
  }, [source, prepare]);
  return result?.source === source ? result : undefined;
}

export async function deliverArtwork(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: blob.type });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return; }
    catch (error) { if (error instanceof Error && error.name === "AbortError") return; }
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}