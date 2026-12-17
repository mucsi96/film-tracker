// `api` tests run in Node, so they reset state with the functions the browser commands wrap.
import { beforeEach } from "vitest";
import { resetState } from "./db.ts";

beforeEach(async () => {
  await resetState();
});
