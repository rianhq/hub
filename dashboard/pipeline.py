"""HUB Naver › Pipeline › Composition · Versions — 레시피·액션·연결부·편성(NBLOG-618 · 구조 개편 10c-2) → web/data/pipeline.json.

시안(HUB 시안 캔버스 '시안 · Pipeline (NBLOG-591)' PipelineComposition · PipelineVersions)의 칸을 실제 기록으로만 채운다 — 시안의 예시 값
(개정 번호·버전·해시) 없음, 기록에 없는 칸은 화면에서 '기록 없음'.
읽는 것(전부 읽기만): naver-blog `recipes/*.json`(레시피·연결부·Policy 자리, C20) · `actions/RELEASES.json`(C12) · `packs/shape.json`(C13) ·
`config.BLOGS` · 블로그별 회차 기록 `runs.jsonl` 최근 DAYS 일(회차 줄 plan·platform, 작업 줄 recipe — C10) · git 기록(블로그 설정 칸·레시피·액션·연결부가 바뀐 커밋).
레시피·액션을 바꾸는 버튼은 없다 — 바꾸기는 git PR(레시피 파일 + 점검).

    python3 scripts/dashboard/pipeline.py            # build.py 가 5분마다 부른다
    python3 scripts/dashboard/pipeline.py --selftest
"""
import ast
import json
import re
import subprocess
import sys
import tempfile
from collections import Counter
from datetime import datetime, timedelta
from pathlib import Path

import runs   # 같은 폴더 — naver-blog config 경로·_jsonl·_at·_text·BLOGS·KST 를 같이 쓴다
from runs import BLOGS, KST, config

from common import recipe as rc   # noqa: E402 — runs 가 naver-blog 를 sys.path 에 넣은 뒤
from common import shape   # noqa: E402

NB = Path(config.__file__).resolve().parent   # scripts/naver-blog
REPO = NB.parents[1]
DAYS = 7
LOG_N = 12   # git 기록 — 최근 N개만(긴 목록은 화면에서 접음)
JIRA = re.compile(r"\b(?:NBLOG|OPS)-\d+\b")
LABEL = re.compile(r"(?:search|homefeed|shop)@\d+\.\d+#[0-9a-f]{12}")
PLAT = re.compile(r"p-[0-9a-f]{12}")


def git_log(*args: str, n: int = LOG_N) -> list[dict]:
    """git log → [{sha, at, subject, keys}] 새것부터. git 없음·실패는 빈 목록(화면 '기록 없음').
    ponytail: 5분마다 git 몇 번(각 0.1초 안팎) — 느려지면 HEAD 기준 캐시."""
    try:
        out = subprocess.run(["git", "-C", str(REPO), "log", f"-n{n}", "-s", "--format=%h%x09%cI%x09%s", *args],
                             capture_output=True, text=True, timeout=30).stdout
    except (OSError, subprocess.SubprocessError):
        return []
    rows = []
    for line in out.splitlines():
        sha, at, subj = (line.split("\t", 2) + ["", ""])[:3]
        if re.fullmatch(r"[0-9a-f]{7,12}", sha) and at:
            subj = runs._text(subj, 200)
            rows.append({"sha": sha, "at": at[:16], "subject": subj, "keys": sorted(set(JIRA.findall(subj)))})
    return rows


def blog_ranges(text: str) -> dict[str, tuple[int, int]]:
    """config.py 의 BLOGS 안 블로그마다 줄 범위(1부터, 양끝 포함) — 파이썬 구문 트리로(따옴표·주석·`BLOGS: dict = {` 꼴과 무관, Codex 618).
    여러 블로그가 한 묶음 칸(`**{b: {...} for b in ("a", "b")}` — 소유자D 블로그 3곳)이면 셋이 같은 범위(그 묶음 기록 = 세 블로그 공통). 못 찾으면 빈 값."""
    for n in ast.parse(text).body:
        t = n.targets[0] if isinstance(n, ast.Assign) and len(n.targets) == 1 else n.target if isinstance(n, ast.AnnAssign) else None
        if isinstance(t, ast.Name) and t.id == "BLOGS" and isinstance(n.value, ast.Dict):
            out = {}
            for k, v in zip(n.value.keys, n.value.values):
                if isinstance(k, ast.Constant) and isinstance(k.value, str):
                    out[k.value] = (k.lineno, v.end_lineno)
                elif k is None and isinstance(v, ast.DictComp) and len(v.generators) == 1 and isinstance(v.generators[0].iter, (ast.Tuple, ast.List)):
                    for e in v.generators[0].iter.elts:
                        if isinstance(e, ast.Constant) and isinstance(e.value, str):
                            out[e.value] = (v.lineno, v.end_lineno)
            return out
    return {}


