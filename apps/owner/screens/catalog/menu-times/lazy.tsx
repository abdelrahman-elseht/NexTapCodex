// The Menu times page and the window behind an item's "Served" box, each loaded when it is opened.
import { lazy } from "react";

export const MenuTimesPage = lazy(() => import("./page"));
export const ServedSheet = lazy(() => import("./served-sheet"));
