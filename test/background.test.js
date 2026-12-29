const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

// Tabs: { status, reply }; a tab without a reply has no content script.
function startBackground(tabs, settings = { profileName: "Work" }) {
  const badges = {};
  const titles = {};
  const listeners = {};
  const event = (name) => ({ addListener(callback) { listeners[name] = callback; } });
  const chrome = {
    action: {
      setBadgeBackgroundColor() {},
      setBadgeTextColor() {},
      async setBadgeText({ tabId, text }) { badges[tabId] = text; },
      async setTitle({ tabId, title }) { titles[tabId] = title; }
    },
    runtime: { onInstalled: event("installed") },
    storage: {
      local: { async get(defaults) { return { ...defaults, ...settings }; } },
      onChanged: event("changed")
    },
    tabs: {
      onActivated: event("activated"),
      onUpdated: event("updated"),
      async get(id) {
        if (!tabs[id]) throw new Error("No tab");
        return { id, status: "complete", ...tabs[id] };
      },
      async query({ active }) {
        return Object.entries(tabs)
          .filter(([, tab]) => !active || tab.active)
          .map(([id]) => ({ id: Number(id) }));
      },
      async sendMessage(id) {
        if (tabs[id].reply === undefined) throw new Error("No receiver");
        return tabs[id].reply;
      }
    }
  };
  vm.runInContext(readFileSync(join(__dirname, "..", "extension", "background.js"), "utf8"),
    vm.createContext({ chrome }));
  return {
    badges, titles, settings,
    async fire(name, ...args) {
      listeners[name](...args);
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
}

test("the icon is marked only on tabs that can't show the label", async () => {
  const background = startBackground({ 1: { reply: true }, 2: {}, 3: { reply: false } });
  for (const tabId of [1, 2, 3]) await background.fire("activated", { tabId });
  assert.deepEqual(background.badges, { 1: "", 2: "i", 3: "i" });
  assert.equal(background.titles[1], "Profile Label for Google Chrome™");
  assert.equal(background.titles[2], "Chrome doesn't allow adding the label on this page");
});

test("a loading tab is not marked before it has finished", async () => {
  const tabs = { 1: { status: "loading" } };
  const background = startBackground(tabs);
  await background.fire("activated", { tabId: 1 });
  assert.equal(background.badges[1], "");
  await background.fire("updated", 1, { status: "loading" });
  assert.equal(background.badges[1], "");
  tabs[1].status = "complete";
  await background.fire("updated", 1, { status: "complete" });
  assert.equal(background.badges[1], "i");
});

test("the mark follows whether a label is set", async () => {
  const background = startBackground({ 1: { active: true }, 2: {} }, { profileName: "  " });
  await background.fire("activated", { tabId: 1 });
  assert.equal(background.badges[1], "");
  background.settings.profileName = "Work";
  await background.fire("changed", { profileName: {} }, "local");
  assert.deepEqual(background.badges, { 1: "i" });
  background.settings.profileName = "";
  await background.fire("changed", { profileName: {} }, "local");
  assert.equal(background.badges[1], "");
});

test("tabs opened before installation are marked", async () => {
  const background = startBackground({ 1: {}, 2: { reply: true } });
  await background.fire("installed", { reason: "install" });
  assert.deepEqual(background.badges, { 1: "i", 2: "" });
});

test("a tab closed during the check is ignored", async () => {
  const background = startBackground({});
  await background.fire("activated", { tabId: 9 });
  assert.deepEqual(background.badges, {});
});
