"""hub.example.com 애드포스트 수익 코치 — blog-a 하루 1만 원(1차 목표)을 향해 매일 검토·피드백·개선한다 (NBLOG-392).
2026-11-16 부터 블로그 각각 목표(지금 8개)(하루 방문자 1,000 + 애드포스트 5,000원, NBLOG-413)도 같이 본다 — 숫자는 대시보드 `goals`(build.goal_row),
판단은 블로그마다 한 줄(`blogs`). 깊은 분석(글별 광고 귀속·하방)은 아직 blog-a 만.

사용자 지시 2026-11-11: "하루 1만원 애드포스트 수익을 1차 목표로 끊임없이 검토하고 피드백하고 개선해라. 내가 굳이 시키지 않아도.
개선점·전략은 Insights 탭에도 표시하고 Discord 알림으로도 줘라. 매일 진행하고, 한주를 마무리하며 회고하고, 한달을 마무리하며 회고해라."
(예전 OPS-604 '조회수 비교표 제안 3개'를 대체 — 판단 기준이 조회수가 아니라 애드포스트 수익이다.)

매일 11:30 크론(어제 애드포스트 수익은 08:10~11:10 사이에 잡혀 08:30 이면 0원으로 나갔다):
 1. 숫자 — 어제·7일·28일 수익과 목표, 1천 광고노출당 수익·클릭률·클릭당, 글별 정확 클릭 수·광고 노출(어드바이저 기여도 × 일 합계),
    발행 7일 묶음 비교(구매 의도 키워드였나·해결형/이슈형), 주간 하방(naver-blog `monitoring.floor_check`). 계산은 여기서 끝낸다(모델은 숫자를 안 만든다).
 2. 판단 — `claude -p` 1회(도구 끔): 강의 노트 원칙에 비춰 개선점 3 · 다음 글 쓰는 법 제안 5줄 이내 · 큰 변경 제안 2 이내.
 3. **아무것도 자동으로 바꾸지 않는다**(사용자 지시 2026-11-11 저녁, NBLOG-393 — "전략 제시만. 디스코드로 보고하면 내가 검토하고 반영").
    제안마다 번호(`11/12-1` 처럼)를 붙여 HUB Naver › Insights 에 둔다. Discord 는 어제 블로그별 방문자·애드포스트 현황만(사용자 지시 2026-11-30, OPS-705). 사용자가 세션에 "11/12-1 반영"이라 하면 그 세션이 규칙·코드를 고쳐 PR 로 낸다.
 4. 월요일 = 지난주 회고, 매달 1일 = 지난달 회고(이어서 1회 더 호출). 기록 `~/.local/share/dashboard/coach_history.jsonl`.
실패하면 어제 것을 그대로 두고 종료코드 1.

    cd scripts/naver-blog && python3 ../dashboard/suggest.py [--no-send] [--retro week|month]
    python3 ../dashboard/suggest.py --selftest
"""
import argparse
import json
import re
import subprocess
import sys
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "naver-blog"))
import alerts  # noqa: E402
import config  # noqa: E402
from common.claude_cli import json_value, call_claude  # noqa: E402
from monitoring import adpost_attrib as aa, floor_check  # noqa: E402

OUT = HERE / "web" / "data" / "suggestions.json"
HISTORY = Path.home() / ".local/share/dashboard/coach_history.jsonl"
TARGET = 10_000
REPO = HERE.parent.parent

# 코치 판단의 기준 — 개인 강의 노트(비공개, 실제 운영본에서 주입)
ALPHANAM = """- (비공개 강의 노트 요약 자리)
"""

