// Owns the names of the new café setup's parts and screens (docs/specs/ui-refactor/ONBOARDING.md), in order. The owner app
// walks them (apps/owner/screens/setup/flow.ts) and the Worker accepts only these in the saved position
// (onboarding-progress.ts). Also the shape of what the "times" screen keeps beside the position. Excludes which screens
// a plan has and what each one shows.

export const SETUP_PARTS = ["page", "menu", "orders"] as const;
export type SetupPart = (typeof SETUP_PARTS)[number];

/** Each part's screens. The last of each is its checkpoint; `send` comes before the page part and is not counted. */
export const PART_SCREENS = {
  page: ["send", "cafe", "look", "hours", "reach", "voice", "services", "questions", "place", "words", "page-ready"],
  menu: ["sections", "flavours", "prices", "choices", "photos", "times", "menu-ready"],
  orders: ["ways", "bill", "arrive", "ready-time", "offers", "stamps", "people", "orders-ready"],
} as const;

export type SetupScreen = (typeof PART_SCREENS)[SetupPart][number];
export const SETUP_SCREENS = [...PART_SCREENS.page, ...PART_SCREENS.menu, ...PART_SCREENS.orders] as const satisfies readonly SetupScreen[];

/** The groups of sections that share one time to make. */
export const SETUP_TIME_GROUPS = ["drinks", "ready", "kitchen", "big"] as const;
export type SetupTimeGroup = (typeof SETUP_TIME_GROUPS)[number];
/** What the "times" screen decided that the menu itself cannot hold: sections moved to another group, each group's picked
 *  time and the items given a time by hand. Ids are cut to their last characters, so the saved view state stays small. */
export type SetupTimes = { moved: Array<[string, SetupTimeGroup]>; at: Partial<Record<SetupTimeGroup, number>>; hand: string[] };
export const SETUP_ID_LENGTH = 12;
export const SETUP_MOVED_MAX = 40;
export const SETUP_HAND_MAX = 60;
export const setupId = (id: string): string => id.slice(-SETUP_ID_LENGTH);
