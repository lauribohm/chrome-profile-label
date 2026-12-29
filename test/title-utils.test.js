const test = require("node:test");
const assert = require("node:assert/strict");
const {
  applyTitle,
  getFallbackTitle,
  normalizePosition,
  removeLabel,
  TitleManager
} = require("../extension/title-utils.js");

test("places the label before or after the title", () => {
  assert.equal(applyTitle("Gmail", "Work", "gmail.com", "before"), "Work | Gmail");
  assert.equal(applyTitle("Gmail", "Work", "gmail.com", "after"), "Gmail | Work");
});

test("missing and invalid positions default to before", () => {
  for (const position of [undefined, null, "", "AFTER", "invalid", 1]) {
    assert.equal(normalizePosition(position), "before");
    assert.equal(applyTitle("Gmail", "Work", "gmail.com", position), "Work | Gmail");
  }
});

test("prevents repeated labels in either position", () => {
  assert.equal(applyTitle("Work | Work | Gmail", "Work", "gmail.com", "before"), "Work | Gmail");
  assert.equal(applyTitle("Gmail | Work | Work", "Work", "gmail.com", "after"), "Gmail | Work");
});

test("changes position in both directions without duplicating the label", () => {
  const manager = new TitleManager("gmail.com", "Gmail");
  assert.equal(manager.setOptions("Work", "after", "Gmail"), "Gmail | Work");
  assert.equal(manager.setOptions("Work", "before", "Gmail | Work"), "Work | Gmail");
  assert.equal(manager.setOptions("Work", "after", "Work | Gmail"), "Gmail | Work");
});

test("changes the label in both positions", () => {
  for (const position of ["before", "after"]) {
    const manager = new TitleManager("gmail.com", "Gmail");
    const first = applyTitle("Gmail", "Work", "gmail.com", position);
    const second = applyTitle("Gmail", "Personal", "gmail.com", position);
    assert.equal(manager.setOptions("Work", position, "Gmail"), first);
    assert.equal(manager.setOptions("Personal", position, first), second);
    assert.equal(manager.setOptions("", position, second), "Gmail");
  }
});

test("removes the previous label when the page title also changed", () => {
  const after = new TitleManager("gmail.com", "Gmail");
  after.setOptions("Work", "after", "Gmail");
  assert.equal(after.setOptions("Personal", "before", "Inbox | Work"), "Personal | Inbox");

  const before = new TitleManager("gmail.com", "Gmail");
  before.setOptions("Work", "before", "Gmail");
  assert.equal(before.setOptions("Personal", "after", "Work | Inbox"), "Inbox | Personal");
});

test("an empty label leaves the title untouched in either position", () => {
  const manager = new TitleManager("gmail.com", "  Gmail  ");
  assert.equal(manager.setOptions("", "before", "  Gmail  "), "  Gmail  ");
  assert.equal(manager.setOptions("   ", "after", "  Gmail  "), "  Gmail  ");
  assert.equal(applyTitle("", "", "gmail.com", "before"), "");
});

test("clearing the label restores an empty title after using the hostname", () => {
  const manager = new TitleManager("example.com", "");
  assert.equal(manager.setOptions("Work", "before", ""), "Work | example.com");
  assert.equal(manager.setOptions("", "before", "Work | example.com"), "");
});

test("clearing the label restores the original title whitespace", () => {
  const manager = new TitleManager("example.com", "  Inbox  ");
  assert.equal(manager.setOptions("Work", "after", "  Inbox  "), "Inbox | Work");
  assert.equal(manager.setOptions("", "after", "Inbox | Work"), "  Inbox  ");
});

test("labels with special characters are matched literally", () => {
  assert.equal(applyTitle("Gmail", "R&D / [A]", "gmail.com", "before"), "R&D / [A] | Gmail");
  assert.equal(removeLabel("Gmail | R&D / [A]", "R&D / [A]", "after"), "Gmail");
});

test("page title updates keep the selected position", () => {
  for (const position of ["before", "after"]) {
    const manager = new TitleManager("gmail.com", "Gmail");
    manager.setOptions("Work", position, "Gmail");
    const updated = applyTitle("Inbox (3)", "Work", "gmail.com", position);
    assert.equal(manager.syncFromDocument("Inbox (3)"), updated);
    assert.equal(manager.setOptions("", position, updated), "Inbox (3)");
  }
});

test("page changes built from the displayed title do not duplicate the label", () => {
  const after = new TitleManager("gmail.com", "Gmail");
  after.setOptions("Work", "after", "Gmail");
  assert.equal(after.syncFromDocument("Gmail | Work (3)"), "Gmail (3) | Work");
  assert.equal(after.setOptions("Work", "before", "Gmail (3) | Work"), "Work | Gmail (3)");

  const before = new TitleManager("gmail.com", "Gmail");
  before.setOptions("Work", "before", "Gmail");
  assert.equal(before.syncFromDocument("(3) Work | Gmail"), "Work | (3) Gmail");
});

