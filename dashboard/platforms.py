"""hub.example.com 네이버 블로그 외 플랫폼(OPS-610) — 플랫폼마다 data/<id>.json 하나.

build.py 가 5분마다 build_all() 을 부른다. 한 플랫폼이 실패해도 그 파일에 오류만 남기고 나머지는 계속 만든다.
공통 모양: platform·name·generated_at·errors·checks(key,name,level,value,detail,kind)·metrics·items·timeline·links.
운영 방식·일정 같은 설명은 두지 않는다 — 데이터에서 계산되는 것만(정본은 각 CLAUDE.md·crontab).
장부 기록 = 게시 확인이 아니다 — 확인 못 한 값은 '미확인'으로 둔다.
"""
import json
import os
import subprocess
import sys
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

KST = timezone(timedelta(hours=9))
SHARE = Path.home() / ".local/share"


def save(path: Path, data: dict):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(f".{os.getpid()}.tmp")   # 동시에 둘이 써도 서로 덮지 않게
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    tmp.replace(path)   # 페이지가 반쯤 쓴 파일을 읽지 않게


def ck(key, name, level, value, detail, kind="할 일"):
    return {"key": key, "name": name, "level": level, "value": value, "detail": detail, "kind": kind}


def jsonl(p: Path) -> list:
    return [json.loads(x) for x in p.read_text(encoding="utf-8").splitlines() if x.strip()]



# ── 애드센스 사이트 승인 상태(OPS-658) — adsense.py(매일 09:05)가 저장한 파일만 읽는다. 탭별로 나눠 보여 준다 ──
ADSENSE = SHARE / "dashboard/adsense_sites.json"


