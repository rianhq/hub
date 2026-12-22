"""HUB Naver › Runs — 러너 회차·글 작업 기록(naver-blog common.runlog, NBLOG-596 구조 개편 2단계) → web/data/runs.json.

시안(HUB 시안 캔버스 '시안 · Pipeline (NBLOG-591)' PipelineRuns, NBLOG-616 · 10b)대로 **글 1건 = 줄 1개**: 쓰기 작업과 발행 작업을 같은 작업 번호로 잇고,
글 작업이 없는 회차(휴식·글감 없음·낼 글 없음)는 '(글 없음)' 줄. 최근 DAYS 일 — 날짜·블로그·실패·레시피·글 모양 팩·실험 갈래 거르기는 화면(runs.js)이 한다.
줄마다 대기열 상태(대기 글 파일 · 승인 표지 · 결과 모름 표지 — 읽기만)와 낸 글의 글 번호·7일 조회(공개 글 기록 · 조회 기록, 제목으로 맞춤)를 붙인다.
'레시피' = 작업 줄 레시피 표지(이름@버전#해시, NBLOG-617 — 쓴 때 먼저), 표지 전 회차는 칸 이름만. 흐름 라인@버전은 따로. 단계 입력·출력 요약은 아직 기록 안 함 — 단계 줄은 횟수·시간·AI 호출·토큰.
옮기지 않는 것: 원고 본문·근거 메모·쿠키·테이프 원문·파일 경로(끝난 사연 속 경로도 가림).
다시 돌리기 시험 기록(naver-blog runner.replay — 새로 생성·Live, NBLOG-610·611·612 구조 개편 9단계) 최근 RERUNS 건 — 읽기만, HUB 에서 실행하는 버튼은 없다.

    python3 scripts/dashboard/runs.py            # build.py 가 5분마다 부른다
    python3 scripts/dashboard/runs.py --selftest
"""
import json
import re
import sys
import tempfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "naver-blog"))
import config  # noqa: E402

D = Path.home() / ".local/share/naver-blog"
BLOGS = ["blog-a", "blog-b", "blog-c", "blog-d", "blog-e", "blog-f", "blog-g", "blog-h"]
KST = timezone(timedelta(hours=9))
DAYS = 7   # 화면 날짜 고르기 — 최근 7일(작업 찾기는 하루 더 앞까지: 전날 밤·새벽에 쓴 글)
RERUNS = 30   # 다시 돌리기 시험 기록 — 최근 N건(손으로 돌릴 때만 생겨 적다)
MODES = ("replay", "regen", "live")
WHY = {"머리 꼴 이상", "Host 안 맞음", "쓰기 메서드", "로그인 머리", "기록 전용 주소", "소켓", "프로세스"}   # common/tape.py 막힌 사유(고정 이름) — 새 사유는 여기 더해야 HUB 에 보임
AT = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d")
RUN = re.compile(r"[0-9a-f-]{1,24}")   # 회차 번호 = MMDD-HHMMSS-<16진 8자(옛 줄 4자) | pid>(common.runlog · runner.replay)
TAIL = 4_000_000   # ponytail: 파일 끝 4MB 만 읽는다(3주치면 충분) — 오래된 줄 정리는 상태 이관(8단계) 때
BACK = 14   # 작업 찾기 — 화면 첫날보다 이만큼 앞 회차까지(대기 글은 승인까지 며칠 기다릴 수 있다)
PATH = re.compile(r"(?<![\w/.~])(?:~|\.{1,2})?/[^\s'\"`)]+|\b[\w.-]+(?:/[\w.-]+){2,}")   # 끝난 사연·오류문 속 파일 경로(절대·~·./·조각 셋 이상) — '12/13' 같은 날짜는 그대로
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
URL = re.compile(r"https?://\S+")   # 오류문 속 주소는 남긴다(어느 주소가 막혔는지) — 경로 가리기에서 뺌
DAY = re.compile(r"\d{4}-\d\d-\d\d")
SHAPE = re.compile(r"[\w-]+@[\w.-]+#[0-9a-f]{12}")   # 글 모양 팩 표지(common.shape.mark)
RECIPE = re.compile(r"(?:search|homefeed|shop)@\d+\.\d+#[0-9a-f]{12}")   # 레시피 표지(common.recipe.label, NBLOG-617)
KINDS = ("ai", "http", "state", "tape")   # 테이프 바깥 호출 종류(naver-blog common.tape.kind, NBLOG-619)
QSTATE = {".json": "대기", ".done": "냄", ".failed": "빠짐 · 발행 실패", ".replaced": "빠짐 · 이슈 글로 바뀜", ".stale": "빠짐 · 묵은 기사 소재"}   # 대기열 파일 끝 = 상태(runner.auto)


def _tail(path: Path) -> list[str]:
    """파일 끝 TAIL 바이트의 온전한 줄들. 없으면 []."""
    if not path.exists():
        return []
    with path.open("rb") as f:
        size = f.seek(0, 2)
        f.seek(max(0, size - TAIL))
        return f.read().decode("utf-8", "replace").splitlines()[1 if size > TAIL else 0:]


def _jsonl(path: Path) -> list[dict]:
    out = []
    for line in _tail(path):
        try:
            r = json.loads(line)
        except ValueError:
            continue
        if isinstance(r, dict):
            out.append(r)
    return out


def _json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _text(s, n: int = 160) -> str:
    """끝난 사연·결과 글자 — 이메일·파일 경로는 가린다."""
    s, out, i = EMAIL.sub("…", str(s or "")), [], 0
    for m in URL.finditer(s):
        out += [PATH.sub("…", s[i:m.start()]), m.group()]
        i = m.end()
    return ("".join(out) + PATH.sub("…", s[i:]))[:n]


def _num(v) -> float:
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) else 0


