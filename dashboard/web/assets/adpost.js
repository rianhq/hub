// Naver › AdPost 페이지(OPS-723) — 시안 'HUB 시안' adpost2 A-1 을 운영으로.
// adMount(el, data): data = naver-blog.json(adposts·advisor·goals·revenue). 애드포스트 공식 화면의 수입 보고서 + 정산 칸 + 우리 쪽 글별·방문자당 수익.
// 블로그 색 = Blogs 페이지 AV(naver-blog.html). 상태(AD)는 60초 재조회에도 유지.
const AD_AREAS = ["PC - 하단", "PC - 본문", "모바일 - 하단", "모바일 - 본문", "모바일 - 본문 II"];
const AD_AREA_C = ["var(--cat-5)", "var(--cat-1)", "var(--cat-4)", "var(--cat-2)", "var(--cat-3)"];
const AD_OWNER = {"login-a": "본인", "login-c": "소유자B", "login-d": "소유자C"};
const AD_PRESETS = [["7", "7일"], ["14", "14일"], ["30", "30일"], ["60", "60일"], ["90", "90일"], ["this", "이번 달"], ["last", "지난 달"], ["all", "전체"]];   // 그래프·Revenue by Post 같은 세트(NBLOG-729)
const AD_METRICS = [["won", "수입 예정액"], ["imp", "노출수"], ["clicks", "클릭수"], ["ctr", "클릭률"]];
const AD_TABS = [["rev", "수입"], ["clip", "클립"], ["pay", "지급"], ["switch", "적립·전환"], ["sales", "매출"], ["media", "매체·심사"]];
const AD_OFF = "https://adpost.naver.com";
// sel = null(수집 중 전부) | 고른 블로그 배열(체크박스, OPS-726). hide = Balance 금액 가리기(이 브라우저에 기억). rp = Revenue by Post 기간(PC·모바일 모두 30일, NBLOG-729)
const AD = {sel: null, open: false, preset: MOBILE.matches ? "7" : "30", unit: "day", metric: "won", view: "stack", tab: "rev", rp: "30", hi: -1,
  hide: (() => { try { return localStorage.getItem("dash.adHide") === "1"; } catch { return false; } })()};

const adFmt = n => Math.round(n || 0).toLocaleString("ko-KR");
const adVal = (r, m) => m === "ctr" ? (r.imp ? 100 * r.clicks / r.imp : 0) : r[m] || 0;
const adTxt = (v, m) => m === "won" ? adFmt(v) + "원" : m === "ctr" ? v.toFixed(2) + "%" : adFmt(v);
const adColor = revColor;
const adDays = (a, z) => { const o = []; for (let d = a; d <= z; d = revAdd(d, 1)) o.push(d); return o; };
// 단위·기간 고르기 — PC 는 탭, 모바일은 드롭다운. 누르면 AD[k]
const adPick = (k, n, xs) => MOBILE.matches
  ? ddHtml("", xs, AD[k], {attrs: `data-k="${k}"`, cls: "adp-sel", label: n})
  : `<div class="tabs${xs === AD_PRESETS ? " adp-pre" : ""}" role="group" aria-label="${n}">${xs.map(([v, t]) => `<button type="button" class="tab${AD[k] === v ? " on" : ""}" data-${k}="${v}">${t}</button>`).join("")}</div>`;
function adStatus(a) {
  if (a.media) return a.rows && a.rows.length ? ["수집 중", "ok"] : ["자료 대기", "warn"];
  return {IN_CREATION_INSPECTION: ["심사 중", "warn"], CREATION_DENIED: ["거절", "bad"], NORMAL: ["승인 · 연결 전", "warn"]}[a.apply] || ["미신청", ""];
}

function adRow(d, ids, idx) {
  const r = {d, won: 0, imp: 0, clicks: 0, ar: AD_AREAS.map(() => [0, 0, 0]), pm: {won: {}, imp: {}, clicks: {}}};
  for (const b of ids) {
    const x = idx[b][d]; if (!x) continue;
    for (const k of ["won", "imp", "clicks"]) { r[k] += x[k] || 0; r.pm[k][b] = x[k] || 0; }
    AD_AREAS.forEach((n, i) => (x.ar && x.ar[n] || [0, 0, 0]).forEach((v, j) => { r.ar[i][j] += v; }));
  }
  return r;
}
const adSum = rows => rows.reduce((s, r) => ({won: s.won + r.won, imp: s.imp + r.imp, clicks: s.clicks + r.clicks}), {won: 0, imp: 0, clicks: 0});

