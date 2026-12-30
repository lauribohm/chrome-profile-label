// Matches the toolbar icon to the color theme, and shows a badge on tabs that
// can't show the label.
importScripts("title-utils.js");

const { normalizeName } = globalThis.ProfileTitleUtils;
const THEMES = ["light", "dark"];
const NORMAL = { text: "", title: "Profile Label for Google Chrome™" };
const RELOAD = { text: "!", title: "Reload this tab to add the label" };
const UNSUPPORTED = { text: "-", title: "Labels can't be added on this page" };
// The latest check of each tab, so that checks finish in order.
const checks = new Map();
let currentTheme;

function setTheme(theme) {
  if (!THEMES.includes(theme) || theme === currentTheme) return;
  currentTheme = theme;
  chrome.action.setIcon({
    path: { 16: `/icons/icon-${theme}-16.png`, 32: `/icons/icon-${theme}-32.png` }
  });
  chrome.storage.local.set({ theme });
}

// Chrome forgets the icon when it closes.
async function restoreTheme() {
  const { theme } = await chrome.storage.local.get("theme");
  // A page may already have sent a newer theme.
  if (!currentTheme) setTheme(theme);
}

// Chrome rejects zoom changes on pages it protects from extensions. Writing the
// current settings back changes nothing and needs no permission.
async function isProtected(tabId) {
  const { mode, scope } = await chrome.tabs.getZoomSettings(tabId);
  try {
    await chrome.tabs.setZoomSettings(tabId, { mode, scope });
    return false;
  } catch {
    return true;
  }
}

async function chooseState(tabId, loaded) {
  const { profileName } = await chrome.storage.local.get({ profileName: "" });
  if (!normalizeName(profileName)) return NORMAL;
  // Checked again when the page has loaded.
  if ((await chrome.tabs.get(tabId)).status !== "complete") return NORMAL;

  try {
    const canLabel = await chrome.tabs.sendMessage(tabId, { type: "canLabel" });
    return canLabel ? NORMAL : UNSUPPORTED;
  } catch {
    // The content script is not running on the page.
  }
  if (await isProtected(tabId)) return UNSUPPORTED;
  // Reloading helps only if the page was opened before the extension started.
  // Chrome resets the title when a new page opens, so a title that is still
  // there belongs to this page. A page that just loaded without one is new.
  const title = await chrome.action.getTitle({ tabId });
  if (loaded) return title === RELOAD.title ? RELOAD : UNSUPPORTED;
  return title === UNSUPPORTED.title ? UNSUPPORTED : RELOAD;
}

async function updateBadge(tabId, loaded) {
  try {
    const { text, title } = await chooseState(tabId, loaded);
    await chrome.action.setBadgeText({ tabId, text });
    await chrome.action.setTitle({ tabId, title });
  } catch {
    // The tab was closed during the check.
  }
}

function checkTab(tabId, loaded = false) {
  const check = (checks.get(tabId) ?? Promise.resolve())
    .then(() => updateBadge(tabId, loaded))
    .then(() => {
      if (checks.get(tabId) === check) checks.delete(tabId);
    });
  checks.set(tabId, check);
}

async function checkAllTabs() {
  for (const { id } of await chrome.tabs.query({})) checkTab(id);
}

// Chrome sends no event when the extension is turned back on. Session storage is
// empty then, but not when the service worker just wakes up again.
async function checkAfterStart() {
  const { started } = await chrome.storage.session.get("started");
  if (started) return;
  await chrome.storage.session.set({ started: true });
  checkAllTabs();
}

restoreTheme();
checkAfterStart();
// Without this listener Chrome wouldn't start the service worker with the browser.
chrome.runtime.onStartup.addListener(restoreTheme);
chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "theme") setTheme(message.theme);
});

// Starts the service worker right after installation.
chrome.runtime.onInstalled.addListener(checkAllTabs);
// Also sent when a site changes its address without loading a new page.
chrome.tabs.onUpdated.addListener((tabId, changes) => {
  if (changes.status === "complete") checkTab(tabId, true);
});
chrome.tabs.onActivated.addListener(({ tabId }) => checkTab(tabId));
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes.profileName) checkAllTabs();
});
