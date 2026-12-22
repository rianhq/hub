"""HUB Naver › Keyword Flow — 이슈 출발 선정기(naver-blog search.issue_select) 회차 기록 → web/data/issue-select.json (NBLOG-575·577).

선정기가 실제로 한 일(출처 → 이슈 → 검색어 → 탈락·순위 → 배정)을 그대로 옮긴다 — 화면용으로 다시 꾸미지 않는다(기획 9절 원칙).
가장 최근 날짜 파일의 마지막 회차 전체 + 그날 회차별 숫자만. 기록이 없으면 run = None.

    python3 scripts/dashboard/keyword_flow.py      # build.py 가 5분마다 부른다
"""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

SRC = Path.home() / ".local/share/naver-blog/monitoring/issue_select"
KST = timezone(timedelta(hours=9))


def build() -> dict:
    days = sorted(SRC.glob("????-??-??.jsonl")) if SRC.exists() else []
    out = {"generated_at": datetime.now(KST).isoformat(timespec="seconds"), "day": None, "runs": [], "run": None}
    if not days:
        return out
    recs = [json.loads(l) for l in days[-1].read_text(encoding="utf-8").splitlines() if l.strip()]
    if recs:
        out.update(day=days[-1].stem, runs=[{"ts": r["ts"], "counts": r["counts"], "errors": len(r.get("errors") or [])} for r in recs], run=recs[-1])
    return out


def main(data_dir: Path) -> None:
    p = data_dir / "issue-select.json"
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(build(), ensure_ascii=False), encoding="utf-8")
    tmp.replace(p)


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent / "web" / "data")