def adsense_checks(now: datetime, pick) -> list[dict]:
    import adsense
    try:
        d = json.loads(ADSENSE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return [ck("adsense", "애드센스 조회", "bad", "없음", "adsense.py 기록 없음 — cron.log 확인", "고장")]
    at = datetime.fromisoformat(d["checked_at"])
    if now - at > timedelta(hours=30):
        return [ck("adsense", "애드센스 조회", "bad", at.strftime("%m/%d"), "30시간 넘게 조회 못 함 — 토큰·API 확인(cron.log)", "고장")]
    out = []
    for s in d["sites"]:
        if pick(s["domain"]):
            label, level = adsense.LABEL.get(s["state"], (s["state"], "warn"))
            detail = f"{at:%m/%d %H:%M} 조회" + (" · 애드센스 → 사이트에서 사유 확인" if s["state"] == "NEEDS_ATTENTION" else "")
            if s["domain"] == "wp-site.example.com":
                try:
                    history = json.loads((SHARE / "wp-site/reapply.json").read_text(encoding="utf-8"))["history"]
                    submitted = max((datetime.fromisoformat(h["at"]) for h in history
                                     if h.get("resubmitted") is True), default=at)
                    if submitted > at:
                        label, level = "재신청함 · 검토 대기", "info"
                        detail = f"{submitted:%m/%d %H:%M} 재신청 성공 · 다음 애드센스 조회 대기"
                except (OSError, ValueError, KeyError, TypeError):
                    pass   # 성공 시각을 확인할 수 없으면 조회 결과를 유지한다.
            out.append(ck(f"adsense-{s['domain']}", f"애드센스 {s['domain']}", level, label, detail))
    return out


# ── wp-site.example.com — 추가 가치 검증을 통과한 글만 게시. 정본 scripts/wp-site/RUNBOOK.md ──


def wp_site(now: datetime) -> dict:
    today = now.date().isoformat()
    req = urllib.request.Request("https://wp-site.example.com/wp-json/wp/v2/posts?per_page=100&_fields=date,link,title,categories",
                                 headers={"User-Agent": "hub.example.com"})
    posts = json.load(urllib.request.urlopen(req, timeout=20))
    n, done = len(posts), any(p["date"][:10] == today for p in posts)
    # 3일에 1편(OPS-669) — 최근 3일 안에 게시했으면 이번 회차 몫은 끝난 것으로 본다(이틀마다 '지연' 거짓 경보 방지)
    recent = any(p["date"][:10] >= (now.date() - timedelta(days=2)).isoformat() for p in posts)
    log = SHARE / "wp-site/auto.log"
    lines = log.read_text(encoding="utf-8", errors="replace").splitlines() if log.exists() else []
    # 마지막 실행의 결과만 본다. 새 실행 전의 큐 경고가 실제 실패를 가리지 않게 한다.
    start = next((i for i in range(len(lines) - 1, -1, -1) if "wp-site_auto 시작" in lines[i]), 0)
    current = lines[start:]
    why = next((x.split("· ", 1)[1] for x in reversed(current) if x.startswith("claude 종료") and "· " in x), "")
    held = not recent and any("wp-site_auto 게시 안 됨" in x for x in current) and (
        "RESULT: HOLD" in why or any(x.startswith("최종 검증 FAIL") for x in current))
    queue = next((x.removeprefix("⛔ ") for x in reversed(current)
                  if x.removeprefix("⛔ ").startswith(("주제 큐", "보류 주제만"))), "")
    waiting = bool(queue or held)
    late = not recent and not waiting and now.hour >= 12   # 09:00~10:00 무작위 시작 · 검증 포함 최대 2시간
    try:   # 새 글 크론을 일부러 끈 동안(crontab 주석)은 지연이 아니다(OPS-770) — 다시 켜면 감시 저절로 재개
        tab = subprocess.run(["crontab", "-l"], capture_output=True, text=True, timeout=10, check=True).stdout
        off = not any("wp-site/daily.sh" in x and not x.lstrip().startswith("#") for x in tab.splitlines())
    except Exception:  # noqa: BLE001 — crontab 을 못 읽으면 예전처럼 감시
        off = False
    last = posts[0]["date"][5:10].replace("-", "/") if posts else "—"
    cat = {1: "전기요금", 3: "도시가스"}
    return {
        "checks": adsense_checks(now, lambda d: not d.endswith(".tistory.com")) + [
            ck("posts", "게시 글", "ok", f"{n}편", "편수 대신 추가 가치·최신성·공개본 검토로 신청 여부 판단"),
            ck("auto", "자동 게시", "info", "꺼짐", f"새 글 크론 꺼 둠(crontab 주석) · 마지막 글 {last} — 다시 켜면 지연 감시 재개", "고장") if off else
            ck("auto", "자동 게시", "warn" if waiting else "bad" if late else "ok",
               "검토 대기" if waiting else "지연" if late else "정상",
               (queue or f"보류 — {why[:160] or '사유 미기록'} — runs/오늘-hold-*/verify.md") if waiting else
               "3일째 12시까지 글 없음 — ~/.local/share/wp-site/auto.log 확인" if late else "오늘 게시함" if done else "최근 3일 안에 게시함 — 3일 1편" if recent else "오늘 회차 대기",
               "할 일" if waiting else "고장"),
        ],
        "metrics": [{"k": "게시 글", "v": f"{n}편"}, {"k": "오늘", "v": "게시함" if done else "아직"}],
        "items": [{"time": p["date"][5:10].replace("-", "/"), "title": p["title"]["rendered"], "url": p["link"],
                   "meta": " · ".join(cat.get(c, "") for c in p["categories"]), "stage": "공개"} for p in posts[:12]],
        "timeline": [],
        "links": [{"label": "wp-site.example.com", "url": "https://wp-site.example.com/"},
                  {"label": "관리자(wp-admin)", "url": "https://wp-site.example.com/wp-admin/"}],
    }


def adsense_selftest():
    import tempfile
    from unittest.mock import patch
    now = datetime(2026, 12, 7, 17, tzinfo=KST)
    checked = "2026-12-07T16:05:04+09:00"
    success = {"at": "2026-12-07T16:12:45+09:00", "resubmitted": True}
    with tempfile.TemporaryDirectory() as d, patch(__name__ + ".SHARE", Path(d)), \
            patch(__name__ + ".ADSENSE", Path(d) / "adsense.json"), \
            patch("urllib.request.urlopen", side_effect=AssertionError("외부 호출 금지")):
        state = {"checked_at": checked, "sites": [
            {"domain": "wp-site.example.com", "state": "NEEDS_ATTENTION"},
            {"domain": "adsense-blog.example.com", "state": "GETTING_READY"}]}
        ADSENSE.write_text(json.dumps(state))
        reapply = SHARE / "wp-site/reapply.json"
        reapply.parent.mkdir()
        for history, pending in (([], False), ([{**success, "resubmitted": False}], False),
                                 ([{**success, "at": checked}], False),
                                 ([{**success, "at": "2026-12-06T16:12:45+09:00"}], False),
                                 ([{**success, "at": "invalid"}], False), ([success], True),
                                 ([success, {"at": "2026-12-07T16:20:00+09:00", "resubmitted": False}], True)):
            reapply.write_text(json.dumps({"history": history}))
            checks = adsense_checks(now, lambda _: True)
            assert checks[0]["level"] == ("info" if pending else "warn"), checks
            assert checks[0]["value"] == ("재신청함 · 검토 대기" if pending else "거절·조치 필요"), checks
            assert checks[1]["value"] == "검토 중", checks
        for newer in (success["at"], "2026-12-07T16:30:00+09:00"):
            for status, level in (("NEEDS_ATTENTION", "warn"), ("READY", "ok"), ("GETTING_READY", "info")):
                state["checked_at"], state["sites"][0]["state"] = newer, status
                ADSENSE.write_text(json.dumps(state))
                check = adsense_checks(now, lambda d: d == "wp-site.example.com")[0]
                assert check["level"] == level and check["value"] != "재신청함 · 검토 대기", check
        state["checked_at"], state["sites"][0]["state"] = checked, "NEEDS_ATTENTION"
        ADSENSE.write_text(json.dumps(state))
        for broken in (None, "invalid JSON", "{}"):
            if broken is None:
                reapply.unlink()
            else:
                reapply.write_text(broken)
            assert adsense_checks(now, lambda d: d == "wp-site.example.com")[0]["level"] == "warn"
    print("adsense dashboard selftest ok")


def wp_site_selftest():
    import io
    import tempfile
    from unittest.mock import patch
    now = datetime(2026, 12, 7, 12, tzinfo=KST)
    posts = [{"date": "2026-12-01T09:00:00", "link": "https://wp-site.example.com/a/",
              "title": {"rendered": "안내"}, "categories": [1]}] * 30
    on = "0 9 * * * bash /x/scripts/wp-site/daily.sh >> /x/auto.log 2>&1\n"
    tab = lambda text: patch("subprocess.run", return_value=subprocess.CompletedProcess([], 0, text, ""))
    with tempfile.TemporaryDirectory() as d, patch(__name__ + ".SHARE", Path(d)), \
            patch(__name__ + ".adsense_checks", return_value=[]), tab(on):
        log = SHARE / "wp-site/auto.log"
        log.parent.mkdir()
        for end, level in (("⛔ 주제 큐가 비었음 — 검토 필요", "warn"),
                           ("⛔ 주제 큐 소진 — 새 원문 필요", "warn"),
                           ("⛔ 보류 주제만 남음 — 보류 사유 검토 필요", "warn"),
                           ("claude 종료 rc=0 · RESULT: HOLD 적용 조건 미확인\n⛔ wp-site_auto 게시 안 됨 — runs/오늘-hold-주제", "warn"),
                           ("claude 종료 rc=0 · RESULT: READY\n최종 검증 FAIL\n⛔ wp-site_auto 게시 안 됨", "warn"),
                           ("claude 종료 rc=124 · 시간 초과\n⛔ wp-site_auto 게시 안 됨", "bad"),
                           ("claude 종료 rc=0 · RESULT: READY\n최종 검증 PASS\n⛔ 서버 명령 실패\n⛔ wp-site_auto 게시 안 됨", "bad"),
                           ("⛔ 글 목록을 못 읽음", "bad"),
                           ("⛔ 주제 큐가 비었음\n2026-12-07 09:00:00 wp-site_auto 시작\n⛔ 글 목록을 못 읽음", "bad")):
            log.write_text("2026-12-06 09:00:00 wp-site_auto 시작\n" + end + "\n")
            with patch("urllib.request.urlopen", return_value=io.StringIO(json.dumps(posts))):
                result = wp_site(now)
            auto = next(c for c in result["checks"] if c["key"] == "auto")
            assert auto["level"] == level, (end, auto)
            if level == "warn":
                assert auto["kind"] == "할 일" and auto["value"] == "검토 대기", auto
            assert result["timeline"] == []
            assert "12" not in json.dumps(result["metrics"]), result
        posts[0] = {**posts[0], "date": "2026-12-07T09:00:00"}
        log.write_text("2026-12-07 09:00:00 wp-site_auto 시작\n✅ wp-site_auto 게시 완료\n")
        with patch("urllib.request.urlopen", return_value=io.StringIO(json.dumps(posts))):
            assert wp_site(now)["checks"][-1]["level"] == "ok"
        # 새 글 크론을 꺼 둔 동안(주석·줄 없음)은 글이 없어도 빨간불 아님(OPS-770) · crontab 못 읽으면 예전처럼 지연
        posts[0] = {**posts[0], "date": "2026-12-01T09:00:00"}
        log.write_text("2026-12-07 09:00:00 wp-site_auto 시작\n최근 3일 안에 게시함 — 끝\n")
        for text, level in (("# PAUSED " + on, "info"), ("", "info"), (on, "bad"), (None, "bad")):
            with patch("urllib.request.urlopen", return_value=io.StringIO(json.dumps(posts))), \
                    (tab(text) if text is not None else patch("subprocess.run", side_effect=OSError)):
                auto = wp_site(now)["checks"][-1]
            assert auto["level"] == level and (auto["value"] == "꺼짐") == (level == "info"), (text, auto)
    print("wp-site dashboard selftest ok")


# ── Threads threads-account — 봇 초안 → threads.example.com 승인 → 크론 게시 ──
TH = SHARE / "threads-coupang"
NAMES = {"threads-account": "persona-1", "account-2": "persona-2", "account-3": "persona-3", "account-4": "persona-4", "account-5": "personal"}


def threads(now: datetime) -> dict:
    today = now.date().isoformat()
    posted = jsonl(TH / "ledger.jsonl")
    last = {}
    for q in jsonl(TH / "queue.jsonl"):   # 같은 qid 는 마지막 줄이 최종 상태
        last[q["qid"]] = q
    drafts = [q for q in last.values() if q.get("status") == "draft"]
    week = (now - timedelta(days=7)).isoformat()
    n_today = sum(p["time"][:10] == today for p in posted)
    n_week = sum(p["time"] >= week for p in posted)
    # 계정별 오늘 할당량(CPS-22) — 자동 게시(auto)인 계정만. 채움 = 오늘 게시 장부, 흐린 칸 = 대기열에 있는 글
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "threads"))
    import coupang_queue as cq
    import bench as tb
    # 벤치마크 16개 규모(OPS-686) — bench.py scale 이 하루 1회 비로그인으로 받은 팔로워·최근 글 좋아요.
    # 순서는 사람이 읽어 준 최근 조회수(bench_views.json, OPS-689) 순 → 없으면 팔로워 순
    sc = json.loads(tb.SCALE.read_text()) if tb.SCALE.exists() else {}
    vw = json.loads(tb.VIEWS.read_text()) if tb.VIEWS.exists() else {}
    got = {r["u"]: r for r in sc.get("rows", [])}
    bench = sorted(({"label": f"@{u}", "url": f"https://www.threads.com/@{u}", "views": vw.get("views", {}).get(u), "tag": tb.TAGS.get(u)}
                    | {k: got.get(u, {}).get(k) for k in ("followers", "likes_max", "newest", "missing")}
                    for u in tb.ACCOUNTS), key=tb.bench_key)
    quota = []
    for a in cq.accounts():
        if cq.token_path(a).exists() and "auto" in (cq.mode(a, "daily"), cq.mode(a, "pick")):
            total, got = cq.day_cap(a), sum(p["time"][:10] == today and cq.acct(p) == a for p in posted)
            wait = sum(q.get("status") == "queued" and cq.acct(q) == a for q in last.values())
            quota.append({"name": NAMES.get(a, a), "done": min(got, total), "sched": max(0, min(wait, total - got)), "total": total,
                          "label": f"게시 {got}/{total}" + (f" · 대기 {wait}" if wait else "")})
    q_done, q_total = sum(x["done"] for x in quota), sum(x["total"] for x in quota)
    scans = [x for x in (TH / "cron.log").read_text(encoding="utf-8", errors="replace").splitlines() if "replies scan" in x]
    scan_t = datetime.fromisoformat(scans[-1][:19]).replace(tzinfo=KST) if scans else None
    # 스캔은 08:00~23:30 — 8시대엔 어제 23:30 스캔이 마지막이어도 정상(매일 08:00 거짓 늦음 알림, OPS-698)
    overnight = now.hour == 8 and scan_t is not None and scan_t >= now.replace(hour=0, minute=0) - timedelta(minutes=31)
    scan_late = scan_t is None or (8 <= now.hour <= 23 and now - scan_t > timedelta(minutes=75) and not overnight)
    lp = posted[-1]["time"] if posted else None
    # 답장 대기(CPS-13) — 댓글 답장 초안·예약
    reps = jsonl(TH / "replies.jsonl") if (TH / "replies.jsonl").exists() else []
    rep_wait = sum(r.get("status") == "draft" for r in reps)
    # 말투 학습 — 최근 게시한 답장 20건 중 초안 그대로 올린 비율. 80% 넘으면 자동 전환을 물어본다(CPS-12)
    done = [r for r in reps if r.get("status") == "posted" and r.get("draft")][-20:]
    same = sum(r.get("answer") == r.get("draft") for r in done)
    learn = f"{round(100 * same / len(done))}%" if done else "—"
    # 쿠파스 실적 — 파트너스 리포트(하루 1번 16:40, 전일까지). API 키는 최종 승인 뒤(CPS-13)
    rp = TH / "partners_report.json"
    rep = json.loads(rp.read_text()) if rp.exists() else None
    days = rep["days"] if rep else []
    yd = days[-1] if days else None
    m30 = {k: sum(d[k] for d in days) for k in ("clicks", "orders", "commission")}
    fetched = datetime.fromisoformat(rep["fetched_at"]) if rep else None
    rep_late = fetched is None or now - fetched > timedelta(hours=30)
    # shop-page 모음 페이지 — 7일 방문·쿠팡 클릭(D1, 1시간마다)
    sp = TH / "shop_stats.json"
    shop = json.loads(sp.read_text()) if sp.exists() else None
    wk = shop["week"] if shop else {}
    return {
        "checks": [
            ck("approval", "승인 대기", "warn" if drafts else "ok", f"{len(drafts)}건",
               "Manage 탭 Queue 에서 승인·거절" if drafts else "남은 초안 없음"),
            # 할당량은 시간이 지나면 채워진다 — 할 일이 아니라 진행(info). 네이버 '오늘 할당량'과 같은 셈
            dict(ck("quota", "오늘 할당량", "ok" if q_done >= q_total else "info", f"{q_done} / {q_total}",
                    " · ".join(f"{x['name']} {x['total'] - x['done']}개 남음" for x in quota if x["done"] < x["total"]) or
                    ("다 채움" if quota else "자동 게시 계정 없음")), rows=quota),
            ck("replies", "답장 대기", "warn" if rep_wait else "ok", f"{rep_wait}건",
               "Manage 탭 글 화면에서 답장 올리기" if rep_wait else "남은 답장 초안 없음"),
            ck("scan", "댓글 스캔", "bad" if scan_late else "ok", scan_t.strftime("%H:%M") if scan_t else "—",
               (scans[-1][20:].split("—")[-1].strip() if scans else "기록 없음"), kind="고장"),
            ck("revenue", "쿠팡 파트너스 실적 수집", "bad" if rep_late else "ok",
               f"어제 {yd['commission']:,}원" if yd else "—",
               (f"파트너스 리포트 {fetched:%m/%d %H:%M} 수집" if fetched else "아직 수집 안 함")
               + (" — 30시간 넘게 못 읽음(파트너스 로그인 확인)" if rep_late and fetched else ""), kind="고장"),
        ],
        "report": [{"date": d["date"], "clicks": d["clicks"], "orders": d["orders"], "gmv": d["gmv"], "won": d["commission"]} for d in days],
        "report_ts": rep["fetched_at"] if rep else None,
        "settle": rep.get("settle") if rep else None,   # 누적 지급·이번 달·지난 달·정산/지급 내역(OPS-738)   # 화면 섹션 기준 시각 — 수집 시각이 빌드 시각과 다른 값은 at 을 단다(2026-11-06)
        "metrics": [{"k": "쿠팡 파트너스 30일 수익", "v": f"{m30['commission']:,}원", "sub": f"클릭 {m30['clicks']} · 주문 {m30['orders']}",
                     "at": rep["fetched_at"] if rep else None},
                    {"k": "어제 수익", "v": f"{yd['commission']:,}원" if yd else "—",
                     "sub": f"{yd['date'][5:].replace('-', '/')} · 클릭 {yd['clicks']}" if yd else "수집 전", "at": rep["fetched_at"] if rep else None},
                    {"k": "shop-page 7일 방문", "v": f"{wk.get('views', 0)}회" if shop else "—",
                     "sub": f"쿠팡 이동 {wk.get('clicks', 0)} · 검색 {wk.get('searches', 0)}" if shop else "수집 전", "at": shop and shop.get("at")},
                    {"k": "오늘 게시", "v": f"{n_today} / {q_total}", "sub": f"7일 {n_week}개"},
                    {"k": "승인 대기", "v": f"{len(drafts)}건", "sub": f"답장 {rep_wait}건"},
                    {"k": "말투 학습", "v": learn, "sub": f"최근 답장 {len(done)}건 중 그대로 승인 · 80%↑ 자동 검토"}],
        "items": [{"time": p["time"][5:10].replace("-", "/"), "title": f"{'판매' if p['kind'] == 'sale' else '일상'} 글 · {p['chars']}자",
                   "url": p["permalink"], "meta": p.get("flow", ""), "stage": "게시"} for p in posted[::-1][:8]],
        "timeline": [],
        "links": [{"label": "shop-page", "url": "https://shop.example.com/"},
                  {"label": "파트너스 리포트", "url": "https://partners.coupang.com/#affiliate/ws/report/trend/daily"},
                  {"label": "@account-1", "url": "https://www.threads.com/@account-1"},
                  {"label": "@account-2", "url": "https://www.threads.com/@account-2"},
                  {"label": "@account-3", "url": "https://www.threads.com/@account-3"},
                  {"label": "@account-4", "url": "https://www.threads.com/@account-4"}],
        "bench": bench, "bench_at": sc.get("at"), "bench_views_at": vw.get("at"),   # Overview Benchmarks 카드 — 조회수 순, 수집 안 된 계정은 뒤로
        # 후보(CPS-31) — 카드 아님, 아이디만 작게. 정식 벤치마크로 옮긴 아이디는 빼고
        "bench_cand": [r for r in (json.loads(tb.CANDS.read_text()).get("rows", []) if tb.CANDS.exists() else []) if r["u"] not in tb.ACCOUNTS],
    }