FIXED = """코치가 바꿀 수 없는 것(사용자 결정 — 바꾸려면 '제안'으로만):
- blog-a 정보글 키워드 = 판다랭크 필터 전 상위 20 중 골라 쓰기(수요 지속·한 문장 답·1페이지 빈자리·40대+ 모바일) + 하루 1건 후속 글·순위 밀린 글 재진입(2026-11-13, NBLOG-394·395·397) — 세션이 자기 기준으로 건너뛰지 않는다 · blog-b·blog-c·blog-d·blog-e 검색 칸은 판다랭크 순위 그대로(블로그 주제 필터)
- 하루 건수: blog-a 5(정보 4 + 쇼핑커넥트 1) · blog-b 5(검색 3 + 홈판 2) · blog-c 5(검색 5) · blog-d·blog-e 1(2026-11-23, NBLOG-495·498·484) · 이미 발행된 글 수정 금지 · 애드포스트 신청 시점(blog-c·blog-d·blog-e — 사용자가 정함)
- 사실은 공식·1차 원문만 · 건강은 공식 문구 그대로 · 특정 제품·사람 부정 내용·명예훼손 금지 · 광고 클릭 유도 금지 · 본문에 내부 도구·수치 금지
- 외부 유입(지식iN 답변·Threads) 시작 여부
쓰는 법 제안에도 넣지 않는 것:
- 구매와 무관한 검색어(프로필·결과·뜻 등)를 가격·구매처로 억지로 틀기 — 행동·돈 질문은 자동완성·연관 검색어·지식iN 에 실제로 있을 때만 먼저 답한다(사용자 확인 2026-11-11)
- 광고 자리를 늘리려는 분량·소제목 추가 — 분량은 질문에 답하는 만큼(늘리기용 문장은 이탈로 광고 노출을 깎는다)"""

PROMPT = """너는 네이버 블로그 blog-a 의 애드포스트 수익 코치다. 1차 목표는 **하루 애드포스트 1만 원**(조회수가 아니다). 운영자는 매일 이 판단을 받아 본다.
운영자의 전체 목표는 블로그 8개(blog-a·blog-b·blog-c·blog-d·blog-e·blog-f·blog-g·blog-h) **각각** 하루 방문자 1,000 + 애드포스트 5,000원이다(2026-11-16, 블로그 목록은 five_blogs 가 정본).
JSON 의 five_blogs 가 그 현황(어제까지 7일 평균·막힌 곳)이다 — blog-a 말고 다른 블로그 이야기는 five_blogs 숫자로만, 블로그 이름을 붙여 한다.
아래 JSON 은 오늘 계산한 숫자다. 숫자는 이 JSON 것만 쓰고 새로 만들지 않는다. 결론마다 표본(글 수·클릭 수·일수)을 붙이고, 클릭 30회 미만이면 방향만 말한다(hold).

판단 기준(강의 노트):
{alphanam}

{fixed}

할 일
1. headline: 목표 대비 지금 상태와 가장 큰 막힘 한 문장(숫자 포함).
1-1. blogs: five_blogs 의 블로그마다 한 줄 — 막힌 곳과 다음에 볼 것(20~40자 — 방문자·수익 숫자는 따로 붙으니 되풀이하지 않는다). 미승인 블로그는 방문자 쪽만 말한다.
2. items(최대 3): 수익을 막거나 키우는 것 — title(30자 이내)·evidence(2문장, 숫자)·sample·hold(표본 부족이면 true).
3. guidance(최대 5줄): **다음 글 쓰는 법 제안** — 운영자가 승인하면 작성 봇 지시문에 들어간다. 제목·첫 문단·소제목·어떤 질문부터 답할지 같은 쓰는 각도만.
   키워드 고르기·건수·사실 규칙·법 규칙을 바꾸는 말은 쓰지 않는다. 각 줄 끝에 근거 숫자를 괄호로. 근거가 약하면 줄을 만들지 않는다(빈 배열 가능).
4. proposals(최대 2): 위 '바꿀 수 없는 것'을 건드리는 큰 변경 제안 — title·why(숫자)·sample. 없으면 빈 배열.
쉬운 한국어, 내부 약어·도구 이름 금지(판다랭크는 써도 됨).

출력은 JSON 하나만: {{"headline":"","blogs":{{"blog-a":"","blog-b":"","blog-c":"","blog-d":"","blog-e":""}},"items":[{{"title":"","evidence":"","sample":"","hold":false}}],"guidance":[""],"proposals":[{{"title":"","why":"","sample":""}}]}}

데이터
{data}
"""

