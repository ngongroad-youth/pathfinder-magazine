# Photo Gallery

The **Photo Gallery** sits next to the magazines on the same website:

- All galleries: https://ngongroad-youth.github.io/pathfinder-magazine/gallery/
- One gallery: `…/gallery/camporee-2026/`

Photos stay in **Google Drive**. The library Google Sheet gets a second tab, **Galleries**,
with one row per event. You never copy links for single photos.

```
Google Sheet ─ tab "Galleries"      one row per event
        │
        └─► Google Drive folder      "Camporee 2026"
              ├── 01 - Arrival/       ← each sub-folder is a collection (tab on the page)
              ├── 02 - Parade/           numbers set the order and are hidden
              ├── 03 - Campfire/
              └── _rejects/           ← starts with _ → never shown
```

Photos put directly in the event folder (not in a sub-folder) show as **Highlights**.

---

## Posting an event (each time)

1. **Google Drive:** make a folder for the event, then sub-folders for its parts
   (`01 - Arrival`, `02 - Parade` …). Upload the photos. On a phone, use the Drive app:
   **+ → Upload**, then select many photos at once. Upload the originals; the site resizes them.
2. Right-click the **event folder → Share → General access → Anyone with the link (Viewer)**.
   Everything inside follows. Then **Copy link**.
3. **The sheet, tab "Galleries":** add a row.

   | Column | What to type |
   |---|---|
   | **Show** | `Yes` to publish · `Unlisted` = only people with the link can open it · `No` = off |
   | **Title** | Event name, e.g. `Camporee 2026` (the web address is made from it) |
   | **Date** | e.g. `2026-12-20` or `20/12/2026`. Newest galleries are shown first |
   | **Group** | e.g. `Pathfinders`, `Youth`, `Adventurers` (filter buttons, like the magazines) |
   | **Location** | optional |
   | **Folder** | the Drive folder link from step 2 |
   | **Cover** | optional: the link of one photo for the big cover. Blank = the first photo |
   | **Description** | optional, one or two sentences under the cover |
   | **Downloads** | `Yes` (blank) or `No` to hide the download buttons |

4. **Publish:** **📚 Magazines → Publish now** (about 2 minutes), or wait for the
   6-hourly update.

**More photos later?** Upload them to the folder and publish again. New photos show
after the next publish.

### Photos already sorted on a computer?
`tools/Organize-Gallery-Photos.ps1` makes a clean, upload-ready copy of a project folder
(e.g. the magazine's `PATHFINDER MAGAZINE_FINAL`): numbered folders become collections, only photos
are copied, backups / previews / duplicates are left out and repaired photos replace their originals.
The original folder is never changed. Run it in PowerShell:

    powershell -ExecutionPolicy Bypass -File "C:\PATHFINDER MAGAZINE_FINAL\Organize-Gallery-Photos.ps1" -Preview

(`-Preview` only shows the plan; run it again without `-Preview` to make the copy, then upload the new
`… - GALLERY` folder to Drive.)

---

## One-time set-up

### 1. Add the "Galleries" tab
In the library sheet: **+** (bottom left) → rename the new tab **Galleries** → import
`templates/gallery-sheet-template.csv` into it (**File → Import → Upload → Replace current sheet**,
with the Galleries tab selected) or type the headings from the table above in row 1.

Keep the magazines on the **first** tab.

### 2. Publish the tab (for the 6-hourly update)
**File → Share → Publish to web** → choose **Galleries** → **Comma-separated values (.csv)** →
**Publish**, copy the link and paste it into `library.config.json` as `"gallery_csv_url"`.

### 3. Update the Publish button
Open **Extensions → Apps Script**, replace the code with the new `tools/google-sheet/PublishButton.gs`,
and **Save**. The button now sends the Galleries tab too.

### 4. Google Drive API key (lets the website builder read the photo folders)
1. Open https://console.cloud.google.com/ (any Google account), click the project picker →
   **New project** → name it `ngongroad-gallery` → **Create**.
2. **APIs & Services → Library** → search **Google Drive API** → **Enable**.
3. **APIs & Services → Credentials → Create credentials → API key**. Copy it.
4. Click the key → **API restrictions → Restrict key → Google Drive API** → **Save**.
   Leave *Application restrictions* as **None** (GitHub's builder is not a website).
5. On GitHub: **pathfinder-magazine → Settings → Secrets and variables → Actions →
   New repository secret** → Name `DRIVE_API_KEY`, paste the key → **Add secret**.

The key is used only while the site is built. It is never put on the website.

### Optional settings (`library.config.json`)
| Setting | What it does |
|---|---|
| `gallery_whatsapp` | A WhatsApp number (e.g. `254712345678`). Visitors' **favourites** then get a *Send my list on WhatsApp* button, handy for print orders. Blank = *Copy my list*. |
| `gallery_sort` | `name` (by file name: camera order) or `taken` (by the time each photo was taken: best when several phones took photos) |

---

## What visitors can do
- Browse galleries by group or search, open one to a full-screen cover, then the collections
- Photos load as they scroll; tap one for the full-screen viewer: swipe, arrow keys, slideshow
- **♥ Favourites** (kept on their phone) and a list they can send or copy
- **Download** a photo, a whole collection or the whole gallery (opens the Drive folder, where Google
  offers *Download all* as a zip)
- **Share** a gallery or a single photo; WhatsApp previews show the gallery's cover

## Good to know
- **Privacy:** anyone with a gallery link, or the Drive folder link, can see those photos.
  *Unlisted* keeps a gallery off the list but is not a password. Only post photos the church and
  parents are happy to share. Gallery pages are kept out of Google search.
- **Not showing?** Open **Actions → latest run → Build the library** and read **PROBLEMS** at the end.
  Usually the folder isn't shared as *Anyone with the link*, or the `DRIVE_API_KEY` secret is missing.
- **Grey boxes instead of photos:** those photos aren't shared publicly. Re-share the event folder.
