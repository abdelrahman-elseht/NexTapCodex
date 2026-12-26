// Owns the names of the new café setup's parts and screens (docs/specs/ui-refactor/ONBOARDING.md), in order. The owner app
// walks them (apps/owner/screens/setup/flow.ts) and the Worker accepts only these in the saved position
// (onboarding-progress.ts). Excludes which screens a plan has and what each one shows.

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
