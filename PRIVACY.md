# Privacy Policy for Playlist Organizer for YouTube

Last updated: 2026-12-30

Playlist Organizer for YouTube ("the extension") is published by Garrett M. Groff.

## Summary
**The extension does not collect, transmit, sell or share any user data with its publisher or any third party.** It has no servers, analytics, telemetry or advertising.

## What the extension does on your device
- On `youtube.com` playlist pages (including Watch Later) it reads the list of videos shown on the page: video ID, title, channel name, duration, how long ago it was published and how much of each video you have watched. This is used only to sort the list and to find videos to remove.
- It reads YouTube's display language and your browser's language, only to choose which language to show its own text in.
- When you click a sort or remove button, or the trash can on a video, it sends the change to YouTube (`youtube.com/youtubei/v1/browse/edit_playlist`) using your existing signed-in YouTube session, exactly as YouTube's own page does. When you remove old videos, it may also ask YouTube for a video's exact publication date (`youtube.com/youtubei/v1/player`, sending the video ID). Where YouTube uses its newer playlist layout, it also asks YouTube for the playlist's list of videos (`youtube.com/youtubei/v1/browse`) with the same session, when you sort, bulk remove or click a trash can, or to show the trash cans on a playlist you can edit. These are the only network requests it makes, and they go only to YouTube. Bulk removals happen only after you confirm them in a dialog that lists the videos. The trash can removes that one video as soon as you click it.
- It does not read or send your password, and does not read pages other than YouTube.

## What the extension stores
Nothing. Version 1.0.0 kept a list of video IDs with the time it first saw each one, in `localStorage` on `youtube.com`; later versions delete that list the next time you open YouTube.

## Why it needs access to youtube.com
Its single purpose is organizing YouTube playlists, so it runs on `https://www.youtube.com/*`. It requests no other permissions.

## Third parties
None. Requests to YouTube are made by your browser, as part of your normal use of YouTube, and are covered by Google's privacy policy.
