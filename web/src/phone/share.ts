/** Shares the poster or, where sharing files is not possible, saves it. */
export async function sharePoster(canvas: HTMLCanvasElement, name: string, say: (text: string) => void) {
  const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!image) return say("Não consegui compartilhar o cartaz.");
  const file = new File([image], `oktavo-${name}.png`, { type: "image/png" });
  try {
    if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
    const href = URL.createObjectURL(image);
    Object.assign(document.createElement("a"), { href, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
    say("Cartaz salvo neste aparelho.");
  } catch (error) { if ((error as Error).name !== "AbortError") say("Não consegui compartilhar o cartaz."); }
}
