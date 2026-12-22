"""HUB 글꼴 하위셋 만들기(OPS-757) — IBM Plex Sans KR·Mono(OFL) → web/assets/fonts/*.woff2

글자 = KS X 1001 전체(한자 줄 제외: 한글 2,350자·자모·기호) + 라틴(ASCII·Latin-1·Ext-A·구두점) + 화면 소스(HTML·assets)에 쓰인 글자.
힌팅은 뺀다(구글도 맥·아이폰엔 힌팅 없는 파일을 준다, 용량 절반).
OFL 예약 글꼴명 "Plex" — 하위셋도 수정본이라 글꼴 이름을 HUB Sans / HUB Mono 로 바꾼다(wiki ofl-font-subset-bundle-csp).
파일 내용이 바뀌면 이름도 바꿀 것 — Caddy 가 /assets/fonts/* 를 1년 immutable 캐시한다.

    # 원본: https://github.com/google/fonts/tree/main/ofl/ibmplexsanskr · ofl/ibmplexmono 의 *.ttf
    uv run --with fonttools --with brotli python scripts/dashboard/subset_fonts.py <원본 ttf 폴더>
"""
import sys
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

WEB = Path(__file__).resolve().parent / "web"
ks = set()
for hi in range(0xA1, 0xFF):
    if 0xCA <= hi <= 0xFD:   # 한자 줄
        continue
    for lo in range(0xA1, 0xFF):
        try:
            ks.add(bytes([hi, lo]).decode("euc-kr"))
        except UnicodeDecodeError:
            pass
latin = {chr(c) for c in [*range(0x20, 0x7F), *range(0xA0, 0x180), *range(0x2000, 0x2070), 0x20A9, 0x20AC, 0x2122, *range(0x2190, 0x2194), 0x2212, 0xFFFD]}
src = set()
for f in [*WEB.glob("*.html"), *WEB.glob("assets/*.js"), *WEB.glob("assets/*.css")]:
    src |= set(f.read_text(encoding="utf-8"))

jobs = [(f"IBMPlexSansKR-{w}", f"hub-sans-{n}", "HUB Sans", w, ks | latin | src) for w, n in [("Regular", 400), ("Medium", 500), ("SemiBold", 600), ("Bold", 700)]]
jobs += [(f"IBMPlexMono-{w}", f"hub-mono-{n}", "HUB Mono", w, latin | src) for w, n in [("Regular", 400), ("Medium", 500), ("SemiBold", 600)]]
for name, out, fam, style, chars in jobs:
    font = TTFont(Path(sys.argv[1]) / f"{name}.ttf")
    o = subset.Options()
    o.layout_features, o.hinting = ["*"], False
    o.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14, 16, 17]
    s = subset.Subsetter(o)
    cmap = font.getBestCmap()
    s.populate(unicodes={ord(c) for c in chars if ord(c) in cmap})
    s.subset(font)
    for r in font["name"].names:
        if r.nameID in (1, 16):
            r.string = fam
        elif r.nameID == 4:
            r.string = f"{fam} {style}"
        elif r.nameID in (3, 6):
            r.string = f"{fam.replace(' ', '')}-{style}"
    assert not any("Plex" in r.toUnicode() for r in font["name"].names if r.nameID in (1, 3, 4, 6, 16, 17)), out
    font.flavor = "woff2"
    font.save(WEB / "assets/fonts" / f"{out}.woff2")
    print(out, len(font.getBestCmap()), "자")
