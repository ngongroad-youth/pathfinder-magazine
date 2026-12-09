"""Build the magazine library website into _site/.

Sources of magazines
  1. Folders in magazines/<slug>/  (committed to this repo)
       meta.json            title, edition, group, date, description, contents...
       magazine.pdf         optional - pages are made from it
       pages/, thumbs/      optional - ready-made page images (used if there is no PDF)
       logo.jpg / logo.png  optional - small logo shown in the reader header
  2. Rows of the Google Sheet whose "published to the web" CSV link is in
     library.config.json  ("sheet_csv_url").  Each row with Show = Yes is
     downloaded from its PDF Link (Google Drive "Anyone with the link") and added.

Usage:  python tools/build_site.py          (needs: pip install pymupdf pillow)
"""
import concurrent.futures
import csv
import hashlib
import html
import os
import io
import json
import pathlib
import re
import shutil
import sys
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC_SITE = ROOT / "site"
OUT = ROOT / "_site"
CACHE = ROOT / ".cache" / "render"   # kept between runs by GitHub Actions: unchanged PDFs are not re-rendered
PAGE_W, HD_W, THUMB_W = 1600, 2400, 248   # reading size, zoom size, thumbnails (px wide)
RENDER_VERSION = "v2"                       # change to force every magazine to be re-rendered
UA = {"User-Agent": "Mozilla/5.0 (magazine-library-builder)"}

problems = []          # shown at the end of the build log
used_cache = set()     # cache entries used this run; the rest are deleted


# ---------------------------------------------------------------- helpers
def slugify(text):
    s = re.sub(r"[^a-z0-9]+", "-", str(text).lower()).strip("-")
    return s[:60] or "magazine"


def yes(v):
    return str(v or "").strip().lower() in ("yes", "y", "true", "1", "show", "x")


def fetch(url, timeout=120):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def drive_file_id(url):
    for pat in (r"/file/d/([\w-]{10,})", r"[?&]id=([\w-]{10,})", r"/d/([\w-]{10,})"):
        m = re.search(pat, url)
        if m:
            return m.group(1)
    return None


def download_pdf(url, dest):
    """Download a PDF from a Google Drive share link (or any direct https link)."""
    fid = drive_file_id(url) if "google." in url else None
    last = "download failed"
    if fid:
        tries = [f"https://drive.usercontent.google.com/download?id={fid}&export=download&confirm=t",
                 f"https://drive.google.com/uc?export=download&id={fid}&confirm=t"]
    else:
        tries = [url]
    for u in tries:
        try:
            data = fetch(u, timeout=300)
        except Exception as e:  # noqa: BLE001
            last = str(e)
            continue
        if data[:5] == b"%PDF-":
            dest.write_bytes(data)
            return True
        last = "the link did not return a PDF (is the file shared as 'Anyone with the link'?)"
    raise RuntimeError(last)


def render_pdf(pdf_path, out_dir):
    """Write pages/ and thumbs/ images for a PDF. Returns (page_count, outline)."""
    import fitz  # PyMuPDF
    from PIL import Image

    doc = fitz.open(pdf_path)
    (out_dir / "pages").mkdir(parents=True, exist_ok=True)
    (out_dir / "thumbs").mkdir(parents=True, exist_ok=True)
    (out_dir / "hd").mkdir(parents=True, exist_ok=True)
    jpg = dict(quality=86, optimize=True, progressive=False, subsampling=0)   # 4:4:4 keeps small text sharp
    for i, page in enumerate(doc, 1):
        trim = page.trimbox
        if trim.width < page.mediabox.width - 1 or trim.height < page.mediabox.height - 1:
            page.set_cropbox(trim)                       # remove bleed and crop marks
        zoom = HD_W / page.rect.width                    # render once, large, straight from the PDF
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
        hd = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")
        hd.save(out_dir / "hd" / f"page-{i:02d}.jpg", **jpg)
        img = hd.resize((PAGE_W, round(hd.height * PAGE_W / hd.width)), Image.LANCZOS)
        img.save(out_dir / "pages" / f"page-{i:02d}.jpg", **jpg)
        t = img.resize((THUMB_W, round(img.height * THUMB_W / img.width)), Image.LANCZOS)
        t.save(out_dir / "thumbs" / f"page-{i:02d}.jpg", quality=75, optimize=True)
    outline = [{"page": p, "title": t} for lvl, t, p in doc.get_toc() if lvl == 1 and p > 0]
    return doc.page_count, outline


MONTHS = {m: i for i, m in enumerate(
    "jan feb mar apr may jun jul aug sep oct nov dec".split(), 1)}


