"""What every file of slides has around its slides (`paper_slides.py`): the theme with the colours of Nexus, one master
with a dark and a light layout, and the list of all its parts. Whoever changes the theme in PowerPoint changes every
slide."""

from __future__ import annotations

import io
import zipfile
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any
from xml.sax.saxutils import escape

from .looks import BRAND, DEEP, INK, LOOKS, MUTED, TINT

FONT = "Arial"  # on every computer that has PowerPoint, and as wide where another program shows it
WIDE, HIGH = 12192000, 6858000  # the whole slide
HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
_OPEN = "http://schemas.openxmlformats.org"
NS = (
    f'xmlns:a="{_OPEN}/drawingml/2006/main" xmlns:r="{_OPEN}/officeDocument/2006/relationships" '
    f'xmlns:p="{_OPEN}/presentationml/2006/main"'
)
_REL, _KIND = f"{_OPEN}/officeDocument/2006/relationships/", "application/vnd.openxmlformats-officedocument."
_EMPTY_TREE = (
    '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm>'
    '<a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
)
DARK, LIGHT = 1, 2


def packed(slides: Sequence[Any], foot: str, title: str) -> bytes:
    """`slides`: each with its `layout`, its `shapes` and its `charts`, every chart with its workbook."""
    parts: dict[str, str | bytes] = {}
    kinds = [("/ppt/presentation.xml", f"{_KIND}presentationml.presentation.main+xml"),
             ("/ppt/slideMasters/slideMaster1.xml", f"{_KIND}presentationml.slideMaster+xml"),
             *((f"/ppt/slideLayouts/slideLayout{n}.xml", f"{_KIND}presentationml.slideLayout+xml") for n in (1, 2)),
             ("/ppt/theme/theme1.xml", f"{_KIND}theme+xml"),
             ("/docProps/core.xml", "application/vnd.openxmlformats-package.core-properties+xml"),
             ("/docProps/app.xml", f"{_KIND}extended-properties+xml")]  # fmt: skip
    charts = 0
    for n, x in enumerate(slides, 1):
        kinds.append((f"/ppt/slides/slide{n}.xml", f"{_KIND}presentationml.slide+xml"))
        leads = [("slideLayout", f"../slideLayouts/slideLayout{x.layout}.xml")]
        for xml, book in x.charts:
            charts += 1
            kinds.append((f"/ppt/charts/chart{charts}.xml", f"{_KIND}drawingml.chart+xml"))
            parts[f"ppt/charts/chart{charts}.xml"] = xml
            parts[f"ppt/charts/_rels/chart{charts}.xml.rels"] = _leads(
                [("package", f"../embeddings/Figures{charts}.xlsx")]
            )
            parts[f"ppt/embeddings/Figures{charts}.xlsx"] = book
            leads.append(("chart", f"../charts/chart{charts}.xml"))
        shapes = "".join(x.shapes) + _number(len(x.shapes) + 2, str(n))
        parts[f"ppt/slides/slide{n}.xml"] = (
            f"{HEAD}<p:sld {NS}><p:cSld><p:spTree>{_EMPTY_TREE}{shapes}</p:spTree></p:cSld>"
            "<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>"
        )
        parts[f"ppt/slides/_rels/slide{n}.xml.rels"] = _leads(leads)
    ids = "".join(f'<p:sldId id="{255 + n}" r:id="rId{n + 2}"/>' for n in range(1, len(slides) + 1))
    parts["ppt/presentation.xml"] = (
        f'{HEAD}<p:presentation {NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>'
        f'<p:sldIdLst>{ids}</p:sldIdLst><p:sldSz cx="{WIDE}" cy="{HIGH}"/><p:notesSz cx="{HIGH}" cy="9144000"/>'
        "</p:presentation>"
    )
    parts["ppt/_rels/presentation.xml.rels"] = _leads(
        [("slideMaster", "slideMasters/slideMaster1.xml"), ("theme", "theme/theme1.xml"),
         *(("slide", f"slides/slide{n}.xml") for n in range(1, len(slides) + 1))]
    )  # fmt: skip
    parts |= _master() | {
        "ppt/slideLayouts/slideLayout1.xml": _layout("Dark", foot, dark=True),
        "ppt/slideLayouts/slideLayout2.xml": _layout("Light", foot, dark=False),
        "ppt/theme/theme1.xml": _theme(),
    }
    for n in (1, 2):
        parts[f"ppt/slideLayouts/_rels/slideLayout{n}.xml.rels"] = _leads(
            [("slideMaster", "../slideMasters/slideMaster1.xml")]
        )
    at = f"{datetime.now(UTC):%Y-%m-%dT%H:%M:%SZ}"
    parts["docProps/core.xml"] = (
        f'{HEAD}<cp:coreProperties xmlns:cp="{_OPEN}/package/2006/metadata/core-properties" '
        'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
        f'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>{escape(title)}</dc:title>'
        f'<dc:creator>Nexus</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">{at}</dcterms:created>'
        f'<dcterms:modified xsi:type="dcterms:W3CDTF">{at}</dcterms:modified></cp:coreProperties>'
    )
    parts["docProps/app.xml"] = (
        f'{HEAD}<Properties xmlns="{_OPEN}/officeDocument/2006/extended-properties"><Application>Nexus</Application>'
        f"<Slides>{len(slides)}</Slides></Properties>"
    )
    parts["_rels/.rels"] = _leads(
        [("officeDocument", "ppt/presentation.xml"), ("extended-properties", "docProps/app.xml")],
        f'<Relationship Id="rId3" Type="{_OPEN}/package/2006/relationships/metadata/core-properties" '
        'Target="docProps/core.xml"/>',
    )
    said = "".join(f'<Override PartName="{name}" ContentType="{kind}"/>' for name, kind in kinds)
    types = (
        f'{HEAD}<Types xmlns="{_OPEN}/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        f'<Default Extension="xml" ContentType="application/xml"/>'
        f'<Default Extension="xlsx" ContentType="{_KIND}spreadsheetml.sheet"/>{said}</Types>'
    )
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", types)  # the first one, as Office itself has it
        for name, of in parts.items():
            z.writestr(name, of)
    return out.getvalue()


