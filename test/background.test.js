const test = require("node:test");
const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

const NORMAL = { text: "", title: "Profile Label for Google Chrome™" };
const RELOAD = { text: "!", title: "Reload this tab to add the label" };
const UNSUPPORTED = { text: "-", title: "Labels can't be added on this page" };
const paths = (theme) => ({ 16: `/icons/icon-${theme}-16.png`, 32: `/icons/icon-${theme}-32.png` });
const CHROME_PAGE = { zoomError: "Cannot access a chrome:// URL" };
const WEB_STORE = { zoomError: "The extensions gallery cannot be scripted." };

// Tabs: { status, reply, zoomError }; a tab without a reply has no content script.
function startBackground(tabs, profileName = "Work", theme, session = { started: true }) {
  const settings = theme ? { profileName, theme } : { profileName };
  const globalIcons = [];
  const themeWrites = [];
  const listeners = {};
  const badges = {};
  const badge = (id) => (badges[id] ??= { ...NORMAL });
  const event = (name) => ({ addListener(callback) { listeners[name] = callback; } });
  const requireTab = (id) => {
    if (!tabs[id]) throw new Error("No tab");
    return tabs[id];
  };
  const context = vm.createContext({
    chrome: {
      action: {
        async getTitle({ tabId }) { return badge(tabId).title; },
        async setTitle({ tabId, title }) { requireTab(tabId); badge(tabId).title = title; },
        async setBadgeText({ tabId, text }) { requireTab(tabId); badge(tabId).text = text; },
        async setIcon({ tabId, path }) {
          assert.equal(tabId, undefined, "the icon must apply to every tab");
          globalIcons.push({ ...path });
        }
      },
      runtime: { onInstalled: event("installed"), onStartup: event("startup"), onMessage: event("message") },
      storage: { session: {
          async get() { return { ...session }; },
          async set(values) { Object.assign(session, values); }
        }, local: {
          async get() { return { ...settings }; },
          async set(values) { themeWrites.push({ ...values }); Object.assign(settings, values); }
        }, onChanged: event("changed") },
      tabs: {
        onActivated: event("activated"),
        onUpdated: event("updated"),
        async get(id) { return { id, status: "complete", ...requireTab(id) }; },
        async query() { return Object.keys(tabs).map((id) => ({ id: Number(id) })); },
        async sendMessage(id) {
          if (requireTab(id).reply === undefined) throw new Error("No receiver");
          return tabs[id].reply;
        },
        async getZoomSettings(id) { requireTab(id); return { mode: "automatic", scope: "per-origin" }; },
        async setZoomSettings(id) {
          if (requireTab(id).zoomError) throw new Error(tabs[id].zoomError);
        }
      }
    },
    importScripts(file) { run(file); }
  });
  const run = (file) =>
    vm.runInContext(readFileSync(join(__dirname, "..", "extension", file), "utf8"), context);
  run("background.js");

  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const fire = async (name, ...args) => {
    listeners[name](...args);
    await settle();
  };
  return {
    fire,
    shown: badge,
    globalIcons, themeWrites, settle,
    async setLabel(name) {
      settings.profileName = name;
      await fire("changed", { profileName: { newValue: name } }, "local");
    },
    // Chrome resets the badge and title when a new page opens.
    async load(id, tab) {
      tabs[id] = tab;
      delete badges[id];
      await fire("updated", id, { status: "loading" });
      await fire("updated", id, { status: "complete" });
    }
  };
}

test("every icon in the manifest and for each theme exists", () => {
  const folder = join(__dirname, "..", "extension");
  const manifest = JSON.parse(readFileSync(join(folder, "manifest.json"), "utf8"));
  for (const file of [manifest.icons, manifest.action.default_icon, paths("light"), paths("dark")]
    .flatMap(Object.values)) assert.ok(existsSync(join(folder, file)), file);
});

test("the icon follows the theme for every tab and the theme is saved", async () => {
  const background = startBackground({});
  await background.settle();
  assert.deepEqual(background.globalIcons, []);
  for (const theme of ["light", "light", "dark", "blue", undefined]) {
    await background.fire("message", { type: "theme", theme });
  }
  assert.deepEqual(background.globalIcons, [paths("light"), paths("dark")]);
  assert.deepEqual(background.themeWrites, [{ theme: "light" }, { theme: "dark" }]);
});