def _at(*xs) -> str:
    """앞에서부터 날짜 꼴인 시각(작업 시각 → 회차 시각). 없으면 ''."""
    return next((x["start"] for x in xs if isinstance(x.get("start"), str) and DAY.match(x["start"])), "")


def _steps(steps) -> list[list]:
    """단계 → [이름, 횟수, 초, AI 호출, 토큰, 비용, 토큰 모름] — 숫자 아닌 값은 0. '그 외' 0번은 뺀다."""
    if not isinstance(steps, dict):
        return []
    return [[str(k)[:40], *(_num(v.get(f)) for f in ("n", "sec", "calls", "tok", "usd", "unknown"))]
            for k, v in steps.items() if isinstance(v, dict) and not (k == "그 외" and not _num(v.get("calls")))]


def _tapes(rs, tapes: Path) -> list[dict]:
    """테이프 남긴 회차 → [{run, kind, kept, steps: {단계: {종류: 건수}} | None}] — 경로·원문은 안 옮김, 건수·단계 이름만(NBLOG-619).
    kept = 테이프 파일이 아직 있나(블로그마다 최근 40개·7일 보관 — 지워졌으면 다시 돌릴 수 없음, Codex 619). 회차 번호 꼴이 아니면 뺌(명령에 들어감).
    steps None = 단계별 건수 기록 전 회차(NBLOG-619 배포 전 테이프)."""
    out = []
    for r in rs:
        if not (isinstance(r.get("tape"), str) and r["tape"].endswith(".tape") and RUN.fullmatch(str(r.get("run") or ""))):
            continue
        ts = r.get("tape_steps")
        steps = {_text(k, 40): {x: v for x, v in d.items() if x in KINDS and type(v) is int and v >= 0}
                 for k, d in ts.items() if isinstance(k, str) and isinstance(d, dict)} if isinstance(ts, dict) else None
        out.append({"run": r["run"], "kind": r.get("kind"), "kept": (tapes / f"{r['run']}.tape").is_file(), "steps": steps})
    return out


def _ok(p: Path):
    """승인 표지 → 승인 시각 ISO · '바로'(at null) · None(없거나 깨짐). 검사는 common.review.get 과 같다 — at 은 null 또는 시간대 있는 ISO."""
    r = _json(p.with_suffix(".ok"))
    if not isinstance(r, dict) or "at" not in r:
        return None
    if r["at"] is None:
        return "바로"
    try:
        return r["at"] if datetime.fromisoformat(r["at"]).tzinfo else None
    except (TypeError, ValueError):
        return None


def queue(qdir: Path) -> dict:
    """대기열 폴더 → 파일 이름 → 상태. 대기 글 파일은 작업 번호·제목만 읽는다(원고는 안 옮김).
    날짜 지난 대기 글도 대기 — 승인 회차는 날짜 상관없이 승인된 글을 낸다(runner.auto.approved_due), Review 탭도 전부 보인다."""
    out = {}
    if not qdir.is_dir():
        return out
    for p in qdir.glob("*_*"):
        q = _json(p) if p.suffix in QSTATE else None
        if isinstance(q, dict):
            out[p.stem] = {"file": p.stem, "job": str(q.get("job") or ""), "state": QSTATE[p.suffix], "title": str(q.get("title") or "")[:120],
                           "intent": p.with_suffix(".intent").exists(), "ok": _ok(p)}
    return out


def views(mon: Path) -> tuple[dict, dict, dict]:
    """조회 기록 → (제목 → 글 번호 집합, (날짜, 글 번호) → 그날 조회, 글 번호 → 실제 공개 시각).
    하루 조회 = 글 단위 post_daily 성공 읽기(같은 날은 마지막 — homefeed_report.daily_table 규칙), 없는 날만 '어제' 순위표(상위 글만 실린다).
    공개 시각 = post_daily published_at(글 통계) → 공개 글 기록(public_seen) 순."""
    titles, daily, rank, pub = {}, {}, {}, {}

    def name(t, n):
        if t and n:
            k = re.sub(r"\W", "", str(t))
            for key in (k, k[:20] + "…"):
                titles.setdefault(key, set()).add(str(n))

    for k, v in (_json(mon / "public_seen.json") or {}).items():
        if isinstance(v, dict):
            name(v.get("title"), k)
            if isinstance(v.get("at"), str):
                pub[str(k)] = v["at"]
    for r in _jsonl(mon / "views_structured.jsonl"):
        if r.get("scope") == "post_daily":
            if isinstance(r.get("rows"), dict) and isinstance(r.get("stat_date"), str):
                for n, row in r["rows"].items():
                    if isinstance(row, dict) and row.get("ok") and type(row.get("views")) is int:
                        daily[(r["stat_date"], str(n))] = row["views"]
                        if isinstance(row.get("published_at"), str):
                            pub[str(n)] = row["published_at"]
            continue
        for p in r.get("posts") or []:
            if not isinstance(p, dict):
                continue
            name(p.get("title"), p.get("log_no"))
            if r.get("scope") == "yesterday" and p.get("log_no") and type(p.get("views")) is int:
                try:
                    rank[(datetime.strptime(str(r.get("stat_date")), "%Y.%m.%d").date().isoformat(), str(p["log_no"]))] = p["views"]
                except ValueError:
                    pass
    return titles, {**rank, **daily}, pub


def log_no(titles: dict, title) -> str | None:
    """제목 → 글 번호 — 제목 전체가 한 글에만 맞으면 그 글, 아니면 앞 20자가 한 글에만 맞을 때(발행 도구가 제목 끝을 바꿀 수 있다). 둘 이상이면 못 정함."""
    k = re.sub(r"\W", "", str(title or ""))
    for key in (k, k[:20] + "…"):
        got = titles.get(key) if k else None
        if got and len(got) == 1:
            return next(iter(got))
    return None


