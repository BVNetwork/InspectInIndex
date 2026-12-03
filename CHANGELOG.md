# Changelog

## 2.3.0 (unreleased)

- The view respects the access rights on the content. Seeing the indexed document needs Read access; Index, Reindex and Delete need Publish access, the same access needed to change the index by publishing. Without it the buttons are disabled. The server checks this too.
- Clear messages when the content is missing or the user lacks access, instead of "An unexpected error occurred".
- README: the default roles are Administrators, CmsAdmins and WebAdmins.

## 2.2.0

- The view hides the type metadata Search & Navigation stores on every object (`___types` and `$type`), so the indexed values are easier to read. Check **Show all data** to see the full document; the choice is remembered in the browser.
- New **Copy JSON** button copies the document, as shown, to the clipboard.
- The view shows when the document was indexed, from its `GetTimestamp` field: the time Optimizely built it and sent it to Search & Navigation. The date changes after Index or Reindex, so you can see when the change has arrived. Hover over it to see the document's version in Search & Navigation.
- New button bar layout: Index and Delete on the left, **Show all data** and **Copy JSON** on the right, lined up with the edges of the document.
- Indexed values that contain HTML now show as text instead of being rendered as HTML.

## 2.1.1

- Index, Reindex and Delete now show in the view within a few seconds instead of up to about a minute. Search & Navigation caches identical document requests for about a minute, so the view kept showing the old state. Each request is now unique, so it bypasses that cache.

## 2.1.0

Support for Optimizely Search & Navigation (EPiServer.Find) 17. Fixes [#17](https://github.com/BVNetwork/InspectInIndex/issues/17).

### Requirements

- `EPiServer.Find.Cms` 16.8 or later, including 17.x (`[16.8.0, 18)`). Sites on Find 16.2–16.7 need to update Find to 16.8 or later, or stay on InspectInIndex 2.0.0.

### Changes

- The indexed document is now fetched on the server through the Find client. Find 17.0.1 replaced the internal admin proxy endpoints with dedicated, access-controlled endpoints, and removed `FindUIOptions.AdminProxyPath`, which the view previously used to read the document from the browser.
- After Index, Reindex or Delete, the view now waits until Search & Navigation shows the change, instead of showing the old state. Search & Navigation can take up to about a minute before a change is visible, on both Find 16 and 17. The view checks every 3 seconds and gives up after 90 seconds.
- Index, reindex and delete use the async Find APIs (`IndexAsync`, `DeleteAsync`) instead of the obsolete synchronous methods.
- The view shows an error message again when a call to the server fails, instead of staying on "Loading...".

## 2.0.0

- Support for Optimizely CMS 12 / .NET 5+ with `EPiServer.Find.Cms` 16.x.
