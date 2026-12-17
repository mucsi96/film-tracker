// `ui` tests: every test starts signed in, from empty tables and storage.
import { beforeEach } from "vitest";
import { commands } from "vitest/browser";

beforeEach(async () => {
  await commands.resetState();
  await commands.signIn();
});