def post(blog: str, n: str, at: str, daily: dict, yesterday: date) -> dict | None:
    """글 → 주소·7일 조회 — 실제 공개일부터 7일(아직이면 어제까지 + 며칠째, 조회 기록 빈 날 수는 0회와 따로).
    공개일을 모르면(글 통계·공개 글 기록 둘 다 없음) 조회는 미확정(None) — 작업 시각으로 대신 세면 자정 전후 하루 밀린다(Codex 616 2차)."""
    url = f"https://blog.naver.com/{blog}/{n}"
    try:
        d0 = datetime.fromisoformat(at).date()
    except (TypeError, ValueError):
        return {"log_no": n, "url": url, "views": None, "days": None, "missing": None}
    days = max(0, min(DAYS, (yesterday - d0).days + 1))
    got = [daily.get(((d0 + timedelta(days=i)).isoformat(), n)) for i in range(days)]
    return {"log_no": n, "url": url, "views": sum(v for v in got if v is not None), "days": days,
            "missing": sum(v is None for v in got)}


def _stop(end: str) -> str:
    return "휴식" if "휴식" in end else "중단" if "중단" in end else "승인 전" if "승인" in end else "Policy"


def result(ws: list, ps: list, q: dict | None, end: str = "") -> tuple[str, str]:
    """줄 결과(시안 글자) + 색(ok·info·warn·bad·''). 대기열 파일이 있으면 그 지금 상태가 먼저 — 결과 모름 맞추기(settle)가 되돌리거나
    낸 것으로 바꾼 글을 지난 발행 시도 결과로 보이지 않게(Codex 616). 지난 시도는 펼침에 남는다."""
    if q:
        if q["intent"]:
            return "결과 모름", "bad"
        if q["state"] == "대기":
            ok = q["ok"]
            return ("대기열 · 승인 전" if not ok else "대기열 · 승인 바로" if ok == "바로" else f"대기열 · 승인 {ok[5:16].replace('T', ' ')}"), "info"
        if q["state"] == "냄":
            return f"발행됨 {next((_at(j)[11:16] for j in reversed(ps) if j.get('outcome') == '발행'), '')}".strip(), "ok"
        return q["state"], "warn"
    if ps:
        o = str(ps[-1].get("outcome") or "")
        return (f"발행됨 {_at(ps[-1])[11:16]}".strip(), "ok") if o == "발행" else ("실패 · 발행", "bad") if o else ("발행 중", "info")
    if ws:
        o = str(ws[-1].get("outcome") or "")
        if o == "씀":
            return "씀", "info"
        if o == "못 씀":
            return "못 씀", "warn"
        return ("실패 · " + ("멈춤" if o.startswith("⛔") else "오류"), "bad") if o else ("작성 중", "info")
    if end.startswith("⛔"):
        return f"멈춤 · {_stop(end)}", "warn"
    if end.startswith("오류"):
        return "실패 · 오류", "bad"
    return ("끝" if end == "끝" else "할 일 없음"), ""


def _part(kind, run, outcome, start, sec, steps) -> dict:
    return {"kind": kind, "run": run, "outcome": _text(outcome, 120), "start": start, "sec": _num(sec), "steps": steps}


