"""알림 한 곳 — 디스코드 #alerts 로 보내고 같은 글자를 hub 알림함(web/data/alerts.json)에 남긴다(OPS-683 · OPS-725).

사용자 지시 2026-12-03(OPS-725): 디스코드·hub 알림 형태 통일, compact. 레벨 4개 = 색만 다른 동그라미
  🔴 error(고장 — 사람이 바로 고칠 것) · 🟡 warning(곧 문제·사람이 할 일) · 🟢 success(풀림·끝까지 마침) · 🔵 info(요약)
한 줄 = `● **대상** 무슨 일 — 원인·할 일`(90자 안). 디스코드와 hub 목록의 글자는 완전히 같고, 원문 오류·로그 경로·명령은
`detail` 로 hub 에서 펼칠 때만 보인다. 사람이 바로 조치할 것은 생기는 즉시 — 이 모듈은 미루지 않는다(묶음은 alerts.py 아침 08:00).
보내는 곳: dashboard/alerts.send · naver-blog/common/notify.alert · threads/coupang_queue.alert · tossinvest/watch.send.
점검·세션 실행(`muted`)과 웹훅이 없으면 안 보내고 기록도 안 한다(디스코드에 없는 건 hub 에도 없다). 보내다 실패하면 `sent: false`.
표준 라이브러리만(Threads 크론은 /usr/bin/python3).
"""
import fcntl
import json
import os
import re
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

KST = timezone(timedelta(hours=9))
FEED = Path(os.environ.get("HUB_ALERTS") or Path(__file__).resolve().parent / "web/data/alerts.json")
ONCE = Path(os.environ.get("HUB_ALERT_ONCE") or Path.home() / ".local/share/dashboard/alert_once.json")
WEBHOOK_FILE = Path.home() / ".config/dashboard/discord_webhook"
KEEP = 500   # ponytail: 최근 500건만 — 더 오래된 건 디스코드에서 본다
WIDTH = 90   # 휴대폰 알림 한 줄 남짓
DOT = {"error": "🔴", "warning": "🟡", "success": "🟢", "info": "🔵"}
# 옛 글머리 이모지 → 레벨(보내는 쪽이 level 을 안 준 옛 호출용). 첫 글자만 본다 — 낱말로 고르면 시험 문구도 빨개진다
OLD = {"error": "🚨⛔❌🔴", "warning": "⚠🟡⏸⏰💰", "success": "✅🟢🎉"}
LEAD = re.compile(r"^[^\w\s\[(*`'\"]+\s*")
TICKET = re.compile(r"\s*\([A-Z]+-\d+(?:[·,\s]+(?:[A-Z]+-)?\d+)*\)")   # '(NBLOG-482·483)' — 사람에겐 소음


def level_of(text: str, default: str = "info") -> str:
    head = text.lstrip()[:2]
    return next((lv for lv, ems in OLD.items() if head and head[0] in ems), default)


def compact(text: str, width: int = WIDTH) -> tuple[str, str]:
    """(한 줄, 상세) — 첫 줄에서 옛 이모지·⛔·티켓 번호를 빼고 ' — ' 마디 단위로 width 안까지. 잘린 게 있으면 원문 전체가 상세."""
    first = text.strip().split("\n", 1)[0]
    s = TICKET.sub("", LEAD.sub("", first).replace("⛔", "")).strip()
    s = re.sub(r"\s{2,}", " ", s)
    out = ""
    for part in s.split(" — "):
        nxt = f"{out} — {part}" if out else part
        if len(nxt) > width:
            out = out or part[:width - 1].rstrip() + "…"
            break
        out = nxt
    return out, ("" if out == text.strip() else text.strip())


def line(level: str, who: str | None, text: str) -> tuple[str, str]:
    """(디스코드·hub 한 줄, 상세)."""
    s, detail = compact(text)
    return f"{DOT[level]} **{who}** {s}" if who else f"{DOT[level]} {s}", detail


def muted() -> bool:
    """실제 디스코드로 안 보낼 실행 — 실행 이름 test_*(11/17 점검이 12건 보냄) · Claude Code 세션 안(CLAUDECODE=1, 11/23 NBLOG-490)."""
    main = getattr(getattr(sys.modules.get("__main__"), "__spec__", None), "name", "") or Path(sys.argv[0]).stem
    return main.rsplit(".", 1)[-1].startswith("test_") or bool(os.environ.get("CLAUDECODE"))


def webhook() -> str | None:
    url = os.environ.get("DASH_DISCORD_WEBHOOK") or (WEBHOOK_FILE.read_text(encoding="utf-8").strip() if WEBHOOK_FILE.exists() else "")
    return url if url.startswith("https://") else None


