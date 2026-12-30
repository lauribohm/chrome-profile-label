const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

function startTheme(matches, sendMessage) {
  let onChange;
  const query = { matches, addEventListener(type, callback) { onChange = callback; } };
  const window = {
    matchMedia(text) {
      assert.equal(text, "(prefers-color-scheme: dark)");
      return query;
    }
  };
  vm.runInNewContext(readFileSync(join(__dirname, "..", "extension", "theme.js"), "utf8"),
    { window, chrome: { runtime: { sendMessage } } });
  return (dark) => {
    query.matches = dark;
    return onChange();
  };
}

test("the theme is sent on start and when it changes", async () => {
  const sent = [];
  const change = startTheme(false, async ({ type, theme }) => { sent.push([type, theme]); });
  await change(true);
  await change(false);
  assert.deepEqual(sent, [["theme", "light"], ["theme", "dark"], ["theme", "light"]]);
});

test("a page left over from an earlier version causes no errors", async () => {
  const change = startTheme(true, () => { throw new Error("Extension context invalidated."); });
  await change(false);
});