def parse_date(text):
    """Turn what people type in the Date column into YYYY-MM-DD (or '' if unknown).
    Accepts 2026-12-07, 7/12/2026 (day first), 7 Dec 2026, December 2026, 2026."""
    t = str(text or "").strip().lower()
    if not t:
        return ""
    m = re.match(r"(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?", t)
    if m:
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3) or 1)
        return f"{y:04d}-{mo:02d}-{d:02d}"
    m = re.match(r"(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})", t)
    if m:
        a, b, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        d, mo = (b, a) if b > 12 else (a, b)          # day first unless impossible
        y += 2000 if y < 100 else 0
        return f"{y:04d}-{mo:02d}-{d:02d}"
    y = re.search(r"(\d{4})", t)
    mo = next((n for k, n in MONTHS.items() if re.search(r"\b" + k, t)), None)
    d = re.search(r"\b(\d{1,2})(?:st|nd|rd|th)?\b", re.sub(r"\d{4}", "", t))
    if y:
        return f"{int(y.group(1)):04d}-{mo or 1:02d}-{int(d.group(1)) if d and mo else 1:02d}"
    return ""


def render_cached(pdf_path, out_dir):
    """render_pdf, but reuse the images from an earlier run if the PDF is unchanged."""
    key = hashlib.sha256(pdf_path.read_bytes()).hexdigest()[:24] + f"-{RENDER_VERSION}-{PAGE_W}-{HD_W}"
    hit = CACHE / key
    used_cache.add(key)
    if (hit / "info.json").exists():
        for sub in ("pages", "thumbs", "hd"):
            shutil.copytree(hit / sub, out_dir / sub, dirs_exist_ok=True)
        info = json.loads((hit / "info.json").read_text())
        return info["pages"], info["outline"]
    n, outline = render_pdf(pdf_path, out_dir)
    hit.mkdir(parents=True, exist_ok=True)
    for sub in ("pages", "thumbs", "hd"):
        shutil.copytree(out_dir / sub, hit / sub, dirs_exist_ok=True)
    (hit / "info.json").write_text(json.dumps({"pages": n, "outline": outline}))
    return n, outline


def parse_contents(text):
    """'2 Pastor's Word; 3 Contents; 10 Induction'  ->  [{page, title}, ...]"""
    out = []
    for part in re.split(r"[;\n]+", str(text or "")):
        m = re.match(r"\s*(?:p\.?\s*)?(\d+)\s*[-:.)]?\s*(.+?)\s*$", part)
        if m:
            out.append({"page": int(m.group(1)), "title": m.group(2)})
    return out


# ---------------------------------------------------------------- magazines
def local_magazines():
    mags = []
    for d in sorted((ROOT / "magazines").glob("*/")):
        meta_path = d / "meta.json"
        if not meta_path.exists():
            continue
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        if meta.get("show") is False:
            continue
        slug = meta.get("slug") or d.name
        out = OUT / "m" / slug
        shutil.copytree(d, out, dirs_exist_ok=True, ignore=shutil.ignore_patterns("meta.json"))
        pdf = d / "magazine.pdf"
        try:
            if pdf.exists():
                for sub in ("pages", "thumbs"):
                    shutil.rmtree(out / sub, ignore_errors=True)
                n, outline = render_cached(pdf, out)
                meta["pdf"] = "magazine.pdf"
                meta.setdefault("contents", outline)
            else:
                n = len(list((out / "pages").glob("page-*.jpg")))
                meta.setdefault("pdf", None)
            if not n:
                raise RuntimeError("no pages found (add magazine.pdf or pages/)")
        except Exception as e:  # noqa: BLE001
            problems.append(f"magazines/{d.name}: {e}")
            shutil.rmtree(out, ignore_errors=True)
            continue
        meta.update(slug=slug, pages=n, date=parse_date(meta.get("date")), order=0)
        mags.append(meta)
        print(f"  local  {slug}: {n} pages")
    return mags


def sheet_magazines(csv_url, taken):
    mags = []
    if not csv_url and not os.environ.get("SHEET_CSV"):
        return mags
    text = os.environ.get("SHEET_CSV", "").strip()     # sent straight from the sheet's Publish button
    if text:
        print("  (using the rows sent by the sheet's Publish button)")
    else:
        try:
            text = fetch(csv_url).decode("utf-8-sig")
        except Exception as e:  # noqa: BLE001
            problems.append(f"Google Sheet could not be read: {e}")
            return mags
    rows = []
    for n, row in enumerate(csv.DictReader(io.StringIO(text)), 2):
        r = {re.sub(r"[^a-z]", "", (k or "").lower()): (v or "").strip() for k, v in row.items()}
        title, link = r.get("title", ""), r.get("pdflink") or r.get("link") or r.get("pdf", "")
        if not yes(r.get("show")) or not title:
            continue
        if not link:
            problems.append(f"Sheet row {n} ({title}): no PDF Link")
            continue
        slug = slugify(r.get("slug") or f"{title} {r.get('edition', '')}")
        base, k = slug, 2
        while slug in taken:
            slug, k = f"{base}-{k}", k + 1
        taken.add(slug)
        rows.append((n, r, title, link, slug))

    def get(item):                          # download every PDF at the same time
        n, r, title, link, slug = item
        out = OUT / "m" / slug
        out.mkdir(parents=True, exist_ok=True)
        try:
            download_pdf(link, out / "magazine.pdf")
            return None
        except Exception as e:  # noqa: BLE001
            return e

    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        errors = list(pool.map(get, rows))

    for (n, r, title, link, slug), err in zip(rows, errors):
        out = OUT / "m" / slug
        try:
            if err:
                raise err
            pages, outline = render_cached(out / "magazine.pdf", out)
        except Exception as e:  # noqa: BLE001
            problems.append(f"Sheet row {n} ({title}): {e}")
            shutil.rmtree(out, ignore_errors=True)
            continue
        meta = {
            "slug": slug, "title": title, "edition": r.get("edition", ""), "group": r.get("group", ""),
            "date": parse_date(r.get("date")), "order": 1000 + n, "description": r.get("description", ""),
            "featured": yes(r.get("featured")), "pages": pages, "pdf": "magazine.pdf",
            "contents": parse_contents(r.get("contents")) or outline,
        }
        if not meta["date"]:
            problems.append(f"Sheet row {n} ({title}): no Date, so it is listed last (use YYYY-MM-DD)")
        mags.append(meta)
        print(f"  sheet  {slug}: {pages} pages")
    return mags