# ── 쿠팡 shop-blog(티스토리) — 봇 임시저장 → 사람 발행 ──
MV = SHARE / "coupang-partners"


def shop_blog(now: datetime) -> dict:
    today = now.date().isoformat()
    rows = jsonl(MV / "ledger.jsonl")
    week = (now.date() - timedelta(days=7)).isoformat()
    n_today = sum(r["date"] == today for r in rows)
    ld = rows[-1]["date"] if rows else None
    gap = (now.date() - datetime.fromisoformat(ld).date()).days if ld else None
    return {
        # 운영 여부를 상수로 적지 않는다 — 장부에 보이는 사실만(할 일로 세지 않음)
        "checks": adsense_checks(now, lambda d: d.endswith(".tistory.com")) + [ck("today", "최근 기록", "ok", f"{gap}일 전" if gap is not None else "없음", f"마지막 장부 기록 {ld[5:].replace('-', '/') if ld else '—'}")],
        "metrics": [{"k": "오늘", "v": f"{n_today}편"}, {"k": "7일", "v": f"{sum(r['date'] > week for r in rows)}편"},
                    {"k": "마지막 기록", "v": ld[5:].replace("-", "/") if ld else "—"},
                    {"k": "임시저장 남음", "v": "미확인", "sub": "장부로는 알 수 없음"}],
        "items": [{"time": r["date"][5:].replace("-", "/"), "title": r["title"], "url": r.get("url"),
                   "meta": r.get("format", ""), "stage": "기록"} for r in rows[::-1][:8]],
        "timeline": [],
        "links": [{"label": "shop-blog.example.com", "url": "https://shop-blog.example.com/"},
                  {"label": "티스토리 관리", "url": "https://shop-blog.example.com/manage/posts"}],
    }


