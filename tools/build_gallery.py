"""Photo galleries for the website, built together with the magazines.

Source: the "Galleries" tab of the library Google Sheet, one row per event:
    Show | Title | Date | Group | Location | Folder | Cover | Description | Downloads
Each row's Folder is a Google Drive folder shared "Anyone with the link".
Its sub-folders become the gallery's collections (tabs):
    Camporee 2026/
        01 - Arrival/      -> "Arrival"   (numbers set the order and are hidden)
        02 - Parade/       -> "Parade"
        _rejects/          -> never shown (name starts with _)
Photos sitting directly in the event folder form the first collection, "Highlights".

The photo list is read with the Google Drive API, using the DRIVE_API_KEY secret
(GitHub > Settings > Secrets and variables > Actions). The key never reaches the website.
Photos themselves are shown from Google's image servers at the size each screen needs.

Writes into _site/gallery/:
    index.html                 the list of galleries
    galleries.json             data for the list
    <slug>/index.html          one page per gallery (own title and cover for share previews)
    <slug>/photos.json         its collections and photos
"""
import csv
import io
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request

FOLDER = "application/vnd.google-apps.folder"
API = "https://www.googleapis.com/drive/v3/files"


def natural(s):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", s or "")]


def folder_id(text):
    t = str(text or "").strip()
    for pat in (r"/folders/([\w-]{10,})", r"/d/([\w-]{10,})", r"[?&]id=([\w-]{10,})", r"^([\w-]{10,})$"):
        m = re.search(pat, t)
        if m:
            return m.group(1)
    return ""


def clean_name(name):
    """'01 - Parade' -> 'Parade', '04_Nakuru_Camporee_2025' -> 'Nakuru Camporee 2025'"""
    clean = re.sub(r"^\s*\d+\s*[-_.)]+\s*", "", name or "")
    return re.sub(r"\s+", " ", clean.replace("_", " ")).strip() or name


class Drive:
    def __init__(self, key):
        self.key = key
        self.calls = 0

    def list(self, parent):
        files, token = [], ""
        while True:
            params = {
                "q": f"'{parent}' in parents and trashed = false",
                "key": self.key, "pageSize": "1000", "orderBy": "folder,name_natural",
                "fields": "nextPageToken,files(id,name,mimeType,imageMediaMetadata(width,height,rotation,time))",
                "supportsAllDrives": "true", "includeItemsFromAllDrives": "true",
            }
            if token:
                params["pageToken"] = token
            req = urllib.request.Request(API + "?" + urllib.parse.urlencode(params),
                                         headers={"User-Agent": "magazine-library-builder"})
            self.calls += 1
            try:
                with urllib.request.urlopen(req, timeout=60) as r:
                    data = json.loads(r.read().decode("utf-8"))
            except urllib.error.HTTPError as e:
                try:
                    msg = json.loads(e.read().decode("utf-8"))["error"]["message"]
                except Exception:  # noqa: BLE001
                    msg = f"HTTP {e.code}"
                if "API key not valid" in msg:
                    msg += " (check the DRIVE_API_KEY secret)"
                elif "has not been used" in msg or "disabled" in msg:
                    msg = "the Google Drive API is not turned on for the API key's project (see GALLERY.md)"
                elif "referer" in msg.lower():
                    msg = "the API key has 'Website restrictions'. The builder needs a key with no website restriction (see GALLERY.md)"
                raise RuntimeError(msg) from None
            files += data.get("files", [])
            token = data.get("nextPageToken")
            if not token:
                return files


def photo(f):
    m = f.get("imageMediaMetadata") or {}
    w, h = m.get("width") or 3, m.get("height") or 2
    if m.get("rotation") in (1, 3):
        w, h = h, w
    return {"id": f["id"], "name": f["name"], "w": w, "h": h, "taken": m.get("time") or ""}


def is_image(f):
    return str(f.get("mimeType", "")).startswith("image/")


def hidden_folder(f):
    return f["name"].startswith(("_", "."))


def images_in(drive, parent, depth):
    items = drive.list(parent)
    out = [photo(f) for f in items if is_image(f)]
    if depth > 0:
        for sub in items:
            if sub["mimeType"] == FOLDER and not hidden_folder(sub):
                out += images_in(drive, sub["id"], depth - 1)
    return out


def collections(drive, root_id, root_name, sort):
    items = drive.list(root_id)
    folders = [f for f in items if f["mimeType"] == FOLDER and not hidden_folder(f)]
    cols = []
    root = [photo(f) for f in items if is_image(f)]
    if root:
        cols.append({"name": root_name if folders else "All photos", "folder": root_id, "photos": root})
    for f in sorted(folders, key=lambda x: natural(x["name"])):
        cols.append({"name": clean_name(f["name"]), "folder": f["id"], "photos": images_in(drive, f["id"], 2)})
    for c in cols:
        if sort == "taken":
            c["photos"].sort(key=lambda p: (p["taken"] or "~", natural(p["name"])))
        else:
            c["photos"].sort(key=lambda p: natural(p["name"]))
        # compact: [id, file name, width, height]
        c["photos"] = [[p["id"], p["name"], p["w"], p["h"]] for p in c["photos"]]
    return [c for c in cols if c["photos"]]


