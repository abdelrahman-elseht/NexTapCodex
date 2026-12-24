// Every Help document, in the order lists show them, with its pictures. Loaded with Help only, never by the lesson host.
import { picture } from "../pictures";
import { promisedShots } from "../pictures/names";
import type { HelpDoc } from "../types";
import { businessDocs } from "./docs-business";
import { menuDocs } from "./docs-menu";
import { offerDocs } from "./docs-offers";
import { orderDocs } from "./docs-orders";
import { ownerDocs } from "./docs-owner";
import { pageDocs } from "./docs-page";
import { pageLessonDocs } from "./docs-page-lessons";
import { questionDocs } from "./docs-questions";

function withPictures(doc: HelpDoc): HelpDoc {
  const names = promisedShots(doc);
  return { ...doc, steps: doc.steps.map((step, index) => {
    const name = names[index];
    const shot = name ? picture(name) : undefined;
    return shot ? { ...step, picture: shot } : step;
  }) };
}

export const helpDocs: readonly HelpDoc[] = [...menuDocs, ...pageDocs, ...pageLessonDocs, ...offerDocs, ...orderDocs, ...ownerDocs, ...businessDocs, ...questionDocs].map(withPictures);