PLATFORMS = [("wp-site", "wp-site", wp_site), ("threads", "Threads", threads), ("shop-blog", "쿠팡 shop-blog", shop_blog)]


def build_all(out_dir: Path):
    now = datetime.now(KST)
    for pid, name, fn in PLATFORMS:
        base = {"platform": pid, "name": name, "generated_at": now.isoformat(timespec="seconds"), "errors": []}
        try:
            save(out_dir / f"{pid}.json", {**base, **fn(now)})
        except Exception as e:  # noqa: BLE001 — 한 플랫폼 실패가 다른 플랫폼·네이버를 막지 않게
          try:
            save(out_dir / f"{pid}.json", {**base, "errors": [f"{type(e).__name__}: {e}"[:200]],
                                          "checks": [ck("data", "데이터", "bad", "실패", "수집 실패 — cron.log 확인", "고장")],
                                          "metrics": [], "items": [], "timeline": [], "links": []})
          except OSError:
            pass   # 디스크 문제면 페이지가 '갱신 없음'으로 잡는다


if __name__ == "__main__":
    import sys
    if "--selftest" in sys.argv:
        adsense_selftest()
        wp_site_selftest()
        now = datetime(2026, 10, 27, 12, 0, tzinfo=KST)
        for pid, _, fn in PLATFORMS[1:]:   # 로컬 장부만 읽는 것
            d = fn(now)
            assert d["checks"] and all(c["level"] in ("ok", "warn", "bad") for c in d["checks"]), pid
        print("selftest ok")
    else:
        build_all(Path(__file__).resolve().parent / "web" / "data")
