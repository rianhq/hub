// Naver › Keyword Flow — 이슈 출발 키워드 선정 시험 운영(NBLOG-575·577). data/issue-select.json = 선정기 마지막 회차 그대로(keyword_flow.py).
// 흐름(단계 건수 + 출처별 막대) · 블로그별 4건 카드 · 탈락 보드 · 원본 기록(접힘, 거르기). 글은 안 쓴다 — 후보·배정 결과만.
const KF_SRC = ["급상승", "뉴스", "트렌드", "계절 쇼핑", "우리 글 반응"];
const kfWon = v => v == null ? "-" : `${Math.round(v).toLocaleString("ko-KR")}원`;
const kfBlogC = b => (typeof AV !== "undefined" && AV[b]) || "var(--accent)";

async function kfMount(el) {
  let d;
  try { d = await (await fetch("data/issue-select.json", {cache: "no-store"})).json(); } catch (e) { d = null; }
  const r = d && d.run;
  if (!r) { el.innerHTML = `<div class="sec"><span class="st">Keyword Flow</span></div><div class="box"><div class="empty-li">아직 회차 없음 — 크론 search.issue_select(06:00 · 8~22시 매시)</div></div>`; return; }
  const c = r.counts, cands = r.cands;
  const t = r.ts.slice(11, 16);
  const head = `<div class="sec"><span class="st">Keyword Flow</span><span class="sm">시험 운영 — 글 안 씀 · ${esc(d.day)} ${t} 회차 · 오늘 ${d.runs.length}회 · 출처 기준값 7일 중앙 ${r.baseline.median7}회(${r.baseline.n}편, 첫 2주 모든 출처 같음) · ${at(d.generated_at, "확인")}</span></div>`;

  // 1) 흐름 — 단계 건수 한 줄 + 출처별 막대(배정 · 줄 세움 · 탈락), 굵기 = 건수
  const stage = [["출처", c.sources], ["이슈", c.issues], ["후보", c.cands], ["탈락", c.dropped], ["줄 세움", c.ranked], ["배정", c.picked]];
  const steps = stage.map(([n, v], i) => `<div class="kf-st${i === 3 ? " bad" : i === 5 ? " on" : ""}"><b class="mono">${v}</b><span>${n}</span></div>`).join('<span class="kf-ar">›</span>');
  const bySrc = KF_SRC.map(s => {
    const xs = cands.filter(x => x.source === s);
    const iss = r.issues.filter(i => i.source === s).length;
    return {s, iss, n: xs.length, pick: xs.filter(x => x.blog).length, drop: xs.filter(x => x.drop).length};
  });
  const mx = Math.max(1, ...bySrc.map(x => x.n));
  const bars = bySrc.map(x => `<div class="kf-src"><span class="kf-sn">${esc(x.s)} <span class="sm mono">이슈 ${x.iss}</span></span>
    <span class="kf-bar" style="width:${Math.max(4, 100 * x.n / mx)}%">${[["on", x.pick], ["mid", x.n - x.pick - x.drop], ["bad", x.drop]].map(([k, v]) => v ? `<i class="${k}" style="flex:${v}" title="${v}"></i>` : "").join("")}</span>
    <span class="sm mono">배정 ${x.pick} · 뒤로 ${x.n - x.pick - x.drop} · 탈락 ${x.drop}</span></div>`).join("");
  const srcErr = (r.errors || []).length ? `<div class="note">못 읽은 것: ${r.errors.map(esc).join(" · ")}</div>` : "";
  const flow = `<div class="box kf-flow"><div class="kf-steps">${steps}</div>${bars}
    <div class="kf-leg sm"><i class="on"></i>배정 <i class="mid"></i>줄 세움·안 뽑힘 <i class="bad"></i>금지 규칙 탈락</div></div>${srcErr}`;

  // 2) 블로그별 하루 카드 — 출발 이슈 · 다음 검색어 · 예상 수익
  const by = Object.fromEntries(cands.filter(x => x.blog).map(x => [x.kw, x]));
  const cards = Object.entries(r.picks).map(([b, kws]) => {
    const info = r.blogs[b] || {}, sum = kws.reduce((s, k) => s + (by[k] ? by[k].rev : 0), 0);
    return `<div class="box kf-card"><div class="kf-ch"><span class="av" style="background:${kfBlogC(b)}">${esc(b[0].toUpperCase())}</span><div><div class="bname">${esc(b)}</div>
      <div class="brole">${esc(info.topic || "주제 제한 없음")} · ${esc(info.form || "")}</div></div><span class="mono kf-sum">${kfWon(sum)}</span></div>
      ${kws.map(k => { const x = by[k] || {}; return `<div class="kf-pk"><div class="kf-kw">${esc(k)}${x.off_topic ? ' <span class="chip warn">주제 밖</span>' : ""}</div>
        <div class="sm">${esc(x.source)}·${esc(x.sub)} '${esc(x.issue_name)}' · ${esc(x.basis)} · ${esc(x.qtype)} · <span class="mono">${kfWon(x.rev)}</span></div></div>`; }).join("") || '<div class="empty-li">배정 없음</div>'}</div>`;
  }).join("");

  // 3) 탈락 보드 — 이유별 개수 + 목록(접힘)
  const reasons = Object.entries(r.drops || {});
  const board = reasons.length ? reasons.map(([why, n]) => `<details class="kf-dr"><summary><span>${esc(why)}</span><b class="mono">${n}</b></summary>
    <div class="kf-dl">${cands.filter(x => x.drop === why).map(x => `<span>${esc(x.kw)} <span class="sm">← ${esc(x.issue_name)}</span></span>`).join("")}</div></details>`).join("")
    : '<div class="empty-li">탈락 없음</div>';

  // 4) 원본 기록 — 후보 전부(접힘), 검색어·이슈·블로그로 거르기
  const rows = cands.slice().sort((a, b) => (a.rank || 1e9) - (b.rank || 1e9)).map(x => `<tr data-q="${esc([x.kw, x.issue_name, x.blog, x.drop, x.source].join(" ").toLowerCase())}">
    <td class="mono">${x.rank || "-"}</td><td class="l">${esc(x.kw)}</td><td class="l sm">${esc(x.source)}·${esc(x.sub)} '${esc(x.issue_name)}' #${x.nth}</td><td class="l sm">${esc(x.basis)}</td>
    <td class="l sm">${esc(x.topic)}·${esc(x.qtype)}</td><td class="mono">${x.p1 ?? "-"}</td><td class="mono">${x.monthly == null ? "-" : x.monthly.toLocaleString("ko-KR")}</td>
    <td class="mono">${x.views ?? "-"}</td><td class="mono">${x.wpv ?? "-"}</td><td class="mono">${kfWon(x.rev)}</td><td class="l">${x.blog ? esc(x.blog) + (x.off_topic ? " (주제 밖)" : "") : x.drop ? `<span class="down">${esc(x.drop)}</span>` : '<span class="sm">안 뽑힘</span>'}</td></tr>`).join("");
  const runs = d.runs.map(x => `${x.ts.slice(11, 16)} 이슈 ${x.counts.issues}·후보 ${x.counts.cands}·배정 ${x.counts.picked}${x.errors ? ` · 오류 ${x.errors}` : ""}`).join(" / ");
  const raw = `<details class="kf-raw"><summary>Raw Log <span class="sm">후보 ${cands.length}개 · 예상 수익 = 예상 조회 × 조회 1회당 수익(원) · 오늘 회차 ${esc(runs)}</span></summary>
    <div style="padding:8px 16px"><input class="kf-q" type="search" placeholder="검색어·이슈·블로그·탈락 이유로 거르기"></div>
    <div class="scroll"><table><thead><tr><th>순위</th><th class="l">검색어</th><th class="l">출발 이슈</th><th class="l">근거</th><th class="l">주제·질문</th><th>1페이지</th><th>월 검색량</th><th>예상 조회</th><th>원/조회</th><th>예상 수익</th><th class="l">배정</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;

  el.innerHTML = head + flow +
    `<div class="sec" style="margin-top:20px"><span class="st">Daily Picks</span><span class="sm">블로그마다 ${(r.params || {}).per_blog || 4}건 · 같은 이슈 하루 ${(r.params || {}).issue_blogs || 3}블로그 · 같은 검색어 1건</span></div><div class="kf-cards">${cards}</div>` +
    `<div class="sec" style="margin-top:20px"><span class="st">Drop Board</span><span class="sm">금지 규칙만 뺀다 — 1페이지 경쟁·월 검색량은 순위만 뒤로</span></div><div class="box">${board}</div>` +
    `<div class="box" style="margin-top:20px">${raw}</div>`;
  const q = el.querySelector(".kf-q");
  q.addEventListener("input", () => { const v = q.value.trim().toLowerCase(); for (const tr of el.querySelectorAll(".kf-raw tbody tr")) tr.hidden = !!v && !tr.dataset.q.includes(v); });
}