test("preserves brackets that belong to the page title", () => {
  const manager = new TitleManager("example.com", "[Draft] Report");
  assert.equal(manager.setOptions("Work", "after", "[Draft] Report"), "[Draft] Report | Work");
  assert.equal(manager.setOptions("Work", "before", "[Draft] Report | Work"), "Work | [Draft] Report");
  assert.equal(manager.setOptions("", "before", "Work | [Draft] Report"), "[Draft] Report");
});

test("preserves a matching label when the page itself owns it", () => {
  const manager = new TitleManager("example.com", "Draft | Report");
  assert.equal(manager.setOptions("Draft", "before", "Draft | Report"), "Draft | Report");
  assert.equal(manager.syncFromDocument("Draft | Updated"), "Draft | Updated");
  assert.equal(manager.setOptions("", "before", "Draft | Updated"), "Draft | Updated");

  const after = new TitleManager("example.com", "Report | Draft");
  assert.equal(after.setOptions("Draft", "after", "Report | Draft"), "Report | Draft");
  assert.equal(after.syncFromDocument("Updated | Draft"), "Updated | Draft");
  assert.equal(after.setOptions("", "after", "Updated | Draft"), "Updated | Draft");
});

test("repeated whitespace in a label is collapsed", () => {
  assert.equal(applyTitle("Gmail", " My  \t Work ", "gmail.com", "after"), "Gmail | My Work");
  assert.equal(removeLabel("Gmail | My Work", "My  Work", "after"), "Gmail");
});

test("counters built from the displayed title do not pile up", () => {
  for (const position of ["before", "after"]) {
    const manager = new TitleManager("chat.com", "Chat");
    let title = manager.setOptions("Work", position, "Chat");
    for (const count of ["(1)", "(2)", "(99+)"]) {
      title = manager.syncFromDocument(`${count} ${title.replace(/^\(\d+\+?\) /, "")}`);
      assert.equal(title, applyTitle(`${count} Chat`, "Work", "chat.com", position));
    }
    assert.equal(manager.setOptions("", position, title), "(99+) Chat");
  }
});

test("counters added to a title the page saved earlier do not repeat the label", () => {
  for (const position of ["before", "after"]) {
    const manager = new TitleManager("chat.com", "Chat");
    const saved = manager.setOptions("Work", position, "Chat");
    for (const count of ["(1)", "(2)"]) {
      assert.equal(manager.syncFromDocument(`${count} ${saved}`),
        applyTitle(`${count} Chat`, "Work", "chat.com", position));
    }
    assert.equal(manager.syncFromDocument(saved), saved);
  }
});

test("a year in the page title is not treated as a counter", () => {
  const manager = new TitleManager("example.com", "(2024) Report");
  const title = manager.setOptions("Work", "before", "(2024) Report");
  assert.equal(manager.syncFromDocument(`(1) ${title}`), "Work | (1) (2024) Report");
});

test("dollar signs in the page title are kept", () => {
  for (const base of ["Cost $$5", "A $& B", "A $' B"]) {
    const manager = new TitleManager("example.com", base);
    const title = manager.setOptions("Work", "after", base);
    assert.equal(manager.syncFromDocument(`New: ${title}`), `New: ${base} | Work`);
  }
});

test("a hyphen or pipe in the page title is not mistaken for the label", () => {
  for (const base of ["Report - Work", "Work - Report", "News | Site"]) {
    for (const position of ["before", "after"]) {
      const manager = new TitleManager("example.com", base);
      const title = manager.setOptions("Work", position, base);
      assert.equal(title, position === "before" ? `Work | ${base}` : `${base} | Work`);
      assert.equal(manager.setOptions("", position, title), base);
    }
  }
});

test("files without a title use the file name and web pages the hostname", () => {
  const web = (pathname) => ({ protocol: "https:", hostname: "example.com", pathname });
  assert.equal(getFallbackTitle(web("/a/My%20file.pdf"), "application/pdf"), "My file.pdf");
  assert.equal(getFallbackTitle(web("/note.txt"), "text/plain"), "note.txt");
  assert.equal(getFallbackTitle(web("/100%.txt"), "text/plain"), "100%.txt");
  assert.equal(getFallbackTitle(web("/"), "application/json"), "example.com");
  assert.equal(getFallbackTitle(web("/page.html"), "text/html"), "example.com");
  const file = { protocol: "file:", hostname: "", pathname: "/home/page.html" };
  assert.equal(getFallbackTitle(file, "text/html"), "page.html");
  assert.equal(getFallbackTitle({ ...file, pathname: "/home/" }, "text/html"), "Tab");
});
