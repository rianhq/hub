"""benchmark.archive 점검(NBLOG-599) — 바깥 접속 없음, 임시 폴더.
python3 scripts/dashboard/test_benchmark_archive.py"""
import json
import os
import tempfile
import time
import urllib.error
from datetime import datetime
from pathlib import Path

import benchmark as bm

BODY = '<div class="se-component se-text"><p class="se-text-paragraph">본문 한 줄</p></div>'
BLOCKED = "<html>잠시 후 다시 시도해 주세요</html>"   # 200 인데 본문 없음 — 차단 화면일 수 있음


class Clock(datetime):
    day = "2026-12-09"

    @classmethod
    def now(cls, tz=None):
        return datetime.fromisoformat(cls.day + "T10:00:00+09:00")


def lines():
    out = []
    for x in bm.ARCHIVE.read_bytes().split(b"\n"):
        try:
            out.append(json.loads(x.decode()))
        except ValueError:   # 일부러 자른 줄
            pass
    return out


def main():
    calls = []

    def fake_get(url, ref=None):
        calls.append(url)
        if "logNo=3" in url:
            raise urllib.error.HTTPError(url, 404, "gone", {}, None)
        if "logNo=4" in url:
            raise TimeoutError()
        if "logNo=6" in url:
            return BLOCKED
        return BODY

    bm.get, bm.GAP, bm.datetime = fake_get, 0, Clock
    with tempfile.TemporaryDirectory() as d:
        bm.ARCHIVE = Path(d) / "a.jsonl"
        u = [f"https://blog.naver.com/b{k}/{k}" for k in range(1, 7)]
        rows = [{"date": "2026-12-01", "items": [{"url": u[0], "blog": "b1", "title": "t1"}, {"url": u[2], "blog": "b3"}]},
                {"date": "2026-12-03", "items": [{"url": u[1], "blog": "b2"}, {"url": u[3], "blog": "b4"}]},
                {"date": "2026-12-02", "items": [{"url": u[4], "blog": "b5"}]},
                {"date": "2026-12-04", "items": [{"url": u[0], "blog": "b1"}]}]   # b1 은 12/01 처음, 12/04 마지막
        cache = {u[1]: [{"k": "img", "n": 1}]}   # 이번 회차에 이미 받은 본문 — 다시 안 받음
        # 상한 2: 캐시 b2(접속 없음) → 마지막 날이 최근인 순 b1(12/04)·b4(12/03, 일시 오류 → 건너뜀)
        assert bm.archive(rows, cache, limit=2) == 2
        got = lines()
        assert [g["url"] for g in got] == [u[1], u[0]], got
        assert got[0]["blocks"] == [{"k": "img", "n": 1}] and got[1]["blocks"][0]["t"] == "본문 한 줄" and got[1]["date"] == "2026-12-01"
        assert not any("b2" in c for c in calls), calls
        calls.clear()
        assert bm.archive(rows, {}, limit=10) == 1   # b5 본문 · b3 404(지워진 글) · b4 또 일시 오류
        st = {g["url"]: g for g in lines()}
        assert st[u[2]]["blocks"] is None and st[u[2]]["gone"] and st[u[4]]["blocks"] and u[3] not in st
        calls.clear()
        assert bm.archive(rows, {}, limit=10) == 0 and len(calls) == 1   # 지워진 글 다시 안 읽음, 일시 오류 글만 다시

        # 200 인데 본문 없음(차단 화면) — 같은 날 여러 번은 1번으로, 서로 다른 날 MISSES 번이어야 그만
        rows6 = rows + [{"date": "2026-12-05", "items": [{"url": u[5], "blog": "b6"}]}]
        for day in ["2026-12-09", "2026-12-09", "2026-12-10", "2026-12-11"]:
            Clock.day = day
            calls.clear()
            bm.archive(rows6, {}, limit=10)
            assert any("logNo=6" in c for c in calls), day
        calls.clear()
        bm.archive(rows6, {}, limit=10)
        assert not any("logNo=6" in c for c in calls)
        assert [g for g in lines() if g["url"] == u[5] and g["blocks"]] == []
        # 그래도 이번 회차가 본문을 받아 왔으면(캐시) 적는다 — 404 로 지운 글도 같음
        assert bm.archive(rows6, {u[5]: [{"k": "text"}], u[2]: [{"k": "text"}]}, limit=0) == 2
        assert bm.archive(rows6, {u[5]: [{"k": "text"}]}, limit=0) == 0
        Clock.day = "2026-12-09"

        # 끝줄이 잘려도(쓰다 끊김 — 한글 글자 중간 포함) 다음 회차가 이어서 쓴다 — 깨진 줄은 건너뜀
        with bm.ARCHIVE.open("ab") as f:
            f.write('{"url": "https://blog.naver.com/x/1", "title": "본'.encode()[:-1])
        rows7 = [{"date": "2026-12-06", "items": [{"url": "https://blog.naver.com/b7/7", "blog": "b7"}]}]
        assert bm.archive(rows7, {}, limit=10) == 1
        ok = [x for x in lines() if x["url"] == "https://blog.naver.com/b7/7"]
        assert len(ok) == 1 and ok[0]["blocks"]

        # 글 안 U+2028(줄 구분 문자)도 한 줄 — 다음 회차가 같은 글을 또 적지 않음
        u9 = "https://blog.naver.com/b9/9"
        rows9 = [{"date": "2026-12-07", "items": [{"url": u9, "blog": "b9", "title": "가\u2028나"}]}]
        assert bm.archive(rows9, {u9: [{"k": "text", "t": "다\u2029라"}]}) == 1
        assert bm.archive(rows9, {u9: [{"k": "text", "t": "다\u2029라"}]}) == 0

        # 동시 두 회차 — 같은 글은 한 번만 받는다(잠금)
        def slow_get(url, ref=None):
            time.sleep(0.2)
            calls.append(url)
            return BODY
        bm.get = slow_get
        rows8 = [{"date": "2026-12-07", "items": [{"url": "https://blog.naver.com/b8/8", "blog": "b8"}]}]
        calls.clear()
        kids = []
        for _ in range(3):
            pid = os.fork()
            if pid == 0:
                bm.archive(rows8, {}, limit=10)
                os._exit(0)
            kids.append(pid)
        for pid in kids:
            assert os.waitpid(pid, 0)[1] == 0
        assert sum(x["url"] == "https://blog.naver.com/b8/8" for x in lines()) == 1

        # 보관 블로그 대표 글 — 한 번만
        g = {"url": "https://blog.naver.com/s/9", "blocks": [{"k": "text"}], "posts": [{"logNo": 9, "titleWithInspectMessage": "보관", "addDate": 1796000000000}]}
        bm.archive_saved([({"id": "s", "topic": "경제"}, g)])
        bm.archive_saved([({"id": "s", "topic": "경제"}, g)])
        sv = [x for x in lines() if x.get("src") == "saved"]
        assert len(sv) == 1 and sv[0]["title"] == "보관" and sv[0]["category"] == "경제"

    # Daily TOP20 반복 표시(OPS-756) — 같은 글이면 핵심어가 바뀌어도, 다른 글이면 핵심어가 같을 때만 한 소재. 7일 밖은 안 셈
    it = lambda r, u, k: {"rank": r, "title": u, "url": u, "blog": "b", "keyword": k}
    rows = [{"date": "2026-12-01", "items": [it(1, "a", "코스트코")]},   # 12/09 기준 8일 전 — 안 셈
            {"date": "2026-12-03", "items": [it(4, "a", "코스트코")]},
            {"date": "2026-12-05", "items": [it(2, "a", "코스트코 추천")]},
            {"date": "2026-12-09", "items": [it(11, "c", "코스트코 추천"), it(3, "z", "딴 소재")]}]
    out = bm.daily(rows, ["2026-12-03", "2026-12-05", "2026-12-09"], {"b": "블로그"})
    assert [x["date"] for x in out] == ["2026-12-09", "2026-12-05", "2026-12-03"]
    c, z = sorted(out[0]["items"])[::-1]
    assert c[0] == 11 and c[3] == "블로그" and c[5] == 3 and c[6] == ["12/03 4위", "12/05 2위", "12/09 11위"], c
    assert z[0] == 3 and z[5] == 1
    assert out[2]["items"][0][5] == 2   # 12/03 기준 7일 = 11/27~12/03 → 12/01·12/03
    print("test_benchmark_archive ok")


if __name__ == "__main__":
    main()