def _locked(fn):
    FEED.parent.mkdir(parents=True, exist_ok=True)
    with open(FEED.with_suffix(".lock"), "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        return fn()


def seen_today(key: str) -> bool:
    try:
        return json.loads(ONCE.read_text(encoding="utf-8")).get(key) == datetime.now(KST).date().isoformat()
    except (OSError, ValueError):
        return False


def _mark(key: str) -> None:
    today = datetime.now(KST).date().isoformat()
    try:
        d = json.loads(ONCE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        d = {}
    d = {k: v for k, v in d.items() if v >= (datetime.now(KST) - timedelta(days=2)).date().isoformat()}
    d[key] = today
    ONCE.parent.mkdir(parents=True, exist_ok=True)
    ONCE.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")


def post(content: str, source: str, level: str | None = None, detail: str = "", once: str | None = None,
         ua: str = "dash-alerts/1.0") -> bool:
    """content 를 그대로 디스코드에 보내고 hub 에 남긴다. once = 그 키는 하루 한 번(이미 보냈으면 안 보내고 True).
    웹훅이 없거나 muted 면 아무것도 안 하고 False. 알림 실패가 호출한 일을 막으면 안 되니 예외를 안 던진다."""
    url = webhook()
    print(f"[알림] {content}" + (f"\n  {detail[:300]}" if detail else ""), file=sys.stderr)
    if not url or muted():
        return False
    if once and seen_today(once):
        return True
    content = content[:1900]
    ok = False
    for i in range(3):
        try:   # 디스코드 앞단(Cloudflare)이 기본 Python-urllib UA 를 403 으로 막는 일이 있다 — 이름을 붙인다
            urllib.request.urlopen(urllib.request.Request(url, data=json.dumps({"content": content}).encode(),
                                   headers={"Content-Type": "application/json", "User-Agent": ua}), timeout=10).read()
            ok = True
            break
        except Exception as e:  # noqa: BLE001
            print(f"알림 보내기 실패 {i + 1}/3: {e}", file=sys.stderr)
            time.sleep(2 * (i + 1))
    record(content, ok, source, level or level_of(content), detail)
    if ok and once:
        try:
            _locked(lambda: _mark(once))
        except Exception as e:  # noqa: BLE001
            print(f"하루 한 번 기록 실패: {e}", file=sys.stderr)
    return ok


def emit(level: str, who: str | None, text: str, source: str, detail: str = "", once: str | None = None, ua: str = "dash-alerts/1.0") -> bool:
    """한 줄로 줄여 보낸다 — 잘린 원문·덧붙인 상세는 hub 에서만."""
    content, cut = line(level, who, text)
    return post(content, source, level, "\n".join(x for x in (cut, detail) if x), once, ua)


def record(content: str, sent: bool, source: str, level: str | None = None, detail: str = "") -> None:
    """디스코드에 보낸 본문 그대로 맨 앞에 더한다(+ 레벨·상세). 여러 프로세스가 동시에 써도 잠금으로 줄을 안 잃는다. 실패해도 예외 없음."""
    def write():
        try:
            items = json.loads(FEED.read_text(encoding="utf-8"))["items"]
        except (OSError, ValueError, KeyError):
            items = []
        now = datetime.now(KST)
        item = {"id": (items[0]["id"] + 1) if items else 1, "at": now.isoformat(timespec="seconds"),
                "content": content, "sent": sent, "source": source, "level": level or level_of(content)}
        if detail:
            item["detail"] = detail[:4000]
        items.insert(0, item)
        tmp = FEED.with_suffix(".tmp")
        tmp.write_text(json.dumps({"generated_at": now.isoformat(timespec="seconds"), "items": items[:KEEP]},
                                  ensure_ascii=False), encoding="utf-8")
        tmp.replace(FEED)   # 읽는 쪽(브라우저)이 반쯤 쓴 파일을 안 보게
    try:
        _locked(write)
    except Exception as e:  # noqa: BLE001 — 알림함 기록 실패가 알림·발행을 막으면 안 된다
        print(f"hub 알림함 기록 실패: {e}", file=sys.stderr)


if __name__ == "__main__":   # 점검: python3 alert_feed.py — 네트워크 안 씀
    import tempfile
    tmp = Path(tempfile.mkdtemp())
    FEED, ONCE = tmp / "alerts.json", tmp / "once.json"
    record("**첫 알림**\n줄", True, "test")
    record("🚨 **blog-b** 둘째", False, "test", detail="로그: x")
    d = json.loads(FEED.read_text(encoding="utf-8"))
    assert [i["id"] for i in d["items"]] == [2, 1] and d["items"][0]["level"] == "error" and d["items"][0]["detail"] == "로그: x", d
    assert d["items"][1]["level"] == "info" and "detail" not in d["items"][1]
    FEED.write_text("깨진", encoding="utf-8")
    record("다시", True, "test")   # 깨진 파일이면 새로 시작(예외 없음)
    assert json.loads(FEED.read_text(encoding="utf-8"))["items"][0]["id"] == 1
    # 한 줄 — 옛 이모지·⛔·티켓 번호를 빼고, 넘치면 ' — ' 마디에서 끊고 원문은 상세로
    s, det = line("error", "blog-f", "발행 실패 — 예시 글 제목, 기간·신청 방법까지 — ⛔ 다른 글과 같은 문장 1개 — 저장·발행 안 함(NBLOG-482·483): 가나다라 예시 상품이름 지금 판매가와 옵션은 네이버 스토어 판매 페이지에\n로그: /x/auto.log")
    assert s == "🔴 **blog-f** 발행 실패 — 예시 글 제목, 기간·신청 방법까지 — 다른 글과 같은 문장 1개", s
    assert det.endswith("로그: /x/auto.log")
    assert line("success", None, "✅ 끝")[0] == "🟢 끝" and line("info", "x", "짧음")[1] == ""
    assert compact("가" * 200)[0] == "가" * 89 + "…"
    assert [level_of(t) for t in ("⚠️ a", "✅ b", "⛔ c", "▶ d", "📣 e")] == ["warning", "success", "error", "info", "info"]
    assert muted()   # 이 점검은 Claude Code 세션·이름 검사로 늘 묵음이어야 — 아래 post 가 밖으로 안 나간다
    os.environ["DASH_DISCORD_WEBHOOK"] = "https://example.invalid/x"
    assert post("🔴 x", "test") is False and json.loads(FEED.read_text(encoding="utf-8"))["items"][0]["content"] == "다시"
    _mark("k")
    assert seen_today("k") and not seen_today("j")
    print("alert_feed ok")
