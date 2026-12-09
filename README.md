# Ngong Road Youth Magazines

The online magazine library of the youth ministries of **SDA Church Ngong Road, Nairobi**.
Readers pick a magazine from the shelf and read it in a page-turning viewer: swipe on phones,
click or use the arrow keys on computers, with contents, page grid, zoom, full screen,
share links and PDF download. There are no ads and no outside services.

**Live site:** https://ngongroad-youth.github.io/pathfinder-magazine/

**Photo Gallery:** https://ngongroad-youth.github.io/pathfinder-magazine/gallery/
Event photos from Google Drive, one sheet row per event. How to post and set up: **[GALLERY.md](GALLERY.md)**.

---

## Adding a magazine (the Google Sheet way)

Anyone with edit access to the library Google Sheet can add a magazine:

1. **Upload the PDF to Google Drive.**
   Right-click > **Share** > General access: **Anyone with the link** (Viewer) > **Copy link**.
2. **Add a row to the sheet:**

   | Column | What to type |
   |---|---|
   | **Show** | `Yes` to publish it (`No` hides it) |
   | **Title** | Magazine title |
   | **Edition** | e.g. `December 2026` or `Issue 2` |
   | **Group** | e.g. `Pathfinders`, `Youth`, `Adventurers`, `Ambassadors` (used for the filter buttons) |
   | **Date** | Publication date, e.g. `2026-12-20` or `20 Dec 2026`. The newest magazine is shown large at the top automatically; same date → the row lower down the sheet wins |
   | **PDF Link** | the Drive link from step 1 |
   | **Description** | one or two sentences (optional) |
   | **Contents** | optional, e.g. `2 Welcome; 4 The Dinner; 10 Photo Gallery` |
   | **Featured** | Leave blank normally. `Yes` pins that magazine on top even when newer ones arrive (remove it to un-pin) |

3. **Publish:** the site checks the sheet every 6 hours by itself.
   To publish straight away, use the sheet's **📚 Magazines > Publish now** menu
   (set up once: [tools/google-sheet/README.md](tools/google-sheet/README.md)),
   or open the **Actions** tab > **Publish magazine library** > **Run workflow**.

**Tips**
- Export PDFs from InDesign with **Smallest File Size** (bleed and crop marks are trimmed automatically).
- If a magazine doesn't appear, open the latest run in **Actions** and read **PROBLEMS** at the end of the
  *Build the library* step. It is usually the Drive sharing setting.

## One-time setup of the Google Sheet

1. Create a Google Sheet and import `templates/library-sheet-template.csv`
   (**File > Import > Upload > Replace current sheet**). Keep the header row as it is.
2. Share the sheet (edit access) with the people who will add magazines.
3. **File > Share > Publish to web** > choose the sheet tab > **Comma-separated values (.csv)** > **Publish**,
   and copy the link.
4. Paste that link into `library.config.json` as `"sheet_csv_url"` and commit.

## Other ways to add a magazine

Make a folder `magazines/<short-name>/` with a `meta.json` (copy the one in
`magazines/crowned-eagle-2026/`) and either a `magazine.pdf` or ready-made `pages/` and `thumbs/` images.
An optional `logo.jpg` appears in the reader's header.

## Files

| Path | What it is |
|---|---|
| `site/` | Library page, reader template, styles and scripts |
| `magazines/` | Magazines stored in the repository |
| `library.config.json` | Site name, address and the Google Sheet link |
| `tools/build_site.py` | Builds the site into `_site/` (run by GitHub Actions) |
| `tools/build_gallery.py` | Builds the photo galleries (Galleries tab + Google Drive), see [GALLERY.md](GALLERY.md) |
| `.github/workflows/pages.yml` | Builds and publishes; also runs every 6 hours |
| `templates/` | Google Sheet templates (magazines and galleries) |

To build locally: `pip install pymupdf pillow` then `python tools/build_site.py`, and open `_site/`.
