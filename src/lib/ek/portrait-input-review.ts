export type PortraitInputReview = {
  model: string;
  output?: string;
  delivery: "background" | "foreground";
  subject: string;
  appearance: { key: string; value: string }[];
  species?: string;
  inherited: { key: string; value: string }[];
  outfit: string;
  composition: string;
  references: { label: string; role: string }[];
  prompt: string;
};
