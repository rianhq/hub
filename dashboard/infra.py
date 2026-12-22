"""hub.example.com Infra(OPS-657) — 흩어진 외부 API 사용량·한도를 data/infra.json 하나로.

build.py 가 5분마다 부른다. 서비스마다 따로 조회하고, 하나가 실패해도 그 칸에 오류만 남긴다.
새 키를 만들지 않는다 — 이 기기에 이미 있는 자격증명·내부 주소만 읽는다.
  Apify     schedule.example.com /api/course/budget (토큰은 host-b .env 에만 있다)
  Supabase  ~/.supabase/access-token (Management API)
  Claude    TeamClaude localhost:3456 (~/.config/teamclaude.json proxy.apiKey)
  Threads   ~/.config/threads-<계정>/token (Graph API threads_publishing_limit)
  기기      host-c·host-b·vultr = ssh 별칭(~/.ssh/config)으로 df·uptime, OCI = 이 기기(OPS-659)
서비스 추가 = 함수 하나 + SERVICES 한 줄.
"""
import json
import os
import re
import subprocess
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

from platforms import KST, ck, save

HOME = Path.home()
SUPABASE_REF = os.environ.get("SUPABASE_REF", "<project-ref>")   # 환경변수로 주입
SUPABASE_DB_MB = 500                      # 무료 플랜 DB 한도


def get(url, headers=None, data=None):
    req = urllib.request.Request(url, data=data, headers={"User-Agent": "hub-dashboard", **(headers or {})})
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read())


def kst(ts):
    """ISO 문자열·epoch ms → KST ISO(분 단위). 없으면 None."""
    if ts in (None, ""):
        return None
    t = datetime.fromtimestamp(ts / 1000, timezone.utc) if isinstance(ts, (int, float)) else datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
    return t.astimezone(KST).isoformat(timespec="minutes")


def row(label, used, limit, unit="", reset=None, note=""):
    return {"label": label, "used": used, "limit": limit, "unit": unit, "reset": reset, "note": note}


def level(used, limit):
    p = used / limit if limit else 0
    return "bad" if p >= 0.9 else "warn" if p >= 0.7 else "ok"


def apify():
    b = get("https://schedule.example.com/api/course/budget")
    return {"rows": [row("이번 달 사용", b["usedUsd"], b["maxUsd"], "$", kst(b["resetAt"]),
                         f"코스 검색 {b['searchesLeft']}회 남음 (예비 ${b['reserveUsd']} 제외)")]}


def supabase():
    h = {"Authorization": "Bearer " + (HOME / ".supabase/access-token").read_text().strip()}
    base = f"https://api.supabase.com/v1/projects/{SUPABASE_REF}"
    p = get(base, h)
    size = get(base + "/database/query", {**h, "Content-Type": "application/json"},
               json.dumps({"query": "select pg_database_size(current_database()) b"}).encode())[0]["b"]
    days = get(base + "/analytics/endpoints/usage.api-counts?interval=7day", h)["result"]
    rest = sum(d.get("total_rest_requests", 0) for d in days)
    return {"status": p["status"], "rows": [
        row("DB 크기", round(size / 2**20, 1), SUPABASE_DB_MB, "MB", note=f"프로젝트 {p['name']} · {p['region']}"),
        row("REST 요청 7일", rest, None, "회", note="7일 무활동이면 무료 프로젝트 일시정지")]}


def claude():
    key = json.loads((HOME / ".config/teamclaude.json").read_text())["proxy"]["apiKey"]
    s = get("http://localhost:3456/teamclaude/status", {"x-api-key": key})
    rows = []
    for a in s.get("accounts") or []:
        q, n = a.get("quota") or {}, len(rows)
        for k, name in (("unified5h", "5시간"), ("unified7d", "7일")):
            if q.get(k) is not None:
                rows.append(row(f"{a['name']} · {name}", round(q[k] * 100), 100, "%", kst(q.get(k + "Reset")),
                                "" if a.get("status") == "active" else f"상태 {a.get('status')}"))
        if len(rows) == n:   # 사용률을 아직 못 받은 계정도 줄은 보인다
            rows.append(row(a["name"], None, None, note=f"상태 {a.get('status')} · 사용률 기록 없음"))
    return {"rows": rows}


def threads():
    rows = []
    for d in sorted(HOME.glob(".config/threads-*/token")):
        acct = d.parent.name.removeprefix("threads-")
        x = get("https://graph.threads.net/v1.0/me/threads_publishing_limit?fields=quota_usage,config,reply_quota_usage,reply_config&access_token="
                + d.read_text().strip())["data"][0]
        rows.append(row(f"@{acct} · 게시", x["quota_usage"], x["config"]["quota_total"], "개", note="24시간 이동 창"))
        rows.append(row(f"@{acct} · 답글", x["reply_quota_usage"], x["reply_config"]["quota_total"], "개", note="24시간 이동 창"))
    return {"rows": rows}


