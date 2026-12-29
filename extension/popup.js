(() => {
  const nameInput = document.getElementById("profileName");
  const preview = document.getElementById("preview");
  const pageNotice = document.getElementById("pageNotice");
  const pageNoticeText = document.getElementById("pageNoticeText");
  const reloadButton = document.getElementById("reloadTab");
  const saveStatus = document.getElementById("saveStatus");
  const status = document.getElementById("status");
  const positionInputs = document.querySelectorAll('input[name="position"]');
  const { applyTitle, normalizeName, normalizePosition } = globalThis.ProfileTitleUtils;
  const EXAMPLE_TITLE = "Website";
  // Wait for a pause in typing before confirming the save.
  const SAVED_DELAY_MS = 600;
  const SAVED_MESSAGE_MS = 2000;
  // Matches the transition in popup.css.
  const FADE_MS = 150;
  const SAVED_TEXT = "Saved";
  let activeTabId;
  let loadedTabId;
  let statusTimer;
  let nameEdited = false;
  let positionEdited = false;

  function updatePreview() {
    const position = normalizePosition(document.querySelector('input[name="position"]:checked')?.value);
    preview.textContent = applyTitle(EXAMPLE_TITLE, nameInput.value, EXAMPLE_TITLE, position);
  }

  function showStatus(text) {
    status.textContent = text;
    saveStatus.classList.toggle("saved", text === SAVED_TEXT);
    saveStatus.classList.toggle("visible", text !== "");
  }

  function hideStatus() {
    saveStatus.classList.toggle("visible", false);
    // Keep the text until it has faded out.
    statusTimer = setTimeout(() => showStatus(""), FADE_MS);
  }

  function save(settings) {
    chrome.storage.local.set(settings, () => {
      clearTimeout(statusTimer);
      if (chrome.runtime.lastError) {
        showStatus("Could not save settings.");
        console.error("Could not save settings:", chrome.runtime.lastError.message);
      } else {
        // Clear an earlier error right away.
        if (status.textContent !== SAVED_TEXT) showStatus("");
        statusTimer = setTimeout(() => {
          showStatus(SAVED_TEXT);
          statusTimer = setTimeout(hideStatus, SAVED_MESSAGE_MS);
        }, SAVED_DELAY_MS);
      }
    });
  }

  chrome.storage.local.get(
    { profileName: "", position: "before" },
    (settings) => {
      if (chrome.runtime.lastError) {
        showStatus("Could not load settings.");
        console.error("Could not load settings:", chrome.runtime.lastError.message);
        return;
      }
      if (!nameEdited) {
        nameInput.value = settings.profileName;
        if (!normalizeName(nameInput.value) &&
            (document.activeElement === document.body ||
             document.activeElement === document.documentElement)) {
          nameInput.focus();
        }
      }
      if (!positionEdited) {
        const position = normalizePosition(settings.position);
        for (const input of positionInputs) input.checked = input.value === position;
      }
      updatePreview();
    }
  );

  function showNotice(text, canReload = false) {
    pageNoticeText.textContent = text;
    reloadButton.hidden = !canReload;
    pageNotice.hidden = !text;
  }

  // Chrome rejects zoom changes on its own pages and in the Chrome Web Store.
  // Writing the current settings back changes nothing and needs no permission,
  // unlike reading the tab's address.
  function checkProtected(tabId, callback) {
    chrome.tabs.getZoomSettings(tabId, (zoom) => {
      if (chrome.runtime.lastError) return callback(true);
      chrome.tabs.setZoomSettings(tabId, { mode: zoom.mode, scope: zoom.scope }, () => {
        callback(Boolean(chrome.runtime.lastError));
      });
    });
  }

  function showMissingLabelNotice(tabId) {
    checkProtected(tabId, (isProtected) => {
      // If reloading didn't help, something else blocks the extension.
      if (isProtected || loadedTabId === tabId) {
        showNotice("Chrome doesn't allow labels on this page. Your label still works on other websites.");
      } else {
        showNotice("Reload this tab to add the label.", true);
      }
    });
  }

  function checkPage() {
    chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
      if (!tab) return;
      activeTabId = tab.id;
      // Checked again when the page has loaded.
      if (tab.status === "loading") return;
      chrome.tabs.sendMessage(tab.id, { type: "canLabel" }, (canLabel) => {
        // An error means that the content script is not running on the page.
        if (chrome.runtime.lastError) showMissingLabelNotice(tab.id);
        else showNotice(canLabel ? "" : "This website keeps changing its title, so the label can't be added here.");
      });
    });
  }

  checkPage();
  chrome.tabs.onUpdated.addListener((tabId, changes) => {
    if (tabId !== activeTabId || changes.status !== "complete") return;
    loadedTabId = tabId;
    checkPage();
  });
  reloadButton.addEventListener("click", () => {
    showNotice("");
    chrome.tabs.reload(activeTabId);
  });

  nameInput.addEventListener("input", () => {
    nameEdited = true;
    updatePreview();
    save({ profileName: nameInput.value });
  });
  for (const input of positionInputs) {
    input.addEventListener("change", () => {
      if (!input.checked) return;
      positionEdited = true;
      updatePreview();
      save({ position: input.value });
    });
  }
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.isComposing) window.close();
  });
})();
