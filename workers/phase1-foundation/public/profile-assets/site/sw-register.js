/* Offline support for published profiles: registers the service worker the same way the older public runtime (profile.js) did.
   Only /b/ profile pages register; the preview at /local/preview/site does not. */
if ("serviceWorker" in navigator && location.pathname.startsWith("/b/")) navigator.serviceWorker.register("/sw.js")
  .then(() => navigator.serviceWorker.ready.then((registration) => registration.active?.postMessage({ type: "cache-current-profile" })))
  .catch((error) => console.warn("Offline profile support could not start.", error));
