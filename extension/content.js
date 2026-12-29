(() => {
  const { TitleManager, getFallbackTitle } = globalThis.ProfileTitleUtils;

  const fallbackTitle = getFallbackTitle(window.location, document.contentType);
  const initialTitle = typeof document.title === "string" ? document.title : "";
  const manager = new TitleManager(fallbackTitle, initialTitle);
  const defaults = { profileName: "", position: "before" };
  let settings;
  const pendingChanges = {};

  // Limits for pages or extensions that keep changing the title back.
  const MAX_WRITES = 10;
  const WRITE_WINDOW_MS = 100;
  const RETRY_DELAY_MS = 1000;
  const MAX_RETRIES = 3;
  // Large files can take a while to load.
  const PDF_RETRY_DELAYS_MS = [300, 1000, 2500, 5000, 10000, 20000, 40000];
  let recentWrites = [];
  let retries = 0;
  let retryTimer;
  let paused = false;

  let optionsChanged = false;
  // The <title> element the extension created for a page without one.
  let fallbackElement = null;

  function getTitleElements() {
    // Inline SVG images can also contain <title> elements.
    return Array.from(document.querySelectorAll("title"))
      .filter((element) => element.namespaceURI === "http://www.w3.org/1999/xhtml");
  }

  function canWrite() {
    const now = Date.now();
    recentWrites = recentWrites.filter((time) => now - time < WRITE_WINDOW_MS);
    if (recentWrites.length < MAX_WRITES) {
      recentWrites.push(now);
      return true;
    }
    paused = true;
    if (retries < MAX_RETRIES) {
      retries++;
      retryTimer = setTimeout(() => {
        paused = false;
        updateTitle();
      }, RETRY_DELAY_MS);
    }
    return false;
  }

  function setDocumentTitle(title) {
    if (document.title === title || !canWrite()) return;
    if (fallbackElement && !title) {
      fallbackElement.remove();
      fallbackElement = null;
      return;
    }
    const createsElement = !document.title && getTitleElements().length === 0;
    document.title = title;
    if (createsElement) fallbackElement = getTitleElements()[0] || null;
  }

  function updateTitle() {
    if (!settings || paused || typeof document.title !== "string") return;
    if (fallbackElement) {
      // Only the first <title> counts, so make way for the page's own.
      if (getTitleElements().some((element) => element !== fallbackElement)) {
        fallbackElement.remove();
        fallbackElement = null;
      } else if (document.title !== manager.renderedTitle) {
        // The page now uses this element for its own title.
        fallbackElement = null;
      }
    }
    // The page's <title> may not have been parsed yet.
    if (!document.title && document.readyState === "loading") return;
    const nextTitle = optionsChanged
      ? manager.setOptions(settings.profileName, settings.position, document.title)
      : manager.syncFromDocument(document.title);
    optionsChanged = false;
    setDocumentTitle(nextTitle);
  }

  function applyOptions() {
    clearTimeout(retryTimer);
    recentWrites = [];
    retries = 0;
    paused = false;
    optionsChanged = true;
    updateTitle();
  }

  const observer = new MutationObserver(updateTitle);
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true
  });

  document.addEventListener("DOMContentLoaded", updateTitle);

  // Chrome's PDF viewer replaces the tab title when the file has loaded, but the
  // page can't see that. Setting the title again brings the label back.
  function reapplyTitle() {
    if (!manager.name || paused || !document.title) return;
    const title = document.title;
    // Chrome ignores a title that hasn't changed.
    document.title = fallbackTitle;
    document.title = title;
  }

  if (document.contentType === "application/pdf") {
    for (const delay of PDF_RETRY_DELAYS_MS) setTimeout(reapplyTitle, delay);
    document.addEventListener("visibilitychange", reapplyTitle);
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || (!changes.profileName && !changes.position)) return;
    const updated = {};
    for (const key of ["profileName", "position"]) {
      if (changes[key]) updated[key] = changes[key].newValue;
    }
    if (!settings) {
      Object.assign(pendingChanges, updated);
      return;
    }
    Object.assign(settings, updated);
    applyOptions();
  });

  // The popup and the toolbar icon ask whether this page can show the label.
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "canLabel") sendResponse(!paused);
  });

  chrome.storage.local.get(defaults, (options) => {
    if (chrome.runtime.lastError) {
      console.error("Could not load title settings:", chrome.runtime.lastError.message);
      return;
    }
    settings = { ...options, ...pendingChanges };
    applyOptions();
  });
})();