def blog(b: str, root: Path, days: list[str], yesterday: date) -> tuple[list[dict], list[dict], int, int]:
    """블로그 → (줄들, 결과 모름 표지들, 대기 글 수, 그중 승인 안 된 수 — 검수 대기, OPS-750 탭 숫자). 줄 = 글 작업 번호 하나(쓰기·발행 시도 전부) 또는 글 작업 없는 회차 하나.
    줄 날짜 = 마지막 시도 날짜(밤에 쓰고 다음 날 낸 글 = 낸 날). 회차의 작업 밖 단계(후보 고르기 등)는 그 회차 첫 작업 줄에 '회차 공통'으로 한 번만 붙인다."""
    rel = lambda p: root / p.relative_to(config.DATA_ROOT)   # 폴더 = config 이름표(NBLOG-598) — 점검은 임시 root
    mon = rel(config.blog_root(b)) / "monitoring"
    back = (date.fromisoformat(days[-1]) - timedelta(days=BACK)).isoformat()
    runs = [r for r in _jsonl(mon / "runs.jsonl") if back <= _at(r)[:10] <= days[0]]
    q = queue(rel(config.queue_dir(b)))
    byjob = {v["job"]: v for v in q.values() if v["job"]}
    titles, daily, pub = views(mon)
    tapes = root / "monitoring/tapes" / b   # 테이프 자리(common.tape — DATA_ROOT/monitoring/tapes/<블로그>/<회차>.tape)
    att, first, rows = {}, {}, []   # 줄 열쇠 → [(회차, 작업)] 회차 순 · 회차 번호 → 그 회차 첫 줄 열쇠

    def key(j):   # 줄 열쇠 = 작업 번호. 작업 번호 없는 옛 대기 글은 다시 낼 때마다 새 번호라 대기 파일 이름으로 묶는다(한 글 = 한 줄, Codex 616 2차)
        f = Path(str(j["queue"])).stem if j.get("kind") == "발행" and j.get("queue") else ""
        return f if f in q and not q[f]["job"] else j["id"]

    for r in runs:
        own = [j for j in r.get("jobs") or [] if isinstance(j, dict) and isinstance(j.get("id"), str) and j["id"]]
        for j in own:
            att.setdefault(key(j), []).append((r, {**j, "start": _at(j, r)}))   # 작업 시각 없으면 회차 시각
        if own:
            first.setdefault(r.get("run"), key(own[0]))
        elif _at(r)[:10] in days:
            end, common = _text(r.get("end")), _steps(r.get("steps"))
            res, cls = result([], [], None, end)
            rows.append({"id": r.get("run"), "nojob": True, "blog": b, "start": _at(r), "kind": r.get("kind"), "flow": r.get("flow") if isinstance(r.get("flow"), dict) else {},
                         "recipe": r["recipe"] if RECIPE.fullmatch(str(r.get("recipe") or "")) else "",
                         "title": None, "runs": [r.get("run")], "sec": _num(r.get("sec")), "result": res, "cls": cls, "ends": [end] if end else [],
                         "tok": sum(s[4] for s in common), "usd": round(sum(s[5] for s in common), 4), "unknown": sum(s[6] for s in common), "rewrite": 0,
                         "jobs": [_part("회차 공통", r.get("run"), "", _at(r), r.get("sec"), common)] if common else [],
                         "tapes": _tapes([r], tapes)})
    for jid, every in att.items():
        start = max(_at(j, r) for r, j in every)
        if start[:10] not in days:
            continue
        ws = [j for _, j in every if j.get("kind") != "발행"]
        ps = [j for _, j in every if j.get("kind") == "발행"]
        qq = byjob.get(jid) or q.get(jid) or next((q.get(Path(str(j["queue"])).stem) for j in reversed(ps) if j.get("queue")), None)   # 작업 번호 없는 옛 대기 글 = 발행 작업의 파일 이름으로
        w, r0 = (ws or [{}])[-1], every[0][0]
        parts = [_part(j.get("kind"), r.get("run"), j.get("outcome"), _at(j, r), j.get("sec"), _steps(j.get("steps"))) for r, j in every]
        for rid in dict.fromkeys(r.get("run") for r, _ in every):
            common = _steps(next(r for r, _ in every if r.get("run") == rid).get("steps"))
            if first.get(rid) == jid and common:
                parts.append(_part("회차 공통", rid, "", "", 0, common))
        steps = [s for x in parts for s in x["steps"]]
        wrote = [s for j in ws for s in _steps(j.get("steps"))]
        res, cls = result(ws, ps, qq)
        cands = [j.get("title") for j in reversed(ps)] + [w.get("title"), (qq or {}).get("title")]
        title = next((t for t in cands if t), None)
        n = next((x for x in map(lambda t: log_no(titles, t), filter(None, cands)) if x), None) if res.startswith("발행됨") else None
        shape = str(w.get("shape") or "")
        recipe = next((str(j.get("recipe")) for j in [w, *reversed(ps)] if RECIPE.fullmatch(str(j.get("recipe") or ""))), "")   # 쓴 때 레시피 먼저
        rows.append({"id": jid, "blog": b, "start": start, "kind": r0.get("kind"), "flow": r0.get("flow") if isinstance(r0.get("flow"), dict) else {},
                     "title": title, "slot": (w or ps[-1]).get("slot"), "runs": list(dict.fromkeys(r.get("run") for r, _ in every)),
                     "sec": round(sum(_num(j.get("sec")) for _, j in every), 1), "result": res, "cls": cls,
                     "ends": list(dict.fromkeys(_text(r.get("end")) for r, _ in every if r.get("end"))),
                     "tok": sum(s[4] for s in steps), "usd": round(sum(s[5] for s in steps), 4), "unknown": sum(s[6] for s in steps),
                     "rewrite": sum(s[1] for s in wrote if s[0] == "고치기") + sum(max(0, s[1] - 1) for s in wrote if s[0] == "작성"),   # 고치기 + 작성 두 번째부터
                     "shape": shape if SHAPE.fullmatch(shape) else "", "recipe": recipe,
                     "variant": ",".join(f"{k}={v}" for k, v in w["variant"].items()) if isinstance(w.get("variant"), dict) else "",
                     "method": w.get("method") if isinstance(w.get("method"), str) else None,
                     "queue": {k: qq[k] for k in ("file", "state", "ok", "intent")} if qq else None,
                     "post": post(b, n, pub.get(n), daily, yesterday) if n else None,
                     "tapes": _tapes(list({id(r): r for r, _ in every}.values()), tapes),   # 이 글 회차 중 테이프 있는 것(쓰기 회차)
                     "jobs": parts})
    unk = [{"blog": b, "id": v["job"] or v["file"], "file": v["file"], "title": v["title"], "state": v["state"]} for v in q.values() if v["intent"]]
    wait = [v for v in q.values() if v["state"] == "대기"]
    return rows, unk, len(wait), sum(1 for v in wait if not v["ok"] and not v["intent"])


def reruns(root: Path, limit: int | None = RERUNS) -> list[dict]:
    """다시 돌리기 색인 끝부분 → 최근 RERUNS 건(새것부터). 색인 줄의 건수·고정 사유만 옮긴다 —
    시험 기록 파일(대기 글·원고)·오류문·다른 점 글·파일 경로는 안 읽고 안 옮김(Codex 9c)."""
    try:
        rel = json.loads((Path(config.__file__).parent / "actions/RELEASES.json").read_text(encoding="utf-8"))   # 옛 액션 = 낸 이름·버전만(C12)
    except (OSError, ValueError):
        rel = {}
    rel = rel if isinstance(rel, dict) else {}
    out = []
    for line in reversed(_tail(root / "monitoring/reruns/index.jsonl")):
        try:
            i = json.loads(line)
        except ValueError:
            continue
        if not isinstance(i, dict):
            continue
        n = i["n"] if isinstance(i.get("n"), dict) else {}
        acts = i["actions"] if isinstance(i.get("actions"), dict) else {}
        ok = lambda k, good: i.get(k) if isinstance(i.get(k), str) and good(i[k]) else ""   # 허용 목록·형식에 맞는 값만 — 글자를 잘라 옮기지 않음(Codex 9c 2·3차)
        out.append({"at": ok("at", AT.fullmatch), "blog": ok("blog", BLOGS.__contains__), "mode": ok("mode", MODES.__contains__),
                    "of": ok("of", RUN.fullmatch), "rerun": ok("rerun", RUN.fullmatch),
                    **{k: i.get(k) is True for k in ("clean", "same", "error")},
                    "n": {k: n[k] for k in ("live", "blocked", "misses", "problems") if type(n.get(k)) is int and n[k] >= 0},
                    "why": sorted({w for w in i["why"] if isinstance(w, str) and w in WHY}) if isinstance(i.get("why"), list) else [],
                    "actions": {k: v for k, v in acts.items() if isinstance(v, str) and v in rel.get(k, {})}})
        if limit and len(out) == limit:
            break
    return out


