const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

function startContentScript(title, settings, deferGet = false, readyState = "complete", file = {}) {
  // Like the browser: the first HTML <title> counts and whitespace collapses.
  const elements = [];
  function createElement(text, namespaceURI = "http://www.w3.org/1999/xhtml") {
    return {
      text, namespaceURI,
      remove() { elements.splice(elements.indexOf(this), 1); mutated = true; }
    };
  }
  const firstTitle = () => elements.find((element) => element.namespaceURI.endsWith("xhtml"));
  let mutated = false;
  let now = 0;
  let timers = [];
  let onReady;
  let onVisible;
  const history = [];
  if (title) elements.push(createElement(title));
  let writes = 0;
  let storageListener;
  let messageListener;
  let observerCallback;
  let finishGet;
  const document = {
    documentElement: {},
    contentType: file.contentType ?? "text/html",
    get readyState() { return readyState; },
    querySelectorAll() { return [...elements]; },
    addEventListener(type, callback) {
      if (type === "DOMContentLoaded") onReady = callback;
      if (type === "visibilitychange") onVisible = callback;
    },
    get title() {
      return (firstTitle()?.text ?? "").replace(/[\t\n\f\r ]+/g, " ").replace(/^ | $/g, "");
    },
    set title(value) {
      writes++;
      history.push(value);
      mutated = true;
      if (!firstTitle()) elements.push(createElement(""));
      firstTitle().text = value;
    }
  };
  const chrome = {
    runtime: { onMessage: { addListener(callback) { messageListener = callback; } } },
    storage: {
      local: {
        get(defaults, callback) {
          const result = {};
          for (const key of Object.keys(defaults)) {
            result[key] = Object.hasOwn(settings, key) ? settings[key] : defaults[key];
          }
          if (deferGet) finishGet = () => callback(result);
          else callback(result);
        }
      },
      onChanged: {
        addListener(callback) { storageListener = callback; }
      }
    }
  };
  class MutationObserver {
    constructor(callback) { observerCallback = callback; }
    observe() {}
  }
  const context = vm.createContext({
    document, chrome, MutationObserver, console,
    Date: { now: () => now },
    setTimeout(callback, delay) {
      const timer = { callback, at: now + delay };
      timers.push(timer);
      return timer;
    },
    clearTimeout(timer) { timers = timers.filter((item) => item !== timer); },
    window: {
      location: { protocol: "https:", hostname: "example.com", pathname: file.pathname ?? "/" }
    }
  });
  for (const file of ["title-utils.js", "content.js"]) {
    vm.runInContext(readFileSync(join(__dirname, "..", "extension", file), "utf8"), context);
  }
  return {
    get title() { return document.title; },
    history,
    show() { onVisible?.(); },
    get titleCount() { return elements.length; },
    get timerCount() { return timers.length; },
    get writes() { return writes; },
    change(changes) {
      const event = {};
      for (const [key, value] of Object.entries(changes)) {
        settings[key] = value;
        event[key] = { newValue: value };
      }
      storageListener(event, "local");
    },
    changePageTitle(value) { document.title = value; },
    canLabel() {
      let response;
      messageListener({ type: "canLabel" }, {}, (value) => { response = value; });
      return response;
    },
    observe() { observerCallback(); },
    addTitle(text, namespaceURI) {
      elements.push(createElement(text, namespaceURI));
      mutated = true;
    },
    // Delivers mutations until the title settles; the page may react to each.
    settle(pageReaction = () => {}) {
      for (let round = 0; mutated; round++) {
        assert.ok(round < 200, "title changes never settle");
        mutated = false;
        observerCallback();
        pageReaction(document);
      }
    },
    finishLoading() { readyState = "interactive"; onReady(); },
    advance(ms) {
      now += ms;
      const due = timers.filter((timer) => timer.at <= now);
      timers = timers.filter((timer) => timer.at > now);
      for (const timer of due) timer.callback();
    },
    finishGet() { finishGet(); }
  };
}

test("saved labels with missing or invalid positions default to before", () => {
  for (const settings of [
    { profileName: "Work", enabled: false },
    { profileName: "Work", position: "invalid" }
  ]) {
    assert.equal(startContentScript("Gmail", settings).title, "Work | Gmail");
  }
});

test("position and label changes update an open page immediately", () => {
  const page = startContentScript("Gmail", { profileName: "Work", position: "after" });
  page.change({ position: "before" });
  assert.equal(page.title, "Work | Gmail");
  page.change({ profileName: "Personal" });
  assert.equal(page.title, "Personal | Gmail");
  page.change({ position: "after" });
  assert.equal(page.title, "Gmail | Personal");
  page.change({ profileName: "Work" });
  assert.equal(page.title, "Gmail | Work");
  page.change({ profileName: "" });
  assert.equal(page.title, "Gmail");
});

test("position changes with an empty label do not change the page title", () => {
  const page = startContentScript("", { profileName: "" });
  page.change({ position: "before" });
  page.observe();
  assert.equal(page.title, "");
  assert.equal(page.writes, 0);
  page.change({ profileName: "Work" });
  assert.equal(page.title, "Work | example.com");
});

test("page title updates keep the selected position without observer loops", () => {
  const page = startContentScript("Gmail", { profileName: "Work", position: "before" });
  page.changePageTitle("Inbox (3)");
  page.observe();
  assert.equal(page.title, "Work | Inbox (3)");
  const writes = page.writes;
  page.observe();
  assert.equal(page.writes, writes);
  page.change({ profileName: "" });
  assert.equal(page.title, "Inbox (3)");
});