def read_rows(cfg, fetch, problems):
    text = os.environ.get("GALLERY_CSV", "").strip()       # sent by the sheet's Publish button
    url = cfg.get("gallery_csv_url", "")
    if text:
        print("  (using the gallery rows sent by the sheet's Publish button)")
    elif url:
        try:
            text = fetch(url).decode("utf-8-sig")
        except Exception as e:  # noqa: BLE001
            problems.append(f"Galleries sheet could not be read: {e}")
            return []
    else:
        return []
    rows = []
    for n, row in enumerate(csv.DictReader(io.StringIO(text)), 2):
        r = {re.sub(r"[^a-z]", "", (k or "").lower()): (v or "").strip() for k, v in row.items()}
        rows.append((n, r))
    return rows


def build(cfg, out, site_url, problems, helpers):
    """Build _site/gallery/. helpers: fetch, parse_date, slugify, yes, fill, esc (from build_site.py)."""
    fetch, parse_date, slugify, yes, fill, esc = (helpers[k] for k in ("fetch", "parse_date", "slugify", "yes", "fill", "esc"))
    template_path = out.parent / "site" / "gallery.html"
    template = template_path.read_text(encoding="utf-8")
    gdir = out / "gallery"
    gdir.mkdir(parents=True, exist_ok=True)

    print("\nBuilding photo galleries:")
    rows = read_rows(cfg, fetch, problems)
    key = os.environ.get("DRIVE_API_KEY", "").strip() or cfg.get("drive_api_key", "")
    wanted = [(n, r) for n, r in rows if r.get("title") and (yes(r.get("show")) or r.get("show", "").lower() == "unlisted")]
    if wanted and not key:
        problems.append("Galleries: add the DRIVE_API_KEY secret so the photo folders can be read (see GALLERY.md)")
        wanted = []

    drive = Drive(key)
    sort = cfg.get("gallery_sort", "name")
    galleries, taken = [], set()
    for n, r in wanted:
        title = r["title"]
        fid = folder_id(r.get("folder") or r.get("folderlink") or r.get("drivefolder") or r.get("link"))
        if not fid:
            problems.append(f"Galleries row {n} ({title}): no Drive folder link in the Folder column")
            continue
        try:
            cols = collections(drive, fid, cfg.get("gallery_root_collection", "Highlights"), sort)
        except Exception as e:  # noqa: BLE001
            problems.append(f"Galleries row {n} ({title}): {e}")
            continue
        if not cols:
            problems.append(f"Galleries row {n} ({title}): no photos found. Is the folder shared as 'Anyone with the link'?")
            continue
        slug = slugify(r.get("slug") or title)
        base, k = slug, 2
        while slug in taken:
            slug, k = f"{base}-{k}", k + 1
        taken.add(slug)
        cover = folder_id(r.get("cover") or r.get("coverphoto")) or cols[0]["photos"][0][0]
        g = {
            "slug": slug, "title": title, "date": parse_date(r.get("date")), "group": r.get("group", ""),
            "location": r.get("location", ""), "description": r.get("description", ""),
            "folder": fid, "cover": cover, "downloads": not (r.get("downloads", "").lower() in ("no", "n", "false", "0", "off")),
            "unlisted": r.get("show", "").lower() == "unlisted", "order": n,
            "count": sum(len(c["photos"]) for c in cols),
        }
        gallery_out = gdir / slug
        gallery_out.mkdir(parents=True, exist_ok=True)
        (gallery_out / "photos.json").write_text(
            json.dumps(dict(g, collections=cols), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        galleries.append(g)
        print(f"  gallery {slug}: {g['count']} photos in {len(cols)} collection(s)")

    galleries.sort(key=lambda g: (g["date"] or "", g["order"]), reverse=True)
    public = [{k: v for k, v in g.items() if k not in ("folder", "order")} for g in galleries if not g["unlisted"]]
    (gdir / "galleries.json").write_text(json.dumps({"galleries": public}, ensure_ascii=False, indent=1), encoding="utf-8")

    common = {
        "SITE_TITLE": esc(cfg.get("site_title", "Magazines")), "CHURCH": esc(cfg.get("church", "")),
        "WHATSAPP": esc(re.sub(r"\D", "", str(cfg.get("gallery_whatsapp", "")))),
    }
    cover_url = lambda pid: f"https://lh3.googleusercontent.com/d/{pid}=w1200"   # noqa: E731
    first = public[0]["cover"] if public else ""
    (gdir / "index.html").write_text(fill(template, dict(common, **{
        "ROOT": "../", "SLUG": "", "PAGE_TITLE": "Photo Gallery | " + common["SITE_TITLE"],
        "DESC": esc("Photos from the events of " + (cfg.get("church") or "our church")),
        "OG_IMAGE": cover_url(first) if first else "", "URL": f"{site_url}gallery/",
    })), encoding="utf-8")
    for g in galleries:
        when = g["date"] and _nice_date(g["date"])
        (gdir / g["slug"] / "index.html").write_text(fill(template, dict(common, **{
            "ROOT": "../../", "SLUG": esc(g["slug"]), "PAGE_TITLE": esc(g["title"]) + " | Photo Gallery",
            "DESC": esc(" · ".join(x for x in (when, g["location"], f"{g['count']} photos") if x)),
            "OG_IMAGE": cover_url(g["cover"]), "URL": f"{site_url}gallery/{g['slug']}/",
        })), encoding="utf-8")
    if rows:
        print(f"  {len(galleries)} gallery(ies) published ({drive.calls} Drive requests).")
    return galleries


def _nice_date(iso):
    months = "January February March April May June July August September October November December".split()
    y, m, d = (int(x) for x in iso.split("-"))
    return f"{d} {months[m - 1]} {y}"