RETRO = """너는 네이버 블로그 blog-a 의 애드포스트 수익 코치다. 1차 목표 하루 1만 원. 지난 {span}을 회고한다.
아래 JSON(이번 기간·그 전 기간 숫자, 매일 코치가 낸 판단과 '쓰는 법', 그 기간 코드·규칙 변경 기록)만 근거로, 숫자를 새로 만들지 않는다.
판단 기준(강의 노트): {alphanam}

{fixed}

출력은 JSON 하나만: {{"summary":"목표 대비 결과 한두 문장(숫자)","worked":["효과 있던 것 — 숫자"],"didnt":["안 된 것·이유 — 숫자"],"next":["다음 {span} 할 것 — 바꿀 수 없는 것은 '결정 필요'로 표시"]}}
각 배열 최대 3개. 표본이 작으면 그렇다고 쓴다.

데이터
{data}
"""


# ---------------------------------------------------------------- 숫자

def dkey(d: date) -> str:
    return f"{d:%Y.%m.%d}"


def window(rev: dict, end: date, days: int) -> dict:
    """end 포함 days 일 합계(값 있는 날만)."""
    rows = [rev[k] for i in range(days) if (k := dkey(end - timedelta(days=i))) in rev]
    s = {k: sum(r[k] for r in rows) for k in ("revenue", "clicks", "impressions")}
    s["days"] = len(rows)
    s["avg"] = round(s["revenue"] / len(rows)) if rows else 0
    s["rpm"] = round(s["revenue"] / s["impressions"] * 1000) if s["impressions"] else 0
    s["ctr"] = round(s["clicks"] / s["impressions"] * 100, 2) if s["impressions"] else 0
    s["cpc"] = round(s["revenue"] / s["clicks"]) if s["clicks"] else 0
    return s


def per_post(rev: dict, st: dict, since: date, until: date) -> dict[str, dict]:
    """log_no → 기간 안 정확 클릭 수(기여도 × 그날 클릭, 정수)·광고 노출·추정 수익(클릭 × 그날 평균 단가)·날짜별 노출."""
    out: dict[str, dict] = defaultdict(lambda: {"title": "", "clk": 0, "imp": 0.0, "rev": 0.0, "by_day": {}})
    for d, s in st.items():
        if not (since.isoformat() <= d <= until.isoformat()) or not (v := rev.get(d.replace("-", "."))):
            continue
        cpc = v["revenue"] / v["clicks"] if v["clicks"] else 0
        for x in s["click"]:
            p = out[x["contentId"].rsplit("/", 1)[1]]
            c = round(x["click"] * v["clicks"])
            p["clk"] += c
            p["rev"] += c * cpc
            p["title"] = x["title"]
        for x in s["impression"]:
            p = out[x["contentId"].rsplit("/", 1)[1]]
            n = x["impression"] * v["impressions"]
            p["imp"] += n
            p["by_day"][d] = n
            p["title"] = x["title"]
    return dict(out)


def ledger() -> list[dict]:
    rows = []
    if aa.LEDGER.exists():
        for line in aa.LEDGER.read_text(encoding="utf-8").splitlines():
            try:
                rows.append(json.loads(line))
            except ValueError:
                continue
    return rows


def trait(row: dict) -> dict:
    return {k: row.get(k) for k in ("keyword", "pandarank_rank", "kind", "slot", "topic", "body_chars", "flow")}


