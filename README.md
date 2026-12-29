# Profile Label for Google Chrome™

See which Chrome profile a window belongs to. This extension adds your own label before or after every tab title, for example `Work | Gmail` or `Gmail | Work`.

![The extension's popup with the label "Work" and a preview of the tab title](store/store-screenshot-1.png)

## Install from source

1. Download or clone this repository.
2. Open `chrome://extensions/` and turn on **Developer mode**.
3. Select **Load unpacked** and choose the `extension` folder.

Repeat this in each Chrome profile where you want a label.

## Use

1. Click the extension icon in the toolbar.
2. Type a label, such as "Work".
3. Choose **Before title** or **After title**.

Changes are saved automatically. Reload tabs that were open before you installed the extension. To turn the label off, clear the text field.

## Privacy

The extension collects no data and makes no network requests. It runs on all websites because the label is added to every page you open. Websites can see the label, so don't include private information. See the [privacy policy](PRIVACY.md).

The label is saved only in the Chrome profile where you set it. It isn't synced, because two profiles that use the same Google Account would then share one label.

## Limitations

- Chrome doesn't allow labels on its own pages, the New Tab page, or the Chrome Web Store. The toolbar icon shows an "i" badge when the label can't be shown, and the popup explains why.
- To label files on your computer, turn on **Allow access to file URLs** in the extension's details.
- PDFs show the file name instead of the document's own title, and the label can appear after a short delay.

## Development

The extension is plain HTML, CSS, and JavaScript with no dependencies. You need Node.js only for testing and packaging.

| Folder | Contents |
| --- | --- |
| `extension/` | The extension itself |
| `test/` | Automated tests |
| `store/` | Chrome Web Store texts and images |
| `scripts/` | Packaging script |

```sh
npm test       # Run the tests
npm run build  # Create the Chrome Web Store package in dist/
```

After changing the code, reload the extension in `chrome://extensions/` and then reload your open tabs. For popup changes, closing and reopening the popup is enough. Increase `version` in `extension/manifest.json` before building a new release.

## License

[MIT](LICENSE)

Google Chrome is a trademark of Google LLC. This extension is not affiliated with or endorsed by Google.
