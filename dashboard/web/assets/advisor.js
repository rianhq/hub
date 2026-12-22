// Naver › Labs › Keyword — Source 고르기 + 크리에이터 어드바이저 실시간 조회(NBLOG-621, 시안 캔버스 'Labs · Advisor' LabsAdvisor.dc.html).
// 종합 · Rising = 기존 Keyword Lab(#klab, keyword-lab.js) 그대로. 어드바이저 = POST /api/refresh?ca=<list|topics|detail> → refresh.py → naver-blog common.advisor_api(GET 만·30분 캐시).
// 조건을 바꿔도 조회를 누를 때만 받는다(시안). 같은 조건으로 다시 누르면 캐시를 건너뛰고 다시 받음. 10초 화면 갱신과 무관하게 한 번만 붙는다.
// 황금 키워드 발굴 사이트 BEST 20 — 풀네임 · favicon(assets/fav, Google s2 로 받아 둠 · 없으면 기본 지구)
const CA_SRC = [["크리에이터 어드바이저", "creator-advisor"], ["애드센스팜 실시간 검색어", "adsensefarm"], ["키워드마스터", "whereispost"], ["네이버 검색광고 키워드 도구", "searchad"],
  ["블랙키위", "blackkiwi"], ["판다랭크", "pandarank"], ["카똑똑", ""], ["네이버 자동완성·연관검색어", "naver"], ["네이버 데이터랩", "datalab"], ["네이버 쇼핑인사이트", "datalab"],
  ["구글 트렌드", "gtrends"], ["구글 서치 콘솔", "searchconsole"], ["구글 애드센스 리포트", "adsense"], ["AnswerThePublic", "answerthepublic"], ["Keyword Tool", "keywordtool"],
  ["시그널 실시간 검색어", "signal"], ["네이버 뉴스 랭킹", "naver"], ["다음 뉴스 랭킹", "daum-news"], ["썸트렌드", "sometrend"], ["유튜브 자동완성", "youtube"]];
const CA_ALL = [[0, "급상승 이슈 종합", "*"], ...CA_SRC.map(([t, f], i) => [i + 1, t, f])];
const CA_GLOBE = '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>', CA_RISE = '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>';
const caFav = f => f && f !== "*" ? `<img class="ca-fav" src="/assets/fav/${f}.png" alt="" width="18" height="18">`
  : `<svg class="ca-fav ca-favs" viewBox="0 0 24 24" aria-hidden="true">${f === "*" ? CA_RISE : CA_GLOBE}</svg>`;
const CA_AGES = [["", "전체"], ["01", "0-12세"], ["02", "13-18세"], ["03", "19-24세"], ["04", "25-29세"], ["05", "30-34세"], ["06", "35-39세"], ["07", "40-44세"],
  ["08", "45-49세"], ["09", "50-54세"], ["10", "55-59세"], ["11", "60세 이상"]];
const caKst = (n = 0) => new Date(Date.now() + 9 * 3600e3 - n * 864e5).toISOString().slice(0, 10);   // 서울 날짜 n일 전
const CA = {src: (() => { try { const v = +localStorage.getItem("labs.src"); return CA_ALL.some(x => x[0] === v) && localStorage.getItem("labs.src") != null ? v : 1; } catch { return 1; } })(),
  cbOpen: false, cbQ: "", cbAct: 0, mode: "demo", g: "", age: "07", cat: "", iv: "day", day: caKst(1), topics: null, topicsKey: "",
  q: null, list: null, ls: "rank", lsd: 1, sel: null, det: null, view: "list", busy: "", msg: "", dirty: false, seq: 0};
const caMD = s => s ? `${+s.slice(5, 7)}/${+s.slice(8, 10)}` : "";
const caHm = s => s ? `${s.slice(5, 7)}/${s.slice(8, 10)} ${s.slice(11, 16)}` : "-";
const caMan = v => v == null ? "-" : v >= 1e4 ? `${+(v / 1e4).toFixed(v >= 1e5 ? 0 : 1)}만` : Number(v).toLocaleString("ko-KR");
const caPost = (kind, body) => fetch(`/api/refresh?ca=${kind}`, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body),
  signal: AbortSignal.timeout(120000)}).then(r => r.json()).catch(e => ({ok: false, err: "fail", msg: String(e)}));
