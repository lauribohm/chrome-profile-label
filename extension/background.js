// Marks the toolbar icon when the label can't be shown on a tab.
const TITLE = "Profile Label for Google Chrome™";

async function hasLabel() {
  const { profileName } = await chrome.storage.local.get({ profileName: "" });
  return typeof profileName === "string" && profileName.trim() !== "";
}

async function isBlocked(tabId) {
  const tab = await chrome.tabs.get(tabId);
  // The content script may not have started yet; "complete" triggers a new check.
  if (tab.status === "loading") return false;
  try {
    return (await chrome.tabs.sendMessage(tabId, { type: "canLabel" })) !== true;
  } catch {
    // No content script, for example on chrome:// pages.
    return true;
  }
}

async function updateBadge(tabId) {
  try {
    const blocked = (await hasLabel()) && (await isBlocked(tabId));
    await Promise.all([
      chrome.action.setBadgeText({ tabId, text: blocked ? "i" : "" }),
      chrome.action.setTitle({
        tabId,
        title: blocked ? `Chrome doesn't allow adding the label on this page` : TITLE
      })
    ]);
  } catch {
    // The tab was closed during the check.
  }
}

async function updateTabs(query) {
  const tabs = await chrome.tabs.query(query);
  await Promise.all(tabs.map((tab) => updateBadge(tab.id)));
}

chrome.action.setBadgeBackgroundColor({ color: "#5f6368" });
chrome.action.setBadgeTextColor({ color: "#fff" });

chrome.runtime.onInstalled.addListener(() => updateTabs({}));
chrome.tabs.onActivated.addListener(({ tabId }) => updateBadge(tabId));
chrome.tabs.onUpdated.addListener((tabId, changes) => {
  if (changes.status === "complete") updateBadge(tabId);
});
chrome.storage.onChanged.addListener((changes, areaName) => {
  // Other tabs are checked when they are activated.
  if (areaName === "local" && changes.profileName) updateTabs({ active: true });
});