def path_for(rec: dict, cfg: dict) -> list[dict]:
    """레시피 단계 → 이 블로그 길. src = 'recipe'(레시피 그대로) | '<키>=<값>'(블로그 설정이 바꿔 낌). impl None = 이 길엔 단계 없음."""
    out = []
    for s in rec["steps"]:
        impl, src, note = s.get("impl"), "recipe", None
        for w in s.get("swap", []):
            k, v = w["when"].split("=", 1)
            if str(cfg.get(k)) == v:
                impl, src, note = w.get("impl"), w["when"], w.get("note")
                break
        out.append({"step": s["step"], "impl": impl, "src": src, "note": note, "action": s.get("action") if src == "recipe" else None})
    return out


def windows(cfg: dict) -> list[str]:
    return [f"{a[0]:02d}:{a[1]:02d}~{b[0]:02d}:{b[1]:02d}" for a, b in cfg.get("homefeed_windows") or ()]


def blog(b: str, root: Path, since: str) -> dict:
    """블로그 한 곳 — 설정에서 칸·바꿔 끼우는 값·팩, 회차 기록에서 마지막 칸 계획과 최근 레시피·연결부."""
    cfg = config.BLOGS[b]
    mon = root / config.blog_root(b).relative_to(config.DATA_ROOT) / "monitoring"
    rs = [r for r in runs._jsonl(mon / "runs.jsonl") if runs._at(r)[:10] >= since]
    planned = [r for r in rs if isinstance(r.get("plan"), dict)]
    last = max(planned, key=runs._at, default=None)
    plan = None
    if last:
        p = last["plan"]
        slots = p.get("slots")   # 칸 이름만(레시피 이름) — 다른 글자는 안 옮김(경로·원고가 섞여도, Codex 618)
        plan = {"at": runs._at(last)[:16], "slots": [s for s in slots if s in rc.NAMES] if isinstance(slots, list) else None,
                "cap": p.get("cap") if isinstance(p.get("cap"), int) else None, "shop": bool(p.get("shop")), "ramp": bool(p.get("ramp"))}
    jobs = [j for r in rs for j in r.get("jobs") or [] if isinstance(j, dict)]
    name = cfg.get("shape") or "default"
    ab = cfg.get("ab_tests") or {}
    return {"id": b, "form": cfg.get("search_form"), "slots": list(cfg.get("homefeed_slots") or []), "issue_slots": cfg.get("issue_slots"),
            "lanes": list(cfg.get("search_lanes") or []), "windows": windows(cfg), "review": bool(cfg.get("review", True)),
            "shop_cat": cfg.get("shop_cat") is not None, "writer": cfg.get("homefeed_writer"), "news": cfg.get("issue_news"),
            "shape": shape.mark(name, shape.PACKS[name]) if name in shape.PACKS else None,
            "ab": [{"name": k, "slots": list(v.get("slots") or []), "arms": sorted(map(str, v.get("arms") or {}))} for k, v in ab.items()],
            "paths": {n: path_for(rc.load(n), cfg) for n in rc.NAMES},
            "plan": plan,
            "recipes": Counter(j["recipe"] for j in jobs if LABEL.fullmatch(str(j.get("recipe") or "")))
                       + Counter(r["recipe"] for r in rs if LABEL.fullmatch(str(r.get("recipe") or ""))),
            "unlabeled": sum(1 for j in jobs if j.get("slot") in rc.NAMES and not j.get("recipe")),
            "platforms": Counter(r["platform"] for r in rs if PLAT.fullmatch(str(r.get("platform") or ""))),
            "runs": len(rs)}


