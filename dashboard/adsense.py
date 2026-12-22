"""애드센스 사이트 승인 상태 — 매일 조회 → dash 표시 + 승인·거절 디스코드 알림(OPS-658, 사용자 2026-11-09).

계정에 등록된 모든 사이트(wp-site.example.com·adsense-blog.example.com …)를 AdSense Management API v2(읽기 전용)로 읽어
`~/.local/share/dashboard/adsense_sites.json` 에 저장한다. platforms.py 가 이 파일을 읽어 칸으로 보여 준다.
상태가 바뀐 사이트가 있으면 alerts.send 로 디스코드에 보낸다(첫 조회는 기록만). 보내기 실패면 상태를 안 바꿔 다음 회차가 다시 보낸다.
토큰 = `~/.config/adsense/token.json`(refresh token, 600) + OAuth 클라이언트 `~/.config/google-ads/client_secret.json`.
"""
import json
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import alerts

KST = timezone(timedelta(hours=9))
STATE = Path.home() / ".local/share/dashboard/adsense_sites.json"
TOKEN = Path.home() / ".config/adsense/token.json"
CLIENT = Path.home() / ".config/google-ads/client_secret.json"
REAPPLY = Path.home() / ".local/share/wp-site/reapply.json"   # reapply.py 상태(OPS-669)
API = "https://adsense.googleapis.com/v2/"
# 사이트 상태(API v2 Site.State) → (표시, 칸 수준). 거절·정책 문제는 NEEDS_ATTENTION 으로 온다
LABEL = {"READY": ("승인", "ok"), "GETTING_READY": ("검토 중", "info"), "REQUIRES_REVIEW": ("검토 요청 전", "warn"),
         "NEEDS_ATTENTION": ("거절·조치 필요", "warn")}


def fetch() -> dict:
    c = json.loads(CLIENT.read_text())["installed"]
    rt = json.loads(TOKEN.read_text())["refresh_token"]
    body = urllib.parse.urlencode({"client_id": c["client_id"], "client_secret": c["client_secret"],
                                   "refresh_token": rt, "grant_type": "refresh_token"}).encode()
    at = json.load(urllib.request.urlopen("https://oauth2.googleapis.com/token", body, timeout=20))["access_token"]

    def get(path):
        req = urllib.request.Request(API + path, headers={"Authorization": f"Bearer {at}"})
        return json.load(urllib.request.urlopen(req, timeout=20))

    sites = []
    for a in get("accounts").get("accounts", []):
        sites += [{"domain": s["domain"], "state": s.get("state", "STATE_UNSPECIFIED")}
                  for s in get(f"{a['name']}/sites").get("sites", [])]
    return {"checked_at": datetime.now(KST).isoformat(timespec="seconds"), "sites": sorted(sites, key=lambda s: s["domain"])}


def changes(prev: dict | None, cur: dict) -> list[str]:
    """상태가 바뀐 사이트 알림 줄. 첫 조회(prev 없음)는 조용히 — 순수 함수, 자체 점검용."""
    if not prev:
        return []
    old = {s["domain"]: s["state"] for s in prev.get("sites", [])}
    out = []
    for s in cur["sites"]:
        was, now = old.get(s["domain"]), s["state"]
        if was == now or (s["domain"] == "wp-site.example.com" and now == "NEEDS_ATTENTION"):
            continue   # wp-site 거절은 reapply.py 가 사유 조회 후 사람을 호출한다(OPS-731)
        name = LABEL.get(now, (now, ""))[0]
        tag = "🎉 승인" if now == "READY" else "🔴 거절·조치 필요" if now == "NEEDS_ATTENTION" else "🔄 상태 바뀜"
        out.append(f"{tag} — 애드센스 {s['domain']}: {LABEL.get(was, (was or '새 사이트',))[0]} → {name}"
                   + ("\n   애드센스 → 사이트에서 사유 확인" if now == "NEEDS_ATTENTION" else ""))
    return out


def run():
    try:
        prev = json.loads(STATE.read_text())
    except (OSError, ValueError):
        prev = None
    cur = fetch()
    lines = changes(prev, cur)
    if lines and not alerts.send(lines):
        sys.exit("알림 보내기 실패 — 상태 저장 안 함(다음 회차에 다시)")
    STATE.parent.mkdir(parents=True, exist_ok=True)
    STATE.write_text(json.dumps(cur, ensure_ascii=False, indent=1))
    print(f"{cur['checked_at']} 애드센스 " + " · ".join(f"{s['domain']} {s['state']}" for s in cur["sites"])
          + (f" — 알림 {len(lines)}건" if lines else ""))
    if reapply_due(cur, datetime.now(KST)):
        # 거절 → 사유 확인 시도·사람 호출만. --submit 은 자동 호출하지 않는다(OPS-731).
        import subprocess
        REAPPLY.parent.mkdir(parents=True, exist_ok=True)
        subprocess.Popen(["python3", str(Path(__file__).resolve().parents[1] / "wp-site/reapply.py")],
                         stdout=open(REAPPLY.parent / "reapply.out", "a"), stderr=subprocess.STDOUT, start_new_session=True)
        print("wp-site 거절 — 사유 확인·사람 호출 시작")


def reapply_due(cur: dict, now: datetime) -> bool:
    """wp-site 거절 상태이고 마지막 사유 확인 알림이 20시간 넘었으면. 재신청은 하지 않는다."""
    if not any(s["domain"] == "wp-site.example.com" and s["state"] == "NEEDS_ATTENTION" for s in cur["sites"]):
        return False
    try:
        last = datetime.fromisoformat(json.loads(REAPPLY.read_text())["last_checked"])
    except (OSError, ValueError, KeyError):
        return True
    return now - last > timedelta(hours=20)


def selftest():
    p = {"sites": [{"domain": "a.com", "state": "GETTING_READY"}, {"domain": "b.com", "state": "GETTING_READY"}]}
    assert changes(None, p) == []
    assert changes(p, p) == []
    c = {"sites": [{"domain": "a.com", "state": "READY"}, {"domain": "b.com", "state": "NEEDS_ATTENTION"}]}
    got = changes(p, c)
    assert got[0].startswith("🎉 승인 — 애드센스 a.com: 검토 중 → 승인"), got
    assert got[1].startswith("🔴 거절·조치 필요 — 애드센스 b.com"), got
    assert changes(p, {"sites": [{"domain": "wp-site.example.com", "state": "NEEDS_ATTENTION"}]}) == []   # reapply.py 가 알림
    assert changes(p, {"sites": p["sites"] + [{"domain": "n.com", "state": "REQUIRES_REVIEW"}]})[0].startswith("🔄 상태 바뀜 — 애드센스 n.com: 새 사이트")
    from unittest.mock import patch
    now = datetime(2026, 12, 7, 12, tzinfo=KST)
    rejected = {"sites": [{"domain": "wp-site.example.com", "state": "NEEDS_ATTENTION"}]}
    with patch.object(Path, "read_text", return_value=json.dumps({"last_start": "2027-01-31T00:00:00+09:00"})):
        assert reapply_due(rejected, now)   # 옛 임시 정지 날짜가 사람 호출을 막지 않는다
    for hours, due in ((19, False), (21, True)):
        with patch.object(Path, "read_text", return_value=json.dumps({"last_checked": (now - timedelta(hours=hours)).isoformat()})):
            assert reapply_due(rejected, now) is due
    assert not reapply_due(p, now)
    print("adsense selftest ok")


if __name__ == "__main__":
    selftest() if "--selftest" in sys.argv else run()