def _leads(to: Sequence[tuple[str, str]], more: str = "") -> str:
    each = "".join(
        f'<Relationship Id="rId{i}" Type="{_REL}{kind}" Target="{at}"/>' for i, (kind, at) in enumerate(to, 1)
    )
    return f'{HEAD}<Relationships xmlns="{_OPEN}/package/2006/relationships">{each}{more}</Relationships>'


def _place(x: int, y: int, w: int, h: int) -> str:
    return f'<a:xfrm><a:off x="{x}" y="{y}"/><a:ext cx="{w}" cy="{h}"/></a:xfrm>'


_TITLE = _place(548640, 411480, 11091672, 960120)
_FOOT = _place(548640, 6430000, 8229600, 230000)
_NUMBER = _place(11091672, 6430000, 548640, 230000)
_INSIDE = 'lIns="0" tIns="0" rIns="0" bIns="0"'


def _number(at: int, n: str) -> str:
    """The number of a slide. Its place and its colour are those of the layout."""
    return (f'<p:sp><p:nvSpPr><p:cNvPr id="{at}" name="Slide number"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>'
            '<p:nvPr><p:ph type="sldNum" sz="quarter" idx="4"/></p:nvPr></p:nvSpPr><p:spPr/>'
            '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum">'
            f'<a:rPr lang="en-GB"/><a:t>{n}</a:t></a:fld></a:p></p:txBody></p:sp>')  # fmt: skip


def _number_place(at: int, colour: str) -> str:
    return (f'<p:sp><p:nvSpPr><p:cNvPr id="{at}" name="Slide number"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>'
            f'<p:nvPr><p:ph type="sldNum" sz="quarter" idx="4"/></p:nvPr></p:nvSpPr><p:spPr>{_NUMBER}'
            f'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr {_INSIDE} anchor="ctr"/>'
            f'<a:lstStyle><a:lvl1pPr algn="r"><a:defRPr sz="1000"><a:solidFill><a:schemeClr val="{colour}"/>'
            '</a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr></a:lstStyle><a:p>'
            '<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum">'
            '<a:rPr lang="en-GB"/><a:t>‹#›</a:t></a:fld></a:p></p:txBody></p:sp>')  # fmt: skip


def _title_place(at: int, colour: str) -> str:
    return (f'<p:sp><p:nvSpPr><p:cNvPr id="{at}" name="Title"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>'
            f'<p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr>{_TITLE}<a:prstGeom prst="rect"><a:avLst/>'
            f'</a:prstGeom></p:spPr><p:txBody><a:bodyPr {_INSIDE} anchor="t"><a:normAutofit/></a:bodyPr><a:lstStyle>'
            f'<a:lvl1pPr algn="l"><a:defRPr sz="3000" b="1"><a:solidFill><a:schemeClr val="{colour}"/></a:solidFill>'
            '</a:defRPr></a:lvl1pPr></a:lstStyle><a:p><a:r><a:rPr lang="en-GB"/><a:t>Title</a:t></a:r></a:p></p:txBody>'
            "</p:sp>")  # fmt: skip