def build(root: Path = runs.D, now: datetime | None = None, log=git_log) -> dict:
    now = now or datetime.now(KST)
    since = (now.date() - timedelta(days=DAYS - 1)).isoformat()
    try:
        ranges = blog_ranges((NB / "config.py").read_text(encoding="utf-8"))
    except (OSError, SyntaxError):
        ranges = {}
    rel = json.loads((NB / "actions/RELEASES.json").read_text(encoding="utf-8"))
    files = json.loads((rc.ROOT / "platform.json").read_text(encoding="utf-8"))["files"]
    nb = NB.relative_to(REPO).as_posix()
    blogs = []
    for b in BLOGS:
        x = blog(b, root, since)
        s, e = ranges.get(b, (0, 0))
        x["config_log"] = log(f"-L{s},{e}:{nb}/config.py") if s else []
        x["config_shared"] = [o for o in BLOGS if o != b and s and ranges.get(o) == (s, e)]   # 한 묶음 칸(소유자D 블로그 3곳) — 기록이 셋 공통
        blogs.append(x)
    recipes = {}
    for n in rc.NAMES:
        r = rc.load(n)
        for st in r["steps"]:   # 바꿔 끼우는 값마다 실제로 그 값인 블로그
            for w in st.get("swap", []):
                k, v = w["when"].split("=", 1)
                w["blogs"] = [b for b in BLOGS if str(config.BLOGS[b].get(k)) == v]
        recipes[n] = {"label": rc.label(n), "version": r["version"], "about": r["about"], "steps": r["steps"], "log": log("--", f"{nb}/recipes/{n}.json")}
    policy = json.loads((rc.ROOT / "policy.json").read_text(encoding="utf-8"))
    return {"generated_at": now.isoformat(timespec="seconds"), "days": DAYS, "recipes": recipes,
            "actions": [{"name": a, "versions": [[v, str(h).split(":")[-1][:12]] for v, h in vs.items()],
                         "latest": max(vs, key=lambda v: tuple(map(int, v.split(".")))), "log": log("--", f"{nb}/actions/{a}.py")} for a, vs in rel.items()],
            "platform": {"now": rc.platform(), "files": files, "log": log("--", *(f"{nb}/{f}" for f in files))},
            "policy": {"version": policy.get("version"), "about": policy.get("about"), "always": policy.get("always", [])},
            "blogs": blogs}


def main(data_dir: Path) -> None:
    p = data_dir / "pipeline.json"
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(build(), ensure_ascii=False), encoding="utf-8")
    tmp.replace(p)


