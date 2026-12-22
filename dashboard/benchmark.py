"""hub Naver › Benchmark — 크리에이터 어드바이저 '메인 유입 트렌드' TOP20 최근 7일 블로그 비교 → web/data/benchmark.json (OPS-687).

trend_learn(03:40, 로그인 프로필)이 쌓은 trend_learning.jsonl 7일치만 읽고, 나머지는 전부 비로그인 공개 페이지(읽기 전용):
  - m.blog.naver.com/api/blogs/<id>              이웃·디렉터리·오늘 방문(숨김 블로그도 옴)
  - m.blog.naver.com/api/blogs/<id>/post-list    최근 글 24개 → 하루 발행 수
  - blog.naver.com/NVisitorgp4Ajax.naver          방문 최근 5일(오늘 포함, 날짜 지정 무시 — 그래서 '완결 4일 평균')
  - m.blog.naver.com/PostView.naver               블로그별 TOP20 최고 순위 글의 본문 구조(블록 순서·인용구 스타일·사진 배치)
본문 해설(body_style·말투)만 claude -p — 처음 보는 블로그만 하루 한 번 묶어서, 결과는 블로그별 캐시.
분석 근거·한계: wiki knowledge/naver-main-inflow-trend-top20-sources-2026-11.md
"""
import collections
import contextlib
import fcntl
import html
import json
import re
import statistics as st
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
NB = HERE.parent / "naver-blog"
OUT = HERE / "web" / "data" / "benchmark.json"
TREND = Path.home() / ".local/share/naver-blog/monitoring/trend_learning.jsonl"
STYLES = Path.home() / ".local/share/dashboard/benchmark_styles.json"
POSTS = Path.home() / ".local/share/dashboard/benchmark_posts.json"   # 대표 글 본문 블록 — 글 주소별, 하루 여러 번 돌아도 본문은 한 번만 읽는다
SAVED = Path.home() / ".local/share/dashboard/benchmark_saved.json"   # Saved Blogs(OPS-744) — 사용자가 고른 블로그 [{id, topic, at}]. 화면은 보기만 — Claude 가 이 파일을 고치고 `benchmark.py saved`
SAVED_OUT = HERE / "web" / "data" / "benchmark-saved.json"
# 본문 구조 영구 보관(NBLOG-599, 12/09 결정 5) — TOP20 에 든 글·보관 블로그 대표 글을 글 주소마다 한 줄. POSTS 는 화면용이라 7일·대표 글만 남기지만 이건 안 지움.
# 6단계(블로그마다 다른 글 골격·벤치마크 따라 하기)의 근거 자료. 글 순위·머문 날짜는 trend_learning.jsonl 이 정본이라 여기 안 베낌.
ARCHIVE = Path.home() / ".local/share/dashboard/benchmark_archive.jsonl"
MISSES = 3   # 빈 본문(지워진 글이거나 차단 화면)을 서로 다른 날 이만큼 받으면 지워진 글로 보고 그만 받음
BACKFILL = 40   # 회차마다 새로 받는 본문 상한 — 그전에 쌓인 TOP20 글(12/09 기준 49일·591개)은 회차마다 최근 것부터 나눠 채움
UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"
DAYS = 7
GAP = 0.4   # 요청 사이 쉬는 초 — 블로그 70여 곳 × 4요청

CAT = {"연예·방송": "var(--cat-6)", "패션": "var(--cat-3)", "경제·재테크": "var(--cat-1)", "생활": "var(--cat-2)",
       "스포츠": "var(--cat-4)", "사회·이슈": "var(--cat-5)"}
DEV = {"결핍": "답 감춤", "말줄임": "말줄임", "숫자": "숫자", "물음표": "물음표", "따옴표": "따옴표 대사", "이름 감춤": "이름 감춤", "감정어": "감정어"}
QSTYLE = {"default": "큰따옴표형", "quotation_line": "세로줄형", "quotation_bubble": "말풍선형", "quotation_underline": "밑줄형",
          "quotation_postit": "포스트잇형", "quotation_corner": "모서리형"}
