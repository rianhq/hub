"""hub.example.com 새로고침 단추(POST /api/refresh) — 연결마다 systemd 가 띄우고 끝나면 사라진다(상주 프로세스 0).

systemd/dash-refresh.socket(Accept=yes)이 연결 하나에 dash-refresh@.service 를 하나 띄우고 stdin/stdout 을 그 소켓에 붙인다.
입력은 받지 않는다 — 요청 줄이 POST 면 build.py 를 한 번 돌리고(10초 안에 이미 만들었으면 건너뜀) 200. Caddy 가 이 경로만 넘긴다.

`POST /api/refresh?views=<블로그>` 는 '지금 조회수' 단추 — 그 블로그 관리 통계(방문자 화면)를 새로 읽는 수집을
따로 띄우고 바로 답한다(수집 ~1분, 끝나면 dash-build.path 가 다시 빌드). 남발 막기: 블로그마다 10분에 한 번.


`POST /api/refresh?crawl=<소스>&on=1|0` 는 Crawling 자동 수집 스위치 — crawling/crawl.py toggle 결과({ok, on|msg})를 그대로 답한다.

검수 발행 화면(`?review=`, NBLOG-607)은 없앴다 — HUB 에서는 발행하지 않는다(사용자 결정 2026-12-16, NBLOG-696).

`POST /api/refresh?ca=<list|topics|detail>` (본문 JSON {"interval","date","gender","age","category","keyword","force"}) 는 Labs › Keyword › 어드바이저(NBLOG-621) —
크리에이터 어드바이저 실시간 조회(naver-blog common.advisor_api --hub — GET 만·30분 캐시·캐시 밖 호출 10분 한도 넘으면 429).
blog-a 로그인 쿠키로 나가는 조회인데 hub 는 무인증 공개라 같은 막음(Origin·JSON·크기) + 값 전부 꼴 검사(ca_args).
"""
import json
import re
import subprocess
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "web" / "data" / "naver-blog.json"
NAVER = HERE.parent / "naver-blog"
COOLDOWN = 600   # 초 — 블로그마다 '지금 조회수' 최소 간격. 정기 수집(4시간)과 같은 화면을 사람이 여는 정도로 묶는다
REASON = {200: "OK", 429: "Too Many Requests"}
KST = timezone(timedelta(hours=9))


def reply(code: int, body: str):
    b = body.encode()
    sys.stdout.buffer.write(f"HTTP/1.1 {code} {REASON.get(code, 'Method Not Allowed')}\r\n"
                            f"Content-Type: application/json\r\nContent-Length: {len(b)}\r\nCache-Control: no-store\r\n"
                            "Connection: close\r\n\r\n".encode() + b)
    sys.stdout.flush()