# ---------------------------------------------------------------- pages
def fill(template, values):
    for k, v in values.items():
        template = template.replace("{{" + k + "}}", v)
    return template


def main():
    cfg = json.loads((ROOT / "library.config.json").read_text(encoding="utf-8"))
    site_url = cfg.get("site_url", "").rstrip("/") + "/"
    shutil.rmtree(OUT, ignore_errors=True)
    shutil.copytree(SRC_SITE, OUT, ignore=shutil.ignore_patterns("reader.html", "gallery.html"))
    (OUT / ".nojekyll").write_text("")

    print("Building magazines:")
    mags = local_magazines()
    mags += sheet_magazines(cfg.get("sheet_csv_url", ""), {m["slug"] for m in mags})
    # Newest first: by Date, and when two share a date the one added later
    # (lower down the sheet) wins.  A "Featured = Yes" row is pinned on top.
    mags.sort(key=lambda m: (m.get("date") or "", m.get("order", 0)), reverse=True)
    mags.sort(key=lambda m: not m.get("featured"))

    reader = (SRC_SITE / "reader.html").read_text(encoding="utf-8")
    esc = lambda s: html.escape(str(s or ""), quote=True)   # noqa: E731
    for m in mags:
        folder = OUT / "m" / m["slug"]
        logo = next((p.name for p in folder.glob("logo.*")), None)
        (folder / "meta.json").write_text(json.dumps(m, ensure_ascii=False, indent=2), encoding="utf-8")
        page = fill(reader, {
            "TITLE": esc(m["title"]), "TITLE_HTML": esc(m["title"]),
            "EDITION": esc(m.get("edition") or m.get("group") or ""),
            "DESC": esc(m.get("description") or m["title"]),
            "SITE_TITLE": esc(cfg.get("site_title", "Magazines")), "CHURCH": esc(cfg.get("church", "")),
            "OG_IMAGE": f"{site_url}m/{m['slug']}/pages/page-01.jpg", "URL": f"{site_url}m/{m['slug']}/",
            "ROOT": "../../", "LOGO": logo or "../../assets/logo.svg", "PAGES": str(m["pages"]),
        })
        (folder / "index.html").write_text(page, encoding="utf-8")

    lib = {"title": cfg.get("site_title"), "magazines": [
        {k: m.get(k) for k in ("slug", "title", "edition", "group", "date", "description", "featured", "pages", "pdf")}
        for m in mags]}
    (OUT / "library.json").write_text(json.dumps(lib, ensure_ascii=False, indent=2), encoding="utf-8")

    first = mags[0]["slug"] if mags else ""
    index = fill((SRC_SITE / "index.html").read_text(encoding="utf-8"), {
        "SITE_TITLE": esc(cfg.get("site_title", "Magazines")), "SITE_TAGLINE": esc(cfg.get("site_tagline", "")),
        "CHURCH": esc(cfg.get("church", "")), "SITE_URL": site_url,
        "OG_IMAGE": f"{site_url}m/{first}/pages/page-01.jpg" if first else "",
    })
    (OUT / "index.html").write_text(index, encoding="utf-8")

    # Photo galleries (Galleries tab of the sheet + Google Drive folders): see tools/build_gallery.py
    sys.path.insert(0, str(ROOT / "tools"))
    import build_gallery
    galleries = build_gallery.build(cfg, OUT, site_url, problems, dict(
        fetch=fetch, parse_date=parse_date, slugify=slugify, yes=yes, fill=fill, esc=esc))

    if CACHE.exists():                       # forget page images of PDFs no longer in use
        for d in CACHE.iterdir():
            if d.name not in used_cache:
                shutil.rmtree(d, ignore_errors=True)
    print(f"\n{len(mags)} magazine(s) published.")
    if problems:
        print("\nPROBLEMS (fix these in the sheet):")
        for p in problems:
            print("  - " + p)
        if not mags and not galleries:
            sys.exit(1)


if __name__ == "__main__":
    main()
