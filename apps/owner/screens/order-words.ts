// The cashier screen says "customer" where the shared order words say "guest" (docs/specs/ui-refactor/CASHIER.md); the
// owner's screens keep their words. Arabic says «العميل» in both, so only the English changes.
export const customerWords = (text: string): string => text.replace(/\bguest(s?)\b/g, "customer$1").replace(/\bGuest(s?)\b/g, "Customer$1");
