// The signal that the app just saved something (api.ts sends it after a write the Worker accepted), so whatever was typed
// before it is no longer unsaved work. Heard by unrung/busy.ts.
export const SAVED_EVENT = "nextap:saved";