# mac 은 APFS 라 / 는 시스템 볼륨뿐 — Data 볼륨 줄(마지막 줄)의 컨테이너 크기·남은 양을 쓴다. 리눅스는 / 한 줄.
HOST_CMD = "df -kP / /System/Volumes/Data 2>/dev/null | tail -1; uptime"


def parse_host(out):
    df, up = out.strip().splitlines()[-2:]
    f = df.split()
    size, avail = int(f[1]) * 1024, int(f[3]) * 1024
    days = re.search(r"up (\d+) day", up)
    load = re.search(r"load averages?: ([\d.]+)", up).group(1)
    return {"rows": [row("디스크", round((size - avail) / 1e9), round(size / 1e9), "GB",
                         note=f"남음 {round(avail / 1e9)}GB · 가동 {days.group(1) if days else 0}일 · 부하 {load}")]}


def host(alias):
    """ssh 별칭 → 서비스 함수. None = 이 기기(OCI). 접속 실패는 build() 가 '조회 실패' 칸으로 남긴다."""
    cmd = ["sh", "-c", HOST_CMD] if alias is None else ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=5", alias, HOST_CMD]

    def fn():
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=20)
        if r.returncode:
            raise RuntimeError(r.stderr.strip()[-150:] or f"exit {r.returncode}")
        return parse_host(r.stdout)
    return fn


SHARE_DIR = Path.home() / "prj/.files-share"   # files.example.com 공유 = 이 아래 상대 심링크(OPS-660, wiki static-serve)
SHARE_URL = "https://files.example.com/"


def shares(root=SHARE_DIR):
    """files.example.com 에 지금 열린 폴더. 켜고 끄기는 Claude 가 ~/srv/files/files-share 로(여기는 읽기만)."""
    out = []
    for d, dirs, files in os.walk(root):
        for name in dirs + files:
            p = Path(d) / name
            if p.is_symlink():
                rel = p.relative_to(root).as_posix()
                out.append({"path": rel, "url": SHARE_URL + rel + ("/" if p.is_dir() else ""),
                            "since": datetime.fromtimestamp(p.lstat().st_mtime, KST).isoformat(timespec="minutes"),
                            "ok": p.exists()})
        dirs[:] = [x for x in dirs if not (Path(d) / x).is_symlink()]
    return sorted(out, key=lambda x: x["path"])


def budget_rows(budgets, now):
    """OCI Budget 객체들 → 표 줄. 실제 비용/예산 — 70% 노랑, 90% 빨강(alerts.py 가 디스코드로)."""
    nxt = (now.replace(day=1) + timedelta(days=32)).replace(day=1, hour=9, minute=0, second=0, microsecond=0)  # 다음 달 1일 00:00 UTC
    return [row(f"이번 달 비용 · {b.display_name}", round(b.actual_spend or 0, 2), b.amount, "$", nxt.isoformat(timespec="minutes"),
                note=f"예상 ${round(b.forecasted_spend or 0, 2)} · OCI 기준 {kst(b.time_spend_computed.isoformat()) if b.time_spend_computed else '—'}")
            for b in budgets]


def oci_budget():
    """OCI 예산(OPS-670) — 이 서버의 ~/.oci 키로 Budget API 직접. 예전 host-b Gmail 릴레이(oci-budget-alert-relay) 대체."""
    import oci   # ~/.oci/venv(크론의 python) 에만 있다 — selftest 는 import 없이 돈다
    cfg = oci.config.from_file()
    client = oci.budget.BudgetClient(cfg, timeout=(5, 20))
    return {"rows": budget_rows(client.list_budgets(compartment_id=cfg["tenancy"], target_type="ALL").data, datetime.now(KST))}


# (id, 이름, 쓰는 곳, 관리 화면, 함수) — kind 가 host 인 줄은 화면 '기기' 표로 간다
HOSTS = [
    ("oci", "OCI", "블로그 크론·dash·Caddy (이 기기)", "", host(None)),
    ("host-b", "host-b", "launchd·cron 자동화 · 대시보드 9443", "", host("host-b")),
    ("host-c", "host-c", "로그인 Chrome 프로필(쿠팡·ChatGPT)", "", host("host-c")),
    ("vultr", "vultr", "wp-site 애드센스 사이트", "https://my.vultr.com/", host("vultr")),
]
SERVICES = [
    ("apify", "Apify", "schedule 장소 수집·코스 탭", "https://console.apify.com/billing", apify),
    ("supabase", "Supabase", "schedule 활동·사람 · app_admin", f"https://supabase.com/dashboard/project/{SUPABASE_REF}", supabase),
    ("claude", "Claude 계정", "블로그 자동 글·enrich·대시보드 제안", "https://claude.ai/settings/usage", claude),
    ("threads", "Threads API", "쿠팡 파트너스 게시·답장", "https://developers.facebook.com/apps", threads),
    ("oci-budget", "OCI 예산", "무료 한도 넘는 과금 감시 — 90% 넘으면 디스코드", "https://cloud.oracle.com/usage/budgets?region=ap-chuncheon-1", oci_budget),
]


