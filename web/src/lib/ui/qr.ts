import qrcode from "qrcode-generator";

const MARGIN = 2;
/** QR as one SVG path, crisp at any size. */
export function qrSvg(text: string): string {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount(), size = n + MARGIN * 2;
  let path = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!qr.isDark(y, x)) continue;
    const from = x;
    while (x + 1 < n && qr.isDark(y, x + 1)) x++;
    path += `M${from + MARGIN} ${y + MARGIN}h${x - from + 1}v1H${from + MARGIN}z`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#ffe9e1" d="M0 0h${size}v${size}H0z"/><path fill="#1f0710" d="${path}"/></svg>`;
}
