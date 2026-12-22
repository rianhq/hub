"""대시보드 고장 칸 → 디스코드 알림(OPS-654, 사용자 2026-11-09 — 11/08 세 블로그 발행 0 을 몰랐다).

build.py(5분 크론)가 만든 `web/data/*.json` 의 확인 칸(checks) 중 level == "bad"(고장·제재)를 디스코드 웹훅으로 직접 보낸다
(apprise 허브는 2026-09 에 걷어냄 — 대상 1곳이면 웹훅 직결, wiki log 2026-09-21). 웹훅 주소 = `~/.config/dashboard/discord_webhook`(600,
`set-discord-webhook.sh` 로 넣는다) 또는 환경변수 `DASH_DISCORD_WEBHOOK`. 없으면 아무것도 안 보내고 상태도 안 바꾼다(넣는 순간 지금 고장부터 온다).
새로 생기거나 원인이 바뀌면 즉시 알림, 풀리면 해소 알림(두 번 연속 풀린 게 보일 때 — 켜졌다 꺼짐을 거른다). 6시간 재알림은 없앴다 —
안 풀린 것은 아침 08:00 묶음(`--morning`, 오늘 사람 할 일과 한 메시지)에서 다시 본다(OPS-725). 같은 빌드에서 같은 원인이 여러 개면
한 메시지로 묶는다(Crawling 백업 실패 9개 채널 등). 제시간 실행 없음만 두 번 연속 보일 때 보낸다(일정 경계에서 깜빡임) —
고장(error)은 미루지 않는다. 23:50 뒤 오늘 할당량이 모자라면 warning(그날 것 — 날이 바뀌어 사라진 건 해소가 아니다).
보내기에 실패하면 상태를 안 바꿔 다음 빌드(5분 뒤)가 다시 보낸다. 글자 형식·레벨·hub 기록은 alert_feed(OPS-725).

네이버 블로그는 블로그별·일마다 따로(사용자 지시 2026-11-17 '문제 생긴 즉시', NBLOG-421): 회차 실패·글 발행 실패·blockType 3·중단은
봇이 그 자리에서 보낸다(naver-blog common/notify.alert). 여기는 그쪽이 못 보는 것만 — 제시간 실행 없음·즉시 알림이 없는 잡의 실패.
그래서 naver-blog 의 묶음 칸(검색 누락·크론·할당량)은 알림에서 뺀다(같은 일 두 번 안 울리게). 이벤트마다 메시지 하나,
확인 불가(공개 목록·crontab 못 읽음)면 이전 상태를 그대로 둔다(해소로 오해 안 하게), 날이 바뀌어 사라진 건 해소가 아니다.

화면에 빨갛게 보이는 것은 전부 여기로 온다(사용자 2026-12-18 '모든 에러(빨간색)는 HUB 와 디스코드로', NBLOG-720) — checks 빨간불 +
블로그 한 곳 읽기 실패(blog_errors) + checks 밖 빨간 표시(red: 데이터 갱신 없음·화면 전체 오류·Infra 조회 실패).
브라우저에서만 생기는 빨강(불러오기·화면 그리기 실패)과 상태 색(주가 하락·예산 초과 칩 등)은 알림이 아니다.
"""
import json
import os
import re
import sys
from datetime import datetime, timedelta
from pathlib import Path

import alert_feed

STATE = Path.home() / ".local/share/dashboard/alert_state.json"
OK_WORD = re.compile(r"✓|유지$|정상$")   # 로그인 칸 detail 의 멀쩡한 항목 — 알림엔 문제 항목만
NAMES = {"naver-blog": "네이버 블로그", "threads": "Threads", "wp-site": "wp-site 애드센스", "shop-blog": "쿠팡 파트너스 shop-blog", "crawling": "Crawling",
         "infra": "Infra", "stocks": "Stocks"}
NB_ROLLUP = {"miss", "cron", "quota"}   # naver-blog 묶음 칸 — 아래 blog_events 와 봇 즉시 알림이 대신한다(NBLOG-421)
NB_SOURCE = {"adpost.adpost_auto", "homefeed.homefeed_auto", "shopping_connect.shopping_connect_auto"}   # 실패를 그 자리에서 알리는 봇


