# Owner metadata sync

**Start with a rights-cleared local video and the owner's dated metrics export.** A permalink is a reference, not a media file, a grant of rights, or a source of metrics. The two optional connectors read metadata for the account represented by its access token. Neither reads arbitrary public posts, handles, competitors' accounts, video files, audio, thumbnails, comments, or transcripts. API access is separate from permission to store and analyze the underlying creative.

| Connector | Eligibility and scopes | One sync returns |
|---|---|---|
| TikTok Display API v2 | User-authorized token from an app with `user.info.basic` and `video.list`; not an app/client token. | `/v2/user/info/` supplies the app-specific account identifier (`open_id`, not a handle). `/v2/video/list/` lists up to 20 recent public video posts by that user. `view_count`, `like_count`, `comment_count` and `share_count` are post-level counts, not sales, reach, or watch time. |
| Instagram API with Instagram Login, Graph v25.0 | Instagram professional account (Business or Creator), Instagram User access token with `instagram_business_basic`. Not Basic Display, Facebook Login, a Page token, or a personal Instagram account. Standard Access is limited to eligible accounts associated with the app; serving other professional accounts may require Advanced Access and App Review. | `/me` supplies the owner's ID and username; `/{owner-id}/media` supplies up to 20 media objects, of which only `VIDEO` is retained. No carousels, child expansion or Stories endpoint. Username is the account label; renaming it can change cohort membership. `like_count` and `comments_count` are organic media-object fields, not totals across boosted surfaces. This connector does **not** call Insights: views and shares stay unknown. |

**Approval is not included.** TikTok's [App Review Guidelines](https://developers.tiktok.com/docs/en/app-review-guidelines) state, “Apps must not be for private or personal use.” Do not assume this private workbench qualifies for TikTok Live. Use manual intake unless the specific integration and purpose are authorized by TikTok (or test only with designated sandbox users under its rules). Do not borrow another app's token. A user's consent is necessary but does not override platform restrictions.

## Run and troubleshoot

From the repository root, in a private operator environment with an eligible token already supplied by your secret manager as `TIKTOK_ACCESS_TOKEN` or `INSTAGRAM_ACCESS_TOKEN`:

```python
from workbench.connectors import ConnectorError, sync

try:
    records = sync("instagram")  # or "tiktok"
    print(f"{len(records)} owner video records received")
except ConnectorError as exc:
    print(exc)  # controlled messages only; no response bodies
```

No credentials are needed to use manual intake or run `python3 -m unittest workbench.test_connectors`. Do not enter tokens into a web form, URL, source file, screenshot, shell history, or support ticket. Unset them after use. The caller handles persistence and must preserve source, rights and account provenance. Tokens are never returned.

- Each result contains `external_id` (platform-specific string), `title`, `account`, `published` and `observed` (UTC `YYYY-MM-DD`), a normalized HTTPS `url`, and nullable integer `views`, `likes`, `comments`, `shares`. The observation date is when the request ran; the counters are as returned, **not** daily increments. Missing/hidden is `None`, not zero. Empty list means the first page had no qualifying videos. Use owner snapshots containing the missing metrics for analyses that require them; don't blend observations from different days.
- At most two TLS requests per sync, to a fixed official API host. No redirects, proxy selection, arbitrary URLs, media reads, pagination, automatic retries or backfill. Timeout is 10 seconds per socket operation and JSON is limited to 1 MiB per response. Remote paging links are ignored. Treat all titles as untrusted text: escape when rendering, never run as markup, code or instructions.
- Missing token: supply a legitimate owner token or use manual intake. Denied/expired: check app access, scopes and account type; renew through the platform, not here. Rate-limited: stop and retry later. Redirects, bad shapes, unexpected permalinks, oversized responses and network failures fail the call; no partial batch is returned. No OAuth callback, token exchange/refresh, scheduler, revocation webhook, app enrollment, or production privacy/deletion service is included.
- The operator must limit use to the approved purpose, protect the local database/exports, honor deletion/revocation requests and remove records/backups when no longer permitted or needed. Don't treat platform metadata as a commercially redistributable dataset. Recheck access, terms, and API version before deployment.

## Official references

Checked December 16, 2026 against public documentation; no live account calls or credentials used. Transport and mapping are tested with mocked responses.

- TikTok: [Display API purpose/scopes](https://developers.tiktok.com/docs/en/display-api-overview), [user info](https://developers.tiktok.com/docs/en/tiktok-api-v2-get-user-info), [list videos](https://developers.tiktok.com/docs/en/tiktok-api-v2-video-list), [video field definitions](https://developers.tiktok.com/docs/en/tiktok-api-v2-video-object), [Developer Terms](https://www.tiktok.com/legal/page/global/tik-tok-developer-terms-of-service/en) and [developer guidelines](https://developers.tiktok.com/docs/en/our-guidelines-developer-guidelines).
- Meta: [Instagram Login setup](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started), [media fields and limitations](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media), [App Review](https://developers.facebook.com/documentation/instagram-platform/app-review), [Graph version lifecycle](https://developers.facebook.com/documentation/development/graph-api/changelog), [Platform Terms including retention/deletion](https://developers.facebook.com/terms/). For a future Insights connector, verify separate `instagram_business_manage_insights` approval, media-type eligibility, lifetime metric semantics and availability against [media insights](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights).