def _layout(name: str, foot: str, *, dark: bool) -> str:
    colour, soft = ("bg1", "bg2") if dark else ("tx1", "tx1")
    back = (
        '<p:bg><p:bgPr><a:solidFill><a:schemeClr val="tx2"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>'
        if dark
        else ""
    )
    words = (
        '<p:sp><p:nvSpPr><p:cNvPr id="4" name="Files"/><p:cNvSpPr txBox="1"/><p:nvPr userDrawn="1"/></p:nvSpPr>'
        f'<p:spPr>{_FOOT}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody>'
        f'<a:bodyPr {_INSIDE} anchor="ctr"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-GB" sz="1000"><a:solidFill>'
        f'<a:schemeClr val="{soft}"/></a:solidFill></a:rPr><a:t>{escape(foot)}</a:t></a:r></a:p></p:txBody></p:sp>'
    )
    return (
        f'{HEAD}<p:sldLayout {NS} type="titleOnly" preserve="1"><p:cSld name="{name}">{back}<p:spTree>{_EMPTY_TREE}'
        f"{_title_place(2, colour)}{_number_place(3, soft)}{words}</p:spTree></p:cSld>"
        "<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>"
    )


def _master() -> dict[str, str]:
    level = "".join(
        f'<a:lvl{n}pPr marL="0" indent="0" algn="l"><a:buNone/><a:defRPr sz="1600"><a:solidFill>'
        f'<a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl{n}pPr>'
        for n in range(1, 10)
    )  # fmt: skip
    title = (
        '<a:lvl1pPr algn="l"><a:buNone/><a:defRPr sz="3000" b="1"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill>'
        '<a:latin typeface="+mj-lt"/></a:defRPr></a:lvl1pPr>'
    )
    layouts = "".join(f'<p:sldLayoutId id="{2147483648 + n}" r:id="rId{n}"/>' for n in (1, 2))
    xml = (
        f'{HEAD}<p:sldMaster {NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>'
        f"{_EMPTY_TREE}{_title_place(2, 'tx1')}{_number_place(3, 'tx1')}</p:spTree></p:cSld>"
        '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" '
        'accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'
        f"<p:sldLayoutIdLst>{layouts}</p:sldLayoutIdLst>"
        f"<p:txStyles><p:titleStyle>{title}</p:titleStyle><p:bodyStyle>{level}</p:bodyStyle><p:otherStyle>{level}"
        "</p:otherStyle></p:txStyles></p:sldMaster>"
    )
    leads = [("slideLayout", f"../slideLayouts/slideLayout{n}.xml") for n in (1, 2)]
    return {
        "ppt/slideMasters/slideMaster1.xml": xml,
        "ppt/slideMasters/_rels/slideMaster1.xml.rels": _leads([*leads, ("theme", "../theme/theme1.xml")]),
    }


def _theme() -> str:
    colours = {"dk1": INK, "lt1": "#FFFFFF", "dk2": DEEP, "lt2": TINT, "accent1": BRAND, "accent2": LOOKS["comes"],
               "accent3": LOOKS["unsure"], "accent4": LOOKS["less"], "accent5": LOOKS["check"],
               "accent6": LOOKS["need"], "hlink": BRAND, "folHlink": MUTED}  # fmt: skip
    each = "".join(f'<a:{k}><a:srgbClr val="{v.lstrip("#").upper()}"/></a:{k}>' for k, v in colours.items())
    fonts = "".join(
        f'<a:{x}><a:latin typeface="{FONT}"/><a:ea typeface=""/><a:cs typeface="{FONT}"/></a:{x}>'
        for x in ("majorFont", "minorFont")
    )
    fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'
    lines = "".join(f'<a:ln w="{w}">{fill}</a:ln>' for w in (6350, 12700, 19050))
    effects = "<a:effectStyle><a:effectLst/></a:effectStyle>" * 3
    return (
        f'{HEAD}<a:theme xmlns:a="{_OPEN}/drawingml/2006/main" name="Nexus"><a:themeElements>'
        f'<a:clrScheme name="Nexus">{each}</a:clrScheme><a:fontScheme name="Nexus">{fonts}</a:fontScheme>'
        f'<a:fmtScheme name="Nexus"><a:fillStyleLst>{fill * 3}</a:fillStyleLst><a:lnStyleLst>{lines}</a:lnStyleLst>'
        f"<a:effectStyleLst>{effects}</a:effectStyleLst><a:bgFillStyleLst>{fill * 3}</a:bgFillStyleLst></a:fmtScheme>"
        "</a:themeElements></a:theme>"
    )
