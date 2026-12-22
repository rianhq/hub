"""refresh.py 검수 발행 없음(NBLOG-696 — 옛 NBLOG-607 분기 지움)·어드바이저 조회(NBLOG-621) 분기 점검 — 소켓·하위 프로세스 없이 요청 바이트를 넣고 답을 읽는다. python3 scripts/dashboard/test_refresh_review.py → ok"""
import io
import json
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent))
import refresh as rf

tmp = Path(tempfile.mkdtemp())
rf.OUT = tmp / "naver-blog.json"
rf.OUT.write_text(json.dumps({"blogs": [{"id": "blog-d"}, {"id": "blog-a"}]}))
last = [b""]
calls, out = [], {"stdout": '{"ok": true, "msg": "승인: x"}\n', "stderr": "", "returncode": 0}


def fake_run(argv, **k):
    calls.append((argv, k))
    return SimpleNamespace(**out)


rf.subprocess.run = fake_run


def ask(body, blog="blog-d", origin="https://hub.example.com", ctype="application/json", raw=None, first=None):
    b = raw if raw is not None else json.dumps(body).encode()
    hd = (f"Origin: {origin}\r\n" if origin else "") + (f"Content-Type: {ctype}\r\n" if ctype else "")
    req = (first or f"POST /api/refresh?review={blog} HTTP/1.1\r\n").encode() + f"Host: x\r\n{hd}Content-Length: {len(b)}\r\n\r\n".encode() + b
    sin, sout = SimpleNamespace(buffer=io.BytesIO(req)), SimpleNamespace(buffer=io.BytesIO(), flush=lambda: None)
    keep = sys.stdin, sys.stdout
    sys.stdin, sys.stdout = sin, sout
    try:
        rf.main()
    finally:
        sys.stdin, sys.stdout = keep
    last[0] = sout.buffer.getvalue()
    return json.loads(sout.buffer.getvalue().split(b"\r\n\r\n", 1)[1])


# HUB 에서 발행 경로 없음(NBLOG-696, 사용자 결정 2026-12-16) — 옛 검수 발행 요청(?review=)은 승인 손 도구·발행 회차를 안 부른다
src = Path(rf.__file__).read_text(encoding="utf-8")
assert "tools.approve" not in src and "--approved" not in src and "review_act" not in src, "refresh.py 에 승인·발행 길이 다시 생김"
for body in [{"do": "list"}, {"do": "now", "name": "2026-12-10_01_search"}, {"do": "at", "name": "a1", "at": "14:30"}, {"do": "cancel", "name": "a1"}]:
    calls[:] = []
    ask(body)
    assert not any("tools.approve" in a or "runner.auto" in a for a, _ in calls), calls
# 다른 분기 그대로 — GET 은 405
assert ask({}, first="GET /api/refresh HTTP/1.1\r\n") == {"ok": False}
calls[:] = []

# 어드바이저 조회(?ca=, NBLOG-621) — 막음·값 꼴. 통과한 것만 advisor_api 로, 한도 넘김(err rate)은 HTTP 429
today = rf.datetime.now(rf.KST).date()
y, mon = (today - rf.timedelta(days=1)).isoformat(), today - rf.timedelta(days=today.weekday() + 7)
ok = {"interval": "day", "date": y, "gender": "m", "age": "07"}


def ca(body, k="list", **kw):
    return ask(body, first=f"POST /api/refresh?ca={k} HTTP/1.1\r\n", **kw)


calls[:] = []
for kw, msg in [({"origin": None}, "origin"), ({"ctype": "text/plain"}, "origin"), ({"raw": b"x" * 2049}, "size"), ({"raw": b"{"}, "json")]:
    assert ca(ok, **kw) == {"ok": False, "msg": msg}, (kw, msg)
for body, msg in [({**ok, "interval": "hour"}, "interval"), ({**ok, "interval": ["day"]}, "interval"), ({**ok, "date": "2026-13-01"}, "date"),
                  ({**ok, "date": today.isoformat()}, "date"), ({**ok, "date": "2020-01-01"}, "date"), ({**ok, "date": 1}, "date"),
                  ({**ok, "interval": "week", "date": (mon + rf.timedelta(days=1)).isoformat()}, "date"),
                  ({**ok, "interval": "week", "date": (mon + rf.timedelta(days=7)).isoformat()}, "date"),   # 이번 주 = 안 끝남
                  ({**ok, "interval": "month", "date": "2026-11-02"}, "date"), ({**ok, "gender": "x"}, "gender"), ({**ok, "age": "12"}, "age"),
                  ({**ok, "age": 7}, "age"), ({**ok, "force": "yes"}, "force"), ({**ok, "category": "a,b"}, "category"), ({**ok, "category": "x" * 31}, "category")]:
    assert ca(body) == {"ok": False, "err": "bad", "msg": msg}, (body, msg)
for body in [{**ok, "keyword": ""}, {**ok, "keyword": "x" * 41}, {**ok, "keyword": "a\nb"}, {**ok, "keyword": ["a"]}, ok]:
    assert ca(body, k="detail") == {"ok": False, "err": "bad", "msg": "keyword"}, body
calls[:] = []
out.update(stdout='{"ok": true, "rows": []}\n', stderr="", returncode=0)
assert ca({**ok, "junk": 1}) == {"ok": True, "rows": []}
(a, k), = calls
assert a[1:] == ["-m", "common.advisor_api", "--hub", "list"] and k["cwd"] == rf.NAVER and json.loads(k["input"]) == {**ok, "force": False}, (a, k)
calls[:] = []
ca({"interval": "week", "date": mon.isoformat(), "keyword": " 싼타페 ", "force": True}, k="detail")
assert json.loads(calls[0][1]["input"]) == {"interval": "week", "date": mon.isoformat(), "force": True, "keyword": "싼타페"}
out.update(stdout='{"ok": false, "err": "rate", "msg": "많음"}\n')
assert ca(ok)["err"] == "rate" and last[0].startswith(b"HTTP/1.1 429 Too Many Requests"), last[0][:40]
print("ok")
