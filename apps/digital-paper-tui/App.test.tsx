import { expect, open, test } from "nsh/test";

test("shows the terminal workspace", async () => {
  const app = await open("./App.tsx");
  expect(app.texts()).toContain("Digital Paper TUI");
  expect(app.texts()).toContain("Find reader [f]");
  expect(app.texts()).toContain("Press f to find a reader.  ·  Tab focus  ·  Enter open  ·  f find  ·  r refresh  ·  Backspace up");
});
