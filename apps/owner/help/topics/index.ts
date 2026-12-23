// Every lesson and page tour by id. A page tour's id is `tour-<screen>`.
import type { Topic } from "../types";
import { changePrice } from "./menu";

export const topics: Readonly<Record<string, Topic>> = { [changePrice.id]: changePrice };
