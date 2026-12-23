// Every lesson and page tour by id. A page tour's id is `tour-<screen>`. A lesson file exports lessons only.
import type { Topic } from "../types";
import * as cashiers from "./cashiers";
import * as loyalty from "./loyalty";
import * as menu from "./menu";
import * as pageDetails from "./page-details";
import * as pageLists from "./page-lists";
import * as pageLook from "./page-look";
import * as pager from "./pager";
import * as team from "./team";

const all = [menu, pageDetails, pageLists, pageLook, cashiers, loyalty, team, pager].flatMap((file) => Object.values<Topic>(file));

export const topics: Readonly<Record<string, Topic>> = Object.fromEntries(all.map((topic) => [topic.id, topic]));
