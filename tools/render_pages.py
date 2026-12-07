"""Turn magazine.pdf into the page images used by the flipbook.

Usage:  python tools/render_pages.py magazine.pdf

- Writes pages/page-01.jpg ... (1240 px wide) and thumbs/page-01.jpg ... (248 px wide)
- Crops away bleed and printer marks automatically (uses the PDF's trim box)
- Updates "pages" and "pdf" in pages.json

Needs:  pip install pymupdf pillow
(GitHub Actions runs this automatically whenever magazine.pdf changes.)
"""
import io
import json
import pathlib
import sys

import fitz  # PyMuPDF
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGE_W, THUMB_W = 1240, 248


def main(pdf_path: str) -> None:
    pdf = pathlib.Path(pdf_path)
    doc = fitz.open(pdf)
    pages_dir, thumbs_dir = ROOT / "pages", ROOT / "thumbs"
    for d in (pages_dir, thumbs_dir):
        d.mkdir(exist_ok=True)
        for old in d.glob("page-*.jpg"):
            old.unlink()

    for i, page in enumerate(doc, 1):
        trim = page.trimbox
        if trim.width < page.mediabox.width - 1 or trim.height < page.mediabox.height - 1:
            page.set_cropbox(trim)                      # drop bleed / crop marks
        zoom = PAGE_W / page.rect.width
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
        img = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")
        img.save(pages_dir / f"page-{i:02d}.jpg", quality=82, optimize=True, progressive=True)
        t = img.resize((THUMB_W, round(img.height * THUMB_W / img.width)), Image.LANCZOS)
        t.save(thumbs_dir / f"page-{i:02d}.jpg", quality=75, optimize=True)
        print(f"page {i}")

    cfg_path = ROOT / "pages.json"
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    cfg["pages"] = doc.page_count
    cfg["pdf"] = pdf.name
    cfg_path.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Done: {doc.page_count} pages")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else str(ROOT / "magazine.pdf"))
