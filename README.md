# Chrome extensions

| Extension | What it does | Install |
| --- | --- | --- |
| <img src="extensions/caliper/assets/icon.svg" width="32" height="32" align="middle" alt=""> [Caliper](extensions/caliper/) | Overlay grids and guides to measure elements on a page. | [Chrome Web Store](https://chromewebstore.google.com/detail/jhpecihihhldiclincmmcbahifipjbac) |
| <img src="extensions/clipdown/assets/icon.svg" width="32" height="32" align="middle" alt=""> [Clipdown](extensions/clipdown/) | Save web pages and selections as Markdown. | [Chrome Web Store](https://chromewebstore.google.com/detail/iffifmohbmackpidlnjnffennifmenkb) |

## Development

Install Bun and Node.js 22.12 or later, then run these commands from the repository root.

```sh
bun install --frozen-lockfile
bun run compile
bun run build
```

To load a build, enable Developer mode at `chrome://extensions`, select **Load unpacked**, and choose the extension's `.output/chrome-mv3` directory.

For live development, run one of the following commands.

```sh
bun run --filter caliper dev
bun run --filter clipdown dev
```

Run `bun run zip` to package both extensions. Each archive goes into its extension's `.output` directory.