def cohorts(rows: list[dict], posts: dict, rev: dict, st: dict, today: date) -> dict:
    """발행 7일이 지난 최근 35일 정보글 — 발행 뒤 7일 광고 노출·정확 클릭·추정 수익을 묶음별로. 장부에 log_no 가 없어 제목으로 잇는다.
    posts 는 그 기간 전체(40일)를 덮어야 한다 — 28일만 보면 앞쪽 글이 못 이어져 0으로 섞인다(Codex 리뷰). 못 이은 글 수는 '이름 못 찾음'으로 따로."""
    by_title = {aa._norm(p["title"]): (n, p) for n, p in posts.items()}
    groups: dict[str, list] = defaultdict(list)
    for r in rows:
        if r.get("line") != "adpost" or r.get("draft"):
            continue
        try:
            pub = datetime.fromisoformat(r.get("scheduled_at") or r["ts"]).date()
        except (ValueError, KeyError):
            continue
        if not (today - timedelta(days=35) <= pub <= today - timedelta(days=8)):
            continue
        n, _ = by_title.get(aa._norm(r["title"]), (None, None))
        if not n:
            groups["(광고 기록에서 이름 못 찾음 — 노출 0 이거나 제목이 다름)"].append((0.0, 0, 0.0))
            continue
        p7 = per_post(rev, st, pub, pub + timedelta(days=6)).get(n, {"clk": 0, "imp": 0.0, "rev": 0.0})
        rec = (p7["imp"], p7["clk"], p7["rev"])
        groups["전체"].append(rec)
        groups["구매 의도 키워드" if r.get("slot") == "buy" else "그 밖(또는 분류 전)"].append(rec)
        groups[f"{r.get('kind') or '유형 없음'}"].append(rec)
    out = {}
    for g, recs in groups.items():
        imp, clk, rv = (sum(x[i] for x in recs) for i in range(3))
        out[g] = {"글": len(recs), "7일 광고노출 합": round(imp), "7일 클릭": clk, "7일 추정수익": round(rv),
                  "글당 7일 수익": round(rv / len(recs)), "1천노출당": round(rv / imp * 1000) if imp else 0}
    return out


DASH = HERE / "web" / "data" / "naver-blog.json"   # build.py 가 5분마다 쓰는 대시보드 자료 — 블로그별 목표(goals, 8개)를 그대로 쓴다


def five_blogs() -> dict | None:
    """블로그별 목표 현황(build.goal_row, NBLOG-413). 못 읽으면 None — 코치는 blog-a 만으로 계속."""
    try:
        return json.loads(DASH.read_text(encoding="utf-8")).get("goals")
    except (OSError, ValueError):
        return None


