// Every lesson and page tour by id. A page tour's id is `tour-<screen>`. A lesson file exports lessons only.
import type { Topic } from "../types";
import * as cashiers from "./cashiers";
import * as loyalty from "./loyalty";
import * as menu from "./menu";
import * as menuCategories from "./menu-categories";
import * as menuDetails from "./menu-details";
import * as menuItems from "./menu-items";
import * as offers from "./offers";
import * as pageDetails from "./page-details";
import * as pageLists from "./page-lists";
import * as pageLook from "./page-look";
import * as pager from "./pager";
import * as team from "./team";

const files = [menu, menuItems, menuDetails, menuCategories, offers, pageDetails, pageLists, pageLook, cashiers, loyalty, team, pager];

export const topics: Readonly<Record<string, Topic>> = Object.fromEntries(files.flatMap((file) => Object.values<Topic>(file)).map((topic) => [topic.id, topic]));
