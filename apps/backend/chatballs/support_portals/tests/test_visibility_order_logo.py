from pathlib import Path
from tempfile import TemporaryDirectory

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client
from django.test.utils import override_settings

from chatballs.support_portals.tests.base import SupportPortalTestCase


class PortalControlsTests(SupportPortalTestCase):
    def setUp(self):
        super().setUp()
        self.portal = self.create_portal().json()["portal"]
        self.path = f"/api/v1/support/portals/{self.portal['id']}/"
        self.public = Client(HTTP_HOST=self.portal["hostedDomain"])

    def category(self, slug, **fields):
        response = self.client.post(f"{self.path}categories/", {
            "slug": slug, "name": slug, **fields,
        }, format="json")
        self.assertEqual(response.status_code, 201, response.content)
        return response.json()["category"]

    def article(self, slug, category, *, published=True, **fields):
        response = self.client.post(f"{self.path}articles/", {
            "slug": slug, "title": slug, "content": "Portal article", "categoryId": category["id"], **fields,
        }, format="json")
        self.assertEqual(response.status_code, 201, response.content)
        article = response.json()["article"]
        if published:
            response = self.client.post(f"{self.path}articles/{article['id']}/publish/", {
                "revisionId": article["revisions"][0]["id"],
            }, format="json")
            self.assertEqual(response.status_code, 200, response.content)
        return article

    def publish_portal(self):
        response = self.client.post(f"{self.path}status/", {"status": "PUBLISHED"}, format="json")
        self.assertEqual(response.status_code, 200, response.content)

    def test_link_only_filters_discovery_but_keeps_direct_links(self):
        root = self.category("root")
        hidden = self.category("hidden-section", parentId=root["id"])
        updated = self.client.patch(f"{self.path}categories/{hidden['id']}/", {"linkOnly": True}, format="json")
        self.assertEqual(updated.status_code, 200, updated.content)
        self.assertEqual(updated.json()["category"]["parentId"], root["id"])
        child = self.category("hidden-child", parentId=hidden["id"])
        visible = self.article("visible", root)
        direct = self.article("hidden-article", root)
        direct_path = f"{self.path}articles/{direct['id']}/"
        invalid = self.client.patch(direct_path, {"linkOnly": True, "revision": []}, format="json")
        self.assertEqual(invalid.status_code, 400)
        self.assertFalse(self.client.get(direct_path).json()["article"]["linkOnly"])
        edited = self.client.patch(direct_path, {
            "linkOnly": True,
            "revision": {"title": "hidden-article", "content": "Saved article"},
        }, format="json")
        self.assertEqual(edited.status_code, 200, edited.content)
        self.assertTrue(edited.json()["article"]["linkOnly"])
        descendant = self.article("in-hidden-section", child)
        self.article("still-draft", child, published=False, linkOnly=True)
        hidden_inside = self.article("hidden-within-hidden", child, linkOnly=True)
        updated = self.client.patch(f"{self.path}articles/{visible['id']}/", {
            "relatedArticleIds": [direct["id"], descendant["id"]],
        }, format="json")
        self.assertEqual(updated.status_code, 200, updated.content)
        self.publish_portal()

        manifest = self.public.get("/api/v1/help/").json()
        self.assertEqual([(row["slug"], row["articleCount"]) for row in manifest["categories"]], [("root", 1)])
        self.assertEqual(self.public.get("/api/v1/help/articles/?q=hidden").json()["items"], [])
        section = self.public.get("/api/v1/help/articles/?category=hidden-section").json()
        self.assertEqual(section["category"]["slug"], "hidden-section")
        self.assertEqual([row["slug"] for row in section["items"]], [descendant["slug"]])
        related = self.public.get("/api/v1/help/articles/visible/").json()["article"]["relatedArticles"]
        self.assertEqual(related, [])
        for row in [direct, descendant, hidden_inside]:
            self.assertEqual(self.public.get(f"/api/v1/help/articles/{row['slug']}/").status_code, 200)
        self.assertEqual(self.public.get("/api/v1/help/articles/still-draft/").status_code, 404)

    def test_reorder_respects_section_and_is_reflected_in_both_lists(self):
        root = self.category("root")
        first, second, third = [self.article(slug, root) for slug in ("first", "second", "third")]
        foreign = self.article("foreign", self.category("other"), published=False)
        move = f"{self.path}articles/{third['id']}/order/"
        invalid = self.client.post(move, {"anchorId": foreign["id"], "placement": "before"}, format="json")
        self.assertEqual(invalid.status_code, 400, invalid.content)
        body = {"anchorId": first["id"], "placement": "before"}
        for _ in range(2):
            self.assertEqual(self.client.post(move, body, format="json").status_code, 204)
        listing = self.client.get(f"{self.path}articles/?category={root['id']}").json()
        expected = [third["slug"], first["slug"], second["slug"]]
        self.assertEqual([row["slug"] for row in listing["items"]], expected)
        self.publish_portal()
        public = self.public.get("/api/v1/help/articles/?category=root").json()
        self.assertEqual([row["slug"] for row in public["items"]], expected)

    def test_portal_logo_can_be_replaced_and_removed(self):
        directory = self.enterContext(TemporaryDirectory())
        self.enterContext(override_settings(MEDIA_ROOT=directory))
        first = b'<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16"/></svg>'
        last = first.replace(b'width="16"', b'width="20"')
        for data in (first, last):
            with self.captureOnCommitCallbacks(execute=True):
                response = self.client.post(f"{self.path}logo/", {
                    "file": SimpleUploadedFile("logo.svg", data, "image/svg+xml"),
                }, format="multipart")
            self.assertEqual(response.status_code, 200, response.content)
            self.assertIsNotNone(response.json()["portal"]["logoUrl"])
            self.assertEqual([path.read_bytes() for path in Path(directory).rglob("logo.svg")], [data])
        self.assertEqual(self.public.get("/api/v1/help/logo/").status_code, 404)
        self.publish_portal()
        logo = self.public.get("/api/v1/help/logo/")
        self.assertEqual(logo.status_code, 200)
        self.assertEqual(logo["Content-Type"], "image/svg+xml")
        self.assertEqual(b"".join(logo.streaming_content), last)
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.delete(f"{self.path}logo/")
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json()["portal"]["logoUrl"])
        self.assertFalse(list(Path(directory).rglob("logo.svg")))
        self.assertEqual(self.public.get("/api/v1/help/logo/").status_code, 404)