test("a page title containing brackets is preserved across position changes", () => {
  const page = startContentScript("[Draft] Report", { profileName: "Work", position: "after" });
  assert.equal(page.title, "[Draft] Report | Work");
  page.change({ position: "before" });
  assert.equal(page.title, "Work | [Draft] Report");
  page.change({ profileName: "" });
  assert.equal(page.title, "[Draft] Report");
});

test("changes arriving before the initial storage read are not lost", () => {
  const page = startContentScript("Gmail", { profileName: "Work", position: "after" }, true);
  page.change({ position: "before" });
  page.change({ profileName: "Personal" });
  page.finishGet();
  assert.equal(page.title, "Personal | Gmail");
});

test("a label with repeated spaces settles instead of being added forever", () => {
  for (const position of ["before", "after"]) {
    const page = startContentScript("Gmail", { profileName: " My  \t Work ", position });
    page.settle();
    assert.equal(page.title, position === "before" ? "My Work | Gmail" : "Gmail | My Work");
    assert.equal(page.writes, 1);
    page.change({ profileName: "" });
    assert.equal(page.title, "Gmail");
  }
});

test("a title that arrives while the page loads is not hidden by the hostname", () => {
  const page = startContentScript("", { profileName: "Work", position: "after" }, false, "loading");
  page.observe();
  assert.equal(page.writes, 0);
  page.addTitle("Real title");
  page.settle();
  assert.equal(page.title, "Real title | Work");
  assert.equal(page.titleCount, 1);
});

test("a loaded page without a title uses the hostname", () => {
  const page = startContentScript("", { profileName: "Work", position: "after" }, false, "loading");
  page.finishLoading();
  page.settle();
  assert.equal(page.title, "example.com | Work");
  page.change({ profileName: "" });
  page.settle();
  assert.equal(page.title, "");
  assert.equal(page.titleCount, 0);
});

test("a title element added after loading replaces the hostname title", () => {
  const page = startContentScript("", { profileName: "Work", position: "after" });
  assert.equal(page.title, "example.com | Work");
  page.addTitle("Real title");
  page.settle();
  assert.equal(page.title, "Real title | Work");
  assert.equal(page.titleCount, 1);
  page.change({ profileName: "" });
  assert.equal(page.title, "Real title");
});

test("a title the page writes over the hostname title is kept", () => {
  const page = startContentScript("", { profileName: "Work", position: "after" });
  page.changePageTitle("Inbox");
  page.settle();
  assert.equal(page.title, "Inbox | Work");
  page.addTitle("Second title");
  page.settle();
  assert.equal(page.title, "Inbox | Work");
  assert.equal(page.titleCount, 2);
});

test("titles inside SVG images do not replace the hostname title", () => {
  const page = startContentScript("", { profileName: "Work", position: "after" });
  page.addTitle("Icon", "http://www.w3.org/2000/svg");
  page.settle();
  assert.equal(page.title, "example.com | Work");
});

test("a page that keeps restoring its title does not cause an endless loop", () => {
  const page = startContentScript("Gmail", { profileName: "Work", position: "after" });
  const restore = (document) => {
    if (document.title !== "Gmail") document.title = "Gmail";
  };
  page.settle(restore);
  for (let i = 0; i < 10; i++) {
    page.advance(1000);
    page.settle(restore);
  }
  assert.equal(page.title, "Gmail");
  assert.equal(page.timerCount, 0);
  assert.equal(page.canLabel(), false);

  page.change({ profileName: "Personal" });
  page.settle();
  assert.equal(page.title, "Gmail | Personal");
  assert.equal(page.canLabel(), true);
});

test("the label returns after a page stops restoring its title", () => {
  const page = startContentScript("Gmail", { profileName: "Work", position: "after" });
  page.settle((document) => {
    if (document.title !== "Gmail") document.title = "Gmail";
  });
  assert.equal(page.title, "Gmail");
  page.advance(1000);
  page.settle();
  assert.equal(page.title, "Gmail | Work");
});

test("a frequently changing title keeps its label", () => {
  const page = startContentScript("Gmail", { profileName: "Work", position: "after" });
  for (let i = 0; i < 50; i++) {
    page.advance(50);
    page.changePageTitle(`Step ${i}`);
    page.settle();
    assert.equal(page.title, `Step ${i} | Work`);
  }
});

test("a PDF gets its label back after Chrome's viewer replaces the tab title", () => {
  const page = startContentScript("", { profileName: "Work", position: "before" }, false, "complete",
    { contentType: "application/pdf", pathname: "/files/Annual%20report.pdf" });
  const labeled = "Work | Annual report.pdf";
  assert.equal(page.title, labeled);
  page.settle();
  const expected = [labeled];
  // The title has to change for Chrome to update the tab.
  page.advance(300);
  page.settle();
  expected.push("Annual report.pdf", labeled);
  assert.deepEqual(page.history, expected);
  page.show();
  page.settle();
  expected.push("Annual report.pdf", labeled);
  assert.deepEqual(page.history, expected);
  page.advance(60000);
  page.settle();
  assert.equal(page.title, labeled);
  assert.equal(page.timerCount, 0);
});

test("a PDF is left alone without a label, and web pages are not rewritten", () => {
  const pdf = startContentScript("", { profileName: "" }, false, "complete",
    { contentType: "application/pdf", pathname: "/a.pdf" });
  pdf.advance(60000);
  pdf.show();
  assert.equal(pdf.writes, 0);

  const page = startContentScript("Gmail", { profileName: "Work" });
  page.advance(60000);
  page.show();
  assert.equal(page.writes, 1);
});
