"""PDF parsing & filling for the PDF Copilot feature.

Moved over from the standalone Copilot MVP (20260503221101).

- parse_fields: AcroForm field spec + visual label inference via pdfplumber.
  Uses a two-pass strategy:
    1) Find all "numbered anchors" on the page (tokens like "1.", "11.")
       and the label phrase that follows ("1. Passport Number").
    2) For each field widget, pick the numbered anchor that's directly above
       it with x-overlap; combine with any sub-label immediately above the
       widget (like "City" / "Country" / "State/Province" in DS-156) to
       produce "3. Issuing Country" or "2. Place of Issuance · City".
    3) Fall back to the old left-of / above-of heuristic for forms that
       don't follow the numbered-section convention.
- extract_pages_text: page-by-page text extraction for copilot context.
- fill_pdf: write values back with NeedAppearances=True.
"""
from __future__ import annotations

import re
from io import BytesIO
from pathlib import Path
from typing import Any

import pdfplumber
from pypdf import PdfReader, PdfWriter
from pypdf.generic import BooleanObject, NameObject


FIELD_TYPE_MAP = {
    "/Tx": "text",
    "/Btn": "checkbox",
    "/Ch": "select",
    "/Sig": "signature",
}


# ---------------------------------------------------------------------------
# Label inference
# ---------------------------------------------------------------------------

# Matches standalone number tokens like "1.", "11.", "29."
_ANCHOR_RE = re.compile(r"^(\d{1,2})\.$")

# Horizontal gap tolerance when grouping words of the same label phrase.
_LABEL_GAP = 25
# Vertical tolerance for "same line" while building a label phrase.
_LINE_TOL = 3