function adCtx(data) {
  const all = data.adposts || [], live = all.filter(a => a.rows && a.rows.length), liveIds = live.map(a => a.blog);
  if (AD.sel) { AD.sel = liveIds.filter(b => AD.sel.includes(b)); if (AD.sel.length === liveIds.length) AD.sel = null; }   // 0곳 = [] (전체 해제, OPS-742)
  const ids = AD.sel || liveIds;
  const idx = Object.fromEntries(all.map(a => [a.blog, Object.fromEntries((a.rows || []).map(r => [r.date, r]))]));
  const ends = xs => { const d = live.filter(a => xs.includes(a.blog)).flatMap(a => a.rows.map(r => r.date)).sort(); return [d[0], d[d.length - 1]]; };
  const [firstAll, lastAll] = ends(liveIds), [first, last] = ids.length ? ends(ids) : [firstAll, lastAll];
  return {all, live, liveIds, ids, idx, first, last, firstAll, lastAll};
}

function adRender(el, data) {
  const c = adCtx(data);
  if (!c.first) {
    el.innerHTML = `<div class="box adp-empty"><span class="chip warn">자료 없음</span><b>수익 자료 없음</b><span class="sm">애드포스트 승인 뒤 config.BLOGS adpost_media 를 넣으면 수집 시작</span></div>`;
    return;
  }
  // 필터 = 그래프 카드 맨 위(블로그 체크 · 단위 · 기간). 모바일은 단위·기간을 드롭다운으로
  const UNITS = [["day", "일간"], ["month", "월간"]];
  const head = `<div class="adp-bar">${adDrop(c)}<span class="adp-sp"></span>${adPick("unit", "단위", UNITS)}${adPick("preset", "기간", AD_PRESETS)}</div>`;
  const [a, z] = revRange(AD.preset, c.first, c.last), span = adDays(a < c.first ? c.first : a, z);
  const n0 = span.length, daysR = span.map(d => adRow(d, c.ids, c.idx));
  let rows = daysR.map(r => ({...r, lab: r.d.slice(5).replace("-", "/").replace(/^0/, "")}));
  if (AD.unit === "month") {
    const by = {};
    for (const r of daysR) { const k = r.d.slice(0, 7), g = by[k] || (by[k] = {...adRow("", [], c.idx), d: k, lab: +k.slice(5) + "월"});
      for (const m of ["won", "imp", "clicks"]) { g[m] += r[m]; for (const b in r.pm[m]) g.pm[m][b] = (g.pm[m][b] || 0) + r.pm[m][b]; }
      r.ar.forEach((x, i) => x.forEach((v, j) => { g.ar[i][j] += v; })); }
    rows = Object.values(by);
  }
  if (AD.hi >= rows.length) AD.hi = -1;
  const tot = adSum(rows), m = AD.metric;
  // 이전 같은 기간 — 자료가 그 앞까지 있을 때만
  const prevSpan = AD.preset === "this" || AD.preset === "last" ? (() => { const s = revAdd(a.slice(0, 8) + "01", -1).slice(0, 8) + "01"; return [s, revAdd(s, n0 - 1)]; })() : [revAdd(a, -n0), revAdd(a, -1)];
  const pv = prevSpan[0] >= c.first ? adSum(adDays(...prevSpan).map(d => adRow(d, c.ids, c.idx))) : null;
  // 지표 = 그래프 위 탭(누르면 그래프가 그 지표로) — 값·이전 같은 기간 대비를 탭 안에 작게
  const kpi = `<div class="adp-mt" role="tablist" aria-label="그래프 지표">${AD_METRICS.map(([k, n]) => {
    const v = adVal(tot, k), p = pv && adVal(pv, k), x = p ? 100 * (v - p) / p : null;
    return `<button type="button" class="adp-kpi${m === k ? " on" : ""}" role="tab" data-metric="${k}" aria-selected="${m === k}"><span class="adp-kl">${n}</span><span class="adp-kv mono">${adTxt(v, k)}</span>
      <span class="adp-kd ${x == null ? "" : x >= 0 ? "up" : "down"}" title="이전 같은 기간 대비">${x == null ? "—" : `${x >= 0 ? "▲" : "▼"} ${Math.abs(x).toFixed(0)}% <span class="sm">이전 기간</span>`}</span></button>`; }).join("")}</div>`;
  // 요약 — 어제 · 이번 달 · 월 예상 · 목표. 필터와 떨어져 있으니 늘 전체 블로그 합(OPS-726)
  const L = c.liveIds, last = c.lastAll, first = c.firstAll;
  const yd = adRow(last, L, c.idx), yd0 = adRow(revAdd(last, -1), L, c.idx), mon = last.slice(0, 7);
  const sumD = (f, t) => adSum(adDays(f < first ? first : f, t).map(d => adRow(d, L, c.idx))).won;
  const thisM = sumD(mon + "-01", last), lastEnd = revAdd(mon + "-01", -1), lastM = sumD(lastEnd.slice(0, 8) + "01", lastEnd);
  const dim = new Date(Date.UTC(+mon.slice(0, 4), +mon.slice(5), 0)).getUTCDate(), l30 = sumD(revAdd(last, -29), last) / Math.min(30, adDays(first, last).length);
  const goal = (data.goals && data.goals.won || 5000) * L.length, avg = l30;
  const ar = AD_AREAS.map((nm, i) => ({nm, c: AD_AREA_C[i], won: rows.reduce((s, r) => s + r.ar[i][0], 0), imp: rows.reduce((s, r) => s + r.ar[i][1], 0), clk: rows.reduce((s, r) => s + r.ar[i][2], 0)}));
  const arT = ar.reduce((s, x) => s + x.won, 0) || 1, arM = Math.max(...ar.map(x => x.won), 1);
  const mob = ar.slice(2).reduce((s, x) => s + x.won, 0);
  const summ = `<div class="adp-summ">
    <div class="box adp-sm"><span class="sm">어제 수입 · ${esc(c.last.slice(5).replace("-", "/"))}</span><span class="adp-kv mono">${adFmt(yd.won)}원</span><span class="adp-kd ${yd.won >= yd0.won ? "up" : "down"}">${yd.won >= yd0.won ? "▲" : "▼"} ${adFmt(Math.abs(yd.won - yd0.won))}원 <span class="sm">전날 대비</span></span><span class="sm">노출 ${adFmt(yd.imp)} · 클릭 ${adFmt(yd.clicks)}</span></div>
    <div class="box adp-sm"><span class="sm">이번 달</span><span class="adp-kv mono">${adFmt(thisM)}원</span><span class="sm">지난 달 ${adFmt(lastM)}원</span></div>
    <div class="box adp-sm"><span class="sm">${+mon.slice(5)}월 예상</span><span class="adp-kv mono">${adFmt(l30 * dim)}원</span><span class="sm">최근 30일 하루 평균 × ${dim}일</span></div>
    <div class="box adp-sm"><span class="sm">목표 대비</span><span class="adp-kv mono">${goal ? Math.round(100 * avg / goal) : 0}%</span><div class="adp-prog"><i style="width:${goal ? Math.min(100, 100 * avg / goal) : 0}%"></i></div><span class="sm">최근 30일 하루 ${adFmt(avg)}원 · 목표 ${adFmt(goal)}원</span></div></div>`;
  const leg = c.ids.length > 1 ? `<div class="adp-leg">${c.ids.map(b => `<span><i class="adp-sw" style="background:${adColor(b)}"></i>${esc(b)}</span>`).join("")}</div>` : "";
  const views = revViewTabs(AD.view, AD.unit === "month");
  const view = AD.view === "cal" && AD.unit === "month" ? "stack" : AD.view;
  const metricN = AD_METRICS.find(x => x[0] === m)[1];
  const chart = `<div class="box adp-card adp-chart">${head}${kpi}<div class="adp-ch"><b>${esc(metricN)} · ${esc(rows[0].lab)} ~ ${esc(rows[rows.length - 1].lab)}</b>${views}</div>${leg}
    ${!c.ids.length ? `<div class="empty-li">고른 블로그 없음 — 위 목록에서 하나 이상 고르면 보임</div>` : view === "cal" ? revCal(rows.map(r => ({...r, v: adVal(r, m)})), {pct: m === "ctr", txt: v => adTxt(v, m)}) : `<div class="adp-plotw"><div class="adp-plot"></div><div class="adp-pop" role="tooltip" hidden></div></div><div class="sm adp-tip"></div>`}</div>`;
  // 기간별 표 + 공식 보고서 탭
  const trs = rows.slice().reverse().map(r => `<tr><td class="l mono">${esc(r.lab)}</td><td class="mono">${adFmt(r.imp)}</td><td class="mono">${adFmt(r.clicks)}</td><td class="mono">${adTxt(adVal(r, "ctr"), "ctr")}</td><td class="mono">${adFmt(r.won)}원</td></tr>`).join("");
  const table = `<div class="scroll adp-tbl"><table><thead><tr><th class="l">날짜</th><th>노출수</th><th>클릭수</th><th>클릭률</th><th>수입 예정액</th></tr></thead><tbody>${trs}
    <tr class="aptot"><td class="l">합계</td><td class="mono">${adFmt(tot.imp)}</td><td class="mono">${adFmt(tot.clicks)}</td><td class="mono">${adTxt(adVal(tot, "ctr"), "ctr")}</td><td class="mono">${adFmt(tot.won)}원</td></tr></tbody></table></div>`;
  // 잔액은 명의(애드포스트 계정)마다 따로 쌓이고 5만 원도 계정마다 — 전체 = 명의 합계 + 명의별 줄, 블로그 = 그 명의만
  const owners = new Set(c.all.filter(x => c.ids.includes(x.blog)).map(x => x.owner));
  const accts = [...new Map(c.all.filter(x => x.account && (!AD.sel || owners.has(x.owner))).map(x => [x.owner, x.account])).entries()];
  const mw = v => adFmt(v) + "원";   // 가리기는 Balance 큰 금액만(사용자 2026-12-08) — 잔액·지급·전환 나머지는 늘 보임
  const RV = ["currentPoint", "remainPoint", "yearCashPaidAmount", "yearNaverPayPaidAmount", "yearHappyBeanPaidAmount", "naverPaySwitchRequestAmount"];
  const rv = Object.fromEntries(RV.map(k => [k, accts.reduce((s, [, a]) => s + ((a.revenue || {})[k] || 0), 0)]));
  const bankOf = a => { const st = (a.publisher || {}).bankAccountStatus; return st ? (st === "NORMAL" ? ["정상", "chip ok"] : ["확인 필요", "chip bad"]) : ["—", ""]; };
  const badBank = accts.filter(([, a]) => bankOf(a)[0] !== "정상").map(([o]) => o);
  const bank = !accts.length ? ["—", ""] : badBank.length ? [`확인 필요 · ${badBank.join(", ")}`, "chip bad"] : ["정상", "chip ok"];
  const kvs = rs => `<div class="adp-kv2">${rs.map(([k, v, cls]) => `<div><span>${esc(k)}</span><span class="${cls || "mono"}">${v}</span></div>`).join("")}</div>`;
  const links = ls => `<div class="adp-links">${ls.map(([t, p]) => `<a class="tab" href="${AD_OFF}${p}" target="_blank" rel="noopener noreferrer">${esc(t)} ↗</a>`).join("")}</div>`;
  const TB = {
    clip: ["네이버 클립 광고 수익 · 클립 미디어 등록 뒤 집계", [["클립 적립액", "자료 없음"]], [["클립 보고서", "/clip/revenue"], ["클립 미디어 등록", "/clip/switch"]]],
    pay: ["정기·수기·탈퇴 지급 · 현재 잔액 5만 원부터 다음 달 지급", [["현재 잔액", mw(rv.currentPoint)], ["올해 지급 · 현금", mw(rv.yearCashPaidAmount)], ["올해 지급 · 네이버페이", mw(rv.yearNaverPayPaidAmount)], ["올해 지급 · 해피빈", mw(rv.yearHappyBeanPaidAmount)], ["지급 계좌", `<span class="${bank[1]}">${bank[0]}</span>`, " "]], [["지급 내역", "/report/payment-history"], ["지급 보고서", "/report/payment"]]],
    switch: ["수입을 네이버페이 머니·해피빈 콩으로 전환 · 100원 단위", [["전환 가능 금액", mw(rv.remainPoint)], ["전환 신청 중", mw(rv.naverPaySwitchRequestAmount)]], [["수입 전환", "/report/switch"]]],
    sales: ["광고요청수·조회수·커버리지 — 제휴 매체용, 블로그 매체는 비어 있음", [["이 계정", "자료 없음"]], [["매출 보고서", "/report/sales"]]],
    media: ["블로그 8곳 애드포스트 상태 · 광고 설정 · 심사 이력", c.all.map(x => [x.blog + (x.name ? " · " + x.name : ""), `<span class="chip ${adStatus(x)[1]}">${esc(adStatus(x)[0])}${x.media ? " · " + x.media : ""}</span>`, " "]),
      [["매체 관리", "/media/view"], ["광고 설정", "/media/config"], ["심사 이력", "/media/review/history"], ["수입 검수 이력", "/report/review"], ["이용 제한 이력", "/myinfo/restraint-history"], ["공지사항", "/notice"]]]};
  const tb = TB[AD.tab];
  const reports = `<div class="box adp-card"><div class="adp-ch"><b>AdPost Reports</b><button type="button" class="tab" data-csv="1">CSV</button></div>
    <div class="tabs adp-rtabs" role="tablist">${AD_TABS.map(([k, n]) => `<button type="button" class="tab${AD.tab === k ? " on" : ""}" data-tab="${k}" role="tab" aria-selected="${AD.tab === k}">${n}</button>`).join("")}</div>
    ${tb ? `<div class="sm">${esc(tb[0])}</div>${kvs(tb[1])}${links(tb[2])}<div class="sm">신청·설정처럼 바꾸는 일은 애드포스트에서 — HUB 는 읽기만</div>` : table}</div>`;
  // 그래프 오른쪽 Balance — PC 는 높이 = 그래프 카드(넘치면 카드 안 스크롤, NBLOG-731)
  const settle = accts.length ? `<div class="box adp-card adp-bal"><div class="adp-ch"><b>Balance</b><span class="sm">${accts.length > 1 ? `명의 ${accts.length}개 합계` : `${esc(accts[0][0])} · ${esc(AD_OWNER[accts[0][0]] || "")} 명의`} · ${esc(at(accts.map(([, a]) => a.ts).sort()[0], "수집"))}</span></div>
    ${revBig(rv.currentPoint)}<span class="sm">지급 전 쌓인 수입(현재 잔액) · 명의마다 5만 원 넘으면 다음 달 지급</span>
    ${accts.map(([o, a]) => { const cp = (a.revenue || {}).currentPoint || 0, bk = bankOf(a), pb = a.publisher || {};
      return `<div class="adp-ar adp-acc"><span>${esc(o)} · ${esc(AD_OWNER[o] || "")}</span><span class="mono">${mw(cp)}</span><span class="${bk[1]}">${bk[0]}</span>
        <div class="adp-prog"><i style="width:${Math.min(100, 100 * cp / 50000)}%"></i></div><span class="sm">${cp >= 50000 ? "5만 원 넘음 · 다음 달 지급 대상" : `5만 원까지 ${mw(50000 - cp)}`} · 이용 제한 ${pb.publisherRestraintCount ?? "—"}회 · 매체 ${pb.mediaCount ?? "—"}개</span></div>`; }).join("")}
    ${kvs([["전환 가능 금액", mw(rv.remainPoint)], ["올해 지급 (현금·네이버페이·해피빈)", mw(rv.yearCashPaidAmount + rv.yearNaverPayPaidAmount + rv.yearHappyBeanPaidAmount)], ["전환 신청 중", mw(rv.naverPaySwitchRequestAmount)]])}</div>`
    : `<div class="box adp-card adp-bal"><b>Balance</b><span class="sm">계정 정보 없음 — 수익 수집 다음 회차에 채워짐</span></div>`;
  const areas = `<div class="box adp-card"><div class="adp-ch"><b>Ad Placements</b><span class="sm">노출 1천 회당 수입</span></div>
    <div class="adp-split"><i style="width:${100 * mob / arT}%"></i></div><div class="adp-leg"><span><i class="adp-sw" style="background:var(--cat-4)"></i>모바일 ${Math.round(100 * mob / arT)}%</span><span><i class="adp-sw" style="background:var(--cat-1)"></i>PC ${100 - Math.round(100 * mob / arT)}%</span></div>
    ${ar.slice().sort((p, q) => q.won - p.won).map(x => `<div class="adp-ar"><span><i class="adp-sw" style="background:${x.c}"></i>${esc(x.nm)}</span><span class="mono">${adFmt(x.won)}원</span><span class="mono sm">${Math.round(100 * x.won / arT)}%</span>
      <div class="adp-prog"><i style="width:${100 * x.won / arM}%;background:${x.c}"></i></div><span class="sm">노출 ${adFmt(x.imp)} · 클릭 ${adFmt(x.clk)} · 1천 회당 ${x.imp ? adFmt(1000 * x.won / x.imp) + "원" : "—"}</span></div>`).join("")}</div>`;
  const g1 = data.goals && data.goals.won || 5000;
  // 블로그별 — 막대 = 하루 평균 수입이 하루 목표의 몇 %인지. 오른쪽 숫자도 같은 하루 평균(OPS-726)
  const bf = Object.fromEntries(c.live.map(x => [x.blog, x.rows[0].date]));   // 하루 평균은 그 블로그 수익 자료 첫날부터 센다(NBLOG-729)
  const blogs = `<div class="box adp-card"><div class="adp-ch"><b>By Blog</b><span class="sm">${esc(rows[0].lab)} ~ ${esc(rows[rows.length - 1].lab)} · 하루 평균 수입 ÷ 목표 ${adFmt(g1)}원</span></div>${c.ids.map(b => {
    const s = adSum(span.map(d => adRow(d, [b], c.idx))), nb = span.filter(d => d >= bf[b]).length, av = s.won / Math.max(1, nb);
    return `<div class="adp-pb"><div class="adp-pbh"><i class="adp-sw" style="background:${adColor(b)}"></i><b>${esc(b)}</b><span class="adp-r"><span class="sm">하루</span> <b class="mono">${adFmt(av)}원</b> <span class="sm">· 목표의 ${Math.round(100 * av / g1)}%</span></span></div>
      <div class="adp-prog"><i style="width:${Math.min(100, 100 * av / g1)}%;background:${adColor(b)}"></i></div><span class="sm">${nb < n0 ? `${esc(revLabel(bf[b]))}부터 ${nb}일 · ` : ""}기간 합계 ${adFmt(s.won)}원 · 전체 수입의 ${tot.won ? Math.round(100 * s.won / tot.won) : 0}% · CTR ${adTxt(adVal(s, "ctr"), "ctr")}</span></div>`; }).join("")}</div>`;
  // 요약 4칸과 같은 4열(사용자 확정 2026-12-18, NBLOG-735): 그래프 3 | Balance 1 → Revenue by Post 2 | By Blog 1 | Ad Placements 1 → Reports 2 | Revenue per Visitor 2
  el.innerHTML = summ + `<div class="adp-g4">${chart}${settle}${adPosts(data, c)}${blogs}${areas}${reports}${adUv(data, c)}</div>`;
  el._ad = {rows, data, table: [["날짜", "노출수", "클릭수", "클릭률", "수입 예정액"], ...rows.map(r => [r.d, r.imp, r.clicks, adVal(r, "ctr").toFixed(2), r.won])]};
  const wrap = el.querySelector(".adp-plotw");
  if (wrap) {
    // 여러 블로그면 블로그 색으로 쌓는다 — 클릭률은 더할 수 없어 한 막대
    const multi = m !== "ctr" && c.ids.length > 1;
    revPlot(wrap, rows.map(r => ({...r, v: adVal(r, m), parts: multi ? r.pm[m] : null})), {view, hi: AD.hi, ids: multi ? c.ids : [],
      fill: c.ids.length === 1 ? adColor(c.ids[0]) : "var(--accent)", pct: m === "ctr", suffix: m === "won" ? "원" : "회", label: metricN,
      txt: v => adTxt(v, m), per: r => c.ids.length > 1 ? c.ids.map(b => [b, m === "ctr" ? (r.pm.imp[b] ? 100 * r.pm.clicks[b] / r.pm.imp[b] : 0) : r.pm[m][b] || 0]) : [],
      foot: r => `수입 ${adFmt(r.won)}원 · 노출 ${adFmt(r.imp)} · 클릭 ${adFmt(r.clicks)} · CTR ${adTxt(adVal(r, "ctr"), "ctr")}`,
      tip: `막대·점을 누르면 ${c.ids.length > 1 ? "블로그별 값" : "그날 노출·클릭"}`,
      detail: {kind: "ad", src: data.ad_daily || {}, st: AD, ids: c.ids},   // 그날 수익 많은 글(NBLOG-724)
      pick: i => { AD.hi = i; adRender(el, data); }});
  }

}

