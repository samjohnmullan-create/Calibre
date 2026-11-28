/** Decode private figure bytes once; signed links must not outlive a generation. */
export async function loadClothingFigure(download: () => Promise<Blob>): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(await download());
  try {
    const figure = new Image();
    figure.src = url;
    await figure.decode();
    return figure;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportClothingArtwork(figure: HTMLImageElement, outfit: string, combined: boolean): Promise<Blob> {
  const clothes = new Image();
  clothes.src = outfit;
  await clothes.decode();
  if (figure.naturalWidth !== clothes.naturalWidth || figure.naturalHeight !== clothes.naturalHeight) {
    throw new Error("The clothing canvas doesn't match the figure. This draft cannot be layered; generate a fresh outfit.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = figure.naturalWidth;
  canvas.height = figure.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image export is unavailable.");
  if (combined) context.drawImage(figure, 0, 0);
  context.drawImage(clothes, 0, 0);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Could not export clothing.")), "image/webp", 0.95));
}