# Vendor scripts for the site

Purpose: third-party or shared browser bundles loaded by the prototype site scripts on demand.

Files:
- `gold-qr-swarm.js`: the gold animated QR (IIFE, global `GoldQrSwarm`). Copied from `F:/projects/Components/gold-qr-swarm/final/gold-qr-swarm.bundle.js`; the source folder's README describes the options and checks. Do not edit by hand; rebuild in the source folder and copy again.
- Loaded only by `windows.js` when the Wi-Fi window shows its QR, never on page load. It draws the Wi-Fi QR from the network name and password the page already has; no QR library is used elsewhere.

Navigation: Parent [site](../INDEX.md).