function adDrop(c) {
  // 체크박스 여러 개(OPS-726) — 수집 중인 블로그만 고를 수 있다. 전체 해제·0곳도 된다(OPS-742). 아바타 = 고른 블로그 색 2x2
  const one = c.ids.length === 1 && c.all.find(a => a.blog === c.ids[0]);
  const opt = a => { const st = adStatus(a), live = c.liveIds.includes(a.blog), ck = c.ids.includes(a.blog);
    return `<label class="adp-opt${live ? "" : " dim"}"><input type="checkbox" data-blog="${esc(a.blog)}"${ck ? " checked" : ""}${!live ? " disabled" : ""}><i class="adp-av" style="background:${adColor(a.blog)}"></i><span class="adp-ot"><b>${esc(a.blog)}</b><span class="sm">${esc(a.name || "")}${a.media ? " · 매체 " + a.media : ""}</span></span><span class="chip ${st[1]}">${esc(st[0])}</span></label>`; };
  const av = revPickAv(AD.sel && c.ids);   // '전체' 아이콘·명의 소제목은 쇼핑커넥트와 같게(OPS-741·742)
  const title = !AD.sel ? "전체 블로그" : !c.ids.length ? "고른 블로그 없음" : one ? one.blog : `${c.ids[0]} 등 ${c.ids.length}곳`;
  const sub = !AD.sel ? `수집 중 ${c.live.length}곳 합산` : !c.ids.length ? "목록에서 고르기" : one ? [one.name, one.owner].filter(Boolean).join(" · ") : "고른 블로그 합산";
  return `<div class="adp-dd"><button type="button" class="adp-ddb" aria-haspopup="true" aria-expanded="${AD.open}" data-dd="1">${av}
    <span class="adp-ot"><b>${esc(title)}</b><span class="sm">${esc(sub)}</span></span><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
    ${AD.open ? `<div class="adp-ddp" role="group" aria-label="볼 블로그 고르기"><label class="adp-opt"><input type="checkbox" data-all="1"${AD.sel ? "" : " checked"}>${revPickAv(null)}<span class="adp-ot"><b>전체 블로그</b><span class="sm">수집 중인 블로그 모두</span></span></label>
      ${revGroups(c.all, a => a.blog, opt)}</div>` : ""}</div>`;
}

