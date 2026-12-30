# Playlist Organizer for YouTube (Chrome extension)

Adds an **Organize** button to YouTube playlist pages and Watch Later (`youtube.com/playlist?list=...`).

## Features
- **Sort by duration**: shortest first or longest first
- **Sort by channel**: A to Z or Z to A
- **Remove watched videos**: everything watched at least N% (default 80%)
- **Remove old videos**: everything published more than N days ago (default 30)
- **Delete one video**: a trash can next to each video's menu removes it immediately (playlists you can edit)
- Every bulk removal shows the list of videos and asks you to confirm first

## Languages
English, Spanish, French, German, Portuguese (Brazil and Portugal), Vietnamese, Chinese (Simplified and Traditional), Korean and Japanese, chosen automatically:
- The panel follows **YouTube's display language** (falling back to the browser's). Other languages get English.
- The extension's name and description in Chrome and the Web Store follow the **browser's language**.

To add a language, add a block to `MESSAGES` in `i18n.js`, a matching `_locales/<code>/messages.json` and, using labels copied from real YouTube pages, an entry in `AGE_LABELS` in `logic.js`; `npm test` checks that no text is missing.

## Known limits (please read)
- **Removing old videos goes by publication date.** YouTube's playlist shows only rounded labels ("3w ago"), so where a label cannot settle it the extension looks up the exact date, one request per video. It reads those labels in every supported language; in any other YouTube language it looks up every video, which can take a while on big lists. A video whose date cannot be checked is kept.
- **Watched % comes from YouTube's red progress bar.** Only videos you watched while signed in have one.
- **It uses YouTube's internal, undocumented endpoints** (playlist edit, and the player service for publication dates), the same ones YouTube's own pages use. YouTube can change it without notice, and the extension would then show an error until updated.
- **Sorting rewrites the playlist's manual order.** Set the playlist's sort to *Manual* to see the result. 
- **Large playlists take a while**, since all videos must be loaded first. Keep the tab visible while they load. If YouTube stops delivering videos for 30 seconds, the extension reports an error and changes nothing.
- You can only change playlists you own, and Watch Later.
- Both of YouTube's playlist layouts are supported. In the newer one the extension asks YouTube for the list instead of scrolling the page. Editing in the newer layout has only been tested against simulated edit permission, because no signed-in account showing it was available.
- Not tested against every account type (for example brand accounts).

## Privacy
No data is collected or sent anywhere except edits to YouTube itself. See [PRIVACY.md](PRIVACY.md).

## Install (unpacked)
1. Clone or download this repo.
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select this folder.
3. Open a playlist or https://www.youtube.com/playlist?list=WL and click **Organize**.

## Development
- `npm test` unit tests for the sorting and selection logic
- `npm run check` validates the manifest and script syntax
- `npm run package` builds the Web Store zip next to the repo

CI runs both on every PR. When a PR merges to `main`, `tag-version.yml` tags `v<manifest version>` and `release.yml` attaches the zip to a GitHub release. Bump `version` in `manifest.json` and `package.json` for each release.

## Files
- `manifest.json`: Manifest V3, runs in the page's world on youtube.com, no permissions
- `logic.js`: loading, sorting and selection helpers
- `i18n.js`: the panel's text in each language, and language detection
- `_locales/`: the extension's name and description in each language
- `content.js`: reads the playlist, shows the panel, calls YouTube

## License
MIT
