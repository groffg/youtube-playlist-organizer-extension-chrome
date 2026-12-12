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
• Remove videos that have sat in the list for more than a month (you can change the number of days)

You always see the list of videos and confirm before anything is removed.

Good to know: YouTube does not show when a video was added to a playlist. The extension notes when it first sees each video, so the "added more than N days ago" option counts from when you installed it. Watched progress is read from YouTube's red progress bar. Sorting rewrites the playlist's manual order, so set the playlist sort to Manual to see the result. The extension uses the same internal request YouTube's own page uses to edit playlists, which YouTube may change at any time.

PRIVACY: The extension collects nothing and sends nothing anywhere except the edits you ask for, which go to YouTube from your own signed-in session. It stores only the times it first saw each video, in your own browser.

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
| Screenshot 1 [REQUIRED] | 1280×800 | ⏳ Not made | needs a real playlist page with the panel open |
| Screenshot 2 [RECOMMENDED] | 1280×800 | ⏳ Not made | confirmation dialog listing videos to remove |
| Small Promo Tile [RECOMMENDED] | 440×280 | ⏳ Not made | |

Sources (HTML) for regenerating the images go in store-assets/src/. Use a test account or hide personal video titles in screenshots.

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| `https://www.youtube.com/*` (content script match) | content_scripts matches | The panel must appear on YouTube playlist pages. YouTube is a single-page app, so the script loads on all youtube.com pages and only shows itself on `/playlist` pages. It runs in the page's own world to read the video list and session settings YouTube keeps there. |

No API permissions (storage, tabs, etc.) are requested. Saved data lives in youtube.com `localStorage`.

## Privacy Practices Tab
- Remote code: No. All code is in the package.
- Data collected: none transmitted to the developer. Data is read from the page (video titles, channels, durations, watch progress) and used only locally.
- Privacy policy URL: https://github.com/groffg/youtube-playlist-organizer-extension-chrome/blob/main/PRIVACY.md

## Version History

| Version | Date | Notes |
|---------|------|-------|
| 1.0.0 | 2026-12-11 | Initial version: sort by duration/channel, remove watched, remove old. |
| 1.0.1 | 2026-12-12 | Large playlists: loads every video before sorting or removing, and stops with an error instead of acting on a partial list. |
