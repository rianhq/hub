"""hub.example.com 네이버 블로그 데이터 — 장부·로그를 읽어 web/data/naver-blog.json 을 만든다 (OPS-602).

5분마다 크론. 브라우저·로그인 없이 읽기만 한다 — 네트워크는 블로그별 공개 글 목록 1쪽뿐이다.
naver-blog 의 `config` 가 import 시점에 NAVER_BLOG 로 고정되므로 블로그마다 자식 프로세스로 읽는다.

    python3 scripts/dashboard/build.py
    python3 scripts/dashboard/build.py --selftest
"""
import html
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
NB = HERE.parent / "naver-blog"
OUT = HERE / "web" / "data" / "naver-blog.json"
KST = timezone(timedelta(hours=9))
D = Path.home() / ".local/share/naver-blog"

BLOGS = ["blog-a", "blog-b", "blog-c", "blog-d", "blog-e", "blog-f", "blog-g", "blog-h"]
LINE_NAME = {"adpost": "정보", "shopping-connect": "쇼핑커넥트", "homefeed": "홈판"}
# 블로그(지금 8개) 각각의 목표(사용자 지시 2026-11-16, NBLOG-413) — 일 방문자 1,000 + 하루 애드포스트 5,000원
GOAL_UV, GOAL_WON = 1000, 5000

TS = r"^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)"
VIEWS_OK = TS + r",\d+ sc_v2\.track_views visitors:"
# 크론 종료코드는 어디에도 안 남는다 — 성공 때만 찍히는 로그 줄로 판정한다. 일정·로그 파일·블로그는 라이브 crontab 에서 읽는다
#   (상수로 두면 크론을 바꿀 때마다 어긋났다). 여기엔 모듈 → (표시 이름, 블로그별 성공 줄) 만. 없는 모듈은 판정하지 않는다.
SC_LINE = TS + r",\d+ sc_v2\."   # 발행 봇은 회차마다 시작 줄을 남긴다(로그인 만료로 멈춘 회차는 시각 없는 ⛔ 줄만)
JUDGE = {
    "monitoring.track_views": ("조회수 수집", lambda b: VIEWS_OK),
    "adpost.adpost_auto": ("정보글 자동", lambda b: SC_LINE),
    "shopping_connect.shopping_connect_auto": ("쇼핑커넥트 자동", lambda b: SC_LINE),
    "homefeed.homefeed_auto": ("홈판 자동", lambda b: TS + r",\d+ sc_v2\.homefeed_auto "),
    "monitoring.collect_homefeed": ("홈판 수집", lambda b: TS + r",\d+ sc_v2\.collect_homefeed 대조군"),
    # 두 번째 회차는 '이미 기록됨'으로 끝나도 성공
    "homefeed.trend_learn": ("트렌드 학습", lambda b: TS + r",\d+ sc_v2\.trend_learn \S+ (?:\d+건 기록|이미 기록됨)"),
    "monitoring.track_adpost_revenue": ("애드포스트 수익", lambda b: TS + (r" 애드포스트 \d+일 갱신" if b == "blog-a" else rf" 애드포스트\({re.escape(b)}\) \d+일 갱신")),
    "monitoring.track_shopping_connect_revenue": ("쇼핑커넥트 수익", lambda b: TS + rf" 쇼핑커넥트 {re.escape(b)} \d+일 갱신"),
    # 쇼핑커넥트 글 → 판다랭크 숏폼 → 클립(NBLOG-391). 회차 시작 줄 — 크레딧이 모자라 하나도 못 만든 날도 성공
    "shopping_connect.shopping_connect_clip": ("클립 자동", lambda b: TS + r",\d+ sc_v2\.shopping_connect_clip 쇼핑 글"),
    # 정보형 AI 클립(NBLOG-411) — 블로그마다 한 줄(stats → make). 회차마다 블로그 이름이 든 줄을 남긴다
    "clip.info_clip": ("정보형 클립", lambda b: TS + rf",\d+ sc_v2\.info_clip {re.escape(b)} "),
    # 주제별 유입 검색어(NBLOG-468) — 00:05 실패가 HUB 에 안 떴다. 두 번째 회차는 '이미 기록됨'으로 끝나도 성공
    "monitoring.category_inflow": ("주제별 유입 수집", lambda b: TS + r",\d+ sc_v2\.category_inflow \S+ (?:주제 \d+개|이미 기록됨|주제별 유입 아직 집계 전)"),   # 03:50 회차는 집계 전이면 건너뛴다 — 정상 실행(매일 04:15 거짓 미실행 알림, OPS-698)
    # 표에 없던 크론(사용자 2026-11-25, NBLOG-523) — 회차마다 남기는 줄로 성공 판정
    "clip.panda_clip": ("클립 영상", lambda b: TS + rf",\d+ sc_v2\.panda_clip {re.escape(b)} "),
    "clip.post_clip": ("클립 게시물 카드", lambda b: TS + rf",\d+ sc_v2\.post_clip {re.escape(b)} "),
    "clip.post_clip#watch": ("클립 채널 감시", lambda b: TS + r",\d+ sc_v2\.post_clip 클립 채널 감시"),
    "clip.m2_upload": ("클립 게시물 업로드(host-c)", lambda b: TS + r",\d+ INFO "),
    "search.candidates": ("판다랭크 순위 수집", lambda b: TS + r",\d+ sc_v2\."),
    "search.evergreen": ("꾸준한 검색어 후보", lambda b: TS + r",\d+ sc_v2\.evergreen "),
    # bt3 상시 감시(runner.watch --watch --all, 5분마다 — NBLOG-625) — 정보글 자동과 따로(NBLOG-640). 회차마다 블로그별 '상시 감시' 줄
    "runner.watch#all": ("bt3 상시 감시", lambda b: TS + r",\d+ sc_v2\.\w+ \[[\w-]+\] 상시 감시 — "),
}
GLOBAL = {"monitoring.collect_homefeed", "homefeed.trend_learn", "monitoring.category_inflow", "clip.post_clip#watch", "clip.m2_upload", "search.candidates", "search.evergreen", "runner.watch#all"}   # 블로그 하나가 아니라 공용
# 발행 봇은 '회차가 시작됐나'만으론 모른다 — 시작 줄 뒤 ⛔·Terminated·Traceback 이면 그 회차는 실패(OPS-644).
#   11/4 새벽 정보글 쓰기(⛔ 분류 응답)·13:40 쇼핑커넥트(Terminated, 실행 상한)가 '13/13 제시간 실행'으로 보였다.
#   오늘 회차 전부를 본다 — 마지막 회차만 보면 새벽 실패가 낮 회차 성공에 가려진다. 로그를 그 봇만 쓰는 모듈만(공용 cron.log 는 누구 줄인지 모른다).
BOTS = {"adpost.adpost_auto", "shopping_connect.shopping_connect_auto", "homefeed.homefeed_auto", "shopping_connect.shopping_connect_clip", "clip.info_clip",
        "homefeed.trend_learn",   # 트렌드 학습 ⛔(Forbidden 등)이 '미실행'으로만 보였다(NBLOG-640)
        "clip.post_clip"}   # 클립 게시물 카드 검사 불통과 Traceback 이 '제시간 실행 없음'으로만 보였다(12/13·12/14 blog-d, NBLOG-671)
FAIL = re.compile(r"^(⛔(?! 자동 발행 중단 상태| blockType 3 휴식 중)|Terminated$|Traceback \(most recent call last\))")   # 중단·휴식 안내(stopped)는 실패 아님(NBLOG-468)
PAUSABLE = {"adpost.adpost_auto", "shopping_connect.shopping_connect_auto", "homefeed.homefeed_auto"}   # 중단·휴식 중이면 안 도는 봇(homefeed_auto.stopped)


def _field(f: str, hi: int) -> list[int]:
    """crontab 분·시 칸 — '*', '*/N', 'a-b', 'a,b' 만(지금 쓰는 모양)."""
    out = set()
    for part in f.split(","):
        rng, _, step = part.partition("/")
        a, b = (0, hi) if rng == "*" else map(int, rng.split("-")) if "-" in rng else (int(rng), int(rng) if not step else hi)
        out.update(range(a, b + 1, int(step or 1)))
    return sorted(out)


def canon(mod: str, line: str, blog: str | None) -> str:
    """공용 러너 크론 줄(-m runner.auto …, NBLOG-565)을 예전 작업 이름으로 — 화면 이름·성공 줄·알림 키가 그대로.
    --shop = 쇼핑커넥트 자동 · blog-a = 정보글 자동 · 그 밖 블로그 = 홈판 자동. runner.watch(감시·blog-a 옛 입구)도 정보글 자동."""
    if mod == "runner.auto":
        return "shopping_connect.shopping_connect_auto" if "--shop" in line else "adpost.adpost_auto" if blog == "blog-a" else "homefeed.homefeed_auto"
    return "adpost.adpost_auto" if mod == "runner.watch" else mod


def cron_jobs(text: str) -> list[tuple]:
    """crontab 글 → [(이름, 블로그, 로그, 성공 줄, 일정)]. 같은 (모듈, 블로그)는 회차를 합친다.
    크론이 내부 키(NAVER_BLOG=blog_c)를 써도 블로그 이름(blog-c)으로 — 화면·성공 줄·알림 키가 그대로(NBLOG-598)."""
    if str(NB) not in sys.path:
        sys.path.insert(0, str(NB))
    import config
    jobs = {}
    for line in text.splitlines():
        if not line.strip() or line.lstrip().startswith("#") or len(line.split()) < 6:
            continue
        mi, ho, *_ = line.split()
        if not (log := re.search(r">> ?(\S+)", line)):
            continue
        # 한 줄에 모듈이 여럿(info_clip → panda_clip → post_clip 연쇄)이면 각각(NBLOG-523). post_clip --watch 는 공용 감시
        mods = [m + "#watch" if m == "clip.post_clip" and "--watch" in line else m + "#all" if m == "runner.watch" and "--all" in line else m
                for m in re.findall(r"-m ([\w.]+)", line)]   # runner.watch --all = bt3 상시 감시(공용, NBLOG-640)
        loop = re.search(r"for b in ([\w\s-]+?);", line)
        slots = [(h, m) for h in _field(ho, 23) for m in _field(mi, 59)]
        for mod in dict.fromkeys(x for x in mods if x in JUDGE or x in ("runner.auto", "runner.watch")):
            blogs = [None] if mod in GLOBAL else loop[1].split() if loop else [m[1] if (m := re.search(r"NAVER_BLOG=([\w-]+)", line)) else "blog-a"]
            for b in [config.resolve(x) if x else x for x in blogs]:
                key = canon(mod, line, b)
                name, rx = JUDGE[key]
                j = jobs.setdefault((key, b), [f"{name}{' · ' + b if b else ''}", b, Path(log[1]), rx(b), set(), key])
                j[4].update(slots)
    return [(n, b, lg, rx, sorted(sl), m) for n, b, lg, rx, sl, m in jobs.values()]


