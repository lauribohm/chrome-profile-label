// The service worker can't read the color theme, so pages and the popup send it.
(() => {
  const darkTheme = window.matchMedia("(prefers-color-scheme: dark)");

  async function sendTheme() {
    try {
      await chrome.runtime.sendMessage({ type: "theme", theme: darkTheme.matches ? "dark" : "light" });
    } catch {
      // The extension was updated or removed after this page was opened.
    }
  }

  darkTheme.addEventListener("change", sendTheme);
  sendTheme();
})();
