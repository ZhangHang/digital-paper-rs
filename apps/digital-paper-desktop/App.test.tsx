import { expect, open, test } from "nsh/test";

test("shows the Digital Paper workspace", async () => {
  const app = await open("./App.tsx");
  expect(app.texts()).toContain("Digital Paper");
  expect(app.texts()).toContain("Find devices");
  expect(app.texts()).toContain("No device connected");
});

