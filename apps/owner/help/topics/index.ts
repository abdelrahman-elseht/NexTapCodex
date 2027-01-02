// Every lesson and page tour by id. A page tour's id is `tour-<screen>`. A lesson file exports lessons only.
import type { Topic } from "../types";
import * as cashiers from "./cashiers";
import * as counter from "./counter";
import { counterTours } from "./counter-tours";
import { exampleTours } from "./example-tours";
import * as loyalty from "./loyalty";
import * as menu from "./menu";
import * as menuCategories from "./menu-categories";
import * as menuDetails from "./menu-details";
import * as menuItems from "./menu-items";
import * as offers from "./offers";
import * as pageDetails from "./page-details";
import * as pageLists from "./page-lists";
import * as pageLook from "./page-look";
import * as pageOrders from "./page-orders";
import * as pager from "./pager";
import * as planned from "./planned";
import * as sharing from "./sharing";
import * as team from "./team";
import { setupTours } from "./setup-tours";
import { subTours } from "./sub-tours";
import { tours } from "./tours";
import * as wifi from "./wifi";

const files = [menu, menuItems, menuDetails, menuCategories, offers, pageDetails, pageLists, pageLook, pageOrders, cashiers, loyalty, team, pager,
  planned, sharing, wifi, counter];

export const topics: Readonly<Record<string, Topic>> = Object.fromEntries([...files.flatMap((file) => Object.values<Topic>(file)), ...tours, ...subTours, ...counterTours, ...exampleTours, ...setupTours].map((topic) => [topic.id, topic]));
