/* Offline support for published profiles: registers the service worker the same way the older public runtime (profile.js) did.
   /b/ profile pages register, and the hosted demo's customer page (/local/preview/site), so it opens offline too (owner, Dec 13).
   The owner editor's preview does not. */
if ("serviceWorker" in navigator && (location.pathname.startsWith("/b/") || location.pathname === "/local/preview/site")) navigator.serviceWorker.register("/sw.js")
  .then(() => navigator.serviceWorker.ready.then((registration) => registration.active?.postMessage({ type: "cache-current-profile" })))
  .catch((error) => console.warn("Offline profile support could not start.", error));
