export const GLOBE_MAP_SIZES = [
  { size: "2048x1024", aspect: 2, label: "Globe 2:1" },
  { size: "4096x2048", aspect: 2, label: "Globe 2:1 · High res" },
] as const;

export const isGlobeMapSize = (size: string) => GLOBE_MAP_SIZES.some((option) => option.size === size);