def build(now: datetime) -> dict:
    services, checks = [], []
    for sid, name, used_by, console, fn, kind in [(*x, "host") for x in HOSTS] + [(*x, "api") for x in SERVICES]:
        s = {"id": sid, "name": name, "kind": kind, "used_by": used_by, "console": console, "fetched_at": now.isoformat(timespec="seconds")}
        try:
            s.update(fn())
        except Exception as e:  # noqa: BLE001 — 한 서비스 실패가 나머지를 막지 않게
            s.update(rows=[], error=f"{type(e).__name__}: {e}"[:200])
            checks.append(ck(f"infra-{sid}", name, "warn", "조회 실패", s["error"]))
        services.append(s)
        if s.get("status") and s["status"] != "ACTIVE_HEALTHY":
            checks.append(ck(f"infra-{sid}", name, "bad", s["status"], "프로젝트가 정상 상태가 아님 — 일시정지면 관리 화면에서 복원", "고장"))
        for r in s["rows"]:
            if sid != "claude" and r["limit"] and r["used"] is not None and level(r["used"], r["limit"]) != "ok":   # Claude 는 네이버 로그인 칸이 이미 알린다
                checks.append(ck(f"infra-{sid}", name, level(r["used"], r["limit"]), f"{r['used']}/{r['limit']}{r['unit']}", r["label"],
                                 "고장" if level(r["used"], r["limit"]) == "bad" else "할 일"))
    try:
        sh = shares()
    except OSError as e:
        sh = None
        checks.append(ck("infra-shares", "files.example.com 공유", "warn", "조회 실패", str(e)[:150]))
    return {"generated_at": now.isoformat(timespec="seconds"), "errors": [], "checks": checks, "services": services, "shares": sh}


def main(out_dir: Path):
    save(out_dir / "infra.json", build(datetime.now(KST)))


if __name__ == "__main__":
    import sys
    if "--selftest" in sys.argv:
        assert level(95, 100) == "bad" and level(70, 100) == "warn" and level(1, 250) == "ok" and level(5, 0) == "ok"
        assert kst(1794240000000).startswith("2026-11-") and kst("2026-11-25T23:59:59.999Z") == "2026-11-26T08:59+09:00"
        mac = "Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/a 488347692 1 378278740 4% /\n/dev/b 488347692 2 378278740 20% /System/Volumes/Data\n16:53 up 170 days, 17:20, 1 user, load averages: 2.37 2.56 2.66\n"
        lin = "/dev/vda2 23990796 9126236 13755940 40% /\n07:53:14 up 3:04, 1 user, load average: 0.00, 0.00, 0.00\n"
        assert parse_host(mac)["rows"][0] == row("디스크", 113, 500, "GB", note="남음 387GB · 가동 170일 · 부하 2.37"), parse_host(mac)
        assert parse_host(lin)["rows"][0]["note"] == "남음 14GB · 가동 0일 · 부하 0.00" and parse_host(lin)["rows"][0]["used"] == 10
        import tempfile
        with tempfile.TemporaryDirectory() as t:
            t = Path(t); (t / "prj/work/a").mkdir(parents=True); (t / "prj/x.html").write_text("")
            share = t / "prj/.files-share"; (share / "work").mkdir(parents=True)
            (share / "work/a").symlink_to("../../work/a"); (share / "x.html").symlink_to("../x.html"); (share / "gone").symlink_to("../nope")
            got = {x["path"]: x for x in shares(share)}
            assert list(got) == ["gone", "work/a", "x.html"], got
            assert got["work/a"]["url"] == SHARE_URL + "work/a/" and got["x.html"]["url"] == SHARE_URL + "x.html" and not got["gone"]["ok"]
        from types import SimpleNamespace as NS
        b = NS(display_name="g", amount=1.0, actual_spend=0.95, forecasted_spend=1.2, time_spend_computed=datetime(2026, 11, 18, 5, 33, tzinfo=timezone.utc))
        r = budget_rows([b], datetime(2026, 11, 30, 23, 0, tzinfo=KST))[0]
        assert (r["used"], r["limit"], r["unit"]) == (0.95, 1.0, "$") and level(r["used"], r["limit"]) == "bad" and r["reset"].startswith("2026-12-01"), r
        assert budget_rows([NS(**{**vars(b), "actual_spend": None, "time_spend_computed": None})], datetime(2026, 12, 15, tzinfo=KST))[0]["used"] == 0
        print("selftest ok")
    else:
        d = build(datetime.now(KST))
        print(json.dumps({**d, "services": [{k: v for k, v in s.items() if k != "rows"} | {"rows": len(s["rows"])} for s in d["services"]]}, ensure_ascii=False, indent=1))