def build(today: date) -> dict:
    rev = json.loads(aa.REVENUE.read_text(encoding="utf-8"))
    st = aa.stored()
    y = today - timedelta(days=1)
    w1, w7, w28 = window(rev, y, 1), window(rev, y, 7), window(rev, y, 28)
    rows = ledger()
    by_title = {aa._norm(r.get("title", "")): r for r in rows}
    posts = per_post(rev, st, y - timedelta(days=27), y)
    ranked = [dict(log_no=n, title=p["title"][:50], clicks=p["clk"], ad_imps=round(p["imp"]), est_rev=round(p["rev"]),
                   rpm=round(p["rev"] / p["imp"] * 1000) if p["imp"] else 0, **trait(by_title.get(aa._norm(p["title"]), {})))
              for n, p in posts.items() if p["imp"] >= 100]
    ranked.sort(key=lambda x: -x["rpm"])
    post_by_title = {aa._norm(p["title"]): p for p in posts.values()}
    new = []
    for r in rows:
        when = r.get("scheduled_at") or r.get("ts", "")
        if r.get("line") == "adpost" and not r.get("draft") and when >= (today - timedelta(days=7)).isoformat():
            p = post_by_title.get(aa._norm(r["title"]), {"imp": 0, "clk": 0})
            new.append(dict(title=r["title"][:50], published=when[:16], ad_imps=round(p["imp"]), clicks=p["clk"], **trait(r)))
    areas = defaultdict(lambda: [0, 0, 0])
    for i in range(28):
        for k, a in ((rev.get(dkey(y - timedelta(days=i))) or {}).get("areas") or {}).items():
            areas[k][0] += a["impressions"]
            areas[k][1] += a["clicks"]
            areas[k][2] += a["revenue"]
    fl = floor_check.latest()
    floor = None if not fl else {"week": fl["week"], "posts": fl["n_posts"], "views_prev_week": fl["floor_views_prev"], "views": fl["floor_views"],
                                 "checks": [{k: c.get(k) for k in ("title", "query", "prev", "views", "pos", "verdict", "monthly", "comp", "rewrite")} for c in fl["checks"]]}
    return {
        "goal": {"target": TARGET, "yesterday": w1["revenue"], "yesterday_date": y.isoformat(), "avg7": w7["avg"], "avg28": w28["avg"],
                 "pct7": round(w7["avg"] / TARGET * 100, 1), "clicks_per_day7": round(w7["clicks"] / max(w7["days"], 1), 1),
                 "clicks_needed": round(TARGET / w28["cpc"]) if w28["cpc"] else None,
                 "ad_imps_needed": round(TARGET / w28["rpm"] * 1000) if w28["rpm"] else None},
        "window7": w7, "window28": w28,
        "areas28": {k: {"노출": v[0], "클릭": v[1], "수익": v[2]} for k, v in areas.items()},
        "top_rpm28": ranked[:8], "low_rpm28": [r for r in reversed(ranked) if r["ad_imps"] >= 150][:5],
        "five_blogs": five_blogs(),
        "new_posts7": new, "cohorts_7day": cohorts(rows, per_post(rev, st, today - timedelta(days=40), y), rev, st, today), "floor_weekly": floor,
    }


# ---------------------------------------------------------------- 판단·적용

def ask(prompt: str) -> dict | None:
    return json_value(call_claude(prompt), "{")


def daily(data: dict) -> dict | None:
    got = ask(PROMPT.format(alphanam=ALPHANAM, fixed=FIXED, data=json.dumps(data, ensure_ascii=False)))
    try:
        items = [i for i in got["items"][:3] if isinstance(i.get("title"), str) and i["title"]]
        blogs = {k: str(v) for k, v in (got.get("blogs") or {}).items() if k in config.BLOGS and str(v).strip()}
        return {"headline": str(got.get("headline") or ""), "blogs": blogs, "items": items,
                "guidance": [str(g) for g in (got.get("guidance") or []) if str(g).strip()][:5],
                "proposals": [p for p in (got.get("proposals") or []) if isinstance(p, dict) and p.get("title")][:2]}
    except (TypeError, KeyError, AttributeError):
        return None


def history(since: date, until: date) -> list[dict]:
    if not HISTORY.exists():
        return []
    out = []
    for line in HISTORY.read_text(encoding="utf-8").splitlines():
        try:
            h = json.loads(line)
        except ValueError:
            continue
        if since.isoformat() <= h.get("date", "") <= until.isoformat() and h.get("kind") == "daily":
            out.append({k: h.get(k) for k in ("date", "headline", "guidance", "proposals")})
    return out


def git_changes(since: date, until: date) -> list[str]:
    try:
        out = subprocess.run(["git", "-C", str(REPO), "log", f"--since={since}", f"--until={until + timedelta(days=1)}", "--date=short",
                              "--pretty=%ad %s", "--", "scripts/naver-blog", "scripts/dashboard"],
                             capture_output=True, text=True, timeout=20).stdout
        return out.splitlines()[:40]
    except Exception:
        return []