// 글별 추정 수익 — 어드바이저 글별 비율 × 그날 애드포스트 값(NBLOG-385). 전체면 블로그 합침.
// 기간은 그래프와 같은 세트를 따로 고른다(기본 30일) — 날짜 범위도 그래프와 같은 revRange(NBLOG-729)
// 글 순위 목록만 — 칸별·제목 기준 묶음과 설명 문단은 뺐다(NBLOG-731). 꼭 필요한 경고만 제목 옆 ⓘ
function adPosts(data, c) {
  const at0 = (data.advisor || []).filter(a => a.attrib && a.attrib.days && c.ids.includes(a.blog));
  const card = (body, warn) => `<div class="box adp-card adp-posts"><div class="adp-ch"><b>Revenue by Post · est.${warn ? helpHtml(warn) : ""}</b>${adPick("rp", "기간", AD_PRESETS)}</div>${body}</div>`;
  if (!at0.length) return card(`<span class="sm">자료 없음 — 수집 중인 블로그만(track_views 가 다음 회차에 모은다)</span>`);
  const [a0, z] = revRange(AD.rp, c.first, c.last), a = a0 < c.first ? c.first : a0;
  const ps = [];
  let miss = 0;
  for (const x of at0) {
    const by = {}, D = x.attrib.days;
    for (const d of adDays(a, z)) {
      if (!D[d]) { if ((c.idx[x.blog][d] || {}).won) miss++; continue; }
      for (const [i, imp, clk = 0, rev = 0] of D[d]) { const o = by[i] || (by[i] = {imp: 0, clk: 0, rev: 0}); o.imp += imp; o.clk += clk; o.rev += rev; }
    }
    for (const i in by) { const [n, title] = x.attrib.posts[i]; ps.push({...by[i], b: x.blog, n, title}); }
  }
  const top = ps.sort((p, q) => q.rev - p.rev).slice(0, 10);
  // 기간 안에서 글별 수집 시작이 늦은 블로그 · 글별 비율 못 받은 날(그만큼 합이 모자람)
  const late = at0.filter(x => x.attrib.first > a).map(x => `${x.blog} ${revLabel(x.attrib.first)}`);
  const warn = [miss ? `글별 비율 못 받은 날 ${miss}일` : "", late.length ? `글별 수집 시작 ${late.join(", ")}` : ""].filter(Boolean).join(" · ");
  return card(top.map((t, i) => `<div class="adp-tp"><span class="mono sm">${i + 1}</span><span class="adp-tt"><span class="pt" title="${esc(t.title)}">${ext(`https://blog.naver.com/${t.b}/${t.n}`, t.title)}</span><span class="sm"><i class="adp-sw" style="background:${adColor(t.b)}"></i> ${esc(t.b)} · 노출 ${adFmt(t.imp)} · 클릭 ${adFmt(t.clk)} · 노출당 ${t.imp ? (t.rev / t.imp).toFixed(2) : "—"}원</span></span><span class="mono adp-r">${adFmt(t.rev)}원</span></div>`).join(""), warn);
}

// 방문자당 수익(목표 칸과 같은 data.goals) + 조회 1회당 수익(blog-a 7일, data.revenue)
function adUv(data, c) {
  const rows = (data.goals && data.goals.rows || []).filter(r => !AD.sel || AD.sel.includes(r.blog));
  return `<div class="box adp-card"><div class="adp-ch"><b>Revenue per Visitor · 7d</b><span class="sm">어제까지 7일 평균 · 목표 하루 ${adFmt(data.goals && data.goals.won || 5000)}원</span></div>
    <div class="scroll"><table><thead><tr><th class="l">블로그</th><th>하루 방문자</th><th>하루 수입</th><th>방문자 1명당</th><th>목표에 필요한 방문자</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td class="l"><i class="adp-sw" style="background:${adColor(r.blog)}"></i> ${esc(r.blog)}</td><td class="mono">${r.uv7 == null ? "—" : adFmt(r.uv7)}</td><td class="mono">${r.won7 == null ? "—" : adFmt(r.won7) + "원"}</td><td class="mono">${r.won_per_uv == null ? "—" : r.won_per_uv + "원"}</td><td class="mono">${r.need_uv ? adFmt(r.need_uv) + "명" : "—"}</td></tr>`).join("")}</tbody></table></div>
    ${!AD.sel || AD.sel.includes("blog-a") ? `<div class="adp-sub">조회 1회당 수익 · blog-a</div><div class="scroll"><table><thead><tr><th class="l">날짜</th><th>조회</th><th>수입</th><th>원 / 조회</th></tr></thead><tbody>${(data.revenue || []).map(r => `<tr><td class="l mono">${esc(r.d)}</td><td class="mono">${adFmt(r.pv)}</td><td class="mono">${adFmt(r.won)}원</td><td class="mono">${r.rpv ?? "—"}</td></tr>`).join("") || `<tr><td class="l" colspan="4">자료 없음</td></tr>`}</tbody></table></div>` : ""}</div>`;
}

function adMount(el, data) {
  el._data = data;
  adRender(el, data);
  if (el.dataset.bound) return;
  el.dataset.bound = "1";
  let w = el.clientWidth, rz;
  new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; clearTimeout(rz); rz = setTimeout(() => adRender(el, el._data), 150); } }).observe(el);
  el.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b || b.disabled || !el.contains(b)) return;
    const d = b.dataset;
    if (d.csv) {   // 기간별 표 그대로 CSV(엑셀 한글 깨짐 방지 BOM)
      const csv = "﻿" + el._ad.table.map(r => r.join(",")).join("\n"), a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], {type: "text/csv"})); a.download = `adpost-${AD.sel ? AD.sel.join("+") : "all"}-${el._ad.rows[0].d}.csv`; a.click(); URL.revokeObjectURL(a.href); return;
    }
    if (d.dd) AD.open = !AD.open;
    else if (d.hide) { AD.hide = !AD.hide; try { localStorage.setItem("dash.adHide", AD.hide ? "1" : "0"); } catch {} }
    else if (d.unit) { AD.unit = d.unit; AD.hi = -1; }
    else if (d.preset) { AD.preset = d.preset; AD.hi = -1; }
    else if (d.metric) AD.metric = d.metric;
    else if (d.view) AD.view = d.view;
    else if (d.tab) AD.tab = d.tab;
    else if (d.rp) AD.rp = d.rp;
    else return;
    adRender(el, el._data);
    if (d.dd && AD.open) el.querySelector(".adp-ddp input:not(:disabled)")?.focus();
    if (d.hide) el.querySelector(".adp-bigb")?.focus();
  });
  // 모바일 단위·기간 드롭다운 · 블로그 체크박스
  el.addEventListener("change", e => {
    const t = e.target, d = t.dataset;
    if (d.k) { AD[d.k] = t.value; AD.hi = -1; }
    else if (d.all) { AD.sel = t.checked ? null : []; AD.hi = -1; }   // 전체 선택·전체 해제(OPS-742)
    else if (d.blog) {
      const live = (el._data.adposts || []).filter(a => a.rows && a.rows.length).map(a => a.blog), s = new Set(AD.sel || live);
      t.checked ? s.add(d.blog) : s.delete(d.blog);
      AD.sel = live.filter(b => s.has(b)); AD.hi = -1;   // 다 고르면 adCtx 가 null(전체)로
    } else return;
    adRender(el, el._data);
    if (d.blog || d.all) el.querySelector(d.blog ? `.adp-ddp input[data-blog="${CSS.escape(d.blog)}"]` : ".adp-ddp input[data-all]")?.focus();
  });
  // 바깥을 누르면 블로그 목록·그래프 popover 닫기
  document.addEventListener("click", e => {
    let ch = false;
    if (AD.open && !e.target.closest(".adp-dd")) { AD.open = false; ch = true; }
    if (AD.hi >= 0 && !e.target.closest(".adp-plotw")) { AD.hi = -1; ch = true; }
    if (ch) adRender(el, el._data);
  });
  el.addEventListener("keydown", e => { if (e.key === "Escape" && AD.open) { AD.open = false; adRender(el, el._data); el.querySelector(".adp-ddb")?.focus(); } });
}