def _extract_numbered_anchors(
    words: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Return a list of numbered section labels found on the page.

    Each entry has:
      number: int (the section number)
      phrase: str (e.g. "1. Passport Number")
      x0, x1, top, bottom: bounding box in pdfplumber coords
    """
    anchors: list[dict[str, Any]] = []
    for i, w in enumerate(words):
        m = _ANCHOR_RE.match(w["text"])
        if not m:
            continue
        same_line = [w]
        top = w["top"]
        for j in range(i + 1, len(words)):
            nx = words[j]
            if abs(nx["top"] - top) > _LINE_TOL:
                break
            if _ANCHOR_RE.match(nx["text"]):
                break
            prev = same_line[-1]
            if nx["x0"] - prev["x1"] > _LABEL_GAP:
                break
            same_line.append(nx)
        phrase = " ".join(x["text"] for x in same_line).strip()
        # Don't keep anchors that produced just the number with no label text
        # (e.g. if the number is actually a value typed into the form).
        if len(same_line) == 1:
            continue
        anchors.append(
            {
                "number": int(m.group(1)),
                "phrase": phrase,
                "x0": w["x0"],
                "x1": same_line[-1]["x1"],
                "top": w["top"],
                "bottom": w["bottom"],
            }
        )
    return anchors


def _find_sub_label(
    words: list[dict[str, Any]],
    anchors: list[dict[str, Any]],
    fx1: float,
    fx2: float,
    ftop: float,
    parent_anchor: dict[str, Any] | None,
    max_distance: float = 18.0,
) -> str | None:
    """Find a short sub-label directly above the widget (e.g. "City",
    "Country", "State/Province", "Name", "Address").

    Only considered a sub-label if it sits between `parent_anchor` (or the
    previous row) and the widget, within ~18pt vertical distance.
    """
    row_min_top = (parent_anchor["bottom"] if parent_anchor else ftop - max_distance)
    candidates = [
        w
        for w in words
        if w["bottom"] <= ftop + 1
        and w["bottom"] > ftop - max_distance
        and w["top"] > row_min_top - 0.5
        and not _ANCHOR_RE.match(w["text"])
        # require horizontal overlap with the widget's column
        and w["x1"] > fx1 - 5
        and w["x0"] < fx2 + 5
    ]
    if not candidates:
        return None

    # Group candidates into the closest row (same y)
    candidates.sort(key=lambda w: (-w["bottom"], w["x0"]))
    target_y = candidates[0]["bottom"]
    line = [w for w in candidates if abs(w["bottom"] - target_y) < _LINE_TOL]
    line.sort(key=lambda w: w["x0"])

    # Only take the contiguous cluster that overlaps the widget horizontally
    # so we don't pull in an adjacent column's sub-label.
    cluster: list[dict[str, Any]] = []
    for w in line:
        if cluster and (w["x0"] - cluster[-1]["x1"]) > 8:
            # gap → new cluster; keep the one that overlaps the widget
            if cluster[-1]["x1"] < fx1 - 2:
                cluster = []
            else:
                break
        cluster.append(w)

    # Verify the final cluster actually sits within / across the widget's x range
    if not cluster:
        return None
    cx0 = cluster[0]["x0"]
    cx1 = cluster[-1]["x1"]
    if cx1 < fx1 - 2 or cx0 > fx2 + 2:
        return None

    phrase = " ".join(w["text"] for w in cluster).strip()
    # Ignore long phrases — real sub-labels are short (1-4 words).
    if len(cluster) > 5:
        return None
    return phrase.rstrip(":.").strip() or None


def _pick_anchor_for_widget(
    anchors: list[dict[str, Any]],
    fx1: float,
    fx2: float,
    ftop: float,
) -> dict[str, Any] | None:
    """Return the numbered anchor that best claims this widget.

    Strategy:
    - Only consider anchors whose TOP sits above the widget top. Tight
      layouts with the label flush against the widget are tolerated.
    - Among overlapping candidates, the CLOSEST vertically (smallest vdist)
      is the winning row's label. If another candidate is also on the same
      row (vdist within 10pt), use horizontal centering to decide which
      column it belongs to.
    - If no x-overlap, fall back to the closest anchor above.
    """
    fcx = (fx1 + fx2) / 2
    overlapping: list[tuple[float, float, dict[str, Any]]] = []
    above_only: list[tuple[float, dict[str, Any]]] = []

    for a in anchors:
        if a["top"] >= ftop + 2:
            continue
        vdist = ftop - a["top"]
        if vdist > 250:
            continue
        if a["x1"] >= fx1 - 5 and a["x0"] <= fx2 + 5:
            hdist = abs(((a["x0"] + a["x1"]) / 2) - fcx)
            overlapping.append((vdist, hdist, a))
        else:
            above_only.append((vdist, a))

    if overlapping:
        # Primary sort by vdist (smallest first), so the closest anchor row
        # wins. If several candidates are on the same row (within a small
        # tolerance), use horizontal distance as the tiebreak — this lets us
        # pick the correct column for e.g. IssDate / ExpDate side by side.
        overlapping.sort(key=lambda t: t[0])
        best_vdist = overlapping[0][0]
        same_row = [t for t in overlapping if t[0] - best_vdist <= 10]
        same_row.sort(key=lambda t: t[1])  # by hdist
        return same_row[0][2]

    if above_only:
        above_only.sort(key=lambda t: t[0])
        return above_only[0][1]
    return None


def _infer_labels(pdf_path: Path, fields: list[dict[str, Any]]) -> dict[str, str]:
    """For each field, produce a human-readable label using numbered-anchor
    inference first, then legacy left/above heuristic as fallback."""
    labels: dict[str, str] = {}
    try:
        with pdfplumber.open(str(pdf_path)) as pdf:
            page_cache: dict[int, dict[str, Any]] = {}

            for f in fields:
                name = f.get("name")
                rect = f.get("rect")
                page_no = f.get("page") or 1
                if not name or not rect:
                    continue
                if page_no - 1 >= len(pdf.pages):
                    continue

                if page_no not in page_cache:
                    page = pdf.pages[page_no - 1]
                    words = page.extract_words(
                        use_text_flow=True,
                        keep_blank_chars=False,
                    ) or []
                    page_cache[page_no] = {
                        "page": page,
                        "height": page.height,
                        "words": words,
                        "anchors": _extract_numbered_anchors(words),
                    }

                cache = page_cache[page_no]
                ph = cache["height"]
                words = cache["words"]
                anchors = cache["anchors"]

                x1, y1, x2, y2 = rect
                field_top = ph - y2
                field_bottom = ph - y1
                field_left = x1
                field_right = x2
                field_height = max(1.0, field_bottom - field_top)

                label = _compose_label(
                    words=words,
                    anchors=anchors,
                    fx1=field_left,
                    fx2=field_right,
                    ftop=field_top,
                    fbot=field_bottom,
                    fheight=field_height,
                )
                if label:
                    labels[name] = label
    except Exception as e:
        import logging
        logging.getLogger(__name__).warning("label inference failed: %s", e)

    return labels


def _compose_label(
    words: list[dict[str, Any]],
    anchors: list[dict[str, Any]],
    fx1: float,
    fx2: float,
    ftop: float,
    fbot: float,
    fheight: float,
) -> str | None:
    """Compose a label using: numbered anchor + optional sub-label, with a
    legacy left/above fallback for non-numbered forms."""

    # Pass 0 — if there's a clean sub-label right above the widget, use
    # its position (not the widget's) to search for the parent section
    # anchor. This fixes multi-column rows like DS-156's "Place of Birth":
    #   11. Place of Birth
    #   [City] [Country] [State/Province]   ← each widget has a sub-label
    # where the sub-label's own row sits between the numbered anchor and
    # the widget, and using the widget's top causes the wrong column's
    # anchor to win.
    pre_sub = _find_sub_label(
        words, anchors, fx1, fx2, ftop, parent_anchor=None, max_distance=18.0
    )
    search_top = ftop
    if pre_sub and not _is_noisy_sub(pre_sub):
        # Use the sub-label row's top as search origin (slightly above).
        # Find the sub-label's row position in the words list.
        search_top = _sub_label_top(words, fx1, fx2, ftop, pre_sub) or ftop

    anchor = _pick_anchor_for_widget(anchors, fx1, fx2, search_top)
    sub = pre_sub if pre_sub and not _is_noisy_sub(pre_sub) else None

    if anchor:
        x_overlap = anchor["x1"] >= fx1 - 5 and anchor["x0"] <= fx2 + 5

        if sub and sub.lower() not in anchor["phrase"].lower():
            return f"{anchor['phrase']} · {sub}"
        if x_overlap:
            return anchor["phrase"]
        # No x-overlap AND no sub-label → probably wrong column. Try legacy.
        legacy = _pick_label_legacy(words, fx1, fx2, ftop, fbot, fheight)
        return legacy or anchor["phrase"]

    # Pass 2 — legacy heuristic (left-of then above) for forms without
    # numbered sections, or for edge-case fields.
    return _pick_label_legacy(words, fx1, fx2, ftop, fbot, fheight)


def _sub_label_top(
    words: list[dict[str, Any]],
    fx1: float,
    fx2: float,
    ftop: float,
    sub_text: str,
    max_distance: float = 18.0,
) -> float | None:
    """Return the top-y of the sub-label row (for using as anchor search origin)."""
    first_word = sub_text.split()[0] if sub_text else None
    if not first_word:
        return None
    for w in words:
        if w["bottom"] > ftop + 1:
            continue
        if ftop - w["bottom"] > max_distance:
            continue
        if w["x1"] < fx1 - 5 or w["x0"] > fx2 + 5:
            continue
        if w["text"] == first_word:
            return w["top"]
    return None


# Noise patterns that the sub-label detector sometimes picks up:
# radio option labels, parenthetical annotations, standalone
# punctuation, etc. These shouldn't end up appended to a real label.
_NOISE_SUB_PATTERNS = [
    re.compile(r"^\([^)]*\)$"),          # "(If Applicable)", "(Never Married)"
    re.compile(r"^(Male|Female|Yes|No)$", re.IGNORECASE),
    re.compile(r"^[\W_]+$"),              # all punctuation
]


def _is_noisy_sub(sub: str) -> bool:
    s = sub.strip()
    if not s:
        return True
    return any(p.match(s) for p in _NOISE_SUB_PATTERNS)


def _pick_label_legacy(
    words: list[dict[str, Any]],
    fx1: float,
    fx2: float,
    ftop: float,
    fbot: float,
    fheight: float,
) -> str | None:
    if not words:
        return None

    row_tol = fheight * 0.6
    col_tol = fheight * 2.5

    left_words = [
        w
        for w in words
        if w["x1"] <= fx1 + 2
        and (w["top"] < fbot + row_tol and w["bottom"] > ftop - row_tol)
        and (fx1 - w["x1"]) < 400
    ]
    if left_words:
        left_words.sort(key=lambda w: w["x1"], reverse=True)
        return _cluster_phrase(left_words, fx1)

    above_words = [
        w
        for w in words
        if w["bottom"] <= ftop + 2
        and w["bottom"] > ftop - col_tol
        and w["x0"] < fx2 + 30
        and w["x1"] > fx1 - 30
    ]
    if above_words:
        above_words.sort(key=lambda w: w["bottom"], reverse=True)
        return _cluster_phrase(above_words, fx1, horizontal=False)

    return None


def _cluster_phrase(words: list[dict[str, Any]], anchor_x: float, horizontal: bool = True) -> str:
    if not words:
        return ""

    if horizontal:
        words = sorted(words, key=lambda w: w["x0"])
        phrases: list[list[dict[str, Any]]] = [[]]
        for w in words:
            if not phrases[-1]:
                phrases[-1].append(w)
                continue
            prev = phrases[-1][-1]
            gap = w["x0"] - prev["x1"]
            if gap < 12 and abs(w["top"] - prev["top"]) < 4:
                phrases[-1].append(w)
            else:
                phrases.append([w])
        best = phrases[-1] if phrases[-1] else phrases[-2] if len(phrases) > 1 else []
    else:
        words = sorted(words, key=lambda w: (-w["bottom"], w["x0"]))
        target_y = words[0]["bottom"]
        line = [w for w in words if abs(w["bottom"] - target_y) < 3]
        best = sorted(line, key=lambda w: w["x0"])

    text = " ".join(w["text"] for w in best).strip()
    return text.rstrip(":.").strip()


# ---------------------------------------------------------------------------
# Field parsing
# ---------------------------------------------------------------------------

def parse_fields(pdf_path: Path) -> list[dict[str, Any]]:
    reader = PdfReader(str(pdf_path))

    fields = reader.get_fields() or {}
    annot_by_name: dict[str, tuple[int, list[float] | None]] = {}
    for i, page in enumerate(reader.pages):
        annots = page.get("/Annots")
        if not annots:
            continue
        for a in annots:
            obj = a.get_object()
            if obj.get("/Subtype") != "/Widget":
                continue
            name = obj.get("/T")
            parent = obj.get("/Parent")
            full_name = str(name) if name else None
            while parent is not None:
                p = parent.get_object()
                pname = p.get("/T")
                if pname:
                    full_name = f"{pname}.{full_name}" if full_name else str(pname)
                parent = p.get("/Parent")
            if full_name:
                rect = obj.get("/Rect")
                rect_list = [float(x) for x in rect] if rect else None
                annot_by_name[full_name] = (i + 1, rect_list)

    result: list[dict[str, Any]] = []
    for name, spec in fields.items():
        ftype_raw = spec.get("/FT")
        ftype = FIELD_TYPE_MAP.get(str(ftype_raw), "text")

        if ftype == "checkbox":
            try:
                ff = int(spec.get("/Ff") or 0)
            except Exception:
                ff = 0
            if ff & (1 << 15):
                ftype = "radio"
            elif ff & (1 << 16):
                ftype = "button"

        options: list[str] | None = None
        opt = spec.get("/Opt")
        if opt:
            options = []
            for o in opt:
                if isinstance(o, list):
                    options.append(str(o[-1]))
                else:
                    options.append(str(o))

        default_value = spec.get("/V")
        if default_value is not None:
            default_value = str(default_value)

        tooltip = spec.get("/TU")
        tooltip = str(tooltip) if tooltip else None

        page_no, rect = annot_by_name.get(str(name), (1, None))

        result.append({
            "name": str(name),
            "type": ftype,
            "page": page_no,
            "rect": rect,
            "options": options,
            "required": bool((spec.get("/Ff") or 0) and (int(spec.get("/Ff") or 0) & (1 << 1))),
            "default_value": default_value,
            "tooltip": tooltip,
            "label": None,
        })

    def sort_key(f):
        rect = f.get("rect") or [0, 0, 0, 0]
        return (f["page"], -rect[3], rect[0])

    result.sort(key=sort_key)

    labels = _infer_labels(pdf_path, result)
    for f in result:
        f["label"] = labels.get(f["name"])

    return result


# ---------------------------------------------------------------------------
# Full-text extraction (for copilot context)
# ---------------------------------------------------------------------------

def extract_pages_text(pdf_path: Path, max_chars_per_page: int = 4000) -> list[str]:
    pages: list[str] = []
    try:
        with pdfplumber.open(str(pdf_path)) as pdf:
            for page in pdf.pages:
                txt = page.extract_text() or ""
                txt = _normalize_ws(txt)
                if len(txt) > max_chars_per_page:
                    txt = txt[:max_chars_per_page] + " …[truncated]"
                pages.append(txt)
    except Exception as e:
        import logging
        logging.getLogger(__name__).warning("page text extraction failed: %s", e)
    return pages


def _normalize_ws(s: str) -> str:
    import re
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


# ---------------------------------------------------------------------------
# Filling
# ---------------------------------------------------------------------------

def fill_pdf(pdf_path: Path, values: dict[str, Any]) -> bytes:
    reader = PdfReader(str(pdf_path))
    writer = PdfWriter(clone_from=reader)

    if "/AcroForm" in writer._root_object:
        writer._root_object["/AcroForm"].update(
            {NameObject("/NeedAppearances"): BooleanObject(True)}
        )

    normalized: dict[str, Any] = {}
    for k, v in values.items():
        if isinstance(v, bool):
            normalized[k] = "/Yes" if v else "/Off"
        elif v is None:
            continue
        else:
            normalized[k] = v

    for page in writer.pages:
        try:
            writer.update_page_form_field_values(page, normalized)
        except Exception:
            pass

    buf = BytesIO()
    writer.write(buf)
    return buf.getvalue()
