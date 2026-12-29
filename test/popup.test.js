const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const titleUtils = require("../extension/title-utils.js");

function startPopup(initial, deferGet = false, tab = { id: 1, reply: true }) {
  const settings = { ...initial };
  const writes = [];
  let finishGet;
  let timers = [];
  let saveError;
  let keydown;
  let closed = false;

  function element(value = "") {
    const listeners = {};
    return {
      value,
      checked: false,
      textContent: "",
      focus() { document.activeElement = this; },
      addEventListener(event, listener) { listeners[event] = listener; },
      dispatch(event) { listeners[event](); }
    };
  }

  const name = element();
  const preview = element();
  const status = element();
  const statusClasses = new Set();
  const saveStatus = {
    classList: {
      toggle(name, on) { if (on) statusClasses.add(name); else statusClasses.delete(name); }
    }
  };
  const pageNotice = element();
  pageNotice.hidden = true;
  const noticeText = element();
  const reloadButton = element();
  const reloads = [];
  let tabUpdated;
  const before = element("before");
  const after = element("after");
  before.checked = true;
  const inputs = [before, after];
  const elements = {
    profileName: name, preview, saveStatus, status, pageNotice,
    pageNoticeText: noticeText, reloadTab: reloadButton
  };
  const document = {
    body: {},
    documentElement: {},
    getElementById: (id) => elements[id],
    querySelectorAll: () => inputs,
    querySelector: () => inputs.find((input) => input.checked)
  };
  document.activeElement = document.body;
  const chrome = {
    runtime: {},
    tabs: {
      query(options, callback) { callback(tab ? [tab] : []); },
      onUpdated: { addListener(callback) { tabUpdated = callback; } },
      reload(id) { reloads.push(id); },
      getZoomSettings(id, callback) {
        // In Chrome this runs later, when the earlier error is gone.
        delete chrome.runtime.lastError;
        callback({ mode: "manual", scope: "per-tab", defaultZoomFactor: 1 });
      },
      setZoomSettings(id, zoom, callback) {
        // The page's own settings must be written back unchanged.
        assert.deepEqual({ ...zoom }, { mode: "manual", scope: "per-tab" });
        if (tab.protected) chrome.runtime.lastError = { message: "Cannot access a chrome:// URL" };
        callback();
        delete chrome.runtime.lastError;
      },
      sendMessage(id, message, callback) {
        if (tab.reply === undefined) chrome.runtime.lastError = { message: "No receiver" };
        callback(tab.reply);
        delete chrome.runtime.lastError;
      }
    },
    storage: {
      local: {
        get(defaults, callback) {
          const snapshot = { ...defaults, ...settings };
          if (deferGet) finishGet = () => callback(snapshot);
          else callback(snapshot);
        },
        set(values, callback) {
          writes.push(JSON.parse(JSON.stringify(values)));
          if (saveError) {
            chrome.runtime.lastError = { message: saveError };
            saveError = null;
          } else {
            Object.assign(settings, values);
          }
          callback();
          delete chrome.runtime.lastError;
        }
      }
    }
  };
  const window = {
    addEventListener(event, listener) {
      if (event === "keydown") keydown = listener;
    },
    close() { closed = true; }
  };
  const context = vm.createContext({
    document, chrome, console: { error() {} }, window,
    setTimeout(callback) { timers.push(callback); return callback; },
    clearTimeout(timer) { timers = timers.filter((item) => item !== timer); },
    ProfileTitleUtils: titleUtils
  });
  vm.runInContext(readFileSync(join(__dirname, "..", "extension", "popup.js"), "utf8"), context);
  return {
    name, preview, status, pageNotice, noticeText, reloadButton, reloads, settings, writes,
    updateTab(id, changes) { tabUpdated(id, changes); },
    get statusClasses() { return [...statusClasses].sort(); },
    get timerCount() { return timers.length; },
    runTimers() { for (const timer of timers.splice(0)) timer(); },
    failNextSave() { saveError = "Storage failed"; },
    choose(position) {
      before.checked = position === "before";
      after.checked = position === "after";
      inputs.find((input) => input.checked).dispatch("change");
    },
    get position() { return inputs.find((input) => input.checked).value; },
    get focused() { return document.activeElement; },
    get closed() { return closed; },
    focusPosition() { before.focus(); },
    pressKey(key, isComposing = false) { keydown({ key, isComposing }); },
    finishGet() { finishGet(); }
  };
}

test("Escape closes the popup without interrupting text composition", () => {
  const popup = startPopup({});
  popup.pressKey("Enter");
  popup.pressKey("Escape", true);
  assert.equal(popup.closed, false);
  popup.pressKey("Escape");
  assert.equal(popup.closed, true);
});

test("the popup focuses an empty label without interrupting existing input", () => {
  const empty = startPopup({ profileName: "  " });
  assert.equal(empty.focused, empty.name);

  const populated = startPopup({ profileName: "Work" });
  assert.notEqual(populated.focused, populated.name);

  const delayed = startPopup({ profileName: "" }, true);
  delayed.focusPosition();
  const focused = delayed.focused;
  delayed.finishGet();
  assert.equal(delayed.focused, focused);
});

