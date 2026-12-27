// Every screen of the new setup, each loaded when it is first opened. A piece changes its screen's own file, not this list.
import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { SetupScreen } from "../flow";

export const screens: Record<SetupScreen, LazyExoticComponent<ComponentType>> = {
  send: lazy(() => import("./send")),
  cafe: lazy(() => import("./cafe")),
  look: lazy(() => import("./look")),
  hours: lazy(() => import("./hours")),
  reach: lazy(() => import("./reach")),
  voice: lazy(() => import("./voice")),
  services: lazy(() => import("./services")),
  questions: lazy(() => import("./questions")),
  place: lazy(() => import("./place")),
  words: lazy(() => import("./words")),
  "page-ready": lazy(() => import("./page-ready")),
  sections: lazy(() => import("./sections")),
  flavours: lazy(() => import("./flavours")),
  prices: lazy(() => import("./prices")),
  choices: lazy(() => import("./choices")),
  photos: lazy(() => import("./photos")),
  times: lazy(() => import("./times")),
  "menu-ready": lazy(() => import("./menu-ready")),
  ways: lazy(() => import("./ways")),
  bill: lazy(() => import("./bill")),
  arrive: lazy(() => import("./arrive")),
  "ready-time": lazy(() => import("./ready-time")),
  offers: lazy(() => import("./offers")),
  stamps: lazy(() => import("./stamps")),
  people: lazy(() => import("./people")),
  "orders-ready": lazy(() => import("./orders-ready")),
};
