// Every lesson and page tour by id. A page tour's id is `tour-<screen>`.
import type { Topic } from "../types";
import { changePrice } from "./menu";
import * as details from "./page-details";
import * as lists from "./page-lists";
import * as whole from "./page-look";

const all: readonly Topic[] = [changePrice, ...Object.values(details), ...Object.values(lists), ...Object.values(whole)];

export const topics: Readonly<Record<string, Topic>> = Object.fromEntries(all.map((topic) => [topic.id, topic]));