def _selftest() -> None:
    root = Path(tempfile.mkdtemp())
    now = datetime(2026, 12, 10, 12, 0, tzinfo=KST)
    lab, lab_old = rc.label("search"), "search@0.9#0123456789ab"
    plat = rc.platform()
    T = lambda d, hm: f"2026-12-{d:02d}T{hm}:00+09:00"
    rows = {
        "blog-c": [
            {"run": "a0", "start": T(2, "07:00"), "plan": {"slots": ["x"], "cap": 9}, "jobs": []},   # 7일 밖
            {"run": "a1", "start": T(9, "07:00"), "plan": {"slots": ["search"], "cap": 1, "shop": False, "ramp": True}, "platform": plat,
             "jobs": [{"id": "J1", "kind": "쓰기", "slot": "search", "recipe": lab_old}, {"id": "J0", "kind": "쓰기", "slot": "search"}]},
            {"run": "a2", "start": T(10, "09:00"), "plan": {"slots": ["search", "search"], "cap": 2, "shop": True, "ramp": False}, "platform": "p-nothexvalue",
             "jobs": [{"id": "J2", "kind": "쓰기", "slot": "search", "recipe": lab}, {"id": "J3", "kind": "발행", "slot": "issue", "recipe": "<b>x</b>"}]},
            {"run": "a3", "start": T(10, "10:00"), "jobs": []},   # 칸 계획 없는 회차(옛 줄) — 마지막 계획은 a2
        ],
        "blog-d": [{"run": "p1", "start": T(10, "09:00"), "plan": {"slots": ["search", "$HOME/SECRET/x.py", 3, "shop", "원고 SECRET"], "cap": "9"}, "jobs": []}],
        "blog-a": [{"run": "q1", "start": T(10, "09:30"), "plan": {"slots": None, "cap": 3, "shop": False, "ramp": False}, "jobs": []},
                  {"run": "q2", "start": T(10, "12:40"), "kind": "쇼핑 쓰기", "recipe": rc.label("shop"), "jobs": []}],
    }
    for b, ls in rows.items():
        mon = root / config.blog_root(b).relative_to(config.DATA_ROOT) / "monitoring"
        mon.mkdir(parents=True)
        (mon / "runs.jsonl").write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in ls) + "깨진 줄\n", encoding="utf-8")
    calls = []
    fake = lambda *a, n=LOG_N: calls.append(a) or [{"sha": "abc1234", "at": "2026-12-09T10:00", "subject": "x (NBLOG-1)", "keys": ["NBLOG-1"]}]
    d = build(root, now, log=fake)
    B = {x["id"]: x for x in d["blogs"]}
    assert [x["id"] for x in d["blogs"]] == BLOGS
    a = B["blog-c"]
    assert a["plan"] == {"at": "2026-12-10T09:00", "slots": ["search", "search"], "cap": 2, "shop": True, "ramp": False}, a["plan"]
    assert a["recipes"] == {lab: 1, lab_old: 1} and a["unlabeled"] == 1 and a["platforms"] == {plat: 1} and a["runs"] == 3, a
    assert B["blog-d"]["plan"]["slots"] == ["search", "shop"], B["blog-d"]["plan"]   # 칸 이름 아닌 값 버림
    assert B["blog-a"]["plan"]["slots"] is None and B["blog-a"]["recipes"] == {rc.label("shop"): 1} and B["blog-f"]["plan"] is None
    # 블로그 설정이 바꿔 끼우는 자리 — blog-a 정보형은 정보형 작성기·발행 도구, 형식·규칙 검사 없음 · blog-b 홈판 칸 작성은 GPT 봇 · 그 밖은 레시피 그대로
    q = {s["step"]: s for s in B["blog-a"]["paths"]["search"]}
    assert (q["작성"]["impl"], q["작성"]["src"]) == ("search/writer.py:draft_for", "search_form=info") and q["형식 검사"]["impl"] == "search/writer.py:check_draft" and q["형식 검사"]["action"] is None and "자체 검사" in q["형식 검사"]["note"]
    assert q["이미지"]["impl"] == "search/writer.py:capture_images" and q["발행"]["impl"] == "adpost/adpost_publish_article.py:run"
    m = {s["step"]: s for s in B["blog-e"]["paths"]["search"]}
    assert m["작성"]["src"] == "recipe" and m["이미지"]["impl"] is None and m["형식 검사"]["action"] == "format_check@0.1.0"
    assert {s["step"]: s for s in B["blog-b"]["paths"]["homefeed"]}["작성"]["impl"] == "homefeed/alphanam_writer.py:draft_for"
    assert B["blog-b"]["windows"][0] == "00:00~00:50" and B["blog-a"]["ab"] == [{"name": "cards", "slots": ["search"], "arms": ["3", "5"]}]
    assert all(x["shape"] and x["shape"].startswith(config.BLOGS[x["id"]]["shape"] + "@") for x in d["blogs"])
    sw = next(w for s in d["recipes"]["search"]["steps"] for w in s.get("swap", []) if w["when"] == "search_form=info")
    assert sw["blogs"] == ["blog-a"] and d["recipes"]["search"]["label"] == lab and d["platform"]["now"] == plat
    assert d["actions"][0]["name"] == "format_check" and d["actions"][0]["latest"] == "0.1.0" and len(d["actions"][0]["versions"][0][1]) == 12
    # git 기록 — 블로그마다 config.py 그 블로그 칸 범위, 레시피·액션·연결부 파일
    lr = [c[0] for c in calls if c[0].startswith("-L")]
    assert len(lr) == len(BLOGS) and all(re.fullmatch(r"-L\d+,\d+:scripts/naver-blog/config\.py", x) for x in lr), lr
    rg = blog_ranges((NB / "config.py").read_text(encoding="utf-8"))
    assert list(rg) == list(config.BLOGS) and all(s <= e for s, e in rg.values()), rg
    spans = list(dict.fromkeys(rg.values()))
    assert all(a[1] < b[0] for a, b in zip(spans, spans[1:])) and rg["blog-f"] == rg["blog-g"] == rg["blog-h"] != rg["blog-e"], rg
    src = (NB / "config.py").read_text(encoding="utf-8").splitlines()
    assert all(src[s - 1].startswith(f'    "{b}": {{') or (src[s - 1].lstrip().startswith("**{") and f'"{b}"' in "\n".join(src[s - 1:e])) for b, (s, e) in rg.items())
    alt = "X = 1\nBLOGS: dict = {\n    'a-b': {'x': 1},\n    # 주석\n    \"c\": {\n        'y': 2},\n    **{b: {} for b in ('d', 'e')},\n}\n"
    assert blog_ranges(alt) == {"a-b": (3, 3), "c": (5, 6), "d": (7, 7), "e": (7, 7)} and blog_ranges("BLOGS = None\n") == {}   # 따옴표·주석·타입 붙인 꼴
    assert "SECRET" not in json.dumps(d, ensure_ascii=False)
    # git_log 파싱 — 이메일 가림 · 꼴 틀린 줄 버림
    real = subprocess.run
    subprocess.run = lambda *a, **k: subprocess.CompletedProcess(a, 0, "abc1234\t2026-12-09T10:00:00+09:00\tfeat: me@SECRET.com 고침 (NBLOG-617, OPS-1)\n깨진 줄\n", "")
    try:
        g = git_log("--", "x")
    finally:
        subprocess.run = real
    assert g == [{"sha": "abc1234", "at": "2026-12-09T10:00", "subject": g[0]["subject"], "keys": ["NBLOG-617", "OPS-1"]}] and "SECRET" not in g[0]["subject"], g
    print("pipeline selftest ok")


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        _selftest()
    else:
        print(json.dumps(build(), ensure_ascii=False)[:2000])
