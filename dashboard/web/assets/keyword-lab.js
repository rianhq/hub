// Naver › Labs › Keyword — 급상승 이슈 + 이슈 키워드·연관검색어의 월 검색량 vs 30일 발행량(NBLOG-621, 시안 HUB 시안 캔버스 '시안 · Keyword Lab').
// data/keyword-lab.json = naver-blog search.keyword_lab(매시, 선정기 회차 뒤). 보기 전용 — 고르기·발행 버튼 없음.
// 순위 = 상승 배수(데이터랩 최근 3일 ÷ 앞 28일) 큰 순, '새로' = 오늘 처음 뜬 이슈(데이터랩 값 아직 없음). 노출 기회 = 월 검색량 ÷ 30일 발행.
const KL = {issue: null, kw: null, src: "all", sort: "opp", min1k: false, d: null};
const KL_SRC = {"판다랭크": "var(--cat-1)", "구글 트렌드": "var(--cat-4)", "엔터 뉴스": "var(--cat-6)", "스포츠 뉴스": "var(--nav-4)", "일반 뉴스": "var(--cat-5)", "인기 유입": "var(--cat-2)", "데이터랩 쇼핑": "var(--cat-3)"};
const klN = v => v == null ? "-" : Number(v).toLocaleString("ko-KR");
const klHm = s => { if (!s) return "-"; const today = new Date().toLocaleDateString("en-CA", {timeZone: "Asia/Seoul"});
  return (s.slice(0, 10) === today ? "" : `${+s.slice(5, 7)}/${+s.slice(8, 10)} `) + s.slice(11, 16); };
// 노출 기회 = 월 검색량 ÷ 전체 30일 발행(제목 필터 없음, k.opp — 판다랭크 '월 발행량'과 같은 셈, NBLOG-717). 옛 자료(opp 없음)는 제목 30일 발행으로.
const klRatio = k => k.opp !== undefined ? k.opp : k.d30 == null || k.vol == null ? null : k.vol / Math.max(k.d30, 1);
// 경계 = search.keyword_lab OPP_CUTS(판다랭크 등급 실측 2026-12-17 — 74개 중 정확히 맞음 59·한 칸 안 70)
const klOpp = r => r == null ? ["측정 전", ""] : r >= 10 ? ["매우 높음", "ok"] : r >= 3 ? ["높음", "info"] : r >= 1.8 ? ["보통", ""] : r >= 1 ? ["낮음", "warn"] : ["매우 낮음", "warn"];
const klLow = k => k.vol != null && k.vol <= 20;   // 검색광고 바닥값(PC·모바일 둘 다 "< 10") — 비율이 커도 찾는 사람이 거의 없음
const klOppK = k => klLow(k) && k.d30 != null ? ["검색 거의 없음", ""] : klOpp(klRatio(k));
const klPub = k => k.d30 == null ? "-" : (k.capped ? "≈" : "") + klN(k.d30);   // ≈ = 최신 300개가 30일을 못 덮어 읽은 기간(span 일)으로 늘린 값
const klX = r => r == null ? "-" : `${r >= 10 ? Math.round(r) : r.toFixed(1)}배`;
const klGood = k => { const r = klRatio(k); return !klLow(k) && r != null && r >= 10 && k.p1 != null && k.p1 <= 15; };
const klFull = k => k.p1 != null && k.p1 >= 24;
const klKey = i => i.name;

