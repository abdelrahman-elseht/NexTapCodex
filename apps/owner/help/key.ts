// The one name under which Help remembers things on this phone; in its own file so the small launcher can read it.
export const helpKey = (businessId: string, pageId: string) => `nextap.help.v1.${businessId}.${pageId}`;