def build(root: Path = D, now: datetime | None = None) -> dict:
    now = now or datetime.now(KST)
    days = [f"{now.date() - timedelta(days=i)}" for i in range(DAYS)]   # 오늘부터 거꾸로
    rows, unk, queued, review = [], [], {}, {}
    for b in BLOGS:
        r, u, queued[b], review[b] = blog(b, root, days, now.date() - timedelta(days=1))
        rows += r
        unk += u
    rows.sort(key=lambda x: str(x.get("start") or ""), reverse=True)
    rr = reruns(root, None)   # 다시 돌린 기록(색인 끝 TAIL 4MB 안 전부) — 줄마다 그 글 회차를 다시 돌린 것, 맨 아래 목록은 최근 RERUNS 건
    by = {}
    for x in rr:
        by.setdefault(x["of"], []).append(x)
    for r in rows:
        r["reruns"] = [x for run in r["runs"] for x in by.get(run, [])]
    return {"generated_at": now.isoformat(timespec="seconds"), "day": days[0], "days": days, "blogs": BLOGS, "rows": rows, "unknown": unk,
            "queued": queued, "review": review, "reruns": rr[:RERUNS],
            "tape_on": {b: (root / config.blog_root(b).relative_to(config.DATA_ROOT) / "tape_record").exists() for b in BLOGS}}   # 테이프 기록 표지(common.tape.MARK)


def main(data_dir: Path) -> None:
    p = data_dir / "runs.json"
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(build(), ensure_ascii=False), encoding="utf-8")
    tmp.replace(p)