function klDraw(el) {
  const d = KL.d;
  if (!d || !d.issues) { el.innerHTML = `<div class="sec"><span class="st">Keyword Lab</span></div><div class="box"><div class="empty-li">아직 자료 없음 — 크론 search.keyword_lab(매시)</div></div>`; return; }
  const iss = d.issues.filter(i => KL.src === "all" || i.sources.some(s => s.t === KL.src));
  if (!d.issues.some(i => klKey(i) === KL.issue)) { const f = d.issues.find(i => i.rank === 1) || d.issues[0]; KL.issue = f && klKey(f); }   // 처음엔 1위 이슈
  const cur = d.issues.find(i => klKey(i) === KL.issue);
  const panda = d.panda || [];
  const srcs = ["all", ...Object.keys(KL_SRC).filter(s => (s === "판다랭크" && panda.length) || d.issues.some(i => i.sources.some(x => x.t === s)))];
  const pubNote = d.pub_ok ? "" : `<div class="note kl-warn">발행량 측정 전 — NCP 콘솔 NAVER API HUB 앱에 '검색 › 블로그'를 켜야 30일·7일 발행과 노출 기회가 채워짐(지금 401).</div>`;
  const errs = (d.errors || []).length ? `<div class="note">못 읽은 것: ${d.errors.map(esc).join(" · ")}</div>` : "";

  const risingRow = i => {
    const on = klKey(i) === KL.issue, good = i.kws.some(klGood);
    const rk = i.fresh ? `<span class="chip warn">새로</span>` : i.rank ? `<span class="mono kl-rk">${i.rank}위</span>` : "-";
    const our = i.ours.length ? `<span class="kl-our">${esc(i.ours[0].blog)} ${esc(klHm(i.ours[0].at))}</span>` : `<span class="sm">없음</span>`;
    return `<tr class="${on ? "kl-sel" : ""}"><td class="l">${rk}</td>
      <td class="l"><span class="kl-nm"><span class="dot${good ? " ok" : ""}" title="${good ? "기회 검색어 있음" : "기회 검색어 없음"}"></span><button type="button" class="kl-btn" data-i="${esc(klKey(i))}" aria-pressed="${on}">${esc(i.name)}</button>${i.ban ? ` <span class="chip bad" title="${esc(i.ban)}">금지 소재</span>` : ""}</span></td>
      <td class="mono">${i.mult == null ? "-" : "×" + i.mult}</td><td class="mono">${klN(i.vol)}</td>
      <td class="l"><span class="kl-chips">${i.sources.map(s => `<span class="chip"><i class="kl-sd" style="background:${KL_SRC[s.t] || "var(--dim)"}"></i>${esc(s.t)}</span>`).join("")}</span></td>
      <td class="l sm kl-sig">${esc(i.sources.map(s => s.detail).filter(Boolean).join(" · "))}</td>
      <td class="mono sm">${esc(klHm(i.first))}</td><td class="l sm">${our}</td></tr>`;
  };
  // 판다랭크 탭 = 판다랭크 급상승 TOP 100 그대로(필터 전 스냅숏). Rising 은 선정기가 받은 앞 10개 중 상승 배수 상위만이라 따로 그림
  const pandaRow = p => {
    const lab = p.ban ? `<span class="chip bad" title="${esc(p.ban)}">금지 소재</span>` : p.fresh ? `<span class="chip warn">새로</span>` : p.lab ? `<span class="mono kl-rk">${p.lab}위</span>` : `<span class="sm">-</span>`;
    const nm = p.issue ? `<button type="button" class="kl-btn" data-i="${esc(p.issue)}" aria-pressed="${p.issue === KL.issue}">${esc(p.kw)}</button>` : esc(p.kw);
    return `<tr class="${p.issue && p.issue === KL.issue ? "kl-sel" : ""}"><td class="l mono">${p.rank}위</td><td class="l">${nm}</td><td class="mono">${esc(p.daily ?? "-")}</td><td class="mono">${esc(p.g3d ?? "-")}</td><td class="l">${lab}</td></tr>`;
  };
  const tabs = `<nav class="tabs kl-srcs">${srcs.map(s => `<button type="button" class="tab${KL.src === s ? " on" : ""}" data-src="${esc(s)}">${s === "all" ? "전체" : `<i class="kl-sd" style="background:${KL_SRC[s]}"></i>${esc(s)}`}</button>`).join("")}</nav>`;
  const rising = KL.src === "판다랭크" && panda.length
    ? `<div class="sec"><span class="st">Rising · 판다랭크 TOP ${panda.length}</span><span class="sm">판다랭크 크리에이터 급상승 순위 그대로(추천 필터 전) · ${at(d.panda_ts, "스냅숏")} · Lab 순위 = 이 화면 상승 배수 순위(선정기가 앞 10개만 이슈로 받음) · 이름 누르면 Compare(Lab 에 든 것만)</span></div>
    ${tabs}<div class="box scroll"><table class="kl-t"><thead><tr><th class="l">판다랭크</th><th class="l">키워드</th><th>일 검색량</th><th>3일 상승</th><th class="l">Lab 순위</th></tr></thead>
    <tbody>${panda.map(pandaRow).join("")}</tbody></table></div>`
    : `<div class="sec"><span class="st">Rising</span><span class="sm">순위 = 상승 배수(데이터랩 최근 3일 ÷ 앞 28일 하루 평균) 큰 순 · 같으면 월 검색량 · 새로 = 오늘 처음, 데이터랩에 아직 없음 · 이슈 ${d.counts.issues}개 중 ${iss.length}개${d.counts.banned ? ` · 금지 소재 ${d.counts.banned}개 뺌` : ""} · ${at(d.generated_at, "측정")}</span></div>
    ${tabs}<div class="box scroll"><table class="kl-t"><thead><tr><th class="l">순위</th><th class="l">이슈 키워드</th><th>상승 배수</th><th>월 검색량</th><th class="l">출처</th><th class="l">출처별 신호</th><th>처음 본 시각</th><th class="l">우리 글</th></tr></thead>
    <tbody>${iss.map(risingRow).join("") || `<tr><td class="l" colspan="8">이 출처 이슈 없음</td></tr>`}</tbody></table></div>`;

  let compare = "";
  if (cur) {
    let ks = cur.kws.slice();
    if (KL.min1k) ks = ks.filter(k => (k.vol || 0) >= 1000);
    const sorts = {opp: (a, b) => (klRatio(b) ?? -1) - (klRatio(a) ?? -1) || (b.vol || 0) - (a.vol || 0), vol: (a, b) => (b.vol || 0) - (a.vol || 0), pub: (a, b) => (a.d30 ?? 1e9) - (b.d30 ?? 1e9)};
    ks.sort(sorts[KL.sort]);
    const sel = ks.find(k => k.kw === KL.kw) || ks[0];
    const title = `${cur.fresh ? "새로" : cur.rank ? cur.rank + "위" : "-"}`;
    const kind = k => k.kind === "issue" ? `<span class="chip info">이슈 키워드 · ${title}</span>` : `<span class="chip">연관검색어</span>`;
    // 지도: x = 월 검색량(10~10만, 로그) · y = 30일 발행(1~1,000, 로그). 점선 = 검색량 ÷ 발행 10배·1배
    const W = 300, H = 300, px = v => (Math.log10(Math.max(v || 10, 10)) - 1) / 4 * W, py = n => H - Math.log10(Math.max(n || 1, 1)) / 3 * H;
    const line = r => `<line x1="${px(10)}" y1="${py(10 / r)}" x2="${px(1e5)}" y2="${py(1e5 / r)}"/>`;
    const pts = ks.map((k, n) => k.d30 == null || k.vol == null ? "" : `<g class="kl-pt${k === sel ? " on" : ""}${klGood(k) ? " good" : klFull(k) ? " full" : ""}" data-k="${esc(k.kw)}"><title>${esc(k.kw)} — 월 ${klN(k.vol)} · 30일 발행 ${klN(k.d30)}</title><circle cx="${px(k.vol)}" cy="${Math.min(H - 6, Math.max(6, py(k.d30)))}" r="${k === sel ? 10 : 8}"/><text x="${px(k.vol)}" y="${Math.min(H - 6, Math.max(6, py(k.d30))) + 3.5}">${n + 1}</text></g>`).join("");
    const map = `<div class="box kl-card"><div class="sec"><span class="st">Opportunity Map</span><span class="sm">점 = 검색어 · 번호 = 아래 표 순서</span></div>
      <div class="kl-map"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="월 검색량과 30일 발행 지도"><polygon points="0,${py(10 / 10)} ${px(1e5)},${py(1e5 / 10)} ${W},${H} 0,${H}" class="kl-zone"/>
        <g class="kl-grid">${[100, 1000, 10000].map(v => `<line x1="${px(v)}" y1="0" x2="${px(v)}" y2="${H}"/>`).join("")}${[10, 100].map(n => `<line x1="0" y1="${py(n)}" x2="${W}" y2="${py(n)}"/>`).join("")}</g>
        <g class="kl-r10">${line(10)}</g><g class="kl-r1">${line(1)}</g>${pts}</svg>
        ${d.pub_ok ? "" : `<div class="kl-mapempty sm">발행량 측정 전이라 점이 없음</div>`}</div>
      <div class="kl-axis sm mono"><span>10</span><span>100</span><span>1천</span><span>1만</span><span>10만</span></div>
      <div class="sm kl-cap">가로 = 월 검색량 · 세로 = 30일 발행(아래일수록 적음) · 초록 영역 = 검색량이 발행의 10배+ · 점 초록 = 기회(1페이지 15개 이하) · 노랑 = 1페이지 꽉 참</div></div>`;
    let det = `<div class="box kl-card"><div class="empty-li">이 거르기에 맞는 검색어 없음</div></div>`;
    if (sel) {
      const r = klRatio(sel), [ot, oc] = klOppK(sel), mx = Math.max(1, ...(sel.months || [0]));
      const pk = (sel.months || []).indexOf(Math.max(...(sel.months || [0])));
      const trap = !klLow(sel) && r != null && r >= 10 && klFull(sel);
      det = `<div class="box kl-card"><div class="kl-dh"><div><div class="sm">Keyword</div><div class="kl-kw">${esc(sel.kw)}</div></div>
          <div class="kl-chips">${kind(sel)}<span class="chip ${oc}">노출 기회 ${klX(r)} · ${ot}</span>${sel.kind === "issue" ? "" : `<span class="chip">찾은 곳 · ${esc(sel.src)}</span>`}</div></div>
        <div class="kl-kv">
          <div><span class="k">월 검색량</span><b class="mono">${klN(sel.vol)}</b><span class="sm mono">PC ${klN(sel.pc)} · 모바일 ${klN(sel.mo)}</span></div>
          <div><span class="k">30일 발행</span><b class="mono">${klPub(sel)}</b>${sel.a30 != null ? `<span class="sm mono">전체(제목 무관) ${klN(sel.a30)}</span>` : ""}${sel.capped ? `<span class="sm">최근 ${sel.span}일 글로 추정</span>` : ""}<span class="sm mono">${esc(klHm(sel.at))} 잼${sel.delta != null ? ` · ${sel.delta_h}시간 전보다 ${sel.delta >= 0 ? "+" : ""}${sel.delta}` : ""}</span><span class="sm mono">최근 7일 ${klN(sel.d7)}</span></div>
          <div><span class="k">1페이지 블로그</span><b class="mono" style="color:${klFull(sel) ? "var(--warn)" : sel.p1 != null && sel.p1 <= 15 ? "var(--ok)" : "var(--ink)"}">${klN(sel.p1)}</b><span class="sm">${klFull(sel) ? "꽉 참" : sel.p1 != null && sel.p1 <= 15 ? "자리 있음" : sel.p1 == null ? "못 셈" : "보통"}${sel.p1_at ? " · " + esc(klHm(sel.p1_at)) : ""}</span></div>
          <div><span class="k">40대+</span><b class="mono">${sel.age40 == null ? "-" : sel.age40 + "%"}</b><span class="sm">${sel.age40 == null ? "표본 없음" : "검색한 사람 중"}</span></div>
          <div><span class="k">여성</span><b class="mono">${sel.fem == null ? "-" : sel.fem + "%"}</b><span class="sm">검색한 사람 중</span></div>
          <div><span class="k">선정 순위</span><b class="mono">${sel.sel ? sel.sel + "위" : "-"}</b><span class="sm">Keyword Flow</span></div></div>
        ${trap ? `<div class="note kl-warn">발행량은 적은데 1페이지가 이미 ${sel.p1}개 — 숫자로는 기회, 실제로는 자리 없음</div>` : ""}
        ${(sel.months || []).length ? `<div class="sm kl-mh"><span>최근 12개월 검색량</span><span>가장 높은 달 ${esc(sel.month_labels[pk] || "")} · 지금 그 달의 ${Math.round(100 * sel.months[sel.months.length - 1] / mx)}%</span></div>
        <div class="kl-bars">${sel.months.map((v, j) => `<div><i style="height:${Math.max(3, Math.round(70 * v / mx))}px"${j === sel.months.length - 1 ? ' class="now"' : ""} title="${esc(sel.month_labels[j])} ${klN(v)}"></i><span class="mono">${+String(sel.month_labels[j] || "").slice(5, 7)}</span></div>`).join("")}</div>` : `<div class="sm">12개월 추이 없음(새 검색어)</div>`}
        <div class="sm">우리 글: ${cur.ours.length ? cur.ours.map(o => `${esc(o.blog)} ${esc(klHm(o.at))}`).join(" · ") + " — 같은 이슈" : "이 이슈로 쓴 글 없음"}</div></div>`;
    }
    const spark = k => { const m = k.months || [], x = Math.max(1, ...m); return m.length ? `<span class="kl-spark">${m.map((v, j) => `<i style="height:${Math.max(2, Math.round(20 * v / x))}px"${j === m.length - 1 ? ' class="now"' : ""}></i>`).join("")}</span>` : "-"; };
    const row = (k, n) => { const r = klRatio(k), [ot, oc] = klOppK(k);
      return `<tr class="${k === sel ? "kl-sel" : ""}"><td class="mono sm">${n + 1}</td><td class="l"><button type="button" class="kl-btn" data-k="${esc(k.kw)}">${esc(k.kw)}</button></td>
        <td class="l">${kind(k)}<span class="kl-sub">${esc(k.kind === "issue" ? "급상승 목록" : k.src)}</span></td>
        <td class="mono">${klN(k.vol)}</td><td class="mono">${klPub(k)}<span class="kl-sub">${k.a30 != null ? `전체 ${klN(k.a30)} · ` : ""}${k.delta != null ? `${k.delta_h}시간 전보다 ${k.delta >= 0 ? "+" : ""}${k.delta}` : esc(klHm(k.at))}</span></td><td class="mono sm">${klN(k.d7)}</td>
        <td class="l"><span class="chip ${oc}"><span class="mono">${klX(r)}</span>&nbsp;${ot}</span></td>
        <td class="mono"><span style="color:${klFull(k) ? "var(--warn)" : k.p1 != null && k.p1 <= 15 ? "var(--ok)" : "inherit"}">${klN(k.p1)}${klFull(k) ? " 꽉 참" : ""}</span></td>
        <td class="mono">${k.age40 == null ? "-" : k.age40 + "%"}</td><td class="l">${spark(k)}</td><td class="mono sm">${k.sel ? k.sel + "위" : "-"}</td></tr>`; };
    compare = `<div class="sec kl-ch"><span class="st">Compare · <span class="kl-rk">${title}</span> ${esc(cur.name)}</span>
        <span class="kl-ctl"><nav class="tabs kl-sort">${[["opp", "노출 기회 순"], ["vol", "검색량 순"], ["pub", "발행 적은 순"]].map(([k, t]) => `<button type="button" class="tab${KL.sort === k ? " on" : ""}" data-sort="${k}">${t}</button>`).join("")}</nav>
        <label class="sm kl-1k"><input type="checkbox" id="kl1k"${KL.min1k ? " checked" : ""}> 월 1천 이상만</label></span></div>
      <div class="sm kl-cs">이슈 키워드 + 연관검색어 ${ks.length}개 · 노출 기회 = 월 검색량 ÷ 전체 30일 발행 · 발행 ${esc(klHm(d.measured_at))} 잼(매시 다시 잼)</div>
      <div class="kl-grid2">${map}${det}</div>
      <div class="box scroll"><table class="kl-t"><thead><tr><th>#</th><th class="l">검색어</th><th class="l">구분</th><th>월 검색량</th><th>30일 발행</th><th>7일 발행</th><th class="l">노출 기회</th><th>1페이지</th><th>40대+</th><th class="l">1년 추이</th><th>선정</th></tr></thead>
      <tbody>${ks.map(row).join("") || `<tr><td class="l" colspan="11">월 1천 이상인 검색어 없음 — 거르기를 끄면 보임</td></tr>`}</tbody></table></div>`;
  }
  const how = `<details class="ffold kl-how"><summary>How it's measured — 숫자마다 어디서 왔나</summary><div class="kl-def">
    <div><b>급상승 순위</b><span>상승 배수 = 데이터랩 검색어 트렌드 최근 3일 하루 평균 ÷ 앞 28일 하루 평균(어제까지). 큰 순, 같으면 월 검색량. 오늘 처음 뜬 이슈는 값이 없어 '새로'로 맨 위, 다음 날 순위에 들어감.</span></div>
    <div><b>이슈 키워드 · 연관검색어</b><span>이슈 키워드 = 급상승 목록(판다랭크·구글 트렌드·엔터/스포츠/일반 뉴스·인기 유입·데이터랩 쇼핑)에서 온 말. 연관검색어 = 선정기 추론·자동완성·함께 많이 찾는에서 온 말.</span></div>
    <div><b>월 검색량</b><span>네이버 검색광고 API, 전날까지 30일 PC+모바일. 판다랭크·황금비서와 같은 출처.</span></div>
    <div><b>30일 · 7일 발행</b><span>네이버 블로그 검색 최신순에서 최근 30일·7일에 쓴 글 중 제목에 검색어가 그대로 든 글 수. 잰 시각과 직전 측정 대비 증감(30일 창이라 새 글 − 30일 지난 글)을 같이 적음. 최신 300개가 30일을 다 못 덮는 말(글이 많은 말)은 읽은 기간으로 30일을 늘려 잡고 ≈ 를 붙임.</span></div>
    <div><b>노출 기회</b><span>월 검색량 ÷ 전체 30일 발행(제목 무관, 판다랭크 '월 발행량'과 같은 셈 — 30일을 못 덮으면 최근 속도 × 30). 10배+ 매우 높음 · 3~10 높음 · 1.8~3 보통 · 1~1.8 낮음 · 1 미만 매우 낮음(판다랭크 등급에 맞춘 경계). 표의 30일 발행 큰 글자 = 제목에 검색어 든 글. 월 검색량 20 이하(검색광고 바닥값)는 '검색 거의 없음'. 점 초록 = 10배+ 이고 1페이지 15개 이하.</span></div>
    <div><b>1페이지 · 40대+ · 1년 추이</b><span>1페이지 = 모바일 블로그탭 첫 화면 블로그 수(선정기가 오늘 잰 값, 없으면 이 회차). 40대+·여성·12개월 = 검색광고 키워드 도구(황금비서와 같은 구조), 새 검색어는 표본 없음.</span></div></div></details>`;
  el.innerHTML = `${pubNote}${errs}${rising}${compare}${how}`;
}

async function klMount(el) {
  if (!el.dataset.on) {
    el.dataset.on = 1;
    el.addEventListener("click", e => {
      const t = e.target.closest("[data-i],[data-k],[data-src],[data-sort]");
      if (!t) return;
      if (t.dataset.i != null) { KL.issue = t.dataset.i; KL.kw = null; }
      else if (t.dataset.k != null) KL.kw = t.dataset.k;
      else if (t.dataset.src != null) KL.src = t.dataset.src;
      else KL.sort = t.dataset.sort;
      klDraw(el);
    });
    el.addEventListener("change", e => { if (e.target.id === "kl1k") { KL.min1k = e.target.checked; klDraw(el); } });
  }
  try { KL.d = await (await fetch("data/keyword-lab.json", {cache: "no-cache"})).json(); } catch (e) { KL.d = KL.d || null; }
  klDraw(el);
}
