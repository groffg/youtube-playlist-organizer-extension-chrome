# Privacy Policy for Playlist Organizer for YouTube

Last updated: 2026-12-11

Playlist Organizer for YouTube ("the extension") is published by Garrett M. Groff.

## Summary
**The extension does not collect, transmit, sell or share any user data with its publisher or any third party.** It has no servers, analytics, telemetry or advertising.

## What the extension does on your device
- On `youtube.com` playlist pages (including Watch Later) it reads the list of videos shown on the page: video ID, title, channel name, duration and how much of each video you have watched. This is used only to sort the list and to find videos to remove.
- When you click a sort or remove button, it sends the change to YouTube (`youtube.com/youtubei/v1/browse/edit_playlist`) using your existing signed-in YouTube session, exactly as YouTube's own page does. This is the only network request it makes, and it goes only to YouTube. Nothing is removed until you confirm it in a dialog that lists the videos.
- It does not read or send your password, and does not read pages other than YouTube.

## What the extension stores
For each playlist you open, it stores in the page's `localStorage` on `youtube.com` (inside your own browser profile) a list of video IDs with the time the extension first saw each one. This is how "added more than N days ago" is worked out, because YouTube does not show when a video was added. It never leaves your device. Clearing your site data for youtube.com, or uninstalling the extension and clearing that data, removes it.

## Why it needs access to youtube.com
Its single purpose is organizing YouTube playlists, so it runs on `https://www.youtube.com/*`. It requests no other permissions.

## Third parties
None. Requests to YouTube are made by your browser, as part of your normal use of YouTube, and are covered by Google's privacy policy.