def main():
    first = sys.stdin.buffer.readline()
    hd = {}
    while (h := sys.stdin.buffer.readline()) not in (b"\r\n", b"\n", b""):   # 머리글은 필요한 것만 본다
        k, _, v = h.partition(b":")
        hd[k.strip().lower()] = v.strip()
    size = int(hd.get(b"content-length") or 0)
    if not first.startswith(b"POST "):
        return reply(405, '{"ok":false}')
    m = re.match(rb"POST /api/refresh\?ca=(list|topics|detail) ", first)
    if m:
        # 어드바이저 조회(NBLOG-621) — 쓰기 요청과 같은 막음(Origin·JSON) + 작은 크기 한도, 값 꼴은 ca_args
        if hd.get(b"origin") != b"https://hub.example.com" or not hd.get(b"content-type", b"").startswith(b"application/json"):
            return reply(200, '{"ok":false,"msg":"origin"}')
        if not 0 < size <= 2048:
            return reply(200, '{"ok":false,"msg":"size"}')
        try:
            body = json.loads(sys.stdin.buffer.read(size))
        except ValueError:
            return reply(200, '{"ok":false,"msg":"json"}')
        r = ca_act(m.group(1).decode(), body if isinstance(body, dict) else {})
        return reply(429 if r.get("err") == "rate" else 200, json.dumps(r, ensure_ascii=False))
    m = re.match(rb"POST /api/refresh\?views=([a-z0-9-]+) ", first)
    if m:
        return reply(200, json.dumps(views_now(m.group(1).decode())))
    # Crawling 자동 수집 스위치(OPS-673) — 켤 수 있는 소스인지는 crawl.py 가 판단한다(Caddy 는 /api/refresh 만 넘긴다)
    m = re.match(rb"POST /api/refresh\?crawl=([a-z0-9-]+)&on=([01]) ", first)
    if m:
        r = subprocess.run([sys.executable, str(HERE.parent / "crawling" / "crawl.py"), "toggle", m.group(1).decode(),
                            "on" if m.group(2) == b"1" else "off"], capture_output=True, text=True, timeout=30)
        return reply(200, r.stdout.strip() if r.returncode == 0 else json.dumps({"ok": False, "msg": r.stderr.strip()[-200:]}))
    fresh = OUT.exists() and time.time() - OUT.stat().st_mtime < 10   # 여러 탭·연타는 한 번으로
    if not fresh:
        subprocess.run([sys.executable, str(HERE / "build.py")], cwd=HERE, timeout=120,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    reply(200, '{"ok":true,"built":%s}' % ("false" if fresh else "true"))


def views_now(blog: str) -> dict:
    blogs = {b["id"] for b in json.loads(OUT.read_text()).get("blogs", [])} if OUT.exists() else set()
    if blog not in blogs:
        return {"ok": False, "reason": "unknown"}
    stamp = HERE / "web" / "data" / f".views-{blog}"
    left = COOLDOWN - (time.time() - stamp.stat().st_mtime) if stamp.exists() else 0
    if left > 0:
        return {"ok": False, "reason": "cooldown", "wait": int(left)}
    # 별도 일시 유닛 — 이 연결 서비스가 끝나도 살아 있고, 같은 이름이 돌고 있으면 실패하니 겹쳐 돌지 않는다
    r = subprocess.run(["systemd-run", "--user", "--collect", "--quiet", f"--unit=dash-views-{blog}",
                        "--property=RuntimeMaxSec=300", f"--setenv=NAVER_BLOG={blog}", f"--working-directory={NAVER}",
                        "xvfb-run", "-a", sys.executable, "-m", "monitoring.track_views", "--visitors-only"],
                       capture_output=True, timeout=20)
    if r.returncode:
        return {"ok": False, "reason": "running"}
    stamp.touch()
    return {"ok": True}


AGES = ("", *(f"{i:02d}" for i in range(1, 12)))


def ca_args(kind: str, b: dict) -> dict | str:
    """어드바이저 조회 값 꼴 검사 — 통과하면 넘길 값만 담은 dict, 아니면 틀린 칸 이름. 주제 이름이 그날 목록에 있는지는 advisor_api 가 본다."""
    iv, d, today = b.get("interval"), b.get("date"), datetime.now(KST).date()
    if not isinstance(iv, str) or iv not in ("day", "week", "month"):
        return "interval"
    try:
        day = date.fromisoformat(d) if isinstance(d, str) and re.fullmatch(r"\d{4}-\d\d-\d\d", d) else None
    except ValueError:
        day = None
    if not day:
        return "date"
    end = day + timedelta(days=6) if iv == "week" else (day.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1) if iv == "month" else day
    # 끝난 기간만(최신 = 어제) · 일간 90일 · 주간 = 월요일 15주 · 월간 = 1일 26개월(어드바이저 조회 범위, 주간·월간은 다른 날이면 400)
    if end >= today or day < today - timedelta(days={"day": 90, "week": 15 * 7 + 6, "month": 790}[iv]) \
            or (iv == "week" and day.weekday()) or (iv == "month" and day.day != 1):
        return "date"
    if not isinstance(b.get("force", False), bool):
        return "force"
    a = {"interval": iv, "date": d, "force": b.get("force", False)}
    if kind == "list":
        cat, g, age = b.get("category") or "", b.get("gender", ""), b.get("age", "")
        if cat:
            if not isinstance(cat, str) or not re.fullmatch(r"[\w·/ ]{1,30}", cat):
                return "category"
            a["category"] = cat
        elif not isinstance(g, str) or g not in ("", "m", "f"):
            return "gender"
        elif not isinstance(age, str) or age not in AGES:
            return "age"
        else:
            a.update(gender=g, age=age)
    elif kind == "detail":
        kw = b.get("keyword")
        if not isinstance(kw, str) or not 1 <= len(kw.strip()) <= 40 or not kw.isprintable():
            return "keyword"
        a["keyword"] = kw.strip()
    return a


def ca_act(kind: str, body: dict) -> dict:
    """Labs › Keyword › 어드바이저(NBLOG-621) → naver-blog common.advisor_api --hub 결과 그대로(마지막 줄 JSON)."""
    a = ca_args(kind, body)
    if isinstance(a, str):
        return {"ok": False, "err": "bad", "msg": a}
    try:
        r = subprocess.run([sys.executable, "-m", "common.advisor_api", "--hub", kind], cwd=NAVER, input=json.dumps(a, ensure_ascii=False),
                           capture_output=True, text=True, timeout=110)
    except subprocess.TimeoutExpired:   # 소켓 서비스 120초 안에 답한다
        return {"ok": False, "err": "fail", "msg": "110초 안에 안 끝남 — 다시 조회"}
    try:
        return json.loads(r.stdout.strip().splitlines()[-1])
    except (ValueError, IndexError):
        return {"ok": False, "err": "fail", "msg": (r.stderr.strip() or r.stdout.strip())[-300:] or f"rc={r.returncode}"}


if __name__ == "__main__":
    main()
