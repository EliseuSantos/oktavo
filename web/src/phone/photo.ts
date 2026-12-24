// The photo lives on this device and goes to the room only after joining.
const KEY = "oktavo.photo", SIZE = 320, MAX_LENGTH = 72_000;

export const savedPhoto = () => localStorage.getItem(KEY);
export function rememberPhoto(photo: string | null) {
  try { if (photo) localStorage.setItem(KEY, photo); else localStorage.removeItem(KEY); } catch { /* no space: it counts only now */ }
}

/** Crops the centre and shrinks: 320 px are enough for the TV and upload in an instant. */
export async function shrinkPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file), image = new Image();
  try {
    image.src = url;
    await image.decode();
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const canvas = Object.assign(document.createElement("canvas"), { width: SIZE, height: SIZE }), c = canvas.getContext("2d")!;
    c.fillStyle = "#ffe9e1";
    c.fillRect(0, 0, SIZE, SIZE);
    c.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2.6, side, side, 0, 0, SIZE, SIZE); // faces tend to be above the middle
    let quality = 0.85, out: string;
    do out = canvas.toDataURL("image/jpeg", quality); while (out.length > MAX_LENGTH && (quality -= 0.15) > 0.2);
    return out;
  } finally { URL.revokeObjectURL(url); }
}

export async function uploadPhoto(code: string, token: string, photo: string | null) {
  const body = photo ? Uint8Array.from(atob(photo.split(",")[1]!), (x) => x.charCodeAt(0)) : undefined;
  const response = await fetch(`/photos/${code}`, { method: photo ? "PUT" : "DELETE", headers: { "x-token": token }, body });
  if (!response.ok) throw new Error(await response.text());
}