def _selftest() -> None:
    root = Path(tempfile.mkdtemp())
    now = datetime(2026, 12, 10, 9, 0, tzinfo=KST)
    st = lambda **k: {"n": 1, "sec": 1.0, "calls": 1, "tok": 0, "usd": 0.0, "unknown": 0, **k}
    tag = "sports_pick@1#7d2bc3761a19"
    T = lambda d, hm: f"2026-12-{d:02d}T{hm}:00+09:00"
    lines = [
        {"run": "r0", "kind": "쓰기", "start": T(2, "05:00"), "jobs": [{"id": "Z", "kind": "쓰기", "steps": {}}], "steps": {}},   # 마지막 움직임 12/02 — 화면 7일 밖
        {"run": "ry", "kind": "밤 쓰기", "start": T(3, "22:00"), "jobs": [{"id": "Y", "kind": "쓰기", "title": "와이", "outcome": "씀", "steps": {}}]},   # 12/03 밤 쓰기 →
        {"run": "rz", "kind": "발행", "start": T(4, "08:00"), "jobs": [{"id": "Y", "kind": "발행", "title": "와이", "outcome": "발행", "steps": {}}]},   # 12/04 발행 = 12/04 줄
        {"run": "r1", "kind": "밤 쓰기", "start": T(9, "22:10"), "steps": {}, "flow": {"homefeed": "homefeed-v4.71"}, "end": "끝",
         "jobs": [{"id": "A", "kind": "쓰기", "slot": "search", "title": "제목A", "variant": {"cards": "3"}, "outcome": "씀", "shape": tag, "recipe": "search@1.0#0123456789ab", "start": T(9, "22:10"),
                   "steps": {"조사": st(tok=100, usd=0.01), "작성": st(n=3, calls=3, tok=900, usd=0.05), "고치기": st(), "그 외": st(calls=0)}}]},
        {"run": "r2", "kind": "쓰기", "start": T(10, "05:30"), "steps": {"그 외": st(tok=50)},
         "end": "오류 RuntimeError: $HOME/SECRET-PATH/x.json · /opt/SECRET-OPT/a.py · scripts/SECRET-REL/x.py · me@SECRET-MAIL.com",
         "jobs": [{"id": "B", "kind": "쓰기", "slot": "homefeed", "recipe": "<b>SECRET-RECIPE</b>", "outcome": "RuntimeError: ./SECRET-DOT/x 깨짐 https://blog.naver.com/test/123", "steps": {"사실 검증": st(unknown=1, calls="<b>SECRET-HTML</b>")}},
                  {"id": "C", "kind": "쓰기", "slot": "search", "outcome": "못 씀", "steps": {}}]},
        {"run": "r3", "kind": "발행", "start": T(10, "07:20"), "steps": {}, "end": "끝",
         "jobs": [{"id": "A", "kind": "발행", "slot": "search", "title": "제목A", "outcome": "발행", "start": T(10, "07:20"), "steps": {"발행": st(calls=0)}},
                  {"id": "OLD1", "kind": "발행", "title": "옛 글", "outcome": "발행 실패", "queue": "2026-12-09_00_search.json", "steps": {}}]},
        {"run": "r4", "kind": "발행", "start": T(10, "08:00"), "steps": {"후보 고르기": st(tok=70)}, "jobs": [], "end": "⛔ blockType 3 휴식 중 — 12/13 07:22 까지"},
        {"run": "r5", "kind": "발행", "start": T(10, "06:00"), "jobs": [{"id": "E", "kind": "발행", "title": "이", "outcome": "발행 실패", "steps": {"발행": st(tok=10)}}]},
        {"run": "r6", "kind": "발행", "start": T(10, "06:30"), "jobs": [{"id": "E", "kind": "발행", "title": "이", "outcome": "발행", "steps": {"발행": st(tok=20)}},
                                                                       {"id": "F", "kind": "발행", "title": "에프", "outcome": "발행 실패", "start": None, "steps": {}}]},
        {"run": "r8", "kind": "발행", "start": T(9, "10:00"), "jobs": [{"id": "OLD2a", "kind": "발행", "title": "옛 둘", "outcome": "발행 실패", "queue": "2026-12-08_00_search.json"}]},
        {"run": "r9", "kind": "발행", "start": T(9, "11:00"), "jobs": [{"id": "OLD2b", "kind": "발행", "title": "옛 둘", "outcome": "발행", "queue": "2026-12-08_00_search.json"}]},   # 옛 대기 글 다시 내기 = 한 줄
        {"run": "r7", "kind": "발행", "start": None, "jobs": [{"id": "G", "kind": "발행", "outcome": "발행", "steps": {}}]},   # 시각 없는 회차 — 건너뜀(깨지지 않음)
    ]
    mon = root / "blogs" / "blog-c" / "monitoring"
    mon.mkdir(parents=True)
    (mon / "runs.jsonl").write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in lines) + "{깨짐\n", encoding="utf-8")
    (mon / "public_seen.json").write_text(json.dumps({"224000000001": {"title": "제목A", "at": T(10, "07:21")},
                                                      "224000000002": {"title": "같은앞부분제목스무자넘게아주길게씁니다요하나", "at": T(8, "09:00")},
                                                      "224000000003": {"title": "같은앞부분제목스무자넘게아주길게씁니다요둘", "at": T(8, "10:00")}}), encoding="utf-8")
    (mon / "views_structured.jsonl").write_text("".join(json.dumps(x) + "\n" for x in [
        {"scope": "yesterday", "stat_date": "2026.12.10", "posts": [{"log_no": "224000000001", "views": 9}, {"log_no": "224000000002", "views": 4}]},
        {"scope": "post_daily", "stat_date": "2026-12-10", "rows": {"224000000001": {"ok": True, "views": 5, "published_at": T(10, "00:05")},
                                                                     "224000000002": {"ok": False, "views": 99}}}]), encoding="utf-8")
    qd = root / "blogs" / "blog-c" / "articles" / "queue"
    qd.mkdir(parents=True)
    for name, item, ok in [("2026-12-10_01_search.json", {"job": "D", "title": "대기 글"}, {"at": T(10, "15:00")}),
                           ("2026-12-10_00_search.done", {"job": "A", "title": "제목A"}, None),
                           ("2026-12-09_00_search.done", {"title": "옛 결과 모름"}, None),   # 작업 번호 없는 옛 대기 글 + 결과 모름
                           ("2026-12-10_02_search.json", {"job": "E", "title": "이"}, {"at": None}),   # 발행했다가 결과 모름 맞추기가 되돌림
                           ("2026-12-10_03_search.done", {"job": "F", "title": "에프"}, None),   # 발행 실패로 끝났지만 공개 확인돼 냄
                           ("2026-12-10_04_search.json", {"job": "H", "title": "깨진 승인"}, {}),
                           ("2026-12-10_05_search.replaced", {"job": "C", "title": "바뀜"}, None),
                           ("2026-12-08_00_search.done", {"title": "옛 둘"}, None)]:
        (qd / name).write_text(json.dumps({**item, "body": "SECRET-BODY"}), encoding="utf-8")
        if ok is not None:
            (qd / name).with_suffix(".ok").write_text(json.dumps(ok), encoding="utf-8")
    (qd / "2026-12-09_00_search.intent").write_text("x", encoding="utf-8")
    d = build(root, now)
    rows = {x["id"]: x for x in d["rows"] if x["blog"] == "blog-c"}
    assert set(rows) == {"Y", "A", "B", "C", "2026-12-09_00_search", "r4", "E", "F", "2026-12-08_00_search"}, sorted(rows)   # Z 7일 밖 · G 시각 없음 · D·H 회차 기록 없음(대기열 숫자엔 셈)
    assert rows["Y"]["start"][:10] == "2026-12-04" and rows["Y"]["runs"] == ["ry", "rz"] and rows["Y"]["result"] == "발행됨 08:00", rows["Y"]   # 7일 첫날 낸 글 — 전날 밤 쓰기와 이음
    a = rows["A"]
    assert a["result"] == "발행됨 07:20" and a["cls"] == "ok" and a["runs"] == ["r1", "r3"] and a["rewrite"] == 3 and a["tok"] == 1000, a   # 고치기 1 + 작성 두 번째부터 2
    assert a["post"] == {"log_no": "224000000001", "url": "https://blog.naver.com/blog-c/224000000001", "views": 0, "days": 0, "missing": 0}, a["post"]   # 어제까지만 — 오늘 낸 글 0일째
    assert a["recipe"] == "search@1.0#0123456789ab" and rows["B"]["recipe"] == "" and all("recipe" in r for r in d["rows"])   # 레시피 표지(NBLOG-617) — 꼴 틀린 값 버림
    assert a["shape"] == tag and a["variant"] == "cards=3" and a["flow"] == {"homefeed": "homefeed-v4.71"} and [s[0] for s in a["jobs"][0]["steps"]] == ["조사", "작성", "고치기"], a
    assert rows["B"]["result"] == "실패 · 오류" and rows["B"]["tok"] == 50 and rows["B"]["unknown"] == 1 and rows["B"]["jobs"][-1]["kind"] == "회차 공통", rows["B"]   # 회차 공통 = 첫 작업 줄에 한 번
    assert rows["C"]["result"] == "빠짐 · 이슈 글로 바뀜" and rows["C"]["tok"] == 0   # 대기열 지금 상태가 먼저
    assert rows["2026-12-09_00_search"]["result"] == "결과 모름" and rows["2026-12-09_00_search"]["queue"]["file"] == "2026-12-09_00_search", rows["2026-12-09_00_search"]   # 옛 대기 글 = 파일 이름으로 이음
    assert rows["E"]["result"] == "대기열 · 승인 바로" and rows["E"]["tok"] == 30 and rows["E"]["runs"] == ["r5", "r6"] and len(rows["E"]["jobs"]) == 2, rows["E"]   # 되돌린 글 = 대기 · 시도 둘 다
    assert rows["F"]["result"] == "발행됨" and rows["F"]["cls"] == "ok" and rows["F"]["start"] == T(10, "06:30"), rows["F"]   # 발행 실패였어도 공개 확인돼 냄 · 작업 시각 없으면 회차 시각
    assert rows["r4"]["result"] == "멈춤 · 휴식" and rows["r4"]["title"] is None and rows["r4"]["tok"] == 70 and rows["r4"]["nojob"], rows["r4"]
    assert rows["r4"]["ends"] == ["⛔ blockType 3 휴식 중 — 12/13 07:22 까지"], rows["r4"]["ends"]   # 날짜는 경로로 안 가림
    assert rows["B"]["jobs"][0]["outcome"] == "RuntimeError: … 깨짐 https://blog.naver.com/test/123", rows["B"]["jobs"][0]   # 주소는 남김
    o2 = rows["2026-12-08_00_search"]
    assert o2["runs"] == ["r8", "r9"] and o2["result"] == "발행됨 11:00" and o2["queue"]["file"] == "2026-12-08_00_search", o2
    assert d["unknown"] == [{"blog": "blog-c", "id": "2026-12-09_00_search", "file": "2026-12-09_00_search", "title": "옛 결과 모름", "state": "냄"}], d["unknown"]
    assert d["review"]["blog-c"] == 1   # 승인 안 된 대기 글 = H(깨진 표지) — D·E 는 승인됨(OPS-750 탭 숫자)
    assert d["queued"]["blog-c"] == 3 and d["days"][0] == "2026-12-10" and len(d["days"]) == DAYS   # D·E·H
    q = queue(qd)
    assert q["2026-12-10_01_search"]["ok"] == T(10, "15:00") and q["2026-12-10_04_search"]["ok"] is None and q["2026-12-10_02_search"]["ok"] == "바로"   # 깨진 표지 = 승인 아님
    D = q["2026-12-10_01_search"]
    assert result([], [], D) == ("대기열 · 승인 12-10 15:00", "info") and result([], [], {**D, "ok": None}) == ("대기열 · 승인 전", "info")
    assert result([], [{"outcome": "발행"}], {**D, "intent": True}) == ("결과 모름", "bad") and result([], [], None, "오류 x") == ("실패 · 오류", "bad")
    titles, daily, pub = views(mon)
    assert pub["224000000001"] == T(10, "00:05") and daily[("2026-12-10", "224000000001")] == 5 and ("2026-12-10", "224000000002") in daily   # 글 통계 > 순위표, 실패 읽기는 순위표로
    assert post("blog-c", "224000000001", pub["224000000001"], daily, date(2026, 12, 12)) == {
        "log_no": "224000000001", "url": "https://blog.naver.com/blog-c/224000000001", "views": 5, "days": 3, "missing": 2}
    assert post("blog-c", "1", T(9, "23:55"), {("2026-12-16", "1"): 7}, date(2026, 12, 20))["views"] == 0   # 23:55 공개면 12/09~15 — 16일은 안 셈
    assert post("blog-c", "1", None, {}, date(2026, 12, 20))["views"] is None   # 공개일 모름 = 미확정(작업 시각으로 안 셈)
    assert log_no(titles, "같은앞부분제목스무자넘게아주길게씁니다요하나") == "224000000002" and log_no(titles, "같은앞부분제목스무자넘게아주길게씁니다요셋") is None   # 앞 20자 겹치면 못 정함
    assert log_no(titles, "제목A") == "224000000001" and log_no(titles, "") is None
    s = json.dumps(d, ensure_ascii=False)
    assert "SECRET" not in s, "원고 본문·파일 경로·이메일·HTML 은 HUB 에 안 옮김"
    assert all(x["blog"] == "blog-c" for x in d["rows"]) and d["reruns"] == []
    rr = root / "monitoring/reruns"
    rr.mkdir(parents=True)
    good = {"at": "2026-12-10T09:00:00", "blog": "blog-f", "of": "1209-221500-ab12", "rerun": "1210-090000-4242", "mode": "regen", "file": "/home/x/SECRET-PATH.json",
            "end": "오류 SECRET-END", "clean": False, "same": False, "error": True, "why": ["소켓", "로그인 머리", "SECRET-WHY", ["x"]],
            "n": {"live": 3, "blocked": 3, "misses": 0, "problems": 1}, "problems": ["대기 글 내용 다름: SECRET-NAME.json"], "got_items": [{"body": "SECRET-BODY"}]}
    lines = [good, {"at": "2026-12-10T09:30:00", "blog": "blog-a", "of": "1209-0", "rerun": "1210-2", "mode": "live", "clean": True,
                    "actions": {"format_check": "0.1.0", "SECRET-KEY": "0.1.0", "format_check2": "SECRET-VER"}, "n": {"live": -1, "misses": True}},
             None, [], {"n": [1], "why": "소켓", "clean": "yes", "rerun": "ff", "at": {"end": "SECRET-NEST"}, "blog": ["SECRET-L"],
                        "actions": {"format_check": ["/SECRET-ACT"]}},
             {"at": "SECRET-AT", "blog": "SECRET-BLOG", "mode": "SECRET-MODE", "of": "SECRET-OF", "rerun": "SECRET-RUN"}]
    (rr / "index.jsonl").write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in lines) + "{깨짐\n", encoding="utf-8")
    x = build(root, now)["reruns"]
    keys = {"at", "blog", "of", "rerun", "mode", "clean", "same", "error", "n", "why", "actions"}
    blank = {**dict.fromkeys(("at", "blog", "of", "rerun", "mode"), ""), "clean": False, "same": False, "error": False, "n": {}, "why": [], "actions": {}}
    assert len(x) == 4 and all(set(r) == keys for r in x) and x[0] == blank and x[1] == {**blank, "rerun": "ff"}, x   # null·[]·깨진 줄은 건너뜀, 꼴 틀린 칸은 빈 값
    assert x[2] == {**blank, "at": "2026-12-10T09:30:00", "blog": "blog-a", "of": "1209-0", "rerun": "1210-2", "mode": "live", "clean": True,
                    "actions": {"format_check": "0.1.0"}}, x[2]   # 낸 이름·버전만, 음수·참거짓은 건수 아님
    assert x[3]["n"] == {"live": 3, "blocked": 3, "misses": 0, "problems": 1} and x[3]["why"] == ["로그인 머리", "소켓"] and x[3]["error"] and x[3]["rerun"] == "1210-090000-4242", x[3]
    assert "SECRET" not in json.dumps(x, ensure_ascii=False), "오류문·파일 이름·경로·원고는 HUB 에 안 옮김"
    tape_why = set(re.findall(r'(?:why, what = |return )"([^"]+)", ', (Path(config.__file__).parent / "common/tape.py").read_text(encoding="utf-8")))
    assert tape_why == WHY, f"tape.py 막힌 사유와 WHY 가 다름: {tape_why ^ WHY}"
    (rr / "index.jsonl").write_text("".join(json.dumps({**good, "rerun": f"{k:x}"}) + "\n" for k in range(RERUNS + 5)), encoding="utf-8")
    x = build(root, now)["reruns"]
    assert len(x) == RERUNS and x[0]["rerun"] == f"{RERUNS + 4:x}", [r["rerun"] for r in x][:3]   # 최근 RERUNS 건, 새것부터
    # 다시 돌리기 칸(NBLOG-619) — 테이프 있는 회차만, 경로는 안 옮기고 단계별 종류 건수만(모르는 종류·음수 버림), 그 회차를 다시 돌린 기록은 줄에(맨 아래 목록 한도와 무관)
    am = root / config.blog_root("blog-c").relative_to(config.DATA_ROOT)
    with (am / "monitoring/runs.jsonl").open("a", encoding="utf-8") as fh:
        fh.write(json.dumps({"run": "1210-083000-aa11", "kind": "쓰기", "start": "2026-12-10T08:30:00+09:00", "tape": "/x/SECRET-TAPE/1210-083000-aa11.tape",
                             "tape_steps": {"조사": {"http": 2, "bogus": 5, "ai": -1}, "작성": {"ai": 1}, "x": "bad"},
                             "jobs": [{"id": "T", "kind": "쓰기", "slot": "search", "title": "테이프 글", "outcome": "씀", "steps": {}}]}, ensure_ascii=False) + "\n")
        fh.write(json.dumps({"run": "1210-084000-bb22", "kind": "쓰기", "start": "2026-12-10T08:40:00+09:00", "tape": "/x/1210-084000-bb22.tape",
                             "jobs": [{"id": "U", "kind": "쓰기", "slot": "search", "outcome": "못 씀", "steps": {}}]}, ensure_ascii=False) + "\n")
    (rr / "index.jsonl").write_text("".join(json.dumps({**good, "of": "1210-083000-aa11", "rerun": f"{k:x}"}) + "\n" for k in range(RERUNS + 3)), encoding="utf-8")
    (am / "tape_record").write_text("")
    (root / "monitoring/tapes/blog-c").mkdir(parents=True)
    (root / "monitoring/tapes/blog-c/1210-083000-aa11.tape").write_bytes(b"")
    with (am / "monitoring/runs.jsonl").open("a", encoding="utf-8") as fh:
        fh.write(json.dumps({"run": "$(rm -rf ~)", "kind": "쓰기", "start": "2026-12-10T08:50:00+09:00", "tape": "/x/y.tape",
                             "jobs": [{"id": "V", "kind": "쓰기", "slot": "search", "outcome": "못 씀", "steps": {}}]}, ensure_ascii=False) + "\n")
    d = build(root, now)
    t = next(r for r in d["rows"] if r["id"] == "T")
    assert t["tapes"] == [{"run": "1210-083000-aa11", "kind": "쓰기", "kept": True, "steps": {"조사": {"http": 2}, "작성": {"ai": 1}}}] and len(t["reruns"]) == RERUNS + 3, t["tapes"]
    assert next(r for r in d["rows"] if r["id"] == "U")["tapes"] == [{"run": "1210-084000-bb22", "kind": "쓰기", "kept": False, "steps": None}]   # 지운 테이프 · 건수 기록 전
    assert next(r for r in d["rows"] if r["id"] == "V")["tapes"] == []   # 회차 번호 꼴 아님 — 명령에 안 넣음
    assert all(r["tapes"] == [] for r in d["rows"] if r["id"] not in ("T", "U")) and all(r["reruns"] == [] for r in d["rows"] if r["id"] != "T")
    assert d["tape_on"]["blog-c"] is True and d["tape_on"]["blog-a"] is False and len(d["reruns"]) == RERUNS
    assert "SECRET" not in json.dumps(d, ensure_ascii=False), "테이프 경로는 HUB 에 안 옮김"
    print("runs selftest ok")


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        _selftest()
    else:
        main(Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent / "web" / "data")
