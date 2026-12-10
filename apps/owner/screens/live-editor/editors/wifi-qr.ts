// Encodes Wi-Fi credentials for the owner save. Public pages only display the saved SVG.
import qrcode from "qrcode-generator";

const quietZone = 4;
const escapeWifi = (text: string) => text.replace(/[\\;,:"]/g, "\\$&");

export function createWifiQrSvg(ssid: string, password: string | null): string {
  const payload = `WIFI:T:${password === null ? "nopass" : "WPA"};S:${escapeWifi(ssid)};P:${escapeWifi(password ?? "")};;`;
  const qr = qrcode(0, "M");
  // The encoder's default byte mode reads only the low byte of each code unit.
  qr.addData(String.fromCharCode(...new TextEncoder().encode(payload)));
  qr.make();

  const size = qr.getModuleCount();
  const side = size + 2 * quietZone;
  const runs: string[] = [];
  for (let row = 0; row < size; row++) {
    let col = 0;
    while (col < size) {
      if (!qr.isDark(row, col)) { col++; continue; }
      const start = col++;
      while (col < size && qr.isDark(row, col)) col++;
      runs.push(`M${start + quietZone} ${row + quietZone}h${col - start}`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}"><rect width="100%" height="100%" fill="white"/><path transform="translate(0 .5)" stroke="black" d="${runs.join("")}"/></svg>`;
}