def retro_span(today: date, kind: str) -> tuple[date, date, date, date]:
    """(이번 시작, 이번 끝, 그 전 시작, 그 전 끝) — week = 지난 월~일, month = 지난달."""
    if kind == "week":
        end = today - timedelta(days=today.weekday() + 1)
        start = end - timedelta(days=6)
        return start, end, start - timedelta(days=7), start - timedelta(days=1)
    end = today.replace(day=1) - timedelta(days=1)
    start = end.replace(day=1)
    pend = start - timedelta(days=1)
    return start, end, pend.replace(day=1), pend


def retro(today: date, kind: str) -> dict | None:
    start, end, pstart, pend = retro_span(today, kind)
    rev = json.loads(aa.REVENUE.read_text(encoding="utf-8"))
    cur, prev = window(rev, end, (end - start).days + 1), window(rev, pend, (pend - pstart).days + 1)
    data = {"기간": f"{start}~{end}", "이번": cur, "그 전": prev, "목표": TARGET, "매일 코치 판단": history(start, end),
            "코드·규칙 변경": git_changes(start, end), "하방(최근 주간 점검)": (floor_check.latest() or {}).get("checks")}
    span = "한 주" if kind == "week" else "한 달"
    got = ask(RETRO.format(span=span, alphanam=ALPHANAM, fixed=FIXED, data=json.dumps(data, ensure_ascii=False)))
    if not isinstance(got, dict) or not got.get("summary"):
        return None
    return {"kind": kind, "period": f"{start}~{end}", "avg": cur["avg"], "prev_avg": prev["avg"],
            **{k: got.get(k) if k == "summary" else [str(x) for x in (got.get(k) or [])][:3] for k in ("summary", "worked", "didnt", "next")}}


def tag_of(generated_at: str) -> str:
    """제안 번호 앞머리 — '2026-11-12T08:30' → '11/12'."""
    return f"{int(generated_at[5:7])}/{generated_at[8:10]}"


def zero_blogs(out: dict) -> list[str]:
    """승인 블로그 중 어제 광고 노출부터 0인 곳(고장) — 노출 있는데 클릭 0 이라 0원은 정상이라 뺀다(NBLOG-583, 12/03 blog-b 노출 119·클릭 0).
    집계 전(None)은 빼고. 현황 요약은 HUB Insights 만(OPS-725, 옛 OPS-705 디스코드)."""
    return [r["blog"] for r in (out.get("five") or {}).get("rows") or [] if r.get("approved") and r.get("won1") == 0 and r.get("imp1") == 0]


