(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.ProfileTitleUtils = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // Unread counters such as "(3) " or "[12+] ". Longer numbers may be years.
  const COUNTER = /^(?:\(\d{1,3}\+?\)|\[\d{1,3}\+?\])\s*/;

  function normalizeName(name) {
    // document.title collapses whitespace, so the label must match that form.
    return typeof name === "string" ? name.replace(/[\t\n\f\r ]+/g, " ").trim() : "";
  }

  function getBaseTitle(title, hostname) {
    const text = typeof title === "string" ? title.trim() : "";
    return text || (typeof hostname === "string" && hostname.trim()
      ? hostname.trim()
      : "Tab");
  }

  // The title for a page without one: the file name for files, otherwise the site.
  function getFallbackTitle(location, contentType) {
    const isHtml = !contentType || /^(text\/html|application\/xhtml\+xml)$/.test(contentType);
    if (!isHtml || location.protocol === "file:") {
      const name = (location.pathname || "").split("/").pop();
      try {
        if (name) return decodeURIComponent(name);
      } catch {
        return name;
      }
    }
    return location.hostname || "Tab";
  }

  function normalizePosition(position) {
    return position === "after" ? "after" : "before";
  }

  // The label with the separator between it and the page title.
  function formatLabel(name, position) {
    return normalizePosition(position) === "before" ? `${name} | ` : ` | ${name}`;
  }

  function removeLabel(title, name, position) {
    if (typeof title !== "string") return "";
    const normalized = normalizeName(name);
    if (!normalized) return title;
    const before = normalizePosition(position) === "before";
    const label = formatLabel(normalized, position);
    let result = title;
    while (before ? result.startsWith(label) : result.endsWith(label)) {
      result = before ? result.slice(label.length) : result.slice(0, -label.length);
    }
    return result;
  }

  function applyTitle(title, name, hostname, position) {
    const normalized = normalizeName(name);
    if (!normalized) return typeof title === "string" ? title : "";
    const base = removeLabel(getBaseTitle(title, hostname), normalized, position);
    return normalizePosition(position) === "before"
      ? formatLabel(normalized, position) + base
      : base + formatLabel(normalized, position);
  }

  class TitleManager {
    constructor(hostname, initialTitle = "") {
      this.hostname = hostname || "";
      this.originalTitle = initialTitle;
      this.renderedTitle = this.originalTitle;
      this.name = "";
      this.position = "before";
      this.ownsLabel = false;
    }

    setOptions(name, position, currentTitle) {
      const normalized = normalizeName(name);
      if (typeof currentTitle === "string" && currentTitle !== this.renderedTitle) {
        this.originalTitle = this.readPageTitle(currentTitle);
      }
      this.name = normalized;
      this.position = normalizePosition(position);
      return this.render();
    }

    syncFromDocument(title) {
      if (title !== this.renderedTitle) {
        this.originalTitle = this.readPageTitle(title);
      }
      return this.render();
    }

    readPageTitle(title) {
      if (!this.ownsLabel) return title;
      if (this.position === "before") {
        // A page may put a new counter in front of the label, which would
        // otherwise pile up with the counter already behind the label.
        const counter = title.match(COUNTER)?.[0];
        const rest = counter ? title.slice(counter.length) : "";
        const unlabeled = removeLabel(rest, this.name, this.position);
        if (unlabeled !== rest) return counter + unlabeled.replace(COUNTER, "");
      }
      // A page may extend the title that the extension previously rendered.
      if (title.includes(this.renderedTitle)) {
        return title.replace(
          this.renderedTitle,
          // A function keeps "$" sequences in the title literal.
          () => removeLabel(this.renderedTitle, this.name, this.position)
        );
      }
      return removeLabel(title, this.name, this.position);
    }

    render() {
      const base = getBaseTitle(this.originalTitle, this.hostname);
      this.ownsLabel = Boolean(this.name) &&
        removeLabel(base, this.name, this.position) === base;
      this.renderedTitle = this.name
        ? applyTitle(this.originalTitle, this.name, this.hostname, this.position)
        : this.originalTitle;
      return this.renderedTitle;
    }
  }

  return {
    normalizeName,
    normalizePosition,
    getBaseTitle,
    getFallbackTitle,
    removeLabel,
    applyTitle,
    TitleManager
  };
});
