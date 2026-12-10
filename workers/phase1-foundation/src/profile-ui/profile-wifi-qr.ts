// Checks the owner's fixed QR SVG format at draft and render boundaries. Never encodes credentials.
export const MAX_WIFI_QR_SVG_BYTES = 24 * 1024;

// Match the entire ASCII document, including the attribute names and their order. The only
// variable content is the square viewBox and a list of numeric horizontal strokes.
const wifiQrSvg = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 ([0-9]{2}) \1"><rect width="100%" height="100%" fill="white"\/><path transform="translate\(0 \.5\)" stroke="black" d="(?:M[1-9][0-9]? [1-9][0-9]?h[1-9][0-9]?)+"\/><\/svg>$/;

export function isWifiQrSvg(svg: unknown): svg is string {
  return typeof svg === "string" && svg.length <= MAX_WIFI_QR_SVG_BYTES && wifiQrSvg.exec(svg)?.[0] === svg;
}