def past(today: date, days: int = 30) -> list[dict]:
    """지난 매일 판단(최근 것 먼저, 날짜당 마지막 1건) — HUB Insights '지난 코치 기록'(OPS-705)."""
    by = {h["date"]: h for h in history(today - timedelta(days=days), today - timedelta(days=1))}
    return [by[k] for k in sorted(by, reverse=True)]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-send", action="store_true", help="0원 알림 안 보냄(점검용)")
    ap.add_argument("--retro", choices=["week", "month"], help="회고를 지금 강제로(평소엔 월요일·1일 자동)")
    a = ap.parse_args()
    now = datetime.now().astimezone()
    today = now.date()
    data = build(today)
    judged = daily(data)
    if not judged:
        print("코치 판단 실패 — 어제 것 유지", file=sys.stderr)
        return 1
    try:
        old = json.loads(OUT.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        old = {}
    out = {"generated_at": now.isoformat(timespec="seconds"), "goal": data["goal"], "floor": data["floor_weekly"], "five": data["five_blogs"],
           **judged, "retro": old.get("retro") or {}, "past": past(today)}
    kinds = ([a.retro] if a.retro else []) + (["week"] if today.weekday() == 0 and a.retro != "week" else []) \
        + (["month"] if today.day == 1 and a.retro != "month" else [])
    HISTORY.parent.mkdir(parents=True, exist_ok=True)
    for k in kinds:
        r = retro(today, k)
        if r:
            out["retro"][k] = {**r, "generated_at": out["generated_at"]}
            with HISTORY.open("a", encoding="utf-8") as f:
                f.write(json.dumps({"date": today.isoformat(), **out["retro"][k]}, ensure_ascii=False) + "\n")
        else:
            print(f"{k} 회고 실패", file=sys.stderr)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    tmp = OUT.with_suffix(".tmp")
    tmp.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(OUT)
    with HISTORY.open("a", encoding="utf-8") as f:
        f.write(json.dumps({"date": today.isoformat(), "kind": "daily", "goal": out["goal"], **judged}, ensure_ascii=False) + "\n")
    if zero_blogs(out) and not a.no_send:   # 0원만 즉시(고장 의심) — 요약은 알림 아님(사용자 2026-12-03)
        alerts.alert_feed.emit("error", "애드포스트", f"어제 광고 노출 0 — {' · '.join(zero_blogs(out))}", "dash-alerts")
    print(f"코치 {today}: 개선점 {len(out['items'])} · 쓰는 법 {len(out['guidance'])} · 제안 {len(out['proposals'])} · 회고 {kinds or '-'} → {OUT}")
    return 0


def selftest():
    rev = {"2026.11.09": {"revenue": 600, "clicks": 2, "impressions": 400}, "2026.11.10": {"revenue": 100, "clicks": 1, "impressions": 200}}
    w = window(rev, date(2026, 11, 10), 7)
    assert (w["revenue"], w["days"], w["avg"], w["rpm"], w["cpc"]) == (700, 2, 350, 1167, 233), w
    st = {"2026-11-09": {"click": [{"contentId": "x/1", "title": "a", "click": 0.5}, {"contentId": "x/2", "title": "b", "click": 0.5}],
                         "impression": [{"contentId": "x/1", "title": "a", "impression": 0.25}]},
          "2026-11-10": {"click": [{"contentId": "x/1", "title": "a", "click": 1.0}], "impression": []}}
    p = per_post(rev, st, date(2026, 11, 1), date(2026, 11, 10))
    assert p["1"]["clk"] == 2 and p["1"]["rev"] == 400 and p["1"]["imp"] == 100 and p["2"]["clk"] == 1, p
    assert retro_span(date(2026, 11, 16), "week") == (date(2026, 11, 9), date(2026, 11, 15), date(2026, 11, 2), date(2026, 11, 8))
    assert retro_span(date(2026, 12, 1), "month") == (date(2026, 11, 1), date(2026, 11, 30), date(2026, 10, 1), date(2026, 10, 31))
    out = {"generated_at": "2026-11-12T08:30:00+09:00", "goal": {"yesterday_date": "2026-11-11", "yesterday": 1200, "avg7": 900, "pct7": 9.0},
           "headline": "h", "items": [{"title": "t", "hold": True}], "guidance": ["g1"], "proposals": [{"title": "p"}],
           "retro": {"week": {"period": "a~b", "summary": "s", "generated_at": "2026-11-12T08:30:00+09:00"},
                     "month": {"period": "c~d", "summary": "old", "generated_at": "2026-11-01T08:30:00+09:00"}}}
    assert zero_blogs(out) == []
    out["five"] = {"rows": [{"blog": "blog-a", "uv1": 500, "won1": 0, "imp1": 0, "approved": True},
                            {"blog": "blog-b", "uv1": 111, "won1": 0, "imp1": 119, "approved": True},   # 노출 있고 클릭 0 — 정상 0원(NBLOG-583)
                            {"blog": "blog-d", "uv1": 300, "won1": None, "approved": True},   # 집계 전 — 0원 아님
                            {"blog": "blog-g", "uv1": None, "won1": 0, "approved": False}]}
    assert zero_blogs(out) == ["blog-a"]
    print("coach selftest ok")


if __name__ == "__main__":
    if sys.argv[1:] == ["--selftest"]:
        selftest()
    else:
        sys.exit(main())
