import io
import json
import os
import unittest
from email.message import Message
from unittest.mock import patch

from workbench import connectors as c


class Reply(io.BytesIO):
    def __init__(self, content, status=200, mime="application/json"):
        super().__init__(content if isinstance(content, bytes) else json.dumps(content).encode())
        self.status = status
        self.headers = Message()
        self.headers["Content-Type"] = mime


class ConnectorTests(unittest.TestCase):
    def setUp(self):
        self.env = self.enterContext(patch.dict(os.environ, {}, clear=True))
        self.transport = self.enterContext(patch.object(c.http.client, "HTTPSConnection"))
        self.conn = self.transport.return_value
        self.token = "test-only"

    def run_sync(self, platform, *responses):
        self.env[platform.upper() + "_ACCESS_TOKEN"] = self.token
        self.conn.getresponse.side_effect = responses
        return c.sync(platform)

    def test_missing_auth_and_unknown_platform_do_not_connect(self):
        for platform in ("tiktok", "instagram", "https://elsewhere.test"):
            with self.assertRaises(c.ConnectorError):
                c.sync(platform)
        self.transport.assert_not_called()

    def test_tiktok_snapshot(self):
        owner = {"data": {"user": {"open_id": "abc_xyz"}}}
        video = {"id": "123", "create_time": 1704067200, "title": "  A\ncut  ", "like_count": 0,
                 "view_count": 100, "share_count": 3, "share_url": "https://www.tiktok.com/@test/video/123?x=1"}
        page = {"data": {"videos": [video], "has_more": True}, "error": {"code": "ok"}}
        rows = self.run_sync("tiktok", Reply(owner), Reply(page))
        self.assertEqual(rows, [dict(external_id="123", title="A cut", account="abc_xyz",
                                     published="2024-01-01", observed=c.dt.datetime.now(c._UTC).date().isoformat(),
                                     url="https://www.tiktok.com/@test/video/123",
                                     views=100, likes=0, shares=3, comments=None)])
        self.assertEqual([call.args[0] for call in self.transport.call_args_list], [c._TT, c._TT])
        first, second = self.conn.request.call_args_list
        self.assertEqual((first.args[0], second.args[0]), ("GET", "POST"))
        self.assertEqual(second.args[3]["Authorization"], "Bearer " + self.token)
        self.assertNotIn(self.token, second.args[1])

    def test_instagram_uses_only_owner_id_not_remote_next_link(self):
        owner = {"data": [{"user_id": "987", "username": "owner"}]}
        video = {"id": "45", "media_type": "VIDEO", "caption": "Example",
                 "timestamp": "2026-07-01T23:45:00-02:00", "permalink": "https://instagram.com/reel/abc-2/",
                 "comments_count": 2}
        page = {"data": [{"media_type": "IMAGE"}, video], "paging": {"next": "https://elsewhere.test"}}
        rows = self.run_sync("instagram", Reply(owner), Reply(page))
        self.assertEqual(rows, [dict(external_id="45", title="Example", account="owner",
                                     published="2026-07-02", observed=c.dt.datetime.now(c._UTC).date().isoformat(),
                                     url="https://www.instagram.com/reel/abc-2/",
                                     views=None, likes=None, shares=None, comments=2)])
        self.assertEqual(self.transport.call_count, 2)
        self.assertEqual(self.transport.call_args.args[0], "graph.instagram.com")
        self.assertIn("/987/media?", self.conn.request.call_args.args[1])

    def test_malformed_or_external_data_not_accepted(self):
        bad_urls = ["javascript:alert(1)", "https://www.tiktok.com@elsewhere.test/@o/video/42",
                    "https://www.tiktok.com/redirect?to=elsewhere.test"]
        for url in bad_urls:
            with self.assertRaises(c.ConnectorError):
                c._url(url, "tiktok.com", r"/@o/video/42")
        for value in ("0", True, -1, 2**63):
            with self.assertRaises(c.ConnectorError):
                c._metric({"like_count": value}, "like_count")
        with self.assertRaises(c.ConnectorError):
            self.run_sync("instagram", Reply({"user_id": "//other.example", "username": "owner"}))
        self.assertEqual(self.conn.request.call_count, 1)

    def test_fails_closed_without_echoing_body_or_following_redirect(self):
        for response, expected in [(Reply(self.token, 302), "redirect"),
                                   (Reply(self.token, 429), "rate limit"),
                                   (Reply(self.token, 403), "Access denied"),
                                   (Reply({"error": {"code": 190, "message": self.token}}, 400), "Access denied"),
                                   (Reply(b"not-json"), "Unexpected"),
                                   (Reply(b"a" * (c._MAX + 1)), "size limit"),
                                   (Reply(b"xx", mime="video/mp4"), "JSON")]:
            with self.subTest(expected=expected):
                self.conn.reset_mock()
                with self.assertRaisesRegex(c.ConnectorError, expected) as error:
                    self.run_sync("instagram", response)
                self.assertNotIn(self.token, str(error.exception))
                self.assertEqual(self.conn.request.call_count, 1)


if __name__ == "__main__":
    unittest.main()
