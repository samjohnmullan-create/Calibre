import { useRef, useState } from "react";
import { useSignedUrl } from "@/lib/ek/api";
import { Button } from "@/components/ui/button";
import { TENCENT_FACE_CROP_MAX_LENGTH, TENCENT_FACE_CROP_SIZE } from "@/lib/ek/ai/cloud-artwork-models";

export function TencentFaceCropEditor({ path, applied, onChange, disabled }: {
  path: string;
  applied: boolean;
  onChange: (jpeg?: string) => void;
  disabled: boolean;
}) {
  const { data: url } = useSignedUrl(path);
  const image = useRef<HTMLImageElement>(null);
  const [dimensions, setDimensions] = useState({ width: 1, height: 1 });
  const [size, setSize] = useState(55);
  const [horizontal, setHorizontal] = useState(50);
  const [vertical, setVertical] = useState(30);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const side = Math.min(dimensions.width, dimensions.height) * size / 100;
  const left = (dimensions.width - side) * horizontal / 100;
  const top = (dimensions.height - side) * vertical / 100;

  function apply() {
    if (!image.current || !loaded) return;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = TENCENT_FACE_CROP_SIZE;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Cropping is unavailable in this browser.");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image.current, left, top, side, side, 0, 0, canvas.width, canvas.height);
      const prefix = "data:image/jpeg;base64,";
      const encoded = canvas.toDataURL("image/jpeg", 0.8);
      if (!encoded.startsWith(prefix) || encoded.length - prefix.length > TENCENT_FACE_CROP_MAX_LENGTH) {
        throw new Error("Could not prepare this crop. Try a tighter crop or another image.");
      }
      onChange(encoded.slice(prefix.length));
      setError("");
    } catch {
      setError("Could not apply the face crop. Try a tighter crop or another image.");
    }
  }

  return (
    <details className="rounded border p-2 text-sm">
      <summary className="cursor-pointer">{applied ? "Face crop applied" : "Crop the primary reference to the face"}</summary>
      <p className="my-2 text-xs text-muted-foreground">Position the square around the face and distinctive head features.</p>
      {url && <div className="relative w-fit max-w-full overflow-hidden rounded">
        <img ref={image} crossOrigin="anonymous" src={url} alt="Primary reference to crop" className="block max-h-56 max-w-full"
          onLoad={event => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            setDimensions({ width: naturalWidth, height: naturalHeight });
            setLoaded(true);
            setError("");
          }}
          onError={() => { setLoaded(false); setError("Could not load this image for cropping."); }} />
        {loaded && <div aria-hidden="true" className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_999px_rgba(0,0,0,0.45)]"
          style={{ left: left / dimensions.width * 100 + "%", top: top / dimensions.height * 100 + "%",
            width: side / dimensions.width * 100 + "%", height: side / dimensions.height * 100 + "%" }} />}
      </div>}
      {loaded && <div className="mt-2 space-y-2">
        {[
          { label: "Crop size", value: size, update: setSize, min: 15, max: 100 },
          { label: "Horizontal crop position", value: horizontal, update: setHorizontal, min: 0, max: 100 },
          { label: "Vertical crop position", value: vertical, update: setVertical, min: 0, max: 100 },
        ].map(control => <label key={control.label} className="block text-xs">{control.label}
          <input type="range" className="block w-full" min={control.min} max={control.max} value={control.value} disabled={disabled}
            onChange={event => { control.update(Number(event.target.value)); if (applied) onChange(); }} />
        </label>)}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={apply}>Apply face crop</Button>
          {applied && <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => onChange()}>Remove crop</Button>}
        </div>
      </div>}
      {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
    </details>
  );
}