def fails_today(lines: list[str], day: str, since: str = "") -> list[str]:
    """오늘 실패한 회차 — 시각 없는 ⛔·Terminated·Traceback 줄을 바로 앞 시각 줄의 회차로 본다. ['HH:MM 원인', ...]
    한 시각 줄 뒤 실패 줄은 1회만 — 연쇄 예외는 Traceback 이 두 번 찍혀 실패 2회로 보였다(2026-11-09, NBLOG-383).
    since(마지막 성공 줄 시각) 보다 앞 회차의 실패는 뺀다 — 회복 뒤에도 자정까지 빨갛던 것(NBLOG-468)."""
    cur, out, counted = None, [], None
    for line in lines:
        if m := re.match(TS, line):
            cur = m[1]
        elif cur and cur.startswith(day) and cur >= since and cur != counted and FAIL.match(line):
            counted = cur
            out.append(f"{cur[11:16]} {line.strip()[:90]}")
    return out


GRACE = timedelta(minutes=25)   # 프로필 잠금 대기 최대 10분 + 실행 상한 10~15분
HOME = "네이버 메인_모바일_홈판"


def _norm(t: str) -> str:
    return "".join(html.unescape(t or "").split())


def _day(r: dict) -> str:
    return (r.get("scheduled_at") or r["ts"])[:10]


def _tail(path: Path, size: int = 400_000) -> list[str]:
    if not path.exists():
        return []
    with path.open("rb") as f:
        f.seek(max(0, path.stat().st_size - size))
        return f.read().decode("utf-8", "replace").splitlines()


def _jsonl(path: Path) -> list[dict]:
    return [json.loads(l) for l in path.read_text(encoding="utf-8").splitlines() if l.strip()] if path.exists() else []


def slot(t: datetime, slots: list, step: int) -> datetime:
    """t 이전(step=-1)·이후(step=1) 가장 가까운 예정 시각."""
    for d in range(0, 3):
        day = (t + timedelta(days=d * step)).date()
        times = sorted((datetime(day.year, day.month, day.day, h, m, tzinfo=KST) for h, m in slots),
                       reverse=step < 0)
        for c in times:
            if (c <= t) if step < 0 else (c > t):
                return c
    raise ValueError(slots)


def _int(v) -> int | None:
    """장부에 숫자가 문자열로 든 줄이 있다("12", "12위"). 숫자가 아니면 None."""
    m = re.match(r"\d+", str(v)) if v is not None else None
    return int(m.group()) if m else None


def bucket(axis: str, r: dict) -> str | None:
    if axis == "rank":
        v = _int(r.get("pandarank_rank"))
        return None if v is None else "1~3위" if v <= 3 else "4~10위" if v <= 10 else "11위 이하"
    if axis == "competition":
        v = _int(r.get("competition"))
        return None if v is None else "9 이하" if v <= 9 else "10~19" if v <= 19 else "20 이상"
    if axis == "line":
        return LINE_NAME.get(r.get("line"), r.get("line"))
    return r.get(axis)


# ---------------------------------------------------------------- 블로그 하나 (자식 프로세스)

HUB_TOPIC = {"blog-b": "패션·연예"}   # HUB 표시만 — 패션 중점(사용자 2026-12-15, NBLOG-663). config homefeed_topic(이슈 선정 주제 거르기 값)은 '패션'(NBLOG-672)


def week_cells(today: date, pub: list[dict] | None, reserved: list[dict] | None, temp: list[dict] | None,
               rest_until: datetime | None, plan: dict | None = None) -> dict:
    """발행 현황 7칸 = 오늘~+6일(NBLOG-689, 옛 '오늘 글' 고정 4칸 대체). 칸 숫자 = 그날 발행(published_on — 비공개로 뺀 글 포함) + 네이버 예약(reserved_posts).
    None 입력 = 못 읽음 → 그 몫이 걸린 칸 n=None('?'). 휴식 = 그날 하루가 통째로 bt3 휴식 안(rest_until 날짜 전). 임시저장은 날짜 없이 오늘 몫(drafts).
    plan = {log_no: 'YYYY-MM-DD'} 발행 예정일(NBLOG-736, draft_plan.json) — 내일~+6일이면 그 칸 drafts 로, 지난 날짜·범위 밖·없음은 지금처럼 오늘 몫.
    임시저장함(temp)에 없는 log_no 는 저절로 빠진다(정본 = 네이버)."""
    dr = lambda t: {"at": t["saved_at"][5:16].replace("-", "/").replace("T", " "), "title": t["title"]}
    slot = {t["log_no"]: (date.fromisoformat(v) - today).days for t in temp or [] if (v := (plan or {}).get(t["log_no"]))}
    days = []
    for i in range(7):
        d = today + timedelta(days=i)
        items = [{"tm": x["at"].strftime("%H:%M"), "st": "발행", "title": x["title"]} for x in (pub or []) if i == 0]
        items += [{"tm": x["at"][11:16], "st": "예약", "title": x["title"]} for x in (reserved or [])
                  if x["at"][:10] == d.isoformat() and x["log_no"] not in {p["log_no"] for p in pub or []}]   # 예약 시각이 막 지나 공개 목록에도 잡힌 글은 한 번만
        items.sort(key=lambda x: x["tm"])
        known = reserved is not None and (i or pub is not None)
        days.append({"date": d.isoformat(), "dow": "월화수목금토일"[d.weekday()], "n": len(items) if known else None,
                     "rest": bool(rest_until) and d < rest_until.astimezone(KST).date(), "items": items}
                    | ({"drafts": [dr(t) for t in temp if slot.get(t["log_no"]) == i]} if i and temp else {}))
    return {"days": days, "rest": rest_until and rest_until.isoformat(timespec="minutes"),
            "drafts": None if temp is None else [dr(t) for t in temp if not 1 <= slot.get(t["log_no"], 0) <= 6]}


# 임시저장 발행 예정일(NBLOG-736) = {"<블로그 id>": {"<logNo>": "YYYY-MM-DD"}} — 같은 logNo 다시 쓰면 덮어씀, 글이 임시저장함에서 빠지면 무시
DRAFT_PLAN = Path.home() / ".local/share/naver-blog/draft_plan.json"
NAMES = Path.home() / ".local/share/dashboard/blog_names.json"


