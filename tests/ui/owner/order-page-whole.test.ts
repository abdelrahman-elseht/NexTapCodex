// test branch only: lets the browser workflow, which lists .test.ts files, reach the .test.tsx of the same name
import { expect, it } from "vitest";
it("reaches the .tsx file beside it", () => { expect(true).toBe(true); });