def _short(value: str, detail: str) -> str:
    """알림 한 줄에 붙일 원인 — 칸 값과 겹치는 머리를 빼고, ' · ' 목록이면 멀쩡한 항목(✓·유지·정상)을 뺀다."""
    d = (detail or "").strip()
    d = d.removeprefix(str(value or "")).lstrip(": ").strip() if value else d
    parts = d.split(" · ")
    if len(parts) > 2:
        d = " · ".join(x for x in parts if not OK_WORD.search(x.strip()))
    return d.split("\n", 1)[0]


def problems(data_dir: Path, now: datetime) -> dict[str, dict]:
    """{키: {who, title, short, detail, level, day?}} — 지금 고장인 칸. 키 = '<플랫폼>:<칸>'."""
    out = {}
    for f in sorted(data_dir.glob("*.json")):
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        for c in (d.get("checks") if isinstance(d, dict) else None) or []:
            if f.stem == "naver-blog" and c.get("key") in NB_ROLLUP:
                continue
            p = {"who": NAMES.get(f.stem, f.stem), "title": f"{c.get('name')} {c.get('value') or ''}".strip(),
                 "short": _short(c.get("value"), c.get("detail")), "detail": (c.get("detail") or "")[:1000], "level": "error"}
            if c.get("level") == "bad":
                out[f"{f.stem}:{c.get('key')}"] = p
            elif c.get("key") == "quota" and (now.hour, now.minute) >= (23, 50):   # 하루 끝에 할당량 미달 — 그날 것
                m = re.fullmatch(r"\s*(\d+)\s*/\s*(\d+)\s*", str(c.get("value") or ""))
                if m and int(m[1]) < int(m[2]):
                    out[f"{f.stem}:{c.get('key')}"] = {**p, "level": "warning", "day": now.date().isoformat()}
    return out


FRESH = {"naver-blog": 15, "threads": 15, "wp-site": 15, "shop-blog": 15, "stocks": 25}   # 화면이 '데이터 확인 필요'·'감시 기록 없음'으로 빨개지는 분(common.js dataProblem · stocks.js)


def red(data_dir: Path, now: datetime) -> tuple[dict[str, dict], set[str]]:
    """checks 밖 화면 빨간 표시(사용자 2026-12-18 '모든 에러(빨간색)는 HUB 와 디스코드로', NBLOG-720) — ({키: 항목}, 확인 불가 접두어).
    데이터 문제 키 = '<파일>:data' — checks 의 '데이터' 칸과 같은 키라 같은 일은 한 번만. 깜빡일 수 있는 것(갱신 늦음·조회 실패)은 두 번 연속일 때(confirm).
    short 에 시간·건수를 안 넣는다 — 바뀔 때마다 새 메시지가 되니까(건수는 제목에, 제목만 바뀌면 안 보낸다)."""
    out, unknown = {}, set()

    def add(key, who, title, short, confirm=False):
        out[key] = {"who": who, "title": title, "short": str(short).split("\n", 1)[0][:200], "level": "error", **({"confirm": True} if confirm else {})}
    for f in sorted(data_dir.glob("*.json")):
        stem, who = f.stem, NAMES.get(f.stem, f.stem)
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError) as e:
            if stem in FRESH:
                add(f"{stem}:data", who, "데이터 확인 필요", f"못 읽음 — {type(e).__name__}")
                unknown.add(f"{stem}:")   # 못 읽는 동안 그 화면의 다른 문제를 '해결'로 닫지 않는다(NBLOG-580)
            continue
        if not isinstance(d, dict):
            continue
        g = d.get("generated_at")
        age = (now - datetime.fromisoformat(g).replace(tzinfo=None)).total_seconds() / 60 if g else None
        if stem in FRESH and (age is None or age > FRESH[stem]):
            add(f"{stem}:data", who, "데이터 확인 필요" if stem != "stocks" else "감시 기록 없음",
                f"{FRESH[stem]}분 넘게 갱신 없음 — {'tossinvest' if stem == 'stocks' else 'build.py'} 크론 확인", confirm=True)
        if d.get("errors") and stem in FRESH:   # 화면 전체 오류(Needs Attention) — 안 빨간 화면(키워드·벤치마크 '못 읽은 것')은 뺀다
            add(f"{stem}:data", who, "데이터 확인 필요", " · ".join(map(str, d["errors"])))
        if (d.get("trend") or {}).get("error"):   # Naver 홈판 정답지 칸
            add(f"{stem}:trend", who, "홈판 정답지 못 읽음", d["trend"]["error"])
        for s in d.get("services") or []:   # Infra 서비스 조회 실패 배너(확인 칸은 할 일 노랑이지만 화면은 빨강)
            if s.get("error"):
                add(f"{stem}:infra-{s.get('id')}", who, f"{s.get('name')} 조회 실패", s["error"], confirm=True)
        if stem == "infra" and "shares" in d and not isinstance(d["shares"], list):
            add(f"{stem}:infra-shares", who, "files.example.com 공유 목록 조회 실패", "공유 목록 못 읽음", confirm=True)
    return out, unknown