def blog_name(blog: str) -> str | None:
    """네이버 블로그 이름(공개 API, 하루 한 번 — 캐시). 못 읽으면 캐시 값."""
    try:
        cache = json.loads(NAMES.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        cache = {}
    c = cache.get(blog) or {}
    if c.get("day") == f"{datetime.now(KST):%Y-%m-%d}":
        return c.get("name")
    try:
        req = urllib.request.Request(f"https://m.blog.naver.com/api/blogs/{blog}",
                                     headers={"User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", "Referer": f"https://m.blog.naver.com/{blog}"})
        name = json.loads(urllib.request.urlopen(req, timeout=8).read())["result"]["blogName"]
        cache[blog] = {"name": name, "day": f"{datetime.now(KST):%Y-%m-%d}"}
        NAMES.parent.mkdir(parents=True, exist_ok=True)
        NAMES.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
        return name
    except Exception:  # noqa: BLE001
        return c.get("name")


M2_LOG = Path.home() / ".local/share/naver-blog/monitoring/m2_upload.log"


def m2_status(now: datetime, plan: dict | None) -> dict | None:
    """host-c 자동 업로드 로그(clip.m2_upload) → 채널마다 오늘 마지막 결과. 오늘 게시물 = plan.json post(올림) 또는 로그 '업로드 완료'·'오늘 게시물 있음'."""
    try:
        lines = M2_LOG.read_text(encoding="utf-8", errors="ignore").splitlines()[-400:]
    except OSError:
        return None
    day = f"{now:%Y-%m-%d}"
    chans = [r["channel"] for r in (plan or {}).get("rows", []) if r.get("channel")] or ["blog-a", "blog-d", "blog-e", "blog-c"]
    last, runs = {}, []
    for l in lines:
        m = re.match(r"(\d{4}-\d\d-\d\d) (\d\d:\d\d):\d\d,\d+ \w+ (\S+) (.+)", l)
        if not m or m[1] != day:
            continue
        runs.append(m[2])
        if m[3] in chans:
            last[m[3]] = (m[2], m[4])
    rows = []
    for ch in chans:
        t, msg = last.get(ch, (None, ""))
        posted = next((r for r in (plan or {}).get("rows", []) if r.get("channel") == ch), {}).get("post") == "올림"
        today = posted or "업로드 완료" in msg or "오늘 게시물 있음" in msg
        lv = "bad" if "실패" in msg else "ok" if today else "info"
        note = (f"{t} 실패 — host-c 에뮬레이터 확인" if lv == "bad" else f"{t} 올림" if "업로드 완료" in msg else "오늘 올림" if today
                else f"{t} 대기 카드 없음" if "대기 카드 없음" in msg else "오늘 회차 기록 없음")
        rows.append({"channel": ch, "level": lv, "today": bool(today), "note": note, "at": t})
    last_run = max(runs) if runs else None
    stale = 9 <= now.hour <= 23 and now.minute >= 50 and (not last_run or last_run[:2] != f"{now:%H}") and now.hour > 9
    return {"rows": rows, "last_run": last_run, "stale": bool(stale)}


def blog_part() -> dict:
    """NAVER_BLOG 하나의 장부·측정을 읽는다. 결과는 stdout JSON."""
    sys.path.insert(0, str(NB))
    import config
    from homefeed import homefeed_report as hr
    from monitoring import track_views as tv

    now = datetime.now(KST)
    yesterday = now.date() - timedelta(days=1)
    recs = _jsonl(tv.LOG_PATH)
    latest = {}
    for r in recs:
        latest[r.get("scope")] = r
    try:   # 상시 bt3 감시(runner.watch --watch --all, 5분마다 — NBLOG-625)가 더 새것이면 그것 — 4시간마다인 조회수 측정보다 실제에 가깝다
        w = json.loads((config.MONITORING_DIR / "bt_watch.json").read_text(encoding="utf-8"))
        if w.get("ts", "") > (latest.get("blocktype") or {}).get("ts", ""):
            latest["blocktype"] = w
    except (OSError, ValueError):
        pass
    ledger = [r for r in _jsonl(config.MONITORING_DIR / "posts_ledger.jsonl")
              if _day(r) >= (now - timedelta(days=35)).date().isoformat()]
    try:
        public = tv.fetch_posts(pages=1)
        if not public:   # 새 블로그(blog-c)는 PostTitleListAsync 가 '목록보기 장애'를 준다 — 모바일 API 로 다시
            import urllib.request
            req = urllib.request.Request(f"https://m.blog.naver.com/api/blogs/{config.BLOG_ID}/post-list?categoryNo=0&itemCount=30&page=1",
                                         headers={"User-Agent": tv.MOBILE_UA, "Referer": f"https://m.blog.naver.com/{config.BLOG_ID}"})
            items = json.loads(urllib.request.urlopen(req, timeout=20).read().decode())["result"]["items"]
            public = [{"log_no": str(i["logNo"]), "title": html.unescape(i.get("titleWithInspectMessage") or "")} for i in items]
    except Exception as e:   # 네트워크 — 목록 없이도 나머지는 그린다
        public, err = [], f"공개 글 목록 못 읽음: {e}"
    else:
        err = None
    by_title = {_norm(p["title"]): p["log_no"] for p in public}
    by_head = {}
    for p in public:
        by_head.setdefault(_norm(p["title"])[:20], []).append(p["log_no"])

    def published(r) -> bool:
        """제목 완전 일치, 아니면 앞 20글자가 같은 공개 글이 하나뿐일 때(폰에서 제목을 고쳐도 잡히게)."""
        t = _norm(r["title"])
        return t in by_title or len(by_head.get(t[:20], [])) == 1

    # 글별 7일 성과 — blog-b 은 post_daily(0회 포함), blog-a 는 어제 순위표(조회 있는 글만 실림).
    perf = {}
    if config.BLOG_ID in tv.POST_DAILY_BLOGS:
        links = json.loads(hr.LINKS.read_text(encoding="utf-8")) if hr.LINKS.exists() else {}
        links = hr.link(ledger, public, dict(links))
        table = hr.daily_table([r for r in recs if r.get("scope") == "post_daily"])
        for r in ledger:
            if links.get(r["ts"]):
                s = hr.post_stats(links[r["ts"]], table, yesterday)
                if s.get("complete"):
                    perf[r["ts"]] = {"views": s["views"], "search": s["search"], "home": s["home"]}
    else:
        daily = {}
        for rec in recs:
            if rec.get("scope") == "yesterday" and rec.get("stat_date"):   # 화면 못 읽은 회차는 빈 날짜
                d = datetime.strptime(rec["stat_date"], "%Y.%m.%d").date()
                for p in rec.get("posts", []):
                    daily.setdefault(_norm(p["title"])[:20], {})[d] = p
        for r in ledger:
            seen = daily.get(_norm(r["title"])[:20])
            start = datetime.fromisoformat(r.get("scheduled_at") or r["ts"]).date()
            if not seen or start + timedelta(days=6) > yesterday:
                continue
            s = {"views": 0, "search": 0, "home": 0}
            for i in range(7):
                p = seen.get(start + timedelta(days=i))
                if p:
                    refs = p.get("referers") or {}
                    s["views"] += p.get("views") or 0
                    s["search"] += sum(v for k, v in refs.items() if "검색" in k)
                    s["home"] += refs.get(HOME, 0)
            perf[r["ts"]] = s

    # 임시저장 = 네이버 에디터 임시저장함 실물(사용자 지시 2026-11-06 — 장부 draft 플래그로 세던 대시보드가 실물 2건을 0건으로 보였다)
    from common import naver_publish
    known = naver_publish.known_bt3()   # 휴재로 이미 센 3 글(NBLOG-506)
    try:
        temp, temp_err = naver_publish.temp_posts(), None
    except Exception as e:
        temp, temp_err = None, f"임시저장함 못 읽음: {type(e).__name__}: {e}"
    temp_at = datetime.now(KST).isoformat(timespec="seconds")   # 임시저장함을 실제로 읽은(못 읽었으면 시도한) 시각 — 빌드 시작 시각 아님(NBLOG-703)
    temp_titles = {_norm(t["title"]) for t in temp or []}
    # 최근 7일 발행 글별 blockType(NBLOG-468) — 감시 기록(blocktype 측정) + 3 영구 기록(bt3_history: 3 글은 비공개로 돌려 다음 측정엔 안 나온다)
    since = (now - timedelta(days=7)).date().isoformat()
    bt7 = {}
    for r in recs:
        if r.get("scope") == "blocktype":
            for c in r.get("checked") or []:
                if c.get("block_type") is not None and (bt7.get(str(c["log_no"])) or {}).get("block_type") != 3:
                    bt7[str(c["log_no"])] = {"title": c.get("title"), "published_at": c.get("published_at"), "block_type": c["block_type"]}
    from runner import auto as au
    for h in _jsonl(au.BT3_LOG):
        bt7[h["log_no"]] = (bt7.get(h["log_no"]) or {"title": h.get("title"), "published_at": h["ts"]}) | {"block_type": 3}
    bt7 = sorted(({**v, "url": f"https://blog.naver.com/{config.BLOG_ID}/{k}"} for k, v in bt7.items()
                  if (v.get("published_at") or "")[:10] >= since), key=lambda v: v["published_at"], reverse=True)
    rows = []
    for r in ledger:
        rows.append({k: r.get(k) for k in ("ts", "scheduled_at", "skipped", "title", "line", "kind", "origin",
                                           "pandarank_rank", "competition", "keyword", "search_query")}
                    | {"public": bool(published(r)), "saved": _norm(r["title"]) in temp_titles if temp is not None else None,
                       "perf": perf.get(r["ts"])})
    sc = config.MONITORING_DIR / "shopping_connect_revenue.json"
    ad = config.MONITORING_DIR / "adpost_revenue.json"   # 쇼핑커넥트 일별 예상 수익(track_shopping_connect_revenue)
    cfg = config.BLOGS[config.BLOG_ID]
    from runner import auto as au
    # 하루 할당량·미달 판정 없음 — 모든 블로그 정해진 상한 없음(사용자 결정 2026-12-16, NBLOG-696). 발행 현황 7칸만
    try:
        pub, pub_err = naver_publish.published_on(now.date()), None
    except Exception as e:
        pub, pub_err = [], f"{type(e).__name__}: {e}"
    try:   # 네이버 예약 발행 목록 — 발행 현황 칸(NBLOG-689)
        rsv, rsv_err = naver_publish.reserved_posts(), None
    except Exception as e:  # noqa: BLE001
        rsv, rsv_err = None, f"예약 목록 못 읽음: {type(e).__name__}: {e}"
    try:   # 임시저장 발행 예정일(NBLOG-736) — NBLOG WRITING 세션이 쓴다. 없거나 깨지면 예정일 없이(전부 오늘 칸)
        plan = json.loads(DRAFT_PLAN.read_text(encoding="utf-8")).get(config.BLOG_ID) or {}
        [date.fromisoformat(v) for v in plan.values()]   # 날짜 하나라도 틀리면 이 블로그 예정일 전부 무시(빌드는 계속)
    except FileNotFoundError:
        plan = {}
    except Exception as e:  # noqa: BLE001
        plan = {}
        print(f"draft_plan.json 못 읽음: {type(e).__name__}: {e}", file=sys.stderr)
    week = week_cells(now.date(), None if pub_err else pub, rsv, temp, not au.IGNORE_BT3 and au.rest_until() or None, plan)
    week["err"] = " · ".join(x for x in (pub_err and f"공개 글 목록 못 읽음: {pub_err}", rsv_err, temp_err) if x) or None
    week["drafts_at"] = temp_at   # 오늘 칸 임시저장 배지·말풍선 'HH:MM 확인'·'HH:MM 시도'(NBLOG-703)
    # 중단 사유 = 중단 파일 또는 마지막 blockType 3 뒤 10일 휴식(NBLOG-428·677) — 봇과 같은 함수
    try:   # 어드바이저 글별 귀속·경쟁력 — 못 읽어도 나머지는 그린다(NBLOG-385)
        from monitoring import adpost_attrib
        advisor = adpost_attrib.dashboard()
        ad_daily = adpost_attrib.daily() if cfg.get("adpost_media") else None   # 날짜별 글별 추정 — 수익 그래프 말풍선(NBLOG-724)
    except Exception as e:  # noqa: BLE001
        advisor, ad_daily = {"error": f"{type(e).__name__}: {e}"}, None
    clip = None
    if cfg.get("space") and config.BLOG_ID == "blog-a":   # 클립 전면 중단(2026-12-17, NBLOG-715) — 판다랭크 클립 현황·크레딧은 안 읽고 세션 상태만
        from tools import pandarank_session   # 로그인 칸 = myInfo 실제 응답(401 만 만료) · 만료 시각 · 자동 갱신 결과(NBLOG-695)
        clip = {"pandarank": pandarank_session.state()}
    info_clip = None
    try:   # 정보형 AI 클립(NBLOG-411) — 파일만 읽는다
        from clip import info_clip as ic
        if config.BLOG_ID in ic.CHANNELS:
            info_clip = ic.status()
    except Exception as e:  # noqa: BLE001
        info_clip = {"error": f"{type(e).__name__}: {e}"}
    return {
        "advisor": advisor,
        "clip": clip,
        "info_clip": info_clip,
        "id": config.BLOG_ID,
        "week": week,
        "blog_name": blog_name(config.BLOG_ID), "login": cfg.get("login"),
        "topic_label": ((HUB_TOPIC.get(config.BLOG_ID) or cfg.get("homefeed_topic")) + ("/종합" if not cfg.get("search_topic") else "")) if cfg.get("homefeed_topic") else "종합",
        "adpost_approved": bool(cfg.get("adpost_media")),
        "adpost_apply": (ap := __import__("monitoring.adpost_apply_plan", fromlist=["x"])).PLAN.get(config.BLOG_ID)
                        and [*ap.PLAN[config.BLOG_ID], ap.status(config.BLOG_ID)],   # 신청 시점 + 심사 상태(NBLOG-527)
        "visitors": (latest.get("visitors") or {}).get("daily", []),
        "visitors_ts": (latest.get("visitors") or {}).get("ts"),
        # 로그인 판정 재료(NBLOG-580) — 관리 통계를 '시도'만 하고 빈 결과여도 시각은 남아 ✓ 로 보이던 것. 발행 봇과 같은 쿠키 검사(runner.auto.logged_in)
        "visitors_read": bool((latest.get("visitors") or {}).get("daily")),
        "nid_aut": __import__("runner.auto", fromlist=["x"]).logged_in(),
        "login_wait": cfg.get("login_wait"),   # 로그인 불가 대기 사유(NBLOG-640) — 쿠키 없을 때만 build 가 '대기'로
        "review": __import__("common.review", fromlist=["x"]).ON,   # 검수 발행 블로그 — 건수는 사람이 승인한 만큼(NBLOG-608)
        # blockType 3 = 검색 누락(이것만) — 화면은 Blogs 줄(붉은 줄·배지·아코디언)
        "bt3": [{"title": p["title"], "published_at": p.get("published_at"), "hide": p.get("hide"),   # hide = 공개로 남은 3 글 — 비공개 못 한 사유(로그인 풀림 등, NBLOG-625)
                 "url": f"https://blog.naver.com/{config.BLOG_ID}/{p['log_no']}" if p.get("log_no") else None}
                for p in (latest.get("blocktype") or {}).get("checked", []) if p.get("block_type") == 3 and (str(p.get("log_no")) not in known or p.get("hide"))],
        "bt3_old": sum(p.get("block_type") == 3 and str(p.get("log_no")) in known for p in (latest.get("blocktype") or {}).get("checked", [])),   # 휴재로 이미 센 옛 3 글(공개로 남음, NBLOG-506)
        "bt_ts": (latest.get("blocktype") or {}).get("ts"),   # 마지막 blockType 측정 — 없거나 오래되면 '3 없음'이라고 말하지 않는다
        "topic": HUB_TOPIC.get(config.BLOG_ID) or cfg.get("homefeed_topic") or "종합",   # 주제 없는 블로그(blog-a) = 종합(NBLOG-468)
        "bt7": bt7, "ignore_bt3": bool(cfg.get("ignore_bt3")), "review": cfg.get("review", True),
        "ledger": rows,
        "stopped": (au.stopped() or "")[:300] or None,
        "rest_until": (u := au.rest_until()) and u.isoformat(timespec="minutes"),   # 다음 글(시험) 낼 수 있는 시각 — 마지막 bt3 + 10일(NBLOG-677)
        "rest_note": au.rest_note(),   # '10일 휴식 끝 M/D HH:MM' — 블로그 카드 칩(NBLOG-677)
        "sc": json.loads(sc.read_text(encoding="utf-8")) if sc.exists() else None,
        # 쇼핑커넥트 월별 수익 리포트(확정·집계 중·확정일) — HUB 정산 칸(OPS-738)
        "sc_items": json.loads(sp.read_text(encoding="utf-8")) if (sp := config.MONITORING_DIR / "shopping_connect_products.json").exists() else None,   # 날짜별 상품(NBLOG-724)
        "ad_daily": ad_daily,
        "sc_earn": json.loads(se.read_text(encoding="utf-8")) if (se := config.MONITORING_DIR / "shopping_connect_earnings.json").exists() else None,
        # 애드포스트 일별 수익 — 승인돼 수집기가 이 블로그 기록 폴더에 쓰기 시작하면 대시보드에 저절로 붙는다
        "ad": json.loads(ad.read_text(encoding="utf-8")) if ad.exists() else None,
        # AdPost 페이지(OPS-723) — 매체·명의·심사 상태·계정 대시보드(수집기가 수익과 같이 씀)
        "adpost_media": cfg.get("adpost_media"), "adpost_owner": config.BLOGS[cfg["adpost_login"]]["login"] if cfg.get("adpost_login") else ("login-a" if cfg.get("adpost_media") else None),   # 애드포스트 계정 네이버 ID
        "adpost_status": __import__("monitoring.adpost_apply_plan", fromlist=["x"]).status(config.BLOG_ID),
        "adpost_account": json.loads(acct.read_text(encoding="utf-8")) if (acct := config.MONITORING_DIR / "adpost_account.json").exists() else None,
        # 수익 수집 시각 = 파일 쓴 시각(수집기가 성공할 때만 쓴다) — 화면 섹션 기준 시각(2026-11-06)
        **{k: datetime.fromtimestamp(f.stat().st_mtime, KST).isoformat(timespec="seconds") if f.exists() else None
           for k, f in (("sc_ts", sc), ("ad_ts", ad))},
        "error": err,
    }


# ---------------------------------------------------------------- 합치기

def waiting(parts: dict) -> dict:
    """{블로그: 대기 사유} — config login_wait 가 있고 로그인 쿠키(NID_AUT)가 실제로 없을 때만(쿠키가 생기면 저절로 원래 판정, NBLOG-640)."""
    return {b: p["login_wait"] for b, p in parts.items() if p.get("login_wait") and not p.get("nid_aut")}


def crons(now: datetime) -> list[dict]:
    try:
        tab = subprocess.run(["crontab", "-l"], capture_output=True, text=True, timeout=10).stdout
    except Exception:   # noqa: BLE001 — crontab 을 못 읽으면 크론 판정만 빈다
        tab = ""
    out = []
    for name, blog, path, rx, slots, mod in cron_jobs(tab):
        last, lines = None, _tail(path)
        for line in lines:
            m = re.match(rx, line)
            if m:
                last = datetime.fromisoformat(m.group(1)).replace(tzinfo=KST)
        due = slot(now - GRACE, slots, -1)
        fails = fails_today(lines, now.date().isoformat(), f"{last:%Y-%m-%d %H:%M:%S}" if last else "") if mod in BOTS else []
        out.append({"name": name, "blog": blog, "mod": mod, "fails": fails,
                    "late": not (last and last >= due - timedelta(minutes=1)),   # 제시간 실행 없음 — 실패와 따로(NBLOG-421 알림)
                    "ok": bool(last and last >= due - timedelta(minutes=1)) and not fails,
                    "fail": f"오늘 실패 {len(fails)}회 — 마지막 {fails[-1]}" if fails else None,
                    "last": last.strftime("%m/%d %H:%M") if last else None,
                    "next": slot(now, slots, 1).strftime("%H:%M"),
                    "next_at": slot(now, slots, 1).isoformat()})   # sched(일정 문자열)는 펼침 크론 목록과 함께 지움(NBLOG-719)
    return out


def trend_part() -> dict | None:
    """메인 유입 트렌드 학습 기록 최근 7일(OPS-618). 없으면 None, 못 읽으면 error — 나머지 화면은 그대로 그린다."""
    if str(NB) not in sys.path:
        sys.path.insert(0, str(NB))
    try:
        from homefeed import trend_learn
        from monitoring import search_exposure, trend_alignment
        d = trend_learn.dash_data()
        # 우리 글 겹침(NBLOG-496) → Insights 맨 위 Trend Fit(판정·개선점) + 어제 확인한 검색 1페이지(NBLOG-500) — 디스코드 대신(OPS-725)
        return d and {**d, "fit": trend_alignment.fit(), "search": search_exposure.report_lines()}
    except Exception as e:
        return {"error": f"{type(e).__name__}: {e}"}


ENT_TOPICS = ("스타·연예인", "방송", "드라마", "패션·미용")   # 어드바이저 32주제 중 연예 묶음(NBLOG-630)


def ent_news(now: datetime, prev: dict | None) -> dict:
    """주제별 Best 5 맨 앞 카드(NBLOG-630) — 네이버 엔터 '많이 본 뉴스' 상위 5. 쌓는 수집 파일이 없어 빌드 때 비로그인 조회(homefeed_sources.news_ranking).
    빌드는 5분 크론 + 파일 감시라 자주 돈다 — 10분 안에 받은(또는 실패한) 게 있으면 그대로 쓴다. 자정 직후 오늘 순위가 비면 어제(엔터 화면과 같은 동작).
    실패는 error — 카드에 '못 받음'과 시도 시각."""
    if prev and now - datetime.fromisoformat(prev["ts"]) < timedelta(minutes=10):
        return prev
    from homefeed.homefeed_sources import news_ranking
    day = now
    arts = news_ranking(day)
    if arts == []:
        day = now - timedelta(days=1)
        arts = news_ranking(day)
    ts = now.isoformat(timespec="seconds")
    return {"ts": ts, "date": f"{day:%Y-%m-%d}", "rows": arts[:5]} if arts else {"ts": ts, "error": "엔터 랭킹 API 응답 없음"}


def topic_best(rec: dict | None, blogs: dict) -> dict | None:
    """Naver › Labs › 주제별 Best 5(OPS-758) — category_inflow 최신 기록 한 줄 → 주제마다 상위 5(변동·월 검색량).
    우리 블로그가 쓰는 주제(config inflow_topics)를 블로그 순서로 맨 앞, 나머지는 기록 순서. 변동은 어드바이저 값 그대로(None = NEW)."""
    if not rec:
        return None
    ours = {}
    for b, c in blogs.items():
        for t in c.get("inflow_topics") or []:
            ours.setdefault(t, []).append(b)
    ent = [t for t in ENT_TOPICS if t in rec["cats"]]   # 연예 묶음 맨 앞(NBLOG-630) → 우리 주제 → 나머지
    names = ent + [t for t in ours if t in rec["cats"] and t not in ent] + [t for t in rec["cats"] if t not in ours and t not in ent]
    return {"date": rec["date"], "ts": rec["ts"], "ent": len(ent), "ours": sum(t in ours or t in ent for t in names),
            "cats": [{"name": t, "blogs": ours.get(t, []), "rows": [{"q": x["query"], "chg": x.get("rankChange"), "vol": x.get("monthly")}
                                                                   for x in rec["cats"][t][:5]]} for t in names]}


def adpost_login(now: datetime) -> bool | None:
    state, at = None, None
    for line in _tail(D / "monitoring/cron.log"):
        if "애드포스트 로그인 만료" in line:
            state = False
        elif (m := re.match(TS + r" 애드포스트(?:\(([\w-]+)\))?", line)) and m[2] not in ("blog-c", "blog-d", "blog-e"):   # 자기 명의 로그인(NBLOG-573·574·661) — login-a 판정에서 뺀다
            state, at = True, datetime.fromisoformat(m[1]).replace(tzinfo=KST)
    return None if state and now - at > timedelta(hours=30) else state


def adpost_watch_login(blog: str) -> bool | None:
    """블로그 자기 로그인으로 보는 애드포스트 계정(소유자B login-c = blog-c, NBLOG-529) — 심사 감시(adpost_apply_watch, 매시) 마지막 결과.
    성공 줄 '<블로그>: 이전 → 지금' · 실패 줄 '<블로그> 애드포스트 로그인 안 됨'. 둘 다 없으면 미확인."""
    state = None
    for line in _tail(D / "monitoring/cron.log"):
        if line.startswith(f"{blog}: "):
            state = True
        elif line.startswith(f"{blog} 애드포스트 로그인 안 됨"):
            state = False
    return state


TEAMCLAUDE = Path.home() / ".config/teamclaude.json"


def claude_login(now: datetime) -> tuple[bool | None, str]:
    """자동 글의 `claude -p` 는 TeamClaude 프록시(:3456) 계정으로 나간다 — 계정 refresh 가 거부되면(invalid_grant) 그 계정은 재로그인 전까지 죽고,
    다 죽으면 세 블로그 쓰기가 전부 멈춘다(2026-11-08 하루 발행 0, NBLOG-384). 하나라도 죽으면 미리 False(남은 계정이 버티는 동안 알린다).
    refresh 없는 장기 토큰 계정(`claude setup-token`)은 만료 30일 전부터 False."""
    try:
        cfg = json.loads(TEAMCLAUDE.read_text(encoding="utf-8"))
        req = urllib.request.Request(f"http://localhost:{cfg['proxy']['port']}/teamclaude/status", headers={"x-api-key": cfg["proxy"]["apiKey"]})
        st = json.loads(urllib.request.urlopen(req, timeout=10).read())
    except Exception as e:  # noqa: BLE001 — 프록시가 죽었으면 자동 글도 못 쓴다
        return False, f"TeamClaude 상태 못 읽음({type(e).__name__}) — `systemctl --user status teamclaude`"
    accts = st.get("accounts") or []
    dead = [a["name"] for a in accts if a.get("status") == "error"]
    soon = [f"{a['name']} {d}일 남음" for a in cfg.get("accounts") or []
            if a.get("expiresAt") and not a.get("refreshToken")
            and (d := (datetime.fromtimestamp(a["expiresAt"] / 1000, KST) - now).days) < 30]
    if dead or soon:
        return False, " · ".join([f"{n} 재로그인 필요(`teamclaude login --token --name {n}`)" for n in dead] + [f"장기 토큰 {s}" for s in soon])
    return (True, f"계정 {len(accts)}개 정상") if accts else (False, "계정 0개")


def goal_row(blog: str, visitors: list[dict], ad: dict | None, approved: bool, today: date, apply: list | None = None) -> dict:
    """블로그 하나의 목표 대비 — 어제까지 7일 평균 UV·애드포스트, 달성률, 병목(NBLOG-413).
    병목: 애드포스트 미승인 → '승인 전'(수익 0) · UV 7일 평균 미달 → '방문자' · UV 는 넘었는데 수익 미달 → '방문자당 수익'."""
    y = today - timedelta(days=1)
    days = {(y - timedelta(days=i)).strftime("%Y.%m.%d") for i in range(7)}
    uv = [d["uv"] for d in visitors if d["date"] in days and d.get("uv") is not None]
    won = [v["revenue"] for d, v in (ad or {}).items() if d in days]
    uv7 = round(sum(uv) / len(uv)) if uv else None
    won7 = round(sum(won) / len(won)) if won else None
    wpu = round(sum(won) / sum(uv[:len(won)]), 2) if won and sum(uv[:len(won)]) else None   # 원/방문자(같은 날수끼리)
    need_uv = round(GOAL_WON / wpu) if wpu else None
    if not approved:
        neck = "애드포스트 승인 전 — 수익 0"
    elif uv7 is None or uv7 < GOAL_UV:
        neck = f"방문자 — 하루 {GOAL_UV - (uv7 or 0):,}명 더"
    elif (won7 or 0) < GOAL_WON:
        neck = f"방문자당 수익 — 지금 {wpu}원, {round(GOAL_WON / (uv7 or 1), 1)}원 필요"
    else:
        neck = "달성"
    yk = y.strftime("%Y.%m.%d")   # 어제 하루 값 — 코치 디스코드 현황(OPS-705)
    uv1 = next((d["uv"] for d in visitors if d["date"] == yk), None)
    won1 = ((ad or {}).get(yk) or {}).get("revenue") if approved else None
    imp1 = ((ad or {}).get(yk) or {}).get("impressions") if approved else None   # 광고 노출 — 0원 알림은 노출 0일 때만(NBLOG-583)
    return {"blog": blog, "uv1": uv1, "won1": won1, "imp1": imp1, "uv7": uv7, "uv_pct": round(100 * uv7 / GOAL_UV) if uv7 is not None else None,
            "won7": won7 if approved else None, "won_pct": round(100 * (won7 or 0) / GOAL_WON) if approved else None,
            "won_per_uv": wpu, "need_uv": need_uv, "approved": approved, "neck": neck,
            "apply": None if approved or not apply else {"from": apply[0], "note": apply[1], "status": apply[2] if len(apply) > 2 else None},   # 애드포스트 신청 시점(NBLOG-527)
            "met": bool(uv7 and uv7 >= GOAL_UV and approved and (won7 or 0) >= GOAL_WON)}


def compare(rows: list[dict]) -> dict:
    out = {}
    for axis in ("blog", "line", "kind", "rank", "competition"):
        groups = {}
        for r in rows:
            k = bucket(axis, r)
            if k is not None:
                groups.setdefault(k, []).append(r["perf"])
        res = []
        for k, ps in groups.items():
            v = sum(p["views"] for p in ps)
            res.append({"k": k, "n": len(ps), "views_avg": round(v / len(ps), 1),
                        "search_pct": round(100 * sum(p["search"] for p in ps) / v) if v else None,
                        "home_pct": round(100 * sum(p["home"] for p in ps) / v) if v else None})
        order = ORDER.get(axis)
        out[axis] = sorted(res, key=(lambda x: order.index(x["k"])) if order else (lambda x: -x["views_avg"]))
    return out


ORDER = {"rank": ["1~3위", "4~10위", "11위 이하"], "competition": ["9 이하", "10~19", "20 이상"]}


def info_clips(parts: dict, now: datetime) -> list[dict]:
    """정보형 AI 클립 채널별 한 줄(NBLOG-411) — 7일 조회·검색 밖 조회·정보태그 클릭·최근 올린 것."""
    out = []
    for b, p in parts.items():
        ic = p.get("info_clip")
        if not ic:
            continue
        if ic.get("error"):
            out.append({"blog": b, "error": ic["error"]})
            continue
        st = ic.get("stats") or {}
        ana, prof = st.get("analysis") or {}, st.get("profile")
        plays = ((ana.get("overview") or {}).get("playCount") or {}).get("count")
        ep = (ana.get("entry-points") or {}).get("entryPointPlayCounts") or []
        searched = sum(e.get("playCount") or 0 for e in ep if "검색" in (e.get("entryPoint") or ""))
        views = {c.get("videoId"): c.get("playCount") for c in st.get("clips") or []}
        ups = ic.get("uploads") or []
        out.append({
            "blog": b, "profile": bool(prof), "clip_id": (prof or {}).get("clipId"),
            "url": f"https://clip.naver.com/@{prof['clipId']}" if prof else None,
            "followers": ((prof or {}).get("profileSummary") or {}).get("numberOfFollowers"),
            "clips": len(st.get("clips") or []), "made": len(ups), "plays7": plays,
            "outside": None if plays is None else plays - searched, "range": st.get("range"), "stats_ts": st.get("ts"),
            "tag_clicks": sum(x.get("clickCount") or 0 for x in (ana.get("sticker-ranking") or {}).get("stickerRankings") or []),
            "entry": [{"name": e.get("entryPoint"), "n": e.get("playCount")} for e in ep],
            "monetize": st.get("monetize"),
            "last": ups[-1]["ts"] if ups else None, "today": any(u.get("ts", "")[:10] == now.date().isoformat() for u in ups),
            "recent": [{"ts": u["ts"], "title": u.get("title"), "hook": u.get("hook"), "views": views.get(u.get("media")),
                        "post": f"https://blog.naver.com/{b}/{u['log_no']}",
                        "clip": f"https://clip.naver.com/contents?serviceType=CLIP&seedMediaId={u['media']}",
                        "ok": bool(u.get("ai") and u.get("blog_link") and u.get("status") == "EXPOSURE")} for u in reversed(ups[-8:])],
        })
    return out


PART_CACHE = Path.home() / ".local/share/dashboard/blog-parts"   # 블로그별 마지막 성공 자료(NBLOG-706)


def read_blogs(blogs, run, cache: Path = PART_CACHE) -> dict:
    """{블로그: blog_part()} — 한 곳이 죽어도 나머지는 새 자료. 죽은 블로그만 직전 성공 자료 + error(NBLOG-706).
    예전엔 한 블로그 자식이 죽으면 SystemExit 로 빌드 전체가 멈췄다."""
    parts = {}
    for b in blogs:
        f = cache / f"{b}.json"
        try:
            parts[b] = json.loads(run(b))
        except Exception as e:  # noqa: BLE001
            if not f.exists():   # ponytail: 첫 빌드라 직전 자료가 없으면 예전처럼 전체 실패
                raise SystemExit(f"{b} 읽기 실패: {e}")
            at = datetime.fromtimestamp(f.stat().st_mtime, KST).strftime("%m-%d %H:%M")
            parts[b] = json.loads(f.read_text(encoding="utf-8")) | {"error": f"읽기 실패 — {at} 직전 자료로 표시: {str(e)[-300:]}"}
        else:
            cache.mkdir(parents=True, exist_ok=True)
            f.write_text(json.dumps(parts[b], ensure_ascii=False), encoding="utf-8")
    return parts


def build() -> dict:
    now = datetime.now(KST)
    py = sys.executable

    def run(b):
        p = subprocess.run([py, str(Path(__file__).resolve()), "--blog"], cwd=NB, capture_output=True, text=True,
                           timeout=120, env={**os.environ, "NAVER_BLOG": b})
        if p.returncode:
            raise RuntimeError((p.stderr.strip().splitlines() or [f"종료 코드 {p.returncode}"])[-1])
        return p.stdout
    parts = read_blogs(BLOGS, run)

    cr = crons(now)
    for c in cr:   # 중단·휴식 중 블로그의 발행 봇은 '중단' — 제시간 실행 없음·실패로 세지 않는다(NBLOG-468)
        if c["blog"] and c["mod"] in PAUSABLE and parts[c["blog"]]["stopped"]:
            c.update(paused=True, ok=True, late=False, fails=[], fail=None)
    wait = waiting(parts)
    for c in cr:   # 로그인 불가 대기 블로그(blog-g·blog-h, NBLOG-640) — 늦거나 실패해도 경보 말고 '대기'
        if c["blog"] in wait and not c["ok"]:
            c.update(paused=True, ok=True, late=False, fails=[], fail=None, why=f"대기 — {wait[c['blog']]}")
    revenue_raw = json.loads((D / "monitoring/adpost_revenue.json").read_text(encoding="utf-8"))
    pv = {d["date"]: d["pv"] for d in parts["blog-a"]["visitors"]}
    days = sorted(revenue_raw)[-7:][::-1]
    revenue = [{"d": d[5:].replace(".", "/"), "pv": pv.get(d), "won": revenue_raw[d]["revenue"],
                "rpv": round(revenue_raw[d]["revenue"] / pv[d], 2) if pv.get(d) else None} for d in days]

    # 쇼핑커넥트 — 블로그마다 어제·7일·30일(어제까지). 기록 파일이 없으면 연결 안 됨(브랜드커넥트 space 없음 등)
    yday = (now - timedelta(days=1)).date()
    def sc_sum(rows, n):
        keep = {str(yday - timedelta(days=i)) for i in range(n)}
        return sum(v["won"] for d, v in rows.items() if d in keep)
    shopping = [{"blog": b, "connected": parts[b]["sc"] is not None, "last": max(parts[b]["sc"] or {}, default=None), "ts": parts[b]["sc_ts"],
                 **({"y": sc_sum(parts[b]["sc"], 1), "d7": sc_sum(parts[b]["sc"], 7), "d30": sc_sum(parts[b]["sc"], 30),
                     "clicks7": sum(v["clicks"] for d, v in parts[b]["sc"].items() if d > str(yday - timedelta(days=7))),
                     "daily": [{"date": d, **v} for d, v in sorted(parts[b]["sc"].items())]} if parts[b]["sc"] is not None else {}),
                 "earn": parts[b].get("sc_earn")}
                for b in BLOGS]

    clip = parts["blog-a"].get("clip")   # 쇼핑커넥트 글 → 클립(NBLOG-391)
    clip_full, clip_head = {}, {}   # 장부 제목 ↔ 클립 원글 제목 — 완전 일치, 아니면 앞 20자가 같은 클립이 하나뿐일 때(published 와 같은 규칙)
    for c in (clip or {}).get("clips") or []:
        clip_full[_norm(c["title"])] = c["url"]
        clip_head.setdefault(_norm(c["title"])[:20], []).append(c["url"])
    def clip_of(title):
        t = _norm(title)
        heads = clip_head.get(t[:20], [])
        return clip_full.get(t) or (heads[0] if len(heads) == 1 else None)
    blogs, all_rows, sc_posts = [], [], []
    bt3 = 0
    def latest3(p):   # 가장 최근 발행 글이 blockType 3(NBLOG-628)
        return bool(p["bt7"]) and p["bt7"][0]["block_type"] == 3 and not p["ignore_bt3"]
    for b in BLOGS:
        p = parts[b]
        daily = p["visitors"][:14][::-1]
        bt3 += len(p["bt3"])
        cron_bad = [c["name"] for c in cr if c["blog"] == b and not c["ok"]]
        ad7 = sum(v["revenue"] for d, v in (p["ad"] or {}).items() if d.replace(".", "-") > str(yday - timedelta(days=7))) if p["ad"] else None
        bt_old = not p["bt_ts"] or now - datetime.fromisoformat(p["bt_ts"]) > timedelta(hours=9)
        uv = daily[-1]["uv"] if daily else None
        prev = daily[-2]["uv"] if len(daily) > 1 else None
        blogs.append({
            "id": b, "name": b, "topic": p.get("topic_label"), "role": " · ".join(x for x in (p.get("blog_name"), p.get("login")) if x),   # 첫 줄 '아이디 (주제)' · 설명 줄 '블로그 이름 · 네이버 ID'(사용자 2026-11-25, NBLOG-511)
            "uv_series": [d["uv"] for d in daily], "uv": uv,
            "pv": daily[-1].get("pv") if daily else None, "visitors_ts": p["visitors_ts"],
            "uv_date": daily[-1]["date"].replace(".", "-") if daily else None,   # 방문자 = 이 날 하루 UV(관리 통계 일별 — 오늘 것은 안 쓴다)
            "delta_pct": round(100 * (uv - prev) / prev) if uv is not None and prev else None,
            "week": p["week"],   # 발행 현황 7칸(NBLOG-689) — 옛 today.slots(고정 4칸) 대체
            "adpost_7d": ad7,
            "sc_7d": next(x.get("d7") for x in shopping if x["blog"] == b),
            "bt3": p["bt3"],   # 검색 누락 = blockType 3 글(세 블로그)
            "rest": p.get("rest_note"),   # bt3 휴식 — 10일 휴식 끝(NBLOG-677), 끝 전까지 칩
            "bt7": p["bt7"], "bt_ts": p["bt_ts"],   # 최근 7일 발행 글별 blockType — ignore_bt3(blog-d)도 받은 글이 보이게
            "status": {"level": "bad", "text": f"숨겨야 함 {nh}"} if (nh := sum(bool(x.get("hide")) for x in p["bt3"]))   # 공개로 남은 bt3 — 휴식 칩보다 먼저(NBLOG-625)
            else {"level": "bad", "text": "검색 누락"} if p["bt3"] or latest3(p)   # 가장 최근 글 bt3 도(숨겨 bt3 목록엔 없음). 휴식 타이머로 '자동 중단' 칩은 안 띄움 — 완전 자동 아님(사용자 2026-12-11, NBLOG-628)
            else {"level": "warn", "text": f"bt3 {n3} · 계속 씀"} if (n3 := sum(x["block_type"] == 3 for x in p["bt7"])) and p["ignore_bt3"]   # NBLOG-454 — 받은 글은 비공개라 공개 측정엔 안 나온다
            else {"level": "warn", "text": "크론 실패", "why": " · ".join(cron_bad)} if cron_bad
            else {"level": "warn", "text": "측정 오래됨"} if bt_old
            else {"level": "warn", "text": "목록 못 읽음"} if p["error"]
            else {"level": "ok", "text": ok_text(p)},
        })
        for r in p["ledger"]:
            r["blog"] = b
            if r["perf"]:
                all_rows.append(r)
            # 상태 = 네이버에서의 실제 상태(2026-11-06 사용자 '정확히'). 임시저장 = 네이버 에디터 임시저장, 예약 = 네이버 예약 발행(그 시각 자동 공개),
            #   공개 = 공개 글 목록에서 찾음. 표시는 영어(사용자 2026-11-06). 쓰는 곳 = Shopping Connect 글 목록(sc_posts) — 블로그 줄 'Today's Posts' 는 지웠다(NBLOG-707)
            sched = r.get("scheduled_at")
            stage = ("Draft" if r["saved"] else "Published" if r["public"]
                     else "Scheduled" if sched and datetime.fromisoformat(sched) > now
                     else "Publishing" if sched and now - datetime.fromisoformat(sched) < timedelta(minutes=30) else "Not Found")   # 바로 발행 직후 — 공개 목록(5분 빌드)에 아직 안 잡힘
            if r.get("line") == "shopping-connect" and _day(r) >= (now - timedelta(days=14)).date().isoformat():
                sc_posts.append({"ts": r["ts"], "blog": b, "title": r["title"], "public": r["public"], "stage": stage,
                                 "at": (r.get("scheduled_at") or r["ts"])[5:16].replace("T", " ").replace("-", "/"),
                                 "views7": (r["perf"] or {}).get("views"), "clip": clip_of(r["title"])})

    # 로그인 쿠키(NID_AUT)가 있고 관리 통계(로그인 필요)를 9시간 안에 실제로 읽었으면 살아 있음 — 조회수 수집은 4시간마다(NBLOG-580)
    naver_ok = [None if b in wait else parts[b]["nid_aut"] and parts[b]["visitors_read"] and bool(parts[b]["visitors_ts"])
                and now - datetime.fromisoformat(parts[b]["visitors_ts"]) < timedelta(hours=9) for b in BLOGS]   # None = 대기(NBLOG-640)
    login_note = {b: f"대기 — {wait[b]}(로그인 쿠키 없음)" if b in wait else "로그인 쿠키(NID_AUT) 없음 — 재로그인 필요" if not parts[b]["nid_aut"]
                  else f"관리 통계 {parts[b]['visitors_ts'][11:16]} " + ("읽음" if parts[b]["visitors_read"] else "읽기 실패")
                  if parts[b]["visitors_ts"] else "관리 통계 기록 없음" for b in BLOGS}
    for c in cr:   # 로그인 풀린 블로그의 잡은 '제시간 실행 없음'이 아니라 로그인 때문에 멈춘 것(NBLOG-580)
        if c["blog"] and not c["ok"] and not parts[c["blog"]]["nid_aut"]:
            c["fail"] = "로그인 풀림 — 재로그인 전까지 멈춤"
    ad = adpost_login(now)
    ad_amber = adpost_watch_login("blog-c")
    ad_peach = adpost_watch_login("blog-d")
    cl, cl_note = claude_login(now)
    # 판다랭크 — 세션 갱신 크론이 아직 돈다(클립은 2026-12-17 중단, NBLOG-715). 정본 토큰의 myInfo 실제 응답으로 판정(NBLOG-695)
    ps = (clip or {}).get("pandarank") or {}
    pr_ok = ps.get("login")   # True 정상 · False myInfo 401 = 만료 · None 확인 실패(NBLOG-695 — 예전엔 아무 예외나 '만료')
    pr_renew = ps.get("renew") or {}
    pr_exp = f"토큰 만료 {ps['expires'][5:16].replace('-', '/').replace('T', ' ')}" if ps.get("expires") else "토큰 없음"
    logins_ok = sum(x is True for x in naver_ok) + (ad is True) + (ad_amber is True) + (ad_peach is True) + (cl is True) + (pr_ok is True)
    crons_ok = sum(c["ok"] for c in cr)
    latest = [b for b in BLOGS if latest3(parts[b])]

    def ck(key, name, level, value, detail):
        return {"key": key, "name": name, "level": level, "value": value, "detail": detail}

    bt_unknown = [b for b in BLOGS if not parts[b]["bt_ts"] or now - datetime.fromisoformat(parts[b]["bt_ts"]) > timedelta(hours=9)]
    checks = [
        # 검색 누락 = blockType 3 하나뿐(사용자 지시 2026-11-04 — 검색 유입 0 은 누락이 아니다). 자동 중단 파일도 blockType 3 이 만든다.
        #   Naver Blog 화면은 Needs Attention 이 아니라 Blogs 줄에 그린다(where). Dashboard 경고·할 일에는 그대로 뜬다(= 고장)
        dict(ck("miss", "검색 누락", "bad" if bt3 or latest else "warn" if bt_unknown else "ok",
                f"{bt3}건" if not bt_unknown or bt3 else "미확인",
                " · ".join([f"{b} blockType 3 {len(parts[b]['bt3'])}건" + (f" — 숨겨야 함 {nh}(공개로 남음)" if (nh := sum(bool(x.get("hide")) for x in parts[b]["bt3"])) else "")
                            for b in BLOGS if parts[b]["bt3"]]
                           + [f"{b} 가장 최근 글 blockType 3" for b in latest if not parts[b]["bt3"]] + [f"{b} blockType 측정 9시간 넘게 없음" for b in bt_unknown])
                or "최근 72시간 공개 글 blockType 3 없음"), where="blogs"),
        # '검색 유입 0' 칸은 없앴다(2026-11-05) — blog-a 는 어제 순위표(상위 20)만 있어 20위 밖 글을 0 으로 셌다(실제 7·1·1회)
        # '임시저장' 칸은 지웠다(NBLOG-707) — Blogs 발행 현황 오늘 칸 노란 배지·말풍선이 블로그별 실물(week.drafts)을 그대로 보인다
        ck("cron", "크론", "ok" if crons_ok == len(cr) else "bad", f"{crons_ok} / {len(cr)}",
           " · ".join(f"{c['name']} {c['fail'] or '제시간 실행 없음'}" for c in cr if not c["ok"]) or "오늘 회차 모두 성공"),
        dict(ck("login", "로그인", "ok" if logins_ok == len(BLOGS) + 5 else "info" if logins_ok + len(wait) + (pr_ok is None) == len(BLOGS) + 5 else "bad",
                f"{logins_ok} / {len(BLOGS) + 5}" + (f" · 대기 {len(wait)}" if wait else ""),   # 대기 블로그만 빠졌으면 경보 아님(NBLOG-640)
           " · ".join(f"{b} {'대기' if ok is None else '✓' if ok else '✗'}" for b, ok in zip(BLOGS, naver_ok))
           + f" · 애드포스트 login-a {'유지' if ad else '만료' if ad is False else '미확인'}"
           + f" · 애드포스트 login-c {'유지' if ad_amber else '만료' if ad_amber is False else '미확인'} · 애드포스트 login-d {'유지' if ad_peach else '만료' if ad_peach is False else '미확인'} · Claude {'정상' if cl else cl_note}"
           + f" · 판다랭크 {'정상' if pr_ok else '만료' if pr_ok is False else '확인 실패'}"),
             # 로그인을 유지해야 하는 것 하나하나 — ok: True 유지 · False 만료 · None 미확인
             items=[{"name": f"네이버 {b}", "ok": ok,
                     "note": login_note[b]}
                    for b, ok in zip(BLOGS, naver_ok)]
                   + [{"name": "애드포스트 login-a", "ok": ad, "note": "blog-a·blog-b · " + ("수익 수집 30시간 안 성공" if ad else "만료 — 로그인 필요" if ad is False else "30시간 넘게 수집 성공 없음")},
                      # 소유자B 명의 계정(NBLOG-529) — blog-c 블로그 로그인 그대로, 심사 감시가 쓴다
                      {"name": "애드포스트 login-c", "ok": ad_amber, "note": "blog-c(소유자B 명의) · " + ("심사 감시 로그인 정상" if ad_amber else "로그인 안 됨 — blog-c 네이버 재로그인" if ad_amber is False else "심사 감시 기록 없음")},
                      # 소유자C 명의 계정(NBLOG-574) — blog-d 블로그 로그인 그대로, 심사 감시·수익 수집이 쓴다
                      {"name": "애드포스트 login-d", "ok": ad_peach, "note": "blog-d·blog-e(소유자C 명의) · " + ("심사 감시 로그인 정상" if ad_peach else "로그인 안 됨 — blog-d 네이버 재로그인" if ad_peach is False else "심사 감시 기록 없음")},
                      {"name": "Claude(자동 글)", "ok": cl, "note": cl_note},
                      {"name": "판다랭크(세션)", "ok": pr_ok,
                       "note": (f"{pr_exp} · 자동 갱신 " + ("실패 — " + (pr_renew.get("error") or "") + " · 사람: RustDesk host-b → tools.pandarank_session --open → --sync" if pr_renew.get("ok") is False
                                                            else f"{(pr_renew.get('at') or '기록 없음')[5:16].replace('T', ' ')} 성공" if pr_renew else "기록 없음"))
                               + (" · 만료(myInfo 401)" if pr_ok is False else " · 확인 실패(myInfo 응답 없음)" if pr_ok is None else "")}]),
    ]
    # 클립 게시물 올리기 — 사람 할 일(NBLOG-423, 사용자 2026-11-17 '사람이 해야 할 것 매일 알림·대시보드에'). 계획 = naver-blog post_clip --watch 가 매시 쓰는 plan.json
    try:
        clip_plan = json.loads((OUT.parent / "clip-posts" / "plan.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        clip_plan = None
    clip_plan = clip_auto = None   # 클립 크론 전면 중단(사용자 2026-12-17, NBLOG-715) — 멈춘 회차를 '실패·미업로드'로 띄우지 않는다. 되살리면 이 줄만 지운다
    if clip_auto:   # 클립 게시물 자동 업로드 — host-c 에뮬레이터(NBLOG-503). 사람 할 일 칸 대신 자동화 현황(사용자 2026-11-25, NBLOG-510)
        bad_ch = [r for r in clip_auto["rows"] if r["level"] == "bad"]
        checks.append(dict(ck("clip_auto", "클립 게시물 자동 업로드", "bad" if bad_ch or clip_auto["stale"] else "ok",
                              f"오늘 {sum(r['today'] for r in clip_auto['rows'])} / {len(clip_auto['rows'])}",
                              " · ".join([f"@{r['channel']} {r['note']}" for r in bad_ch]
                                         + ([f"자동 업로드 회차 {clip_auto['last_run'] or '기록 없음'} 뒤로 없음"] if clip_auto["stale"] else []))
                              or "채널마다 하루 1건 자동 · 회차 매시 :35(9~23시)"), items=clip_auto["rows"], href="/naver-blog.html#sec-clip"))
    blog_errors = [f"{b}: {parts[b]['error']}" for b in BLOGS if parts[b]["error"]]
    # 일부 블로그만 못 읽음 = Needs Attention 빨간불 항목(blog_errors, 화면에서 합침 — NBLOG-710) + 그 블로그 줄 '목록 못 읽음' 칩·발행 현황 '?'. '블로그 읽기' 칸은 지웠다(NBLOG-707)
    return {
        "generated_at": now.isoformat(timespec="seconds"),
        "checks": checks,
        "clip_plan": clip_plan,
        "clip_auto": clip_auto,
        "blogs": blogs,
        "sc_posts": sorted(sc_posts, key=lambda x: x["ts"], reverse=True),
        "clip": clip,
        "info_clips": info_clips(parts, now),
        "crons": cr,
        "compare": compare(all_rows),
        "compare_n": len(all_rows),
        "revenue": revenue,
        "shopping": shopping,
        # ar = 광고 영역별 [수입, 노출, 클릭] · status/owner/account = AdPost 페이지 드롭다운·정산 칸(OPS-723)
        "adposts": [{"blog": b, "name": parts[b].get("blog_name"), "rows": [{"date": d.replace(".", "-"), "imp": v["impressions"], "clicks": v["clicks"], "won": v["revenue"],
                                                                              "ar": {a: [x["revenue"], x["impressions"], x["clicks"]] for a, x in (v.get("areas") or {}).items()}}
                                         for d, v in sorted(parts[b]["ad"].items())] if parts[b]["ad"] else None, "ts": parts[b]["ad_ts"],
                     "media": parts[b].get("adpost_media"), "owner": parts[b].get("adpost_owner"), "apply": parts[b].get("adpost_status"),
                     "account": parts[b].get("adpost_account")} for b in BLOGS],
        # 블로그별 목표(NBLOG-413, 8개) — 승인 = config adpost_media 있음(수집기가 그 블로그 기록에 쓰는 조건과 같다)
        "goals": {"uv": GOAL_UV, "won": GOAL_WON, "rows": [goal_row(b, parts[b]["visitors"], parts[b]["ad"], parts[b]["adpost_approved"], now.date(), parts[b].get("adpost_apply")) for b in BLOGS]},
        "trend": trend_part(),   # 홈판 정답지(OPS-618)
        # 어드바이저 — 글별 애드포스트 귀속(7·30일)·유입 검색어 경쟁력(주간), NBLOG-385. 자료 있는 블로그만
        # 수익 그래프 말풍선(NBLOG-724) — 블로그 → 날짜 → 글별 추정 수익(애드포스트) · 그날 판매 상품(쇼핑커넥트 공식)
        "ad_daily": {b: parts[b]["ad_daily"] for b in BLOGS if parts[b].get("ad_daily")},
        "sc_daily": {b: parts[b]["sc_items"] for b in BLOGS if parts[b].get("sc_items")},
        "advisor": [{"blog": b, **parts[b]["advisor"]} for b in BLOGS if (parts[b].get("advisor") or {}).get("attrib") or (parts[b].get("advisor") or {}).get("query_compare")],
        # 블로그 한 곳 오류는 그 블로그 것 — top-level errors(화면 전체 '데이터 확인 필요')에 넣지 않는다(NBLOG-706)
        "errors": [],
        "blog_errors": blog_errors,
    }


def ok_text(cfg):
    """정상일 때 배지 글자 = 운영 방식(OPS-773). 검수 발행(config review, 기본 켬)이면 봇이 발행 안 해 사용자가 발행 = 반자동, 끄면 봇이 공개까지 = 자동."""
    return "반자동" if cfg.get("review", True) else "자동"


def selftest():
    assert ok_text({}) == "반자동" and ok_text({"review": True}) == "반자동" and ok_text({"review": False}) == "자동"
    t = datetime(2026, 10, 26, 0, 5, tzinfo=KST)
    s = [(h, 20) for h in range(0, 24, 4)]
    assert slot(t, s, -1) == datetime(2026, 10, 25, 20, 20, tzinfo=KST)
    assert slot(t, s, 1) == datetime(2026, 10, 26, 0, 20, tzinfo=KST)
    assert slot(datetime(2026, 10, 26, 23, 0, tzinfo=KST), [(7, 40)], 1).day == 27
    assert bucket("rank", {"pandarank_rank": 3}) == "1~3위" and bucket("rank", {}) is None
    assert bucket("competition", {"competition": 10}) == "10~19"
    c = compare([{"blog": "a", "line": "adpost", "kind": "이슈형", "pandarank_rank": 1, "competition": 5,
                  "perf": {"views": 10, "search": 5, "home": 0}}])
    assert c["rank"][0] == {"k": "1~3위", "n": 1, "views_avg": 10.0, "search_pct": 50, "home_pct": 0}
    j = cron_jobs("10 6-11,16 * * * cd x && for b in blog-a blog-b; do NAVER_BLOG=$b py -m monitoring.track_adpost_revenue; done >> /l/cron.log 2>&1\n"
                  "# 40 7 * * * py -m monitoring.collect_homefeed >> /l/c.log\n"
                  "50 5,9 * * * NAVER_BLOG=blog-c py -m homefeed.homefeed_auto >> /l/a.log 2>&1\n"
                  "20 6 * * * NAVER_BLOG=blog-c py -m homefeed.homefeed_auto >> /l/a.log 2>&1\n"
                  "*/30 8-9 * * * py -m monitoring.collect_homefeed >> /l/c.log\n"
                  "30 7 * * * NAVER_BLOG=blog_c py -m homefeed.homefeed_auto >> /l/a.log 2>&1\n")   # 내부 키 크론도 같은 블로그 줄로(NBLOG-598)
    assert [(n, b, len(sl)) for n, b, _, _, sl, _ in j] == [("애드포스트 수익 · blog-a", "blog-a", 7), ("애드포스트 수익 · blog-b", "blog-b", 7),
                                                          ("홈판 자동 · blog-c", "blog-c", 4), ("홈판 수집", None, 4)], j
    assert re.match(j[1][3], "2026-11-03 10:10:02 애드포스트(blog-b) 0일 갱신 (마지막 -") and not re.match(j[1][3], "2026-11-03 10:10:02 애드포스트 3일 갱신")
    # NBLOG-640: bt3 상시 감시(runner.watch --all)는 정보글 자동과 따로 공용 잡 · 쇼핑커넥트 쓰기 회차 시작 줄도 성공 · 트렌드 학습 ⛔ 는 실패 · 대기 = 설정 + 쿠키 없음
    j = cron_jobs("*/5 * * * * cd x && flock -n /t timeout 1800 py -m runner.watch --watch --all >> /l/bt3_watch.log 2>&1\n"
                  "10 5 * * * cd x && py -m runner.auto --write --steady >> /l/adpost_auto.log 2>&1\n")
    assert [(n, b, len(sl)) for n, b, _, _, sl, _ in j] == [("bt3 상시 감시", None, 288), ("정보글 자동 · blog-a", "blog-a", 1)], j
    assert re.match(j[0][3], "2026-12-14 09:20:03,299 sc_v2.adpost_auto [blog-b] 상시 감시 — 공개 72h 글 6건")
    assert re.match(JUDGE["shopping_connect.shopping_connect_auto"][1]("blog-a"), "2026-12-14 03:10:02,1 sc_v2.shopping_connect_auto 쓰기 회차 시작")
    assert "clip.post_clip" in BOTS and fails_today(["2026-12-14 16:27:32,9 sc_v2.post_clip 카드·본문 다시 — x", "Traceback (most recent call last):"], "2026-12-14")   # NBLOG-671
    assert "homefeed.trend_learn" in BOTS and fails_today(["2026-12-14 03:40:08,5 sc_v2.browser x", "⛔ 메인 유입 트렌드 응답이 JSON 이 아니다: Forbidden"], "2026-12-14")
    assert waiting({"o": {"login_wait": "소유자D", "nid_aut": False}, "c": {"login_wait": "소유자D", "nid_aut": True}, "q": {"nid_aut": False}}) == {"o": "소유자D"}
    # OPS-644: 시작 줄 뒤 ⛔·Terminated 는 그 회차 실패 — 오늘 것만
    lines = ["2026-11-03 01:10:02,1 sc_v2.x a", "⛔ 어제 실패", "2026-11-04 01:10:02,1 sc_v2.x a", "⛔ 건너뛸 키워드 분류 응답을 못 읽었다",
             "2026-11-04 05:55:05,3 sc_v2.x 시작", "오늘 대기열이 비었다", "2026-11-04 13:41:32,8 sc_v2.x 208분 기다림", "Terminated",
             "2026-11-04 07:40:10,2 sc_v2.x 검사 통과", "Traceback (most recent call last):", "During handling", "Traceback (most recent call last):"]
    assert fails_today(lines, "2026-11-04") == ["01:10 ⛔ 건너뛸 키워드 분류 응답을 못 읽었다", "13:41 Terminated",
                                                "07:40 Traceback (most recent call last):"], fails_today(lines, "2026-11-04")
    assert fails_today(lines, "2026-11-04", "2026-11-04 05:55:05") == ["13:41 Terminated", "07:40 Traceback (most recent call last):"]
    assert not fails_today(["2026-11-04 01:10:02,1 sc_v2.x a", "⛔ 자동 발행 중단 상태 — x", "⛔ blockType 3 휴식 중 — y"], "2026-11-04")
    vis = [{"date": f"2026.11.{d:02d}", "uv": u} for d, u in [(15, 800), (14, 600), (13, 400), (16, 9999)]]
    ad = {"2026.11.15": {"revenue": 2000}, "2026.11.14": {"revenue": 1000}, "2026.11.13": {"revenue": 0}}
    g = goal_row("x", vis, ad, True, date(2026, 11, 16))
    assert (g["uv1"], g["won1"], g["uv7"], g["won7"], g["won_per_uv"], g["need_uv"], g["met"]) == (800, 2000, 600, 1000, 1.67, 2994, False) and g["neck"].startswith("방문자 — 하루 400"), g
    g = goal_row("y", vis, None, False, date(2026, 11, 16))
    assert g["won7"] is None and g["won1"] is None and g["uv1"] == 800 and g["neck"].startswith("애드포스트 승인 전"), g
    g = goal_row("z", [{"date": "2026.11.15", "uv": 1200}], {"2026.11.15": {"revenue": 3000}}, True, date(2026, 11, 16))
    assert g["neck"].startswith("방문자당 수익") and not g["met"], g
    # NBLOG-689: 발행 현황 7칸 — 오늘 발행 + 날짜별 예약, 임시저장 0건이면 빈 목록(배지 숨김), 휴식은 하루 통째인 날만, 못 읽으면 '?'(None)
    t0 = date(2026, 12, 16)
    pub = [{"log_no": "1", "title": "a", "at": datetime(2026, 12, 16, 8, 50, tzinfo=KST)}]
    rsv = [{"log_no": "2", "title": "b", "at": "2026-12-16T15:10:00+09:00"}, {"log_no": "3", "title": "c", "at": "2026-12-18T09:00:00+09:00"},
           {"log_no": "1", "title": "a", "at": "2026-12-16T08:50:00+09:00"}, {"log_no": "4", "title": "d", "at": "2026-12-30T09:00:00+09:00"}]
    w = week_cells(t0, pub, rsv, [], datetime(2026, 12, 18, 16, 25, tzinfo=KST))
    assert [x["n"] for x in w["days"]] == [2, 0, 1, 0, 0, 0, 0] and [x["dow"] for x in w["days"]][:3] == ["수", "목", "금"], w
    assert [(x["tm"], x["st"]) for x in w["days"][0]["items"]] == [("08:50", "발행"), ("15:10", "예약")] and w["drafts"] == []
    assert [x["rest"] for x in w["days"]][:3] == [True, True, False]
    w = week_cells(t0, None, rsv, None, None)
    assert w["days"][0]["n"] is None and w["days"][2]["n"] == 1 and w["drafts"] is None and not any(x["rest"] for x in w["days"])
    assert all(x["n"] is None for x in week_cells(t0, pub, None, [{"log_no": "9", "saved_at": "2026-12-16T07:05:00+09:00", "title": "x"}], None)["days"])
    assert week_cells(t0, [], [], [{"log_no": "9", "saved_at": "2026-12-16T07:05:00+09:00", "title": "x"}], None)["drafts"] == [{"at": "12/16 07:05", "title": "x"}]
    # NBLOG-736: 예정일 있는 임시저장 = 그 날짜 칸(내일~+6일), 지난 날짜·범위 밖·예정일 없음 = 오늘 칸, 임시저장함에 없는 글(발행·삭제) = 무시
    tp = [{"log_no": k, "saved_at": "2026-12-16T07:05:00+09:00", "title": k} for k in ("a", "b", "c", "d", "e")]
    w = week_cells(t0, [], [], tp, None, {"a": "2026-12-18", "b": "2026-12-14", "c": "2026-12-30", "d": "2026-12-16", "gone": "2026-12-19", "e": "2026-12-22"})
    assert [x["title"] for x in w["drafts"]] == ["b", "c", "d"], w["drafts"]
    assert [[x["title"] for x in d.get("drafts", [])] for d in w["days"]] == [[], [], ["a"], [], [], [], ["e"]], w["days"]
    assert "drafts" not in week_cells(t0, [], [], None, None, {"a": "2026-12-18"})["days"][2]
    # OPS-758: 우리 주제가 블로그 순서로 앞, 상위 5만, 변동 None(NEW)·검색량 없음 그대로
    # NBLOG-630: 연예 묶음(우리 주제 아니어도)이 맨 앞
    tb = topic_best({"date": "d", "ts": "t", "cats": {"맛집": [{"query": "a", "rankChange": None}], "스포츠": [{"query": f"s{i}", "rankChange": 1, "monthly": 9} for i in range(7)],
                                                    "방송": [{"query": "b", "rankChange": -2}], "패션·미용": []}}, {"x": {"inflow_topics": None}, "l": {"inflow_topics": ["방송"]}, "a": {"inflow_topics": ["스포츠", "없는 주제"]}})
    assert [(c["name"], c["blogs"], len(c["rows"])) for c in tb["cats"]] == [("방송", ["l"], 1), ("패션·미용", [], 0), ("스포츠", ["a"], 5), ("맛집", [], 1)] and (tb["ent"], tb["ours"]) == (2, 3), tb
    assert tb["cats"][3]["rows"][0] == {"q": "a", "chg": None, "vol": None} and topic_best(None, {}) is None
    n0 = datetime(2026, 12, 11, 15, tzinfo=KST)   # 10분 안 기록은 다시 받지 않는다(네트워크 없음)
    prev = {"ts": (n0 - timedelta(minutes=9)).isoformat(), "error": "x"}
    assert ent_news(n0, prev) is prev
    # NBLOG-706: 블로그 한 곳 자식이 죽어도 나머지는 새 자료, 죽은 곳만 직전 자료 + error
    import tempfile
    with tempfile.TemporaryDirectory() as td:
        cache = Path(td)
        (cache / "b.json").write_text(json.dumps({"v": "old", "error": None}), encoding="utf-8")
        def fake(b):
            if b == "b":
                raise RuntimeError("HTTP Error 403: Forbidden")
            return json.dumps({"v": "new", "error": None})
        ps = read_blogs(["a", "b", "c"], fake, cache)
        assert ps["a"] == ps["c"] == {"v": "new", "error": None} and ps["b"]["v"] == "old" and "403" in ps["b"]["error"], ps
        assert json.loads((cache / "a.json").read_text(encoding="utf-8"))["v"] == "new"
        try:
            read_blogs(["x"], lambda b: 1 / 0, cache)
        except SystemExit:
            pass
        else:
            raise AssertionError("직전 자료 없는 첫 실패는 전체 실패여야 한다")
    print("selftest ok")


if __name__ == "__main__":
    if "--blog" not in sys.argv and "--selftest" not in sys.argv:
        import fcntl
        (HERE / "web" / "data").mkdir(parents=True, exist_ok=True)
        _lock = open(HERE / "web" / "data" / ".build.lock", "w")   # data/ 는 gitignore
        fcntl.flock(_lock, fcntl.LOCK_EX)   # 크론·파일 감시·새로고침 버튼이 겹쳐도 한 번에 하나(빌드 ~1초)
    if "--selftest" in sys.argv:
        selftest()
    elif "--blog" in sys.argv:
        print(json.dumps(blog_part(), ensure_ascii=False))
    else:
        import platforms   # wp-site·Threads·shop-blog (OPS-610) — 실패해도 네이버 생성은 계속
        try:
            platforms.build_all(OUT.parent)
        except Exception as e:  # noqa: BLE001
            print(f"platforms 실패: {e}", file=sys.stderr)
        try:
            platforms.save(OUT, build())
        finally:   # 네이버 생성이 죽어도 알림은 돈다 — 15분 넘게 갱신 없으면 화면 '데이터 확인 필요'를 디스코드로(NBLOG-720)
            try:
                import infra   # 외부 API 사용량(OPS-657) — 알림보다 먼저 만들어야 한도 경고도 디스코드로 간다
                infra.main(OUT.parent)
            except Exception as e:  # noqa: BLE001
                print(f"infra 실패: {e}", file=sys.stderr)
            try:   # 고장 칸 → 디스코드(OPS-654). 실패해도 대시보드는 그대로
                import alerts
                alerts.run(OUT.parent, datetime.now(KST).replace(tzinfo=None))
            except Exception as e:  # noqa: BLE001
                print(f"alerts 실패: {e}", file=sys.stderr)
        try:
            import keyword_flow   # 이슈 출발 키워드 선정 시험 운영(NBLOG-575·577) — Naver › Keyword Flow
            keyword_flow.main(OUT.parent)
        except Exception as e:  # noqa: BLE001
            print(f"keyword_flow 실패: {e}", file=sys.stderr)
        try:   # Naver › Labs › Keyword(NBLOG-621) — search.keyword_lab 이 매시 씀
            kl = Path.home() / ".local/share/naver-blog/monitoring/keyword_lab/latest.json"
            if kl.exists():
                shutil.copyfile(kl, OUT.parent / "keyword-lab.json")
        except Exception as e:  # noqa: BLE001
            print(f"keyword_lab 복사 실패: {e}", file=sys.stderr)
        try:   # Naver › Labs › 주제별 Best 5(OPS-758) — monitoring.category_inflow 가 하루 한 번(03:50·08:40) 받은 최신 기록
            if str(NB) not in sys.path:
                sys.path.insert(0, str(NB))
            import config as nb_config
            ci = D / "monitoring/category_inflow.jsonl"
            recs = [json.loads(l) for l in ci.read_text(encoding="utf-8").splitlines() if l.strip()] if ci.exists() else []
            tbp = OUT.parent / "topic-best.json"
            tb = topic_best(max(recs, key=lambda r: r["date"]) if recs else None, nb_config.BLOGS)
            if tb:   # 엔터 많이 본 뉴스 카드(NBLOG-630) — 실패해도 주제 카드는 그대로 저장
                now = datetime.now(KST)
                try:
                    tb["news"] = ent_news(now, (json.loads(tbp.read_text(encoding="utf-8")) or {}).get("news") if tbp.exists() else None)
                except Exception as e:  # noqa: BLE001
                    tb["news"] = {"ts": now.isoformat(timespec="seconds"), "error": f"{type(e).__name__}"}
            platforms.save(tbp, tb)
        except Exception as e:  # noqa: BLE001
            print(f"topic_best 실패: {e}", file=sys.stderr)
        try:
            import runs   # 러너 회차·글 단계 기록(NBLOG-596) — Naver › Runs
            runs.main(OUT.parent)
        except Exception as e:  # noqa: BLE001
            print(f"runs 실패: {e}", file=sys.stderr)
        try:
            import pipeline   # 레시피·액션·연결부·편성(NBLOG-618) — Naver › Pipeline › Composition · Versions
            pipeline.main(OUT.parent)
        except Exception as e:  # noqa: BLE001
            print(f"pipeline 실패: {e}", file=sys.stderr)
