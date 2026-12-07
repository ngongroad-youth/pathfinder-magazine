# Crowned Eagle Pathfinder Club Magazine: online flipbook

The online, page-turning edition of the Crowned Eagle Pathfinder Club magazine
(SDA Church Ngong Road, Nairobi).

**Live site:** https://ngongroad-youth.github.io/pathfinder-magazine/

Works on phones (swipe), tablets and computers (click, arrow keys). It includes
a contents list, a page grid, zoom, full screen, share links and a PDF download.
There are no ads and no outside services: everything lives in this repository.

## Publishing a new version of the magazine

1. In InDesign, export the magazine as a PDF: **File > Export > Adobe PDF (Print)**
   with the **Smallest File Size** preset, or **Adobe PDF (Interactive)**.
   Keep the file under 100 MB. Bleed and crop marks are trimmed off automatically.
2. Name it **`magazine.pdf`** and upload it to the root of this repository
   (GitHub: **Add file > Upload files**, then **Commit changes**).
3. That's all. A GitHub Action turns the PDF into page images and republishes the
   site within about 2 minutes. Progress is shown in the **Actions** tab.

To change the contents list, edit the `contents` section of `pages.json`.

## One-time setup

**Settings > Pages > Build and deployment > Source: GitHub Actions**

## Files

| Path | What it is |
|---|---|
| `index.html`, `css/`, `js/` | The flipbook viewer (no external libraries) |
| `pages.json` | Title, page count, PDF name and contents list |
| `pages/`, `thumbs/` | Page images (made from `magazine.pdf` automatically) |
| `assets/crest.jpg` | Club crest |
| `tools/render_pages.py` | Converts the PDF into page images |
| `.github/workflows/pages.yml` | Builds and publishes the site |

## Sharing a specific page

Add `#p=` and a page number to the address, for example
`https://ngongroad-youth.github.io/pathfinder-magazine/#p=14`.