def blog_events(data_dir: Path, now: datetime) -> tuple[dict[str, dict], set[str]]:
    """naver-blog 블로그별 이벤트(NBLOG-421) — ({키: {who, title, short, once?, day?, confirm?}}, 확인 불가 키 접두어). 키 = 'nb:<블로그>:<종류>…'.
    오늘 로그인 풀림을 봇이 이미 알린 블로그(alert_feed 하루 한 번 키 nb:<블로그>:login)는 따라오는 미실행·뒤처짐을 안 보낸다(OPS-725)."""
    try:
        d = json.loads((data_dir / "naver-blog.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}, {"nb:"}
    out, unknown, day = {}, set(), now.date().isoformat()
    login_down = lambda b: alert_feed.seen_today(f"nb:{b}:login")   # noqa: E731
    for e in d.get("blog_errors") or []:   # 블로그 한 곳 읽기 실패 — 화면 Needs Attention 빨간 항목(NBLOG-710). 깜빡임 거르기 두 번 연속(NBLOG-720)
        b, _, why = e.partition(": ")
        out[f"nb:{b}:read"] = {"who": b, "title": "읽기 실패", "short": why, "confirm": True}
    # 블로그 건수 뒤처짐 알림은 없앴다 — 모든 블로그 정해진 상한 없음(사용자 결정 2026-12-16, NBLOG-696)
    crons = d.get("crons") or []
    if not crons:
        unknown.add("nb:cron:")
    for c in crons:
        who = c.get("blog") or "공통"
        name = c["name"].removesuffix(f" · {who}")   # '조회수 수집 · blog-a' — 블로그 이름 두 번 안 쓰게
        if c.get("late") and login_down(who):
            unknown.add(f"nb:cron:{c['name']}")   # 위와 같음 — 06:20 '쇼핑커넥트 수익 미실행 해결' 오보(NBLOG-580)
        elif c.get("late"):   # 앞선 실패와 상관없이(Codex 리뷰)
            out[f"nb:cron:{c['name']}"] = {"who": who, "title": f"{name} 미실행", "confirm": True,
                                           "short": f"마지막 {c.get('last') or '없음'}"}   # 일정은 hub 크론 표에
        for f in c.get("fails") or []:   # 봇이 그 자리에서 못 알리는 것만 — 클립 등 다른 잡, 강제 종료(Terminated = SIGKILL 등)
            if c.get("mod") not in NB_SOURCE or "Terminated" in f:
                out[f"nb:cron:{c['name']}:{day}:{f}"] = {"who": who, "title": f"{name} 실패", "short": f, "once": True, "day": day}
    return out, unknown


def plan(prev: dict, now_p: dict, now: datetime, unknown: set[str] = frozenset()) -> tuple[list[tuple[str, str, dict]], dict]:
    """([(키, 'new'|'resolved', 항목)], 새 상태). 상태 = {키: {...항목, sent?, pending?, gone?}}. 순수 함수 — 자체 점검용.
    confirm = 두 번 연속 보여야 보냄(pending) · 풀림도 두 번 연속 안 보여야 해소(gone) — 켜졌다 꺼짐 거르기. 재알림 없음(아침 묶음이 대신).
    once = 해소 없음(실패 한 번). day 가 오늘이 아니게 돼 사라진 건 해소가 아니다. unknown 접두어 키는 그대로 둔다."""
    events, state, today, ts = [], {}, now.date().isoformat(), now.isoformat(timespec="seconds")
    for k, p in now_p.items():
        old = prev.get(k)
        if old and "sent" in old and (p.get("once") or old.get("short", p.get("short")) == p.get("short")):
            state[k] = {**p, "sent": old["sent"]}   # 그대로(다시 보였으면 해소 대기 취소) · 옛 상태(short 없음, OPS-725 전)는 배포 때 다시 안 보낸다
        elif not old and p.get("confirm"):
            state[k] = {**p, "pending": ts}
        else:   # 새로 · 두 번째로 보임(confirm) · 원인이 바뀜 — 새 메시지(사용자 2026-12-03 '알림이 와야')
            events.append((k, "new", p))
            state[k] = {**p, "sent": ts}
    for k, old in prev.items():
        if k in now_p:
            continue
        if any(k.startswith(u) for u in unknown) or (old.get("once") and old.get("day") == today):
            state[k] = old   # 확인 불가 — 그대로 · once 는 그날 안엔 기억(다시 떠도 안 보내게)
        elif "sent" not in old or old.get("once") or old.get("day", today) != today:
            continue         # 보낸 적 없음(확인 대기) · 한 번짜리 · 날이 바뀜 — 조용히 버린다
        elif not old.get("gone"):
            state[k] = {**old, "gone": ts}   # 한 번 안 보임 — 다음 빌드에도 없으면 해소
        else:
            events.append((k, "resolved", old))
    return events, state


def _suffix(titles: list[str]) -> str:
    """제목들의 공통 끝 낱말 — '채널 A 원본 자막 Dropbox 백업 실패' × n → '원본 자막 Dropbox 백업 실패'."""
    ws = [t.split() for t in titles]
    n = 0
    while all(len(w) > n for w in ws) and len({w[-1 - n] for w in ws}) == 1:
        n += 1
    return " ".join(ws[0][len(ws[0]) - n:]) if n else ""


def messages(events: list[tuple[str, str, dict]]) -> list[tuple[list[str], str, str, str, str]]:
    """[(키들, 레벨, 대상, 한 줄, 상세)] — 같은 대상·같은 종류 칸(키 '<플랫폼>:<무엇>:<칸>' 의 끝)·같은 레벨은 한 메시지로."""
    groups: dict[tuple, list] = {}
    for k, kind, p in events:
        parts = k.split(":")
        gk = (kind, p.get("level", "error"), p.get("who"), parts[0], parts[-1]) if len(parts) == 3 and parts[0] != "nb" else (kind, k)
        groups.setdefault(gk, []).append((k, p))
    out = []
    for (kind, *_), items in groups.items():
        p0 = items[0][1]
        level = "success" if kind == "resolved" else p0.get("level", "error")
        if len(items) == 1:
            text = f"{p0['title']} 해결" if kind == "resolved" else p0["title"] + (f" — {p0['short']}" if p0.get("short") else "")
            detail = "" if kind == "resolved" or p0.get("detail", "") in ("", p0.get("short")) else p0["detail"]
        else:
            suf = _suffix([p["title"] for _, p in items]) or p0["title"]
            names = [p["title"].removesuffix(suf).strip() for _, p in items]
            shorts = {p.get("short") for _, p in items}
            text = (f"{suf} {len(items)}개 해결" if kind == "resolved"
                    else f"{suf} {len(items)}개" + (f" — {p0['short']}" if len(shorts) == 1 and p0.get("short") else ""))
            detail = "\n".join(f"{n} — {p.get('short') or ''}".rstrip(" —") for n, (_, p) in zip(names, items))
        out.append(([k for k, _ in items], level, p0.get("who"), text, detail))
    return out


def webhook() -> str | None:
    return alert_feed.webhook()


def send(lines: list[str], title: str | None = None, level: str | None = None) -> bool:
    """옛 호출용 — 제목이 있으면 '● **제목** 첫 줄', 나머지 줄은 hub 상세. 제목이 없으면 줄마다 따로 한 줄 메시지(서로 다른 일)."""
    if not lines:
        return False
    if title:
        lv = level or alert_feed.level_of(title, alert_feed.level_of(lines[0]))
        who = alert_feed.LEAD.sub("", title).strip()
        return alert_feed.emit(lv, who, lines[0], "dash-alerts", "\n".join(lines[1:]))
    return all([alert_feed.emit(level or alert_feed.level_of(x), None, x, "dash-alerts") for x in lines])


def run(data_dir: Path, now: datetime):
    if not webhook():
        return   # 웹훅을 넣기 전 — 상태를 안 바꿔 넣는 순간 지금 고장부터 보낸다
    try:
        prev = json.loads(STATE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        prev = {}
    prev = {k: v for k, v in prev.items() if not (k.startswith("naver-blog:") and k.split(":")[1] in NB_ROLLUP)}   # 옛 묶음 칸 — 해소로 보내지 않고 버린다
    events, unknown = blog_events(data_dir, now)
    reds, unknown2 = red(data_dir, now)
    evs, state = plan(prev, {**problems(data_dir, now), **reds, **events}, now, unknown | unknown2)
    for keys, level, who, text, detail in messages(evs):
        if not alert_feed.emit(level, who, text, "dash-alerts", detail):
            for k in keys:   # 못 보낸 건 이전 상태로 — 다음 빌드(5분 뒤)가 다시
                if k in prev:
                    state[k] = prev[k]
                else:
                    state.pop(k, None)
    if evs or state != prev:
        STATE.parent.mkdir(parents=True, exist_ok=True)
        STATE.write_text(json.dumps(state, ensure_ascii=False, indent=1), encoding="utf-8")


def todos(data_dir: Path, today: str) -> list[tuple[str, str]]:
    """[(한 줄, 상세)] 오늘 사람이 할 일 — 확인 칸 중 할 일(warn) + 오늘 일정 중 '사람'(사용자 2026-11-17 '사람이 해야 할 것 매일 알림')."""
    out = []
    for f in sorted(data_dir.glob("*.json")):
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(d, dict):
            continue
        name = NAMES.get(f.stem, f.stem)
        for c in d.get("checks") or []:
            if c.get("level") == "warn":
                out.append((f"• {name} {c.get('name')} {c.get('value') or ''}".rstrip(), (c.get("detail") or "")[:200]))
        for t in d.get("timeline") or []:
            if t.get("who") == "사람" and t.get("date") == today:
                txt = alert_feed.compact(t.get("text") or "", 60)[0]
                out.append((f"• {name} {txt.removeprefix(name.split()[-1]).strip()}", ""))   # "wp-site 애드센스 애드센스 신청" 겹침
    return out


def morning(data_dir: Path, now: datetime, state: dict) -> tuple[str, str]:
    """(본문, 상세) 아침 08:00 한 메시지 — 안 풀린 문제(보낸 뒤 아직 해소 안 된 것, 같은 종류는 묶어서) + 오늘 사람 할 일(OPS-725, 옛 20:30 --todo)."""
    still = [(k, "new", {kk: v for kk, v in p.items() if kk != "short"}) for k, p in state.items()
             if "sent" in p and not p.get("once") and p.get("day", now.date().isoformat()) == now.date().isoformat()]
    rows = [f"{alert_feed.DOT[lv]} {who} {text}" for _, lv, who, text, _ in messages(still)]
    todo = todos(data_dir, now.date().isoformat())
    head = (f"{alert_feed.DOT['info']} **아침 정리** 안 풀린 문제 {len(rows)} · 사람 할 일 {len(todo)}" if rows or todo
            else f"{alert_feed.DOT['info']} **아침 정리** 안 풀린 문제·사람 할 일 없음")
    return "\n".join([head] + rows + [t for t, _ in todo]), "\n".join(f"{t[2:]} — {d}" for t, d in todo if d)


def selftest():
    t0 = datetime(2026, 11, 8, 1, 10)
    m5 = timedelta(minutes=5)
    p1 = {"naver-blog:login": {"who": "네이버 블로그", "title": "로그인 12 / 13", "short": "판다랭크 만료", "level": "error"}}
    ev, s1 = plan({}, p1, t0)
    assert messages(ev) == [(["naver-blog:login"], "error", "네이버 블로그", "로그인 12 / 13 — 판다랭크 만료", "")], ev   # 고장은 바로
    assert plan(s1, p1, t0 + m5)[0] == [] and plan(s1, p1, t0 + timedelta(hours=7))[0] == []   # 재알림 없음(아침 묶음)
    p2 = {"naver-blog:login": {**p1["naver-blog:login"], "short": "판다랭크 만료 · Claude 만료"}}
    assert [e[1] for e in plan(s1, p2, t0 + m5)[0]] == ["new"]                       # 원인이 바뀜 — 새 메시지
    ev, s2 = plan(s1, {}, t0 + m5)
    assert ev == [] and s2["naver-blog:login"]["gone"]                               # 한 번 안 보임 — 아직 해소 아님
    assert plan(s2, p1, t0 + 2 * m5) == ([], s1)                                     # 다시 보임 — 조용히 그대로(깜빡임)
    legacy = {"naver-blog:login": {"title": "네이버 블로그 · 로그인 12 / 13", "detail": "…", "sent": s1["naver-blog:login"]["sent"]}}
    assert plan(legacy, p1, t0 + m5) == ([], s1)                                     # 배포 전 상태 — 다시 안 보냄
    ev, s3 = plan(s2, {}, t0 + 2 * m5)
    assert messages(ev) == [(["naver-blog:login"], "success", "네이버 블로그", "로그인 12 / 13 해결", "")] and s3 == {}
    # 확인 대기(confirm) — 미실행·뒤처짐은 두 번 연속 보일 때만 · 한 번 보이고 사라지면 조용히
    late = {"nb:cron:홈판 자동 · blog-c": {"who": "blog-c", "title": "홈판 자동 미실행", "short": "마지막 11/08 09:50", "confirm": True}}
    ev, s4 = plan({}, late, t0)
    assert ev == [] and "pending" in s4["nb:cron:홈판 자동 · blog-c"]
    assert plan(s4, {}, t0 + m5) == ([], {})
    ev, _ = plan(s4, late, t0 + m5)
    assert messages(ev)[0][1:4] == ("error", "blog-c", "홈판 자동 미실행 — 마지막 11/08 09:50")
    # 날 바뀜 · once · 확인 불가
    be = {"nb:blog-b:behind:2026-11-08": {"who": "blog-b", "title": "건수 뒤처짐", "short": "공개 0/4", "day": "2026-11-08"}}
    _, s5 = plan({}, be, t0)
    assert plan(s5, {}, t0, {"nb:blog-b:behind"}) == ([], s5)
    assert plan(s5, {}, t0 + timedelta(days=1)) == ([], {})
    once = {"nb:cron:클립:2026-11-08:01:00 ⛔": {"who": "blog-d", "title": "클립 실패", "short": "x", "once": True, "day": "2026-11-08"}}
    e6, s6 = plan({}, once, t0)
    assert len(e6) == 1 and plan(s6, once, t0 + timedelta(hours=7))[0] == [] and plan(s6, {}, t0 + timedelta(hours=1)) == ([], s6)
    # 같은 원인 여러 채널 — 한 메시지
    bk = {f"crawling:{c}:backup": {"who": "Crawling", "title": f"{n} 원본 자막 Dropbox 백업 실패", "short": "회사 PC(WSL) 접속 실패(code 255)", "level": "error"}
          for c, n in (("chan-a", "채널 A"), ("chan-b", "채널 B"))}
    ev, s7 = plan({}, bk, t0)
    (keys, lv, who, text, det), = messages(ev)
    assert (lv, who, text) == ("error", "Crawling", "원본 자막 Dropbox 백업 실패 2개 — 회사 PC(WSL) 접속 실패(code 255)"), text
    assert det.splitlines()[0] == "채널 A — 회사 PC(WSL) 접속 실패(code 255)" and len(keys) == 2
    assert _short("12 / 13", "blog-a ✓ · blog-b ✓ · 애드포스트 login-a 유지 · Claude 정상 · 판다랭크 만료") == "판다랭크 만료"
    assert _short("원본 자막 Dropbox 백업 실패", "원본 자막 Dropbox 백업 실패: 회사 PC") == "회사 PC"
    import tempfile
    d = Path(tempfile.mkdtemp())
    (d / "naver-blog.json").write_text(json.dumps({"checks": [{"key": "quota", "name": "오늘 할당량", "level": "info", "value": "9 / 12"},
                                                              {"key": "cron", "name": "크론", "level": "ok", "value": "13 / 13"}]}))
    assert problems(d, datetime(2026, 11, 8, 22, 0)) == {}
    assert list(problems(d, datetime(2026, 11, 8, 23, 55))) == []   # naver-blog 할당량은 블로그별 뒤처짐이 대신(NBLOG-421)
    (d / "shop-blog.json").write_text(json.dumps({"checks": [{"key": "quota", "name": "오늘 할당량", "level": "info", "value": "0 / 1"},
                                                        {"key": "pend", "name": "임시저장", "level": "warn", "value": "1건", "detail": "사람이 발행"}]}))
    q = problems(d, datetime(2026, 11, 8, 23, 55))
    assert list(q) == ["shop-blog:quota"] and q["shop-blog:quota"]["level"] == "warning" and q["shop-blog:quota"]["day"] == "2026-11-08"
    _, sq = plan({}, q, datetime(2026, 11, 8, 23, 55))
    assert plan(sq, {}, datetime(2026, 11, 9, 0, 0)) == ([], {})   # 자정 — '해결' 아님(12/02 Threads 할당량 ✅ 오보)
    (d / "naver-blog.json").write_text(json.dumps({
        "blogs": [{"id": "blog-c"}, {"id": "blog-d"}],
        "crons": [{"name": "홈판 자동 · blog-c", "blog": "blog-c", "mod": "homefeed.homefeed_auto", "ok": False, "late": True,
                   "fails": ["09:50 ⛔ x", "10:20 Terminated"], "last": "11/08 09:50", "sched": "13:50"},
                  {"name": "정보형 클립 · blog-d", "blog": "blog-d", "mod": "clip.info_clip", "ok": False, "late": False, "fails": ["01:00 Traceback"]},
                  {"name": "조회수 수집 · blog-c", "blog": "blog-c", "mod": "monitoring.track_views", "ok": False, "late": True, "fails": [], "last": "11/08 00:10", "sched": "04:10"}]}))
    alert_feed.ONCE = d / "once.json"
    ev, unk = blog_events(d, datetime(2026, 11, 8, 13, 5))
    assert sorted(ev) == ["nb:cron:정보형 클립 · blog-d:2026-11-08:01:00 Traceback", "nb:cron:조회수 수집 · blog-c",
                          "nb:cron:홈판 자동 · blog-c", "nb:cron:홈판 자동 · blog-c:2026-11-08:10:20 Terminated"], ev   # 봇의 ⛔ 는 봇이 알린다
    assert ev["nb:cron:조회수 수집 · blog-c"]["title"] == "조회수 수집 미실행" and ev["nb:cron:조회수 수집 · blog-c"]["who"] == "blog-c"
    assert ev == blog_events(d, datetime(2026, 11, 8, 13, 10))[0] and unk == set() and not any("behind" in k for k in ev)   # 뒤처짐 알림 없음(NBLOG-696)
    alert_feed._mark("nb:blog-c:login")   # 봇이 오늘 blog-c 로그인 풀림을 알렸다 — 따라오는 미실행·뒤처짐은 안 보낸다(실패 한 번짜리는 그대로)
    assert sorted(blog_events(d, datetime.now())[0]) == [k.replace("2026-11-08", datetime.now().date().isoformat()) for k in
                                                        ["nb:cron:정보형 클립 · blog-d:2026-11-08:01:00 Traceback", "nb:cron:홈판 자동 · blog-c:2026-11-08:10:20 Terminated"]]
    _, unk = blog_events(d, datetime.now())   # 빼는 동안 '해결'로 닫지 않는다 — 확인 불가 취급(NBLOG-580)
    assert {"nb:cron:홈판 자동 · blog-c", "nb:cron:조회수 수집 · blog-c"} <= unk, unk
    assert plan({"nb:cron:조회수 수집 · blog-c": {"who": "blog-c", "title": "조회수 수집 미실행", "sent": "x"}}, {}, datetime.now(), unk)[0] == []
    d2 = Path(tempfile.mkdtemp())   # 대기·중단(paused) 잡은 늦어도 미실행 알림 없음(NBLOG-640 — build 가 late=False)
    (d2 / "naver-blog.json").write_text(json.dumps({"blogs": [], "crons": [{"name": "쇼핑커넥트 수익 · blog-g", "blog": "blog-g", "mod": "m", "ok": True, "late": False,
                                                                           "paused": True, "why": "대기 — 소유자D 복귀 전", "fails": []}]}))
    assert blog_events(d2, datetime(2026, 11, 8, 13, 5)) == ({}, set())
    # 화면 빨간 표시 전부(NBLOG-720) — 블로그 읽기 실패·갱신 없음·화면 전체 오류
    d3, t1 = Path(tempfile.mkdtemp()), datetime(2026, 12, 18, 10, 0)
    (d3 / "naver-blog.json").write_text(json.dumps({"generated_at": "2026-12-18T09:40:00+09:00", "checks": [], "crons": [{"name": "x", "ok": True}],
                                                    "blog_errors": ["blog-h: 공개 글 목록 못 읽음: HTTP Error 403: Forbidden"]}))
    (d3 / "threads.json").write_text(json.dumps({"generated_at": "2026-12-18T09:58:00+09:00", "errors": ["KeyError: 'x'"],
                                                 "checks": [{"key": "data", "name": "데이터", "level": "bad", "value": "실패", "detail": "수집 실패"}]}))
    (d3 / "wp-site.json").write_text("{")
    rd, unk = red(d3, t1)
    assert sorted(rd) == sorted(["wp-site:data", "naver-blog:data", "threads:data"]), rd
    assert rd["naver-blog:data"]["confirm"] and "15분" in rd["naver-blog:data"]["short"] and unk == {"wp-site:"}
    allp = {**problems(d3, t1), **rd}
    assert allp["threads:data"]["short"] == "KeyError: 'x'"   # 데이터 칸과 같은 키 — 한 번만, 원인은 오류 글자
    ev, unk2 = blog_events(d3, t1)
    assert ev["nb:blog-h:read"] == {"who": "blog-h", "title": "읽기 실패", "short": "공개 글 목록 못 읽음: HTTP Error 403: Forbidden", "confirm": True}
    e1, s8 = plan({}, {**allp, **ev}, t1, unk | unk2)
    assert sorted(k for k, *_ in e1) == sorted(["wp-site:data", "threads:data"])   # 깜빡일 수 있는 것은 다음 빌드에
    e2, s9 = plan(s8, {**allp, **ev}, t1 + m5)
    assert sorted(k for k, *_ in e2) == ["naver-blog:data", "nb:blog-h:read"]
    more = {**allp, **ev, "threads:data": {**allp["threads:data"], "title": "데이터 확인 필요(재시도)"}}
    assert plan(s9, more, t1 + 2 * m5)[0] == []                                     # 건수만 늘면 다시 안 보냄
    assert plan(s9, {k: v for k, v in more.items() if not k.startswith("wp-site:")}, t1 + 2 * m5, {"wp-site:"})[0] == []   # 못 읽는 동안 '해결' 없음
    body, det = morning(d, datetime(2026, 11, 8, 8, 0), {**s1, **s7, **s4})
    assert body.splitlines() == ["🔵 **아침 정리** 안 풀린 문제 2 · 사람 할 일 1", "🔴 네이버 블로그 로그인 12 / 13",
                                 "🔴 Crawling 원본 자막 Dropbox 백업 실패 2개", "• 쿠팡 파트너스 shop-blog 임시저장 1건"], body   # 확인 대기(s4)는 안 셈
    assert det == "쿠팡 파트너스 shop-blog 임시저장 1건 — 사람이 발행"
    print("alerts selftest ok")


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        selftest()
    elif "--morning" in sys.argv:   # 크론 매일 08:00 — 안 풀린 문제 + 오늘 사람 할 일(OPS-725, 옛 20:30 --todo)
        try:
            st = json.loads(STATE.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            st = {}
        body, det = morning(Path(__file__).resolve().parent / "web" / "data", datetime.now(), st)
        print("보냄" if alert_feed.post(body, "dash-alerts", "info", det) else "실패")
    elif "--test-send" in sys.argv:
        print("보냄" if alert_feed.emit("info", None, "알림 연결 시험", "dash-alerts")
              else f"실패 — 웹훅 없음({alert_feed.WEBHOOK_FILE}) 또는 전송 오류·세션 실행(묵음)")