// 주간 = 끝난 주의 월요일, 월간 = 끝난 달의 1일(어드바이저가 다른 날은 400)
function caDate(iv, day) {
  const d = new Date(day + "T00:00:00Z"), y = new Date(caKst(1) + "T00:00:00Z");
  if (iv === "week") { d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); while (d.getTime() + 6 * 864e5 > y) d.setUTCDate(d.getUTCDate() - 7); }
  if (iv === "month") { d.setUTCDate(1); const e = new Date(d); e.setUTCMonth(e.getUTCMonth() + 1); if (e - 864e5 > y) d.setUTCMonth(d.getUTCMonth() - 1); }
  return d.toISOString().slice(0, 10);
}
const caPeriod = q => q.interval === "month" ? `${+q.date.slice(5, 7)}월` : q.interval === "week" ? `${caMD(q.date)} 주` : caMD(q.date);
const caWho = q => q.category || `${q.gender === "m" ? "남" : q.gender === "f" ? "여" : "전체"} ${(CA_AGES.find(a => a[0] === q.age) || CA_AGES[0])[1]}`;
const caTitle = q => q ? `${caWho(q)} · ${caPeriod(q)}` : "";
const caErr = r => r.err === "login" ? "로그인 만료 — blog-a 다시 로그인" : r.err === "rate" ? r.msg : r.err === "bad" ? `조건이 맞지 않음(${r.msg})` : `조회 실패 — ${r.msg || "응답 없음"}`;
const caChg = c => c == null ? ["NEW", "var(--warn)"] : c > 0 ? ["▲" + c, "var(--ok)"] : c < 0 ? ["▼" + -c, "var(--bad)"] : ["–", "var(--mute)"];
const CA_IC = {draft: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
  sched: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', pub: '<path d="M21 3 10.5 13.5"/><path d="M21 3l-6.5 18-4-7.5L3 9.5z"/>'};   // 종이비행기 = 보냄(발행)
const CA_STAGE = {pub: ["ok", "발행됨"], sched: ["warn", "예약"], draft: ["info", "임시저장 · 검토 중"]};   // 장부 기준(발행 > 예약 > 임시저장)
const caIc = (k, cls, tip) => `<button class="ca-ic ${cls}" type="button" data-tip="${esc(tip)}" aria-label="${esc(tip)}"><svg viewBox="0 0 24 24" aria-hidden="true">${CA_IC[k]}</svg></button>`;
const caTags = r => r.stage ? caIc(r.stage, CA_STAGE[r.stage][0], `${CA_STAGE[r.stage][1]} — ${r.ours}`) : "";   // 제목 바로 옆, 제목 글자색도 같은 색(NBLOG-633)
const caBadge = (k, cls, t) => `<span class="chip ca-bdg ${cls}"><svg viewBox="0 0 24 24" aria-hidden="true">${CA_IC[k]}</svg>${esc(t)}</span>`;
const caBadges = (D, mine) => (D.stage ? caBadge(D.stage, CA_STAGE[D.stage][0], `${CA_STAGE[D.stage][1]} · ${D.ours}`) : "")
  + (mine ? `<span class="chip info">TOP 20 에 우리 글 ${mine}</span>` : "");
const CA_EXT = `<svg class="ca-ext" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>`;

function caForm() {
  const tab = (on, attr, t) => `<button class="tab${on ? " on" : ""}" type="button" aria-pressed="${on}" ${attr}>${t}</button>`;
  const status = CA.busy ? "조회 중…" : CA.dirty || !CA.list ? "조건 바뀜 — 조회 누르면 받음" : "";
  return `<section class="box"><form class="ca-q" id="caform">
    <label>보기<nav class="tabs">${[["demo", "성별·연령별"], ["topic", "주제별"]].map(([k, t]) => tab(CA.mode === k, `data-mode="${k}"`, t)).join("")}</nav></label>
    ${CA.mode === "demo" ? `<label>성별<nav class="tabs">${[["", "전체"], ["m", "남"], ["f", "여"]].map(([k, t]) => tab(CA.g === k, `data-g="${k}"`, t)).join("")}</nav></label>
      <label>연령${ddHtml("", CA_AGES, CA.age, {attrs: 'data-ca="age"', label: "연령"})}</label>`
    : `<label>주제${CA.topics ? ddHtml("", CA.topics.map(t => [t, t]), CA.cat, {attrs: 'data-ca="cat"', label: "주제"}) : `<span class="sm">불러오는 중…</span>`}</label>`}
    <label>기간<nav class="tabs">${[["day", "일간"], ["week", "주간"], ["month", "월간"]].map(([k, t]) => tab(CA.iv === k, `data-iv="${k}"`, t)).join("")}</nav></label>
    <label>날짜${dHtml(`id="caday" min="${caKst(90)}" max="${caKst(1)}" required`, CA.day, "조회 날짜")}</label>
    <button class="ca-btn" type="submit"${CA.busy ? " disabled" : ""}>조회</button>
    <span class="sm ca-status" role="status">${esc(status)}</span></form>
    ${CA.msg ? `<div class="sm ca-msg">${esc(CA.msg)}</div>` : ""}</section>`;
}

function caListBox() {
  const L = CA.list;
  let body;
  // 목록 받는 중 = 스켈레톤(순위·검색어·숫자 3칸 모양 10줄, NBLOG-635)
  if (CA.busy === "list") body = `<div class="ca-skel" role="status" aria-label="목록 받는 중">${Array.from({length: 10}, (_, i) => `<div><i></i><i style="width:${42 + (i * 37) % 40}%"></i><i></i><i></i><i></i></div>`).join("")}</div>`;
  else if (!L) body = `<div class="empty-li">${CA.busy ? "조회 중…" : "조회를 누르면 받음"}</div>`;
  else if (!L.rows.length) body = `<div class="empty-li">그 날짜 집계 없음 — 어드바이저가 아직 안 만들었거나(자정 직후) 이 조건에 자료가 없음</div>`;
  else {
    // 검색량·발행량·노출 기회 = Keyword Lab 과 같은 잣대(klOppK·klRatio — keyword-lab.js, NBLOG-633). 열 머리 누르면 20위 안에서 정렬(NBLOG-634)
    const opp = r => klLow(r) ? null : klRatio(r);   // 검색 거의 없음·측정 전 = 값 없음('-'), 정렬은 늘 맨 아래
    const val = {rank: (r, i) => i, vol: r => r.vol, d30: r => r.d30, opp}[CA.ls];
    const rows = L.rows.map((r, i) => [r, i, val(r, i)]).sort((a, b) => a[2] == null ? (b[2] == null ? a[1] - b[1] : 1) : b[2] == null ? -1 : (a[2] - b[2]) * CA.lsd || a[1] - b[1]);
    const th = (k, t, tip, first) => { const on = CA.ls === k, d = on ? CA.lsd : first;
      return `<th class="ca-num" aria-sort="${on ? (d > 0 ? "ascending" : "descending") : "none"}"><button class="ca-sb${on ? " on" : ""}" type="button" data-ls="${k}" data-d="${first}" title="${esc(tip)}">${t}${on ? (d > 0 ? "↑" : "↓") : ""}</button></th>`; };
    const ox = r => { const v = opp(r); return v == null ? "-" : v >= 1000 ? "1천+" : v >= 10 ? String(Math.round(v)) : v.toFixed(1); };
    body = `<div class="scroll"><table class="ca-t"><thead><tr>${th("rank", "순위", "어드바이저 순위", 1)}<th>변동</th><th>검색어</th>${th("vol", "검색량", "월 검색량 · 검색광고 최근 30일 PC+모바일", -1)}
      ${th("d30", "발행량", "최근 30일 블로그 글 중 제목에 검색어가 든 글 · ≈ = 최신 300개로 추정", 1)}${th("opp", "기회", "노출 기회 = 검색량 ÷ 발행량(배) · 초록 10+ · 파랑 3~10 · 보통 1~3 · 노랑 1 미만 · - = 검색 거의 없음 또는 측정 전", -1)}</tr></thead><tbody>${rows.map(([r, i]) => {
      const on = r.q === CA.sel, [c, cc] = caChg(r.chg), [ot, oc] = klOppK(r), st = r.stage ? " " + CA_STAGE[r.stage][0] : "";
      return `<tr class="${on ? "sel" : ""}" data-k="${esc(r.q)}"><td class="mono ca-rk ca-num">${i + 1}</td><td class="mono" style="color:${cc};white-space:nowrap">${r.chg == null ? `<span class="ca-new">NEW</span>` : esc(c)}</td>
        <td><span class="ca-nm"><button class="ca-row${st}" type="button" aria-pressed="${on}">${esc(r.q)}</button>${caTags(r)}</span></td>
        <td class="mono ca-num">${caMan(r.vol)}</td><td class="mono ca-num">${r.d30 == null ? "-" : (r.capped ? "≈" : "") + caMan(r.d30)}</td>
        <td class="mono ca-num ca-opp ${opp(r) == null ? "" : oc}" data-tip="노출 기회 ${esc(ot)}">${ox(r)}</td></tr>`; }).join("")}</tbody></table></div>`;
  }
  return `<section class="box ca-list"><div class="ca-lh"><span class="st">Search Inflow</span>${L ? `<span class="sm mono" data-tip="받은 시각">${caHm(L.fetched_at)}</span>` : ""}</div>${body}</section>`;
}

// 모바일(760px 이하) 상세 모달 머리 — 위에 붙는 둥근 제목 바 + 오른쪽 둥근 × (NBLOG-637). 배지는 순위·우리 글만, 큰 화면은 숨김
const caMhd = (kw, extra = "") => kw ? `<header class="ca-mhd"><div class="ca-mpill"><span class="ca-mt">${esc(kw)}</span>${extra}
  <a class="ca-mnv" href="https://search.naver.com/search.naver?ssc=tab.blog.all&amp;query=${encodeURIComponent(kw)}" target="_blank" rel="noopener">네이버</a></div>
  <button class="ca-mx" type="button" data-back="1" aria-label="닫기">×</button></header>` : "";

function caDetailBox() {
  const D = CA.det, q = CA.q, back = `<button class="ca-back" type="button" data-back="1" aria-label="닫기">×</button>`;   // 태블릿 이하 모달 닫기(PC 는 숨김)
  if (!D || D.keyword !== CA.sel) return `<div class="ca-detail">${caMhd(CA.sel)}<section class="box ca-dcard">${back}<div class="empty-li">${CA.sel ? (CA.busy ? "조회 중…" : CA.msg ? esc(CA.msg) : "") : "목록에서 검색어를 누르면 상세"}</div></section></div>`;
  const kw = D.keyword, row = (CA.list?.rows || []).find(r => r.q === kw), rank = (CA.list?.rows || []).indexOf(row) + 1, got = caHm(D.fetched_at);
  const dist = D.dist.map(d => ({a: d.age, m: 100 * ((d.genderList.find(x => x.gender === "m") || {}).ratio || 0), f: 100 * ((d.genderList.find(x => x.gender === "f") || {}).ratio || 0)}));
  const ageT = a => (CA_AGES.find(x => x[0] === a) || ["", a])[1].replace("세 이상", "+").replace("세", "");
  let top = null;
  dist.forEach(d => [["남", d.m], ["여", d.f]].forEach(([g, v]) => { if (!top || v > top.v) top = {g, v, a: d.a}; }));
  // 고른 필터 층 — 성별·연령을 고른 만큼 합. 둘 다 전체거나 주제별이면 40대+(Keyword Lab 과 같은 잣대)
  const fq = q.category ? null : {g: q.gender, a: q.age};
  const pick = fq && (fq.g || fq.a) ? {t: `${fq.g === "m" ? "남" : fq.g === "f" ? "여" : "전체"} ${fq.a ? ageT(fq.a) : ""}`.trim(), v: dist.filter(d => !fq.a || d.a === fq.a).reduce((s, d) => s + (fq.g === "m" ? d.m : fq.g === "f" ? d.f : d.m + d.f), 0), s: "고른 필터 층"}
    : {t: "40대+", v: dist.filter(d => d.a >= "07").reduce((s, d) => s + d.m + d.f, 0), s: "검색한 사람 중"};
  const mine = D.posts.filter(p => p.myContent).length;
  const T = D.trend, last = T[T.length - 1], peak = last && last.inflowRatio > 0 && last.inflowRatio >= Math.max(...T.map(t => t.inflowRatio || 0));
  const X = i => (i * 600 / Math.max(1, T.length - 1)).toFixed(1), Y = v => (84 - (v || 0) * 78).toFixed(1);
  // 데이터랩은 구간 최고 = 1 인 상대값뿐 — 월 검색량(검색광고 최근 30일 합)을 날짜별 몫으로 나눠 '≈ 하루 N회'. 블로그 유입은 환산할 절대값이 없어 지수(최고 = 100)
  const sSum = T.reduce((a, t) => a + (t.datalabSearch || 0), 0), per = D.vol?.total && sSum ? D.vol.total / sSum : null;
  const est = v => per ? "≈ " + caMan(Math.round((v || 0) * per)) + "회" : Math.round((v || 0) * 100) + "";
  const pk = T.reduce((b, t, i) => (t.datalabSearch || 0) > (T[b].datalabSearch || 0) ? i : b, 0);
  const tips = T.map((t, i) => `<i style="left:${(i / Math.max(1, T.length - 1) * 100).toFixed(2)}%;width:${(100 / Math.max(1, T.length - 1)).toFixed(2)}%;margin-left:-${(50 / Math.max(1, T.length - 1)).toFixed(2)}%" data-tip="${caMD(t.date)} · 검색 ${est(t.datalabSearch)} · 블로그 유입 ${Math.round((t.inflowRatio || 0) * 100)}"></i>`).join("");
  const line = k => T.map((t, i) => X(i) + "," + Y(t[k])).join(" ");
  const ticks = T.length ? [0, Math.round((T.length - 1) / 3), Math.round(2 * (T.length - 1) / 3), T.length - 1].map(i => `<span>${caMD(T[i].date)}</span>`).join("") : "";
  const yd = caKst(1), dayWord = q.interval === "day" ? (q.date === yd ? "어제 하루" : `${caMD(q.date)} 하루`) : caPeriod(q);
  const pm = Math.max(1e-9, ...dist.map(d => Math.max(d.m, d.f)));
  const hi = (d, g) => top && top.a === d.a && top.g === g ? " ca-hi" : "";   // 가장 많이 찾는 칸 = 노랑
  const pyr = dist.slice().reverse().map(d => `<div class="m"><span class="mono sm${hi(d, "남")}">${d.m.toFixed(1)}</span><i style="width:${Math.round(d.m / pm * 88)}%;background:var(--info)"></i></div>
    <div class="a${fq && d.a === fq.a ? " on" : ""}">${ageT(d.a)}</div><div class="f"><i style="width:${Math.round(d.f / pm * 88)}%;background:var(--cat-6)"></i><span class="mono sm${hi(d, "여")}">${d.f.toFixed(1)}</span></div>`).join("");
  // 제목에 많이 쓴 말 — 시안 그대로: 글자·숫자 덩어리 → 끝 조사 떼기 → 두 글자+ · 흔한 말과 검색어 자체 빼기 → 글마다 한 번씩 세어 상위 10
  const J = /(은|는|이|가|을|를|과|와|의|도|로|에|부터|까지)$/;
  const STOP = new Set(["더", "뉴", "신형", "드디어", "진짜", "아니고", "정리", yd.slice(0, 4), ...kw.split(/\s+/).flatMap(w => [w, w.replace(J, "")])]);
  const cnt = {};
  D.posts.forEach(p => new Set((p.title.match(/[가-힣A-Za-z0-9]+/g) || []).map(w => w.replace(J, "")).filter(w => w.length > 1 && !STOP.has(w))).forEach(w => { cnt[w] = (cnt[w] || 0) + 1; }));
  const words = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const chip1 = row ? `<span class="chip ca-acc">${esc(q.category || caWho(q).replace("세 이상", "+").replace("세", ""))} ${rank}위 · ${row.chg == null ? "새로" : caChg(row.chg)[0].replace("–", "그대로")}</span>` : "";
  const mrk = row ? `<span class="ca-mrk mono">${rank}위${row.chg == null ? " NEW" : row.chg ? " " + caChg(row.chg)[0] : ""}</span>` : "";
  return `<div class="ca-detail">${caMhd(kw, mrk + caTags(D))}<section class="box ca-dcard">${back}
    <div class="ca-dh"><div class="ca-dt"><span class="ca-kw">${esc(kw)}</span>${chip1}${peak ? `<span class="chip">${q.date === yd ? "어제" : caMD(T[T.length - 1].date)} 유입 = 30일 최고</span>` : ""}${caBadges(D, mine)}</div>
      <div class="ca-dt"><span class="sm mono" data-tip="받은 시각">${got}</span><a class="ca-btn ghost ca-sm" href="https://search.naver.com/search.naver?ssc=tab.blog.all&amp;query=${encodeURIComponent(kw)}" target="_blank" rel="noopener">네이버 검색 ›</a></div></div>
    <div class="ca-two"><div class="ca-col ca-pane">
      <div><div class="ca-h"><span class="st">Trend <span class="sm" style="font-weight:400"><span style="color:var(--warn);font-weight:600" data-tip="${D.vol ? `검색광고 최근 30일 · PC ${caMan(D.vol.pc)} · 모바일 ${caMan(D.vol.mobile)}` : "월 검색량 못 잼"}">월 ${caMan(D.vol?.total)}</span> · ${per ? `하루 평균 ${est(sSum / T.length)} · 최고 ${T.length ? caMD(T[pk].date) + " " + est(T[pk].datalabSearch) : "-"}` : "최고 = 100(횟수 환산 없음)"}</span></span><span class="sm"><span style="color:var(--warn)">━</span> 검색 <span style="color:var(--accent);margin-left:8px">━</span> 블로그 유입(최고 100)</span></div>
        ${T.length ? `<div class="ca-trw"><div class="ca-y sm mono"><span>${est(1)}</span><span>${est(0.5)}</span><span>0</span></div>
        <div class="ca-trp"><svg class="ca-tr" viewBox="0 0 600 90" preserveAspectRatio="none" role="img" aria-label="${esc(kw)} 최근 30일 검색·블로그 유입 추이 — 날짜에 올리면 값"><line x1="0" y1="6" x2="600" y2="6"/><line x1="0" y1="45" x2="600" y2="45"/><line x1="0" y1="84" x2="600" y2="84" class="b"/>
        <polyline points="${line("datalabSearch")}" class="s"/><polyline points="${line("inflowRatio")}" class="i"/></svg><div class="ca-hit">${tips}</div></div>
        <span></span><div class="sm mono ca-x">${ticks}</div></div>` : `<div class="sm">추이 없음</div>`}</div></div>
      <div class="ca-col ca-pane"><div class="ca-h"><span class="st">Gender · Age <span class="sm" style="font-weight:400">${dayWord}${dist.length ? ` · ${esc(pick.t)} <b style="color:var(--accent-ink)">${pick.v.toFixed(1)}%</b>` : ""}</span></span><span class="sm"><span style="color:var(--info)">■</span> 남 <span style="color:var(--cat-6);margin-left:6px">■</span> 여</span></div>
        ${dist.length ? `<div class="ca-pyr">${pyr}</div>` : `<div class="sm">분포 없음</div>`}</div></div>
    </section>
    <section class="box ca-dcard"><div class="ca-h"><span class="st">Top 20</span><span class="sm mono" data-tip="받은 시각">${got}</span></div>
      ${words.length ? `<div class="ca-chips ca-words">${words.map(([t, n]) => `<span class="chip" data-tip="제목 20개 중 ${n}개에 쓴 말">${esc(t)}<b class="mono">${n}</b></span>`).join("")}</div>` : ""}
      ${D.posts.length ? `<div class="scroll ca-ps"><table class="ca-t"><tbody>${D.posts.map((p, i) => { const u = /^https?:\/\//.test(p.metaUrl) ? String(p.metaUrl).replace(/^http:/, "https:") : "#";
        return `<tr><td class="mono sm">${i + 1}</td><td><a class="ca-pl" href="${esc(u)}" target="_blank" rel="noopener">${esc(p.title)}${CA_EXT}</a>${p.myContent ? ` <span class="chip k info">우리 글</span>` : ""}</td><td class="sm mono">${esc(u.split("/")[3] || "")}</td></tr>`; }).join("")}</tbody></table></div>` : `<div class="sm">유입된 게시물 없음</div>`}
      <div class="ca-an"><span class="st">Analysis</span>
        <div class="ca-ana"><div><b>공통 구조</b><span class="sm">—</span></div><div><b>빠진 내용</b><span class="sm">—</span></div><div><b>우리 블로그 각도</b><span class="sm">—</span></div></div></div></section></div>`;
}

function caDraw() {
  const box = $("advisor");
  $("klab").hidden = CA.src !== 0;
  box.hidden = CA.src === 0;
  if (CA.src === 0) return;
  if (CA.src !== 1) {
    const [, t, f] = CA_ALL[CA.src];
    box.innerHTML = `<div class="box ca-other"><span class="st">${caFav(f)} ${esc(t)}</span><span class="sm">준비 중</span></div>`;
    return;
  }
  box.innerHTML = `<div class="ca">${caForm()}<div class="ca-grid v-${CA.view}">${caListBox()}${caDetailBox()}</div></div>`;
  // 태블릿 이하 = 상세가 목록 위 모달(NBLOG-636, CSS 가 띄움 — 다시 그려도 열린 채). 포커스는 닫기 버튼으로
  const dt = box.querySelector(".ca-detail");
  if (CA.view === "detail" && caNarrow()) {
    Object.entries({role: "dialog", "aria-modal": "true", "aria-label": `${CA.sel || ""} 상세`}).forEach(([k, v]) => dt.setAttribute(k, v));
    if (!dt.contains(document.activeElement)) [...dt.querySelectorAll("[data-back]")].find(b => b.getClientRects().length)?.focus({preventScroll: true});   // 보이는 닫기(모바일 = 머리 ×)
  }
}
const caNarrow = () => matchMedia("(max-width: 1100px)").matches;
function caClose() {   // 모달 닫기 — 누른 줄로 포커스 되돌림
  CA.view = "list"; caDraw();
  $("advisor").querySelector(`tr[data-k="${CSS.escape(CA.sel || "")}"] .ca-row`)?.focus({preventScroll: true});
}

// Source = 입력창 자체가 검색(MUI Autocomplete 식) — 누르면 전체 목록, 치면 거른다. 고르거나 Esc·바깥 누름이면 고른 이름으로 돌아간다
function caOpts() {
  const q = CA.cbQ.trim().toLowerCase();
  return CA_ALL.filter(([, t]) => !q || t.toLowerCase().includes(q));
}
function caSrcDraw(el) {
  const [, t, f] = CA_ALL.find(x => x[0] === CA.src);
  el.innerHTML = `<div class="ca-cb"><div class="ca-cbw">${caFav(f)}<input id="cbq" class="ca-cbi" type="text" role="combobox" aria-label="Source" aria-autocomplete="list" aria-expanded="false" aria-controls="cbl" autocomplete="off" spellcheck="false" value="${esc(t)}">
    <button class="ca-car" type="button" id="cabtn" tabindex="-1" aria-label="목록 열기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></div>
    <ul class="ca-pop ca-l" id="cbl" role="listbox" hidden></ul></div>`;
}
function caOpen(el, on) {
  const ul = el.querySelector("#cbl"), inp = el.querySelector("#cbq");
  CA.cbOpen = on; ul.hidden = !on; inp.setAttribute("aria-expanded", on);
  el.querySelector(".ca-cb").classList.toggle("open", on);
  if (on) { CA.cbQ = ""; CA.cbAct = Math.max(0, CA_ALL.findIndex(x => x[0] === CA.src)); caOptsDraw(el); }
  else { CA.cbQ = ""; inp.value = CA_ALL.find(x => x[0] === CA.src)[1]; inp.removeAttribute("aria-activedescendant"); }
}
function caOptsDraw(el) {
  const os = caOpts(), q = CA.cbQ.trim().toLowerCase(), ul = el.querySelector("#cbl");
  CA.cbAct = Math.min(Math.max(0, CA.cbAct), Math.max(0, os.length - 1));
  ul.innerHTML = os.map(([n, t, f], i) => {
    const k = q ? t.toLowerCase().indexOf(q) : -1, name = k < 0 ? esc(t) : esc(t.slice(0, k)) + `<mark>${esc(t.slice(k, k + q.length))}</mark>` + esc(t.slice(k + q.length));
    return `<li role="option" id="cbo${n}" aria-selected="${CA.src === n}" class="ca-o${i === CA.cbAct ? " act" : ""}${CA.src === n ? " on" : ""}" data-src="${n}">${caFav(f)}<span>${name}</span></li>`; }).join("")
    || `<li class="sm ca-none">맞는 소스 없음</li>`;
  el.querySelector("#cbq").setAttribute("aria-activedescendant", os.length ? "cbo" + os[CA.cbAct][0] : "");
  ul.querySelector(".act")?.scrollIntoView({block: "nearest"});
}
function caPick(el, n) {
  CA.src = n; CA.cbOpen = false; CA.cbQ = "";
  try { localStorage.setItem("labs.src", String(n)); } catch {}
  caSrcDraw(el);
  caDraw();
  if (n === 1 && !CA.list && !CA.busy) caRun(false);
}

async function caTopics() {
  const q = {interval: CA.iv, date: caDate(CA.iv, CA.day)}, key = q.interval + q.date;
  if (CA.topicsKey === key && CA.topics) return;
  CA.topics = null; CA.topicsKey = key; caDraw();
  const r = await caPost("topics", q);
  if (CA.topicsKey !== key) return;
  CA.topics = r.ok ? r.topics : [];
  if (!r.ok) CA.msg = caErr(r);
  if (!CA.topics.includes(CA.cat)) CA.cat = CA.topics[0] || "";
  caDraw();
}

async function caDetail(kw, force) {
  const seq = ++CA.seq;
  CA.sel = kw; CA.busy = "detail"; CA.msg = ""; caDraw();
  const r = await caPost("detail", {...CA.q, keyword: kw, force});
  if (seq !== CA.seq) return;
  CA.busy = "";
  if (r.ok) CA.det = r; else CA.msg = caErr(r);
  caDraw();
}

async function caRun(force, kw) {   // kw = 목록을 받은 뒤 그 검색어 상세(주제별 Best 5 에서 누름, OPS-758) — 없으면 첫 검색어
  const q = {interval: CA.iv, date: caDate(CA.iv, CA.day), force: false};
  if (CA.mode === "topic") {
    if (!CA.cat) { CA.msg = "주제 목록을 아직 못 받음"; caDraw(); return; }
    q.category = CA.cat;
  } else Object.assign(q, {gender: CA.g, age: CA.age});
  q.force = !!force;
  const seq = ++CA.seq;
  CA.busy = "list"; CA.msg = ""; CA.dirty = false; caDraw();
  const r = await caPost("list", q);
  if (seq !== CA.seq) return;
  CA.busy = "";
  if (!r.ok) { CA.msg = caErr(r); CA.list = null; CA.det = null; CA.sel = null; caDraw(); return; }
  delete q.force;
  CA.q = q; CA.list = r; CA.det = null; CA.sel = null;
  if (kw || r.rows.length) return caDetail(kw || r.rows[0].q, force);   // 목록 첫 검색어를 처음 상세로
  caDraw();
}

function caMount(srcEl) {
  if (srcEl.dataset.on) return;
  srcEl.dataset.on = 1;
  const box = $("advisor");
  caSrcDraw(srcEl);
  caDraw();
  if (CA.src === 1) caRun(false);
  srcEl.addEventListener("mousedown", e => {   // 목록·화살표 누름이 입력창 blur 보다 먼저
    const o = e.target.closest("[data-src]");
    if (o) { e.preventDefault(); caPick(srcEl, +o.dataset.src); return; }
    if (e.target.closest("#cabtn")) { e.preventDefault(); const inp = srcEl.querySelector("#cbq"); caOpen(srcEl, !CA.cbOpen); if (CA.cbOpen) inp.focus(); }
  });
  srcEl.addEventListener("focusin", e => { if (e.target.id === "cbq" && !CA.cbOpen) { caOpen(srcEl, true); e.target.select(); } });
  srcEl.addEventListener("focusout", e => { if (e.target.id === "cbq" && CA.cbOpen) caOpen(srcEl, false); });
  srcEl.addEventListener("input", e => { if (e.target.id === "cbq") { CA.cbQ = e.target.value; CA.cbAct = 0; caOptsDraw(srcEl); } });
  srcEl.addEventListener("keydown", e => {
    if (e.target.id !== "cbq") return;
    if (!CA.cbOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); return caOpen(srcEl, true); }
    const os = caOpts();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); CA.cbAct = (CA.cbAct + (e.key === "ArrowDown" ? 1 : -1) + os.length) % Math.max(1, os.length); caOptsDraw(srcEl); }
    else if (e.key === "Enter") { e.preventDefault(); if (CA.cbOpen && os[CA.cbAct]) caPick(srcEl, os[CA.cbAct][0]); }
    else if (e.key === "Escape") { e.preventDefault(); caOpen(srcEl, false); e.target.select(); }
  });

  const changed = o => { Object.assign(CA, o, {dirty: true, msg: ""}); caDraw(); };
  document.addEventListener("keydown", e => { if (e.key === "Escape" && CA.view === "detail" && caNarrow() && !box.hidden) caClose(); });
  box.addEventListener("click", e => {
    if (e.target.classList.contains("ca-detail") && CA.view === "detail" && caNarrow()) return caClose();   // 모달 바깥(어두운 곳)
    const sb = e.target.closest("[data-ls]");   // 목록 정렬 — 같은 열 다시 누르면 방향 바꿈
    if (sb) { CA.lsd = CA.ls === sb.dataset.ls ? -CA.lsd : +sb.dataset.d; CA.ls = sb.dataset.ls; caDraw(); return; }
    if (e.target.closest("[data-tip]")) return;   // 말풍선은 common.js 공용 tipbox(hover·탭)
    const t = e.target.closest("[data-mode],[data-g],[data-iv],[data-k],[data-back]");
    if (!t) return;
    if (t.dataset.mode) { changed({mode: t.dataset.mode}); if (CA.mode === "topic") caTopics(); }
    else if (t.dataset.g != null) changed({g: t.dataset.g});
    else if (t.dataset.iv) { changed({iv: t.dataset.iv}); if (CA.mode === "topic") caTopics(); }
    else if (t.dataset.back) caClose();
    else {
      CA.view = "detail";
      if (t.dataset.k === CA.sel && CA.det?.keyword === CA.sel) caDraw(); else caDetail(t.dataset.k, false);
    }
  });
  box.addEventListener("change", e => {
    // 연령·주제 = 공용 드롭다운(ddHtml) — <select> 는 common.js 가 id 없이 바꿔 끼워 예전엔 고른 값이 안 들어갔다
    if (e.target.dataset.ca === "age") changed({age: e.target.value});
    else if (e.target.dataset.ca === "cat") changed({cat: e.target.value});
    else if (e.target.id === "caday" && e.target.value) { changed({day: e.target.value > caKst(1) ? caKst(1) : e.target.value < caKst(90) ? caKst(90) : e.target.value}); if (CA.mode === "topic") caTopics(); }
  });
  box.addEventListener("submit", e => {
    e.preventDefault();
    if (CA.busy) return;
    const q = {interval: CA.iv, date: caDate(CA.iv, CA.day), ...(CA.mode === "topic" ? {category: CA.cat} : {gender: CA.g, age: CA.age})};
    caRun(!!CA.q && JSON.stringify(q) === JSON.stringify(CA.q));   // 같은 조건 다시 = 캐시 건너뛰고 다시 받기
  });
}
