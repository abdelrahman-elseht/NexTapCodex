// Owns one request between two screens of the new setup: the "menu-ready" checkpoint asks the "prices" screen to open on
// the items with no price. Kept in memory only: after a reload the screen opens as usual.
let asked = false;
export const askForUnpriced = () => { asked = true; };
export const unpricedAsked = () => asked;
export const unpricedShown = () => { asked = false; };
