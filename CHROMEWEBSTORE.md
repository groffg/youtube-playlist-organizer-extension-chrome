# Chrome Web Store Listing — Playlist Organizer for YouTube

> Last Updated: 2026-12-12

## Store Listing

**Extension Name** [REQUIRED]
Playlist Organizer for YouTube

**Short Description** [REQUIRED]
Sort YouTube playlists and Watch Later by duration or channel, and clear out old or already-watched videos.

**Detailed Description** [REQUIRED]
Playlist Organizer for YouTube adds an Organize button to your playlist pages and Watch Later list.

• Sort by duration: shortest or longest first
• Sort by channel: A to Z or Z to A
• Remove videos you have already watched (80% or more by default; you can change the percentage)
• Remove videos published more than 30 days ago (you can change the number of days)

You always see the list of videos and confirm before anything is removed.

Good to know: where YouTube's rounded label (such as "1mo ago") is not enough, the extension looks up the video's exact publication date from YouTube, which can take a moment on large lists. Watched progress is read from YouTube's red progress bar. Sorting rewrites the playlist's manual order, so set the playlist sort to Manual to see the result. The extension uses the same internal request YouTube's own page uses to edit playlists, which YouTube may change at any time.

PRIVACY: The extension collects nothing and sends nothing anywhere except the edits you ask for and publication-date lookups, which go to YouTube from your own signed-in session. It stores nothing.

Not affiliated with or endorsed by YouTube or Google.

Questions or feedback: see the support link on this page, or email garrett.m.groff@gmail.com.

**Category** [REQUIRED]
Productivity

**Single Purpose** [REQUIRED]
Sorts and cleans up YouTube playlists and Watch Later from a panel on the playlist page.

**Primary Language** [REQUIRED]
English

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon [REQUIRED] | 128×128 PNG | ✅ Ready | icon128.png (also in store-assets/) |
| Screenshot 1 [REQUIRED] | 1280×800 | ✅ Ready | store-assets/screenshot1-panel.png |
| Screenshot 2 [RECOMMENDED] | 1280×800 | ✅ Ready | store-assets/screenshot2-confirm.png |
| Screenshot 3 [RECOMMENDED] | 1280×800 | ✅ Ready | store-assets/screenshot3-sorted.png |
| Small Promo Tile [RECOMMENDED] | 440×280 | ✅ Ready | store-assets/promo-small.png (source: store-assets/src/promo-small.html) |

Regenerate the screenshots with `node store-assets/src/screenshots.js`. They run the real extension scripts on a stand-in playlist page (store-assets/src/mock-playlist.html) with fictional videos and channels.

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| `https://www.youtube.com/*` (content script match) | content_scripts matches | The panel must appear on YouTube playlist pages. YouTube is a single-page app, so the script loads on all youtube.com pages and only shows itself on `/playlist` pages. It runs in the page's own world to read the video list and session settings YouTube keeps there. |

No API permissions (storage, tabs, etc.) are requested, and nothing is stored.

## Privacy Practices Tab
- Remote code: No. All code is in the package.
- Data collected: none transmitted to the developer. Data is read from the page (video titles, channels, durations, publication age, watch progress) and used only locally.
- Privacy policy URL: https://github.com/groffg/youtube-playlist-organizer-extension-chrome/blob/main/PRIVACY.md

## Version History

| Version | Date | Notes |
|---------|------|-------|
| 1.0.0 | 2026-12-11 | Initial version: sort by duration/channel, remove watched, remove old. |
| 1.0.1 | 2026-12-12 | Large playlists: loads every video before sorting or removing, and stops with an error instead of acting on a partial list. "Remove old" now goes by exact publication date instead of when the video was added. |