KN = {"img": "사진", "text": "글", "quote": "인용구", "head": "큰 글씨", "section": "소제목", "link": "링크 카드", "line": "구분선",
      "sticker": "스티커", "video": "영상", "table": "표", "map": "지도"}
TONES = ["해요체", "합니다체", "평서체(~다)", "반말·음슴체", "기타"]
PARA = r'<p class="([^"]*se-text-paragraph[^"]*)"[^>]*>(.*?)</p>'


def get(url: str, ref: str | None = None) -> str:
    h = {"User-Agent": UA, **({"Referer": ref} if ref else {})}
    with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=20) as r:
        return r.read().decode("utf-8", "replace")


def clean(s: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", "", s)).replace("​", "").strip()


def blocks(t: str) -> list[dict]:
    """스마트에디터 본문 → 위에서 아래 블록. 인용구는 레이아웃 클래스(se-l-*)로 스타일, 1~2줄 큰 글씨·전부 굵은 짧은 줄은 '큰 글씨' 소제목."""
    out = []
    for part in re.split(r'(?=<div class="se-component se-)', t)[1:]:
        m = re.match(r'<div class="se-component se-(\w+)(?: se-l-(\w+))?', part)
        kind, lay = m[1], m[2] or "default"
        if kind == "documentTitle":
            continue
        lines = [(c, clean(x), x) for c, x in re.findall(PARA, part, re.S)]
        lines = [x for x in lines if x[1]]
        chars = sum(len(re.sub(r"\s", "", x[1])) for x in lines)
        if kind == "text":
            if not lines:
                continue
            big = sum(1 for x in lines if re.search(r"se-fs-fs(19|2\d|3\d)", x[2]))
            bold = sum(1 for x in lines if re.search(r"<b>|<strong|se-weight-bold", x[2]))
            head = len(lines) <= 2 and all(len(x[1]) <= 40 for x in lines) and (big == len(lines) or bold == len(lines))
            out.append({"k": "head" if head else "text", "n": len(lines), "chars": chars, "center": sum("align-center" in x[0] for x in lines),
                        "t": " ".join(x[1] for x in lines)})
        elif kind == "quotation":
            txt = " ".join(x[1] for x in lines)
            out.append({"k": "quote", "style": QSTYLE.get(lay, lay), "len": len(txt), "chars": chars, "t": txt})
        elif kind == "sectionTitle":
            out.append({"k": "section", "chars": chars, "t": " ".join(x[1] for x in lines)})
        elif kind in ("image", "imageStrip", "imageGroup", "imageSlide"):
            out.append({"k": "img", "n": max(1, len(re.findall(r'class="se-image-resource', part)))})
        else:
            out.append({"k": {"oglink": "link", "material": "link", "horizontalLine": "line", "oembed": "video",
                              "placesMap": "map"}.get(kind, kind)})
    return out


def structure(bs: list[dict]) -> dict | None:
    if not bs:
        return None
    text = [b for b in bs if b["k"] == "text"]
    gaps, run = [], 0
    for b in bs:   # 사진 사이 글 줄 수
        if b["k"] == "img":
            if run:
                gaps.append(run)
            run = 0
        elif b["k"] in ("text", "head"):
            run += b["n"]
    lines = sum(b["n"] for b in text)
    quotes = [b for b in bs if b["k"] == "quote"]
    return {"first": bs[0]["k"], "last": bs[-1]["k"], "images": sum(b["n"] for b in bs if b["k"] == "img"),
            "gap": sorted(gaps)[len(gaps) // 2] if gaps else None, "chars": sum(b.get("chars", 0) for b in bs),
            "q_head": sum(q["len"] <= 40 for q in quotes), "q_cite": sum(q["len"] > 40 for q in quotes),
            "q_styles": collections.Counter(q["style"] for q in quotes).most_common(),
            "section": sum(b["k"] == "section" for b in bs), "head": sum(b["k"] == "head" for b in bs),
            "center": round(100 * sum(b["center"] for b in text) / lines) if lines else 0,
            "links": sum(b["k"] == "link" for b in bs), "lines": sum(b["k"] == "line" for b in bs)}


def strip(bs: list[dict]) -> list[list]:
    """구성 띠 — [폭px, 높이px, 종류]. 색은 화면(CSS)이 종류로 칠한다."""
    out = []
    for b in bs:
        k = b["k"]
        if k == "img":
            out += [[6, 9, "img"]] * min(b["n"], 4)
        elif k == "text":
            out.append([min(b["n"], 10) * 3, 9, "text"])
        elif k in ("quote", "section", "head"):
            out.append([12, 12, "quote" if k == "quote" else "head"])
        elif k == "line":
            out.append([10, 2, "line"])
        else:
            out.append([9, 9, "link" if k == "link" else "etc"])
    return out


def seq(bs: list[dict]) -> list[list]:
    """블록 순서 — [글자, 종류]. 사진은 이어진 장수로 묶는다."""
    out, img = [], 0
    for b in bs[:60]:
        if b["k"] == "img":
            img += b["n"]
            continue
        if img:
            out.append([f"사진×{img}" if img > 1 else "사진", "img"])
            img = 0
        if b["k"] == "text":
            out.append([f"글 {b['n']}줄", "text"])
        elif b["k"] == "quote":
            out.append(["❝ " + b["t"][:28], "quote"])
        elif b["k"] in ("section", "head"):
            out.append([b["t"][:28], "head"])
        else:
            out.append([KN.get(b["k"], b["k"]), "link"])
    if img:
        out.append([f"사진×{img}", "img"])
    return out


def tags(s: dict) -> list[str]:
    sub = [x for x in (f"인용구 소제목 {s['q_head']}" if s["q_head"] else "", f"소제목 서식 {s['section']}" if s["section"] else "",
                       f"굵은 큰 글씨 {s['head']}" if s["head"] else "") if x]
    t = [f"{KN.get(s['first'], s['first'])}로 시작", f"사진 {s['images']}장" + (f" · 사이 글 {s['gap']}줄" if s["gap"] else ""),
         " · ".join(sub) or "소제목 없음"]
    if s["q_styles"]:
        t.append("인용구 " + ", ".join(a + (f" {n}" if n > 1 else "") for a, n in s["q_styles"]) + (f" (발언 인용 {s['q_cite']})" if s["q_cite"] else ""))
    t += [f"가운데 정렬 {s['center']}%", f"{KN.get(s['last'], s['last'])}로 끝" + (f" · 링크 카드 {s['links']}" if s["links"] else "") + (f" · 구분선 {s['lines']}" if s["lines"] else "")]
    return t


def collect(bid: str, url: str, today: str, posts_cache: dict) -> dict:
    ref = f"https://m.blog.naver.com/{bid}"
    b = json.loads(get(f"https://m.blog.naver.com/api/blogs/{bid}", ref)).get("result") or {}
    time.sleep(GAP)
    posts = (json.loads(get(f"https://m.blog.naver.com/api/blogs/{bid}/post-list?categoryNo=0&itemCount=24&page=1", ref)).get("result") or {}).get("items") or []
    time.sleep(GAP)
    v = {d: int(c) for d, c in re.findall(r'id="(\d{8})" cnt="(\d+)"', get(f"https://blog.naver.com/NVisitorgp4Ajax.naver?blogId={bid}"))}
    if url is None:   # 보관 블로그(OPS-744) — TOP20 글이 없으니 최근 24건 중 공감 최다 글을 대표로
        top = max(posts, key=lambda p: p.get("sympathyCnt") or 0)
        url = f"https://blog.naver.com/{bid}/{top['logNo']}"
    if url not in posts_cache:
        time.sleep(GAP)
        m = re.search(r"blog\.naver\.com/([^/?#]+)/(\d+)", url)
        posts_cache[url] = blocks(get(f"https://m.blog.naver.com/PostView.naver?blogId={m[1]}&logNo={m[2]}"))
    bs = posts_cache[url]
    ts = sorted(p["addDate"] for p in posts if p.get("addDate"))
    full = {d: c for d, c in v.items() if d < today.replace("-", "")}   # 오늘은 아직 진행 중
    days = sorted(full)[-4:]
    return {"name": b.get("blogName") or bid, "dir": b.get("blogDirectoryName"), "subs": b.get("subscriberCount"), "today": b.get("dayVisitorCount"),
            "visits": {d: full[d] for d in days}, "avg": round(sum(full[d] for d in days) / len(days)) if days and any(full[d] for d in days) else None,
            "ppd": round((len(ts) - 1) / ((ts[-1] - ts[0]) / 86400000), 1) if len(ts) > 1 and ts[-1] > ts[0] else None, "blocks": bs,
            "url": url, "posts": posts}


@contextlib.contextmanager
def _archive_open():
    """보관 파일 잠금 + 지금 상태. 상태 = {주소: 본문 있음 True · 지워진 글 'gone' · 빈 응답 받은 날 set}.
    줄은 바이트 줄바꿈(\\n)으로만 나눔(글 안 U+2028 같은 줄 구분 문자 때문), 깨진 줄(쓰다 끊긴 한글 포함)은 건너뛰고, 끝줄이 잘렸으면 줄바꿈부터 넣는다."""
    ARCHIVE.parent.mkdir(parents=True, exist_ok=True)
    with ARCHIVE.with_suffix(".lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)   # 두 회차(정기·saved 손 실행)가 같은 글을 두 번 받지 않게 — 확인·받기·덧붙이기 전체
        state = {}
        raw = ARCHIVE.read_bytes() if ARCHIVE.exists() else b""
        for line in raw.split(b"\n"):
            try:
                r = json.loads(line.decode("utf-8"))
            except ValueError:   # UnicodeDecodeError 포함
                continue
            u = r.get("url")
            if r.get("blocks") is not None:
                state[u] = True
            elif state.get(u) is not True:
                if r.get("gone"):
                    state[u] = "gone"
                elif state.get(u) != "gone":
                    state.setdefault(u, set()).add((r.get("at") or "")[:10])
        with ARCHIVE.open("a") as f:
            if raw and not raw.endswith(b"\n"):
                f.write("\n")
            yield state, f


def _done(state: dict, url: str) -> bool:
    v = state.get(url)
    return v is True or v == "gone" or (isinstance(v, set) and len(v) >= MISSES)


def _write(f, state: dict, row: dict, gone: bool = False) -> None:
    """본문이 비었으면 '빈 응답' 줄(blocks null)만 — 차단 화면일 수 있어 서로 다른 날 MISSES 번이어야 지워진 글로 봄. gone = 404·410 이라 바로 지워진 글."""
    u = row["url"]
    if not row["blocks"]:
        row = {"url": u, "blocks": None, "gone": gone, "at": row["at"]}
        if gone:
            state[u] = "gone"
        elif state.get(u) != "gone":
            state.setdefault(u, set()).add(row["at"][:10])
    else:
        state[u] = True
    f.write(json.dumps(row, ensure_ascii=False) + "\n")
    f.flush()


def archive(rows: list[dict], posts_cache: dict, limit: int = BACKFILL) -> int:
    """TOP20 글 본문 구조를 글 주소마다 한 번만 받아 ARCHIVE 에 덧붙인다. 이번 회차에 이미 받은 본문(posts_cache)은 다시 안 받음.
    받는 순서 = 이번 회차 캐시(지워진 글로 봤어도 본문이 있으면 적음) → TOP20 에 마지막으로 든 날이 최근인 글.
    404·410 은 바로 지워진 글, 빈 본문은 서로 다른 날 MISSES 번째에 지워진 글.
    그 밖의 오류는 다음 회차에. 본문을 새로 적은 줄 수를 돌려줌."""
    first, last = {}, {}
    for r in sorted(rows, key=lambda r: r["date"]):
        for i in r.get("items") or []:
            first.setdefault(i["url"], dict(i, date=r["date"]))
            last[i["url"]] = r["date"]
    n, fetched = 0, 0
    with _archive_open() as (state, f):
        todo = sorted((i for u, i in first.items() if state.get(u) is not True and (posts_cache.get(u) or not _done(state, u))),
                      key=lambda i: (i["url"] not in posts_cache, -int(last[i["url"]].replace("-", ""))))
        for i in todo:
            bs, gone = posts_cache.get(i["url"]) or None, False
            if bs is None:
                if fetched >= limit:
                    continue
                fetched += 1
                m = re.search(r"blog\.naver\.com/([^/?#]+)/(\d+)", i["url"])
                try:
                    bs = blocks(get(f"https://m.blog.naver.com/PostView.naver?blogId={m[1]}&logNo={m[2]}"))
                except urllib.error.HTTPError as e:
                    if e.code not in (404, 410):
                        continue
                    bs, gone = [], True
                except Exception:   # 일시 오류 — 다음 회차
                    continue
                finally:
                    time.sleep(GAP)
            _write(f, state, {"url": i["url"], "blog": i.get("blog"), "title": i.get("title"), "category": i.get("category"), "date": i["date"],
                              "src": "trend", "at": datetime.now().astimezone().isoformat(timespec="seconds"), "blocks": bs}, gone)
            n += bool(bs)
    return n


def archive_saved(picked: list[tuple[dict, dict]]) -> None:
    """보관 블로그 대표 글도 같은 파일에(src saved). 이미 있으면 안 씀. picked = [(보관 목록 줄, collect 결과)]."""
    with _archive_open() as (state, f):
        for p, g in picked:
            if state.get(g["url"]) is True or not g["blocks"]:
                continue
            top = next((x for x in g["posts"] if g["url"].endswith(f"/{x['logNo']}")), {})
            _write(f, state, {"url": g["url"], "blog": p["id"], "title": top.get("titleWithInspectMessage") or "", "category": p.get("topic"),
                              "date": datetime.fromtimestamp(top["addDate"] / 1000).strftime("%Y-%m-%d") if top.get("addDate") else None,
                              "src": "saved", "at": datetime.now().astimezone().isoformat(timespec="seconds"), "blocks": g["blocks"]})


def tone_of(text: str) -> str:
    for k, pat in (("해요체", "해요체"), ("합니다체", "합쇼체|합니다"), ("반말·음슴체", "반말|음슴체|~함"), ("평서체(~다)", "평서|평어|~다")):
        if re.search(pat, text or ""):
            return k
    return "기타"


def styles_for(need: dict[str, dict]) -> dict:
    """처음 보는 블로그의 본문 해설 — claude -p 한 번에 묶어서. 실패하면 빈 채로(다음 날 다시)."""
    cache = json.loads(STYLES.read_text()) if STYLES.exists() else {}
    todo = {k: v for k, v in need.items() if k not in cache}
    if todo:
        sys.path.insert(0, str(NB))
        from common import claude_cli
        brief = [{"id": k, "title": v["title"], "body": "\n".join(
            (f"[사진×{b['n']}]" if b["k"] == "img" else f"[인용구·{b.get('style')}] {b['t']}" if b["k"] == "quote" else
             f"[소제목] {b['t']}" if b["k"] in ("section", "head") else f"[{KN.get(b['k'], b['k'])}]" if b["k"] not in ("text",) else b["t"])
            for b in v["blocks"])[:1800]} for k, v in todo.items()]
        prompt = ("네이버 홈판 인기 글 블로그들의 대표 글 본문이다. 블로그마다 본문 형태를 한국어 1~2문장으로 쓴다 — 분량·사진 수와 배치·한 문단 줄 수·"
                  "말투·도입 방식·마무리 방식, 입력에서 보이는 것만. 말투는 " + "/".join(TONES) + " 중 하나.\n"
                  'JSON 배열만 출력: [{"id":"...","body_style":"...","tone":"..."}]\n\n' + json.dumps(brief, ensure_ascii=False))
        text = claude_cli.call_claude(prompt) or ""
        try:
            got = json.loads(text[text.index("["): text.rindex("]") + 1])
        except ValueError:
            got = []
        for g in got:
            if g.get("id") in todo and g.get("body_style"):
                cache[g["id"]] = {"bs": g["body_style"], "tone": g.get("tone") if g.get("tone") in TONES else tone_of(g["body_style"])}
        STYLES.parent.mkdir(parents=True, exist_ok=True)
        STYLES.write_text(json.dumps(cache, ensure_ascii=False, indent=1))
        print(f"본문 해설 새로 {len(todo)}곳 중 {sum(k in cache for k in todo)}곳", flush=True)
    return cache


def daily(rows: list[dict], days: list[str], names: dict) -> list[dict]:
    """Daily TOP20(OPS-756) — 날짜마다 1~20위 + 같은 소재가 그날까지 최근 7일 중 며칠 올랐나.
    같은 소재 = 같은 글(주소) 또는 같은 핵심어(trend_learn 이 글마다 뽑은 keyword 가 글자 그대로 같음), 둘로 이어지면 한 묶음.
    핵심어는 날마다 새로 뽑아 같은 글도 이름이 바뀌고(12/04~10 두 날 이상 오른 글 29개 중 24개),
    다른 글이 같은 핵심어로 다시 오르기도 해서(예: 인물 A 패션·인물 B FA) 둘 다 쓴다."""
    up = {}

    def root(x):
        while up.setdefault(x, x) != x:
            x = up[x]
        return x

    first = (datetime.fromisoformat(days[0]) - timedelta(days=DAYS - 1)).strftime("%Y-%m-%d")
    near = [r for r in rows if r["date"] >= first and r.get("items")]
    for r in near:
        for i in r["items"]:
            if i.get("keyword"):
                up[root("u" + i["url"])] = root("k" + i["keyword"])
    hits = collections.defaultdict(dict)   # 묶음 → {날짜: 그날 최고 순위}
    for r in near:
        for i in r["items"]:
            h = hits[root("u" + i["url"])]
            h[r["date"]] = min(h.get(r["date"], 99), i["rank"])
    out = []
    for d in reversed(days):
        lo = (datetime.fromisoformat(d) - timedelta(days=DAYS - 1)).strftime("%Y-%m-%d")
        r = next(r for r in near if r["date"] == d)
        its = []
        for i in sorted(r["items"], key=lambda i: i["rank"]):
            seen = sorted((x, k) for x, k in hits[root("u" + i["url"])].items() if lo <= x <= d)
            its.append([i["rank"], i["title"], i["url"], names.get(i["blog"], i["blog"]), i.get("category") or "",
                        len(seen), [f"{x[5:].replace('-', '/')} {k}위" for x, k in seen]])
        out.append({"date": d, "items": its})
    return out


def main():
    # 오늘 기준 최근 7일 = 어제까지 7일(어드바이저는 하루 단위, 오늘 집계는 아직 없음). 수집이 빠진 날은 그대로 빈다
    now = datetime.now()
    today = now.strftime("%Y-%m-%d")
    window = {(now - timedelta(days=k)).strftime("%Y-%m-%d") for k in range(1, DAYS + 1)}
    # 분석을 다시 한 날은 같은 날짜 줄이 덧붙는다 — 뒤 줄이 이긴다(trend_learn.load 와 같은 규칙, 안 그러면 그날 글이 2~3번 센다)
    rows = list({r["date"]: r for r in (json.loads(line) for line in TREND.open() if line.strip())}.values())
    days = sorted({r["date"] for r in rows if r.get("items") and r["date"] in window})
    if not days:   # trend_learn 이 7일 내내 비었다 — 옛 자료를 지우지 않고 그대로 둔다
        print(f"{now:%F %T} benchmark 최근 7일 트렌드 없음 — 갱신 안 함", flush=True)
        return
    items = [dict(i, date=r["date"]) for r in rows if r["date"] in days for i in r["items"]]
    by = collections.defaultdict(list)
    for i in items:
        by[i["blog"]].append(i)
    posts_cache = json.loads(POSTS.read_text()) if POSTS.exists() else {}
    got, errors = {}, []
    for bid, its in by.items():
        best = min(its, key=lambda i: (i["rank"], i["date"]))
        try:
            got[bid] = collect(bid, best["url"], today, posts_cache)
        except Exception as e:   # 지워진 글·일시 오류 — 그 블로그만 빈 칸
            errors.append(f"{bid}: {type(e).__name__}")
            got[bid] = None
        time.sleep(GAP)
    keep = {min(its, key=lambda i: (i["rank"], i["date"]))["url"] for its in by.values()}
    POSTS.parent.mkdir(parents=True, exist_ok=True)
    POSTS.write_text(json.dumps({u: b for u, b in posts_cache.items() if u in keep}, ensure_ascii=False))
    try:
        print(f"본문 보관 새로 {archive(rows, posts_cache)}건", flush=True)
    except Exception as e:   # 보관이 깨져도 화면 갱신은 그대로
        print(f"본문 보관 실패 {type(e).__name__}: {e}", flush=True)
    styles = styles_for({k: {"title": min(by[k], key=lambda i: i["rank"])["title"], "blocks": v["blocks"]} for k, v in got.items() if v and v["blocks"]})

    blogs = []
    for bid, its in by.items():
        g = got[bid] or {"name": bid, "blocks": [], "visits": {}, "avg": None, "today": None, "subs": None, "ppd": None, "dir": None}
        s = structure(g["blocks"])
        cats = collections.Counter((i.get("category") or "미분류") for i in its).most_common()
        listed = sorted({i["url"]: i for i in sorted(its, key=lambda i: i["rank"], reverse=True)}.values(), key=lambda i: i["rank"])
        lead = next((b["t"] for b in g["blocks"] if b["k"] == "text"), "")
        sty = styles.get(bid, {})
        blogs.append({"id": bid, "name": g["name"], "dir": g["dir"], "cat": cats[0][0], "cats": [[c, n] for c, n in cats],
                      "slots": len(its), "best": listed[0]["rank"], "title": listed[0]["title"], "listed": [[i["title"], i["url"], i["date"][5:], i["rank"]] for i in listed[:5]],
                      "avg": g["avg"], "today": g["today"], "visits": [[d[4:6] + "/" + d[6:], c] for d, c in g["visits"].items()], "subs": g["subs"], "ppd": g["ppd"],
                      "lead": lead[:160], "bs": sty.get("bs"), "tone": sty.get("tone"),
                      "chars": s["chars"] if s else None, "images": s["images"] if s else None,
                      "subN": (s["q_head"] + s["section"] + s["head"]) if s else None,
                      "strip": strip(g["blocks"]), "tags": tags(s) if s else [], "seq": seq(g["blocks"])})
    blogs.sort(key=lambda b: (-b["slots"], b["best"]))

    uniq = list({i["url"]: i for i in items}.values())
    stay = collections.Counter(i["url"] for i in items)
    cats = []
    for c, n in collections.Counter((i.get("category") or "미분류") for i in items).most_common():
        u = [i for i in uniq if (i.get("category") or "미분류") == c]
        cats.append({"cat": c, "color": CAT.get(c, "var(--ctl)"), "slots": n, "pct": round(n * 100 / len(items)), "posts": len(u),
                     "blogs": len({i["blog"] for i in u})})
    S = [structure(got[b]["blocks"]) for b in got if got[b] and got[b]["blocks"]]
    S = [s for s in S if s]
    dev = collections.Counter(d for i in uniq for d in (i.get("devices") or []))
    qs = collections.Counter()
    for s in S:
        for k, n in s["q_styles"]:
            qs[k] += n
    tones = collections.Counter(b["tone"] for b in blogs if b["tone"])
    agg = {"title": [[DEV.get(k, k), round(v * 100 / len(uniq))] for k, v in dev.most_common(7)],
           "title_len": round(st.median(len(i["title"]) for i in uniq)),
           "title_ex": [i["title"] for i in sorted(uniq, key=lambda i: (-stay[i["url"]], i["rank"]))[:2]],
           "n": len(S), "chars": round(st.median(s["chars"] for s in S)) if S else None, "images": round(st.median(s["images"] for s in S)) if S else None,
           "gap": st.median([s["gap"] for s in S if s["gap"]] or [0]), "tones": tones.most_common(), "toned": sum(tones.values()),
           "struct": [["사진으로 시작", sum(s["first"] == "img" for s in S)], ["가운데 정렬 80%+", sum(s["center"] >= 80 for s in S)],
                      ["소제목 있음", sum(bool(s["q_head"] or s["section"] or s["head"]) for s in S)], ["링크 카드로 끝", sum(s["last"] == "link" for s in S)],
                      ["구분선 사용", sum(s["lines"] > 0 for s in S)]],
           "sub": [["인용구 소제목", sum(s["q_head"] > 0 for s in S)], ["굵은 큰 글씨", sum(s["head"] > 0 for s in S)],
                   ["소제목 서식", sum(s["section"] > 0 for s in S)], ["소제목 없음", sum(not (s["q_head"] or s["section"] or s["head"]) for s in S)]],
           "qstyle": qs.most_common()}
    vis = sorted({d for b in blogs for d, _ in b["visits"]})
    data = {"generated_at": datetime.now().astimezone().isoformat(timespec="seconds"), "period": [days[0], days[-1]],
            "visit_days": [vis[0], vis[-1]] if vis else None, "meta": {"slots": len(items), "posts": len(uniq), "blogs": len(blogs),
            "visible": sum(1 for b in blogs if b["avg"])}, "cats": cats, "agg": agg, "blogs": blogs, "errors": errors,
            "daily": daily(rows, days, {b["id"]: b["name"] for b in blogs})}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    tmp = OUT.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False))
    tmp.replace(OUT)
    print(f"{datetime.now():%F %T} benchmark {days[0]}~{days[-1]} 블로그 {len(blogs)} 오류 {len(errors)}", flush=True)


def saved():
    """Saved Blogs(OPS-744) — 사용자가 고른 블로그를 Blog Comparison 과 같은 모양으로 → web/data/benchmark-saved.json.
    대표 글 = 최근 24건 중 공감 최다. 본문 해설(claude -p)은 안 한다."""
    picks = json.loads(SAVED.read_text()) if SAVED.exists() else []
    today, out, picked = datetime.now().strftime("%Y-%m-%d"), [], []
    for p in picks:
        try:
            g = collect(p["id"], None, today, {})
        except Exception as e:   # 없는 아이디·비공개 전환·일시 오류 — 그 블로그만 빈 칸
            out.append({**p, "name": p["id"], "err": type(e).__name__})
            continue
        s = structure(g["blocks"])
        top = next((x for x in g["posts"] if g["url"].endswith(f"/{x['logNo']}")), {})
        picked.append((p, g))
        out.append({**p, "name": g["name"], "dir": g["dir"], "subs": g["subs"], "today": g["today"], "avg": g["avg"], "ppd": g["ppd"],
                    "visits": [[d[4:6] + "/" + d[6:], c] for d, c in g["visits"].items()],
                    "title": top.get("titleWithInspectMessage") or "", "url": g["url"], "likes": top.get("sympathyCnt"),
                    "lead": next((b["t"] for b in g["blocks"] if b["k"] == "text"), "")[:160],
                    "recent": [[x.get("titleWithInspectMessage") or "", f"https://blog.naver.com/{p['id']}/{x['logNo']}",
                                datetime.fromtimestamp(x["addDate"] / 1000).strftime("%m/%d")] for x in g["posts"][:5]],
                    "chars": s["chars"] if s else None, "images": s["images"] if s else None,
                    "subN": (s["q_head"] + s["section"] + s["head"]) if s else None,
                    "strip": strip(g["blocks"]), "tags": tags(s) if s else [], "seq": seq(g["blocks"])})
        time.sleep(GAP)
    try:
        archive_saved(picked)
    except Exception as e:   # 보관이 깨져도 화면 갱신은 그대로
        print(f"본문 보관 실패 {type(e).__name__}: {e}", flush=True)
    SAVED_OUT.parent.mkdir(parents=True, exist_ok=True)
    tmp = SAVED_OUT.with_suffix(".tmp")
    tmp.write_text(json.dumps({"generated_at": datetime.now().astimezone().isoformat(timespec="seconds"), "blogs": out}, ensure_ascii=False))
    tmp.replace(SAVED_OUT)
    print(f"{datetime.now():%F %T} benchmark 보관 {len(out)}곳 오류 {sum('err' in b for b in out)}", flush=True)


if __name__ == "__main__":
    if sys.argv[1:] != ["saved"]:   # `benchmark.py saved` = 보관 목록만(목록 고친 뒤 바로 반영)
        main()
    saved()
