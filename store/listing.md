# Store listing

## Name

Profile Label for Google Chrome™

## Description

If you use several Chrome profiles, their windows can look the same, and tab titles don't tell you which is which. This extension was made to fix that. Give each profile a short label, such as "Work" or "Personal", and it appears before or after every tab title. Switching between windows no longer means guessing. Perfect for keeping work and personal browsing apart, handling several clients or accounts, and switching between many open windows under different profiles.

How it works

• Open the extension, type a label and choose whether it appears before or after the page title. New tabs get the label automatically.
• If some tabs were already open when you installed the extension, reload them once.
• Your label is visible to the websites you visit. Don't include private information.
• Chrome doesn't allow labels on some pages, such as its settings page and the new tab page. If you don't see your label, try another website.

Your label stays in your browser

Your label is saved only in the Chrome profile where you add it. It isn't synced through your Google Account or sent to us. This keeps each profile's label separate, even if two profiles use the same Google Account. It also means you add the label once in each profile and on each computer.

Why the extension needs access to all websites

The label is added to every page you open, so the extension has to run on every website. It uses this access only to add the label, and your browsing is never sent to us.

Google Chrome is a trademark of Google LLC. Use of this trademark is subject to Google Permissions. This extension is not affiliated with or endorsed by Google.

## Links

- Chrome Web Store: https://chromewebstore.google.com/detail/profile-label-for-google/ipofopogpkepeggjecljohhimbbbjdje
- Privacy policy URL: https://github.com/lauribohm/chrome-profile-label/blob/main/PRIVACY.md
- Homepage URL: https://github.com/lauribohm/chrome-profile-label
- Support URL: https://github.com/lauribohm/chrome-profile-label/issues

## Single purpose

Adds a user-defined label before or after the title of each tab, so users can tell their browser profiles apart.

## Permission justifications

### storage

Saves the user's two settings, the label text and its position (before or after the title), in `chrome.storage.local`. The popup and the content script read them to show and apply the label. It also saves whether the browser uses a light or dark theme, so that the toolbar icon matches it. Nothing is sent to the developer or any external server.

### Host access (`<all_urls>`)

The extension adds the user's label to the title of every tab, whichever website is open, so its content script must run on all sites. A narrower list of sites would leave some tabs unlabeled. The script reads and updates the page title, uses the hostname or file name when a page has no title, and watches for page changes so the label stays in place when the site updates its title. It does not collect page content or browsing history, and it makes no network requests.

## Privacy

The label becomes part of the page title, so websites you visit can read it. Avoid using confidential names.