test("previously saved long labels remain unchanged", () => {
  const label = "A".repeat(50);
  const popup = startPopup({ profileName: label });
  assert.equal(popup.name.value, label);
  assert.equal(popup.preview.textContent, `${label} | Website`);
  popup.choose("after");
  assert.equal(popup.settings.profileName, label);
  assert.equal(popup.preview.textContent, `Website | ${label}`);
  assert.deepEqual(popup.writes, [{ position: "after" }]);
});

test("the popup defaults to before and saves position without replacing the label", () => {
  const popup = startPopup({ profileName: "Work" });
  assert.equal(popup.position, "before");
  assert.equal(popup.preview.textContent, "Work | Website");
  popup.choose("after");
  assert.equal(popup.preview.textContent, "Website | Work");
  assert.deepEqual(popup.writes, [{ position: "after" }]);
  assert.equal(popup.settings.profileName, "Work");
  popup.choose("before");
  assert.equal(popup.preview.textContent, "Work | Website");
  assert.deepEqual(popup.writes[1], { position: "before" });

  popup.choose("after");
  popup.name.value = "";
  popup.name.dispatch("input");
  assert.equal(popup.preview.textContent, "Website");
  assert.equal(popup.settings.position, "after");
});

test("the popup confirms a save after a pause and hides the message later", () => {
  const popup = startPopup({ profileName: "Work" });
  popup.choose("after");
  assert.equal(popup.settings.position, "after");
  assert.equal(popup.status.textContent, "");
  popup.choose("before");
  assert.equal(popup.timerCount, 1);
  popup.runTimers();
  assert.equal(popup.status.textContent, "Saved");
  assert.deepEqual(popup.statusClasses, ["saved", "visible"]);
  // The text and checkmark stay in place while they fade out.
  popup.runTimers();
  assert.equal(popup.status.textContent, "Saved");
  assert.deepEqual(popup.statusClasses, ["saved"]);
  popup.runTimers();
  assert.equal(popup.status.textContent, "");
  assert.deepEqual(popup.statusClasses, []);
});

test("a save error replaces the confirmation and stays until a save succeeds", () => {
  const popup = startPopup({ profileName: "Work" });
  popup.choose("before");
  popup.failNextSave();
  popup.choose("after");
  popup.runTimers();
  assert.equal(popup.status.textContent, "Could not save settings.");
  assert.deepEqual(popup.statusClasses, ["visible"]);
  popup.choose("before");
  assert.equal(popup.status.textContent, "");
  popup.runTimers();
  assert.equal(popup.status.textContent, "Saved");
});

test("the popup restores a saved after position", () => {
  const popup = startPopup({ profileName: "Work", position: "after" });
  assert.equal(popup.position, "after");
  assert.equal(popup.preview.textContent, "Website | Work");
  assert.equal(popup.writes.length, 0);
});

test("the popup defaults invalid positions to before", () => {
  const popup = startPopup({ profileName: "Work", position: "invalid" });
  assert.equal(popup.position, "before");
  assert.equal(popup.preview.textContent, "Work | Website");
});

test("popup changes made before settings load are preserved", () => {
  const popup = startPopup({ profileName: "Old", position: "after" }, true);
  popup.name.value = "New";
  popup.name.dispatch("input");
  popup.choose("before");
  popup.finishGet();
  assert.equal(popup.name.value, "New");
  assert.equal(popup.position, "before");
  assert.equal(popup.preview.textContent, "New | Website");
});

test("the popup shows no notice when the label works or the page is loading", () => {
  for (const tab of [{ id: 1, reply: true }, { id: 1, status: "loading" }, null]) {
    assert.equal(startPopup({ profileName: "Work" }, false, tab).pageNotice.hidden, true);
  }
});

test("the popup explains that protected pages can't show the label", () => {
  const popup = startPopup({ profileName: "Work" }, false, { id: 1, protected: true });
  assert.equal(popup.pageNotice.hidden, false);
  assert.match(popup.noticeText.textContent, /^Chrome doesn't allow/);
  assert.equal(popup.reloadButton.hidden, true);
});

test("the popup offers to reload a tab opened before the extension started", () => {
  const tab = { id: 7 };
  const popup = startPopup({ profileName: "Work" }, false, tab);
  assert.match(popup.noticeText.textContent, /^Reload this tab/);
  assert.equal(popup.reloadButton.hidden, false);
  popup.reloadButton.dispatch("click");
  assert.deepEqual(popup.reloads, [7]);
  assert.equal(popup.pageNotice.hidden, true);
  popup.updateTab(8, { status: "complete" });
  assert.equal(popup.pageNotice.hidden, true);

  popup.updateTab(7, { status: "complete" });
  assert.match(popup.noticeText.textContent, /^Chrome doesn't allow/);
  tab.reply = true;
  popup.updateTab(7, { status: "complete" });
  assert.equal(popup.pageNotice.hidden, true);
});

test("the popup explains when a website keeps changing its title", () => {
  const popup = startPopup({ profileName: "Work" }, false, { id: 1, reply: false, url: "https://example.com/" });
  assert.match(popup.noticeText.textContent, /keeps changing its title/);
  assert.equal(popup.reloadButton.hidden, true);
});
