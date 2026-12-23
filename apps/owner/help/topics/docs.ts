// Every Help document, in the order lists show them. Loaded with Help only, never by the lesson host.
import type { HelpDoc } from "../types";
import { businessDocs } from "./docs-business";
import { menuDocs } from "./docs-menu";
import { orderDocs } from "./docs-orders";
import { pageDocs } from "./docs-page";
import { questionDocs } from "./docs-questions";

export const helpDocs: readonly HelpDoc[] = [...menuDocs, ...pageDocs, ...orderDocs, ...businessDocs, ...questionDocs];