test("the saved theme is restored when the service worker starts", async () => {
  const background = startBackground({}, "Work", "light");
  await background.settle();
  await background.fire("startup");
  assert.deepEqual(background.globalIcons, [paths("light")]);
});

test("a theme sent during startup wins over the saved one", async () => {
  const background = startBackground({}, "Work", "light");
  await background.fire("message", { type: "theme", theme: "dark" });
  assert.deepEqual(background.globalIcons, [paths("dark")]);
});

test("installing marks every tab without a label, and reloading clears the mark", async () => {
  const background = startBackground({ 1: {}, 2: { reply: true }, 3: CHROME_PAGE, 4: WEB_STORE });
  await background.fire("installed", { reason: "install" });
  assert.deepEqual(background.shown(1), RELOAD);
  assert.deepEqual(background.shown(2), NORMAL);
  for (const id of [3, 4]) assert.deepEqual(background.shown(id), UNSUPPORTED);
  await background.load(1, { reply: true });
  assert.deepEqual(background.shown(1), NORMAL);
});

test("the reload mark stays when the old page only changes its address", async () => {
  const background = startBackground({ 1: {} });
  await background.fire("installed", { reason: "install" });
  await background.fire("updated", 1, { status: "loading" });
  await background.fire("updated", 1, { status: "complete" });
  assert.deepEqual(background.shown(1), RELOAD);
});

test("moving between pages in one tab leaves no old mark", async () => {
  const background = startBackground({ 1: {} });
  await background.fire("installed", { reason: "install" });
  // The empty one is a freshly loaded page without the content script.
  for (const [tab, expected] of [
    [CHROME_PAGE, UNSUPPORTED], [{ reply: true }, NORMAL], [WEB_STORE, UNSUPPORTED],
    [{ reply: true }, NORMAL], [{ reply: false }, UNSUPPORTED], [{}, UNSUPPORTED]
  ]) {
    await background.load(1, tab);
    assert.deepEqual(background.shown(1), expected);
  }
});

test("switching to a tab marks it if it was missed, with the right hint", async () => {
  const background = startBackground({ 1: {}, 2: { reply: true } });
  await background.load(3, {});
  for (const tabId of [1, 2, 3]) await background.fire("activated", { tabId });
  assert.deepEqual(background.shown(1), RELOAD);
  assert.deepEqual(background.shown(2), NORMAL);
  assert.deepEqual(background.shown(3), UNSUPPORTED);
});

test("changing the label updates every tab, and an empty label clears the marks", async () => {
  const background = startBackground({ 1: {}, 2: CHROME_PAGE, 3: { reply: true } }, " \n ");
  await background.fire("installed", { reason: "install" });
  for (const id of [1, 2, 3]) assert.deepEqual(background.shown(id), NORMAL);
  await background.setLabel("Work");
  assert.deepEqual(background.shown(1), RELOAD);
  assert.deepEqual(background.shown(2), UNSUPPORTED);
  assert.deepEqual(background.shown(3), NORMAL);
  await background.setLabel("");
  for (const id of [1, 2, 3]) assert.deepEqual(background.shown(id), NORMAL);
});

test("turning the extension on checks every tab, but waking up does not", async () => {
  const session = {};
  const background = startBackground({ 1: {} }, "Work", undefined, session);
  await background.settle();
  assert.deepEqual(background.shown(1), RELOAD);
  const awake = startBackground({ 1: {} }, "Work", undefined, session);
  await awake.settle();
  assert.deepEqual(awake.shown(1), NORMAL);
});

test("a loading tab is not marked", async () => {
  const background = startBackground({ 1: { status: "loading" } });
  await background.fire("installed", { reason: "install" });
  assert.deepEqual(background.shown(1), NORMAL);
});

test("a tab closed during the check is ignored", async () => {
  const background = startBackground({});
  await background.fire("updated", 9, { status: "complete" });
  assert.deepEqual(background.shown(9), NORMAL);
});
