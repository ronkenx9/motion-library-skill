"""Read recent owner-authorized post metadata. No OAuth flow or media retrieval."""

import datetime as dt
import http.client
import json
import os
import re
import unicodedata
from urllib.parse import urlsplit


class ConnectorError(ValueError):
    """Safe to show to an operator; never includes a token or upstream body."""


_INVALID = "Unexpected platform response. No snapshot batch was returned."
_ACCESS = "Access denied. Check account type, token expiry, app access and granted scopes."
_LIMIT = "Platform rate limit reached. Retry later; do not loop sync."
_TT = "open.tiktokapis.com"
_IG = "graph.instagram.com"
_IG_VERSION = "v25.0"
_MAX = 1024 * 1024
_UTC = dt.timezone.utc


def _request(host, path, token, body=None):
    conn = http.client.HTTPSConnection(host, timeout=10)
    try:
        headers = {"Accept": "application/json", "Authorization": "Bearer " + token}
        if body is not None:
            headers["Content-Type"] = "application/json"
        conn.request("GET" if body is None else "POST", path, body, headers)
        with conn.getresponse() as response:
            if response.status in (401, 403):
                raise ConnectorError(_ACCESS)
            if response.status == 429:
                raise ConnectorError(_LIMIT)
            if 300 <= response.status < 400:
                raise ConnectorError("Unexpected platform redirect. Request stopped.")
            if response.headers.get_content_type() != "application/json":
                raise ConnectorError("Platform did not return JSON. Check service availability.")
            raw = response.read(_MAX + 1)
            if len(raw) > _MAX:
                raise ConnectorError("Platform response exceeded the size limit.")
            try:
                data = json.loads(raw)
            except (ValueError, RecursionError):
                raise ConnectorError(_INVALID) from None
            if not isinstance(data, dict):
                raise ConnectorError(_INVALID)
            error = data.get("error")
            if error is not None:
                code = error.get("code") if isinstance(error, dict) else None
                if code in (10, 190, 200, "access_token_invalid", "scope_not_authorized"):
                    raise ConnectorError(_ACCESS)
                if code in (4, 17, 32, 613, "rate_limit_exceeded"):
                    raise ConnectorError(_LIMIT)
                if host != _TT or code != "ok":
                    raise ConnectorError("Platform API rejected the request. Check access and API version.")
            if response.status != 200:
                raise ConnectorError(f"Platform request failed (HTTP {response.status}).")
            return data
    except (OSError, http.client.HTTPException):
        raise ConnectorError("Platform connection failed or timed out. Retry later.") from None
    finally:
        conn.close()


def _identifier(value, pattern=r"[0-9]{1,32}"):
    if not isinstance(value, str) or not re.fullmatch(pattern, value):
        raise ConnectorError(_INVALID)
    return value


def _rows(value):
    if not isinstance(value, list) or len(value) > 20 or not all(isinstance(v, dict) for v in value):
        raise ConnectorError(_INVALID)
    return value


def _metric(row, name):
    value = row.get(name)
    if value is not None and (type(value) is not int or not 0 <= value < 2**63):
        raise ConnectorError(_INVALID)
    return value


def _title(value):
    if value is None or value == "":
        return "Untitled post"
    if not isinstance(value, str):
        raise ConnectorError(_INVALID)
    return " ".join("".join(" " if unicodedata.category(c).startswith("C") else c
                            for c in value).split())[:240] or "Untitled post"


def _url(value, host, pattern):
    if not isinstance(value, str) or len(value) > 4096 or "\\" in value:
        raise ConnectorError(_INVALID)
    try:
        url = urlsplit(value)
    except ValueError:
        raise ConnectorError(_INVALID) from None
    if (url.scheme != "https" or url.netloc not in (host, "www." + host)
            or not re.fullmatch(pattern, url.path)):
        raise ConnectorError(_INVALID)
    return f"https://www.{host}{url.path}"


def _tiktok(token, observed):
    user = _request(_TT, "/v2/user/info/?fields=open_id", token)
    fields = "id,title,video_description,create_time,share_url,view_count,like_count,comment_count,share_count"
    try:
        account = _identifier(user["data"]["user"]["open_id"], r"[a-zA-Z0-9_-]{1,128}")
        page = _request(_TT, "/v2/video/list/?fields=" + fields, token, b'{"max_count":20}')
        records = []
        for v in _rows(page["data"]["videos"]):
            key = _identifier(v["id"])
            if type(v["create_time"]) is not int:
                raise ConnectorError(_INVALID)
            date = dt.datetime.fromtimestamp(v["create_time"], _UTC).date().isoformat()
            records.append(dict(external_id=key, title=_title(v.get("title") or v.get("video_description")),
                                account=account, published=date, observed=observed,
                                url=_url(v["share_url"], "tiktok.com", rf"/(?:@[\w.-]+/video|share/video)/{key}/?"),
                                views=_metric(v, "view_count"), likes=_metric(v, "like_count"),
                                comments=_metric(v, "comment_count"), shares=_metric(v, "share_count")))
        return records
    except ConnectorError:
        raise
    except (KeyError, TypeError, OSError, ValueError, OverflowError):
        raise ConnectorError(_INVALID) from None


def _instagram(token, observed):
    user = _request(_IG, f"/{_IG_VERSION}/me?fields=user_id,username", token)
    try:
        if isinstance(user.get("data"), list) and len(user["data"]) == 1:
            user = user["data"][0]
        key = _identifier(user["user_id"])
        account = _identifier(user["username"], r"[A-Za-z0-9_.]{1,30}")
        fields = "id,caption,media_type,timestamp,permalink,like_count,comments_count"
        page = _request(_IG, f"/{_IG_VERSION}/{key}/media?limit=20&fields={fields}", token)
        records = []
        for v in _rows(page["data"]):
            if v["media_type"] != "VIDEO":
                continue
            date = dt.datetime.fromisoformat(v["timestamp"].replace("Z", "+00:00"))
            if date.tzinfo is None:
                raise ConnectorError(_INVALID)
            records.append(dict(external_id=_identifier(v["id"]), title=_title(v.get("caption")),
                                account=account, published=date.astimezone(_UTC).date().isoformat(),
                                url=_url(v["permalink"], "instagram.com", r"/(?:p|reel|tv)/[A-Za-z0-9_-]+/?"),
                                views=None, likes=_metric(v, "like_count"), comments=_metric(v, "comments_count"),
                                shares=None, observed=observed))
        return records
    except ConnectorError:
        raise
    except (KeyError, TypeError, AttributeError, ValueError, OverflowError):
        raise ConnectorError(_INVALID) from None


def sync(platform):
    """One bounded observation; no automatic paging, retries, writes, or logging."""
    if platform not in ("tiktok", "instagram"):
        raise ConnectorError("Choose tiktok or instagram.")
    name = platform.upper() + "_ACCESS_TOKEN"
    token = os.environ.get(name)
    if not token:
        raise ConnectorError(f"Missing {name}. Authorize the owner account first or use manual intake.")
    if not re.fullmatch(r"[!-~]{1,8192}", token):
        raise ConnectorError(f"Invalid {name} format.")
    observed = dt.datetime.now(_UTC).date().isoformat()
    return (_tiktok if platform == "tiktok" else _instagram)(token, observed)
