// One driver process of a local run with --drivers (local.mjs starts it): finds the copy already up and drives its share.
import { localState } from "./setup.mjs";
import { drive } from "./driver.mjs";
import { settings } from "./config.mjs";

const s = settings();
await drive(await localState(s), s);
process.exit(0);
