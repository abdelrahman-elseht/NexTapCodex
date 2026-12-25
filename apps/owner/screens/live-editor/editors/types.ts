// Owns the props contract every live editor dialog body receives.
// Excludes save and dialog behaviour (the screen and morph dialog own those).
import type { EditorContext } from "./photo-picker";
import type { ProfileModel } from "../profile-model";

/** A service card's own screens: its back, and the button on it. */
export type CardPart = "back" | "button" | null;

export type EditorProps = {
  ctx: EditorContext;
  /** The working copy of the whole profile model; editors change it through onChange and the screen saves it. */
  model: ProfileModel;
  /** Index of the card being edited for list sections; null for whole-section editors. */
  index: number | null;
  onChange: (next: ProfileModel) => void;
  onFieldTouched?: () => void;
  /** Opening hours: how many days are picked, for the window's button. */
  onPickedDays?: (count: number) => void;
  /** Opening hours: opened for today, so "Holiday or special day" is already open. */
  startSpecial?: boolean;
  /** Services: which of the card's own screens is open. */
  part?: CardPart;
  onPart?: (part: CardPart) => void;
};

export type { EditorContext };
