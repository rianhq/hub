// hub.example.com 공통(OPS-610) — 메뉴·데이터 조회·작은 도우미. 페이지 JS 는 render 만 맡는다.
// 데이터 단위 = 채널 하나에 JSON 하나. page = 메뉴 화면(수익 프로그램), tab = 그 화면 안 채널 탭(?t=)
const PAGES = [
  {id: "naver-blog", page: "naver-blog", name: "Naver", data: "data/naver-blog.json"},   // 블로그·쇼핑커넥트·클립 — 네이버에서 하는 것 한 메뉴(사용자 2026-11-25, NBLOG-510)
  // Threads = 수익 프로그램이 아니라 유입 채널(쿠파스·블로그 유입 함께) — 메뉴 하나로 통합(OPS-661). 쿠팡 수익은 Coupang Partners 화면
  {id: "threads", page: "threads", tab: "overview", tabName: "Threads", label: "Overview", name: "Threads",
   data: "data/threads.json", itemsNote: "게시 장부 기준 · 승인·답장은 Manage 탭에서"},
  {id: "wp-site", page: "google-adsense", tab: "wordpress", tabName: "WordPress", name: "Google AdSense · WordPress",
   data: "data/wp-site.json", itemsNote: "공개 글 · 사이트 REST 기준"},
  {id: "shop-blog", page: "google-adsense", tab: "tistory", tabName: "Tistory", name: "Google AdSense · Tistory",
   data: "data/shop-blog.json", itemsNote: "장부 기록 기준 · 공개 여부는 티스토리에서 확인"},
].map(p => ({...p, href: `/${p.page}.html${p.tab ? "?t=" + p.tab : ""}`}));
// LNB — 묶음 하위(수익 프로그램)는 아이콘 없이. 상위 아이콘 색은 브랜드가 아니라 메뉴 순서대로 nav-1~(dashboard.css)
const MENU = [
  {id: "overview", name: "Dashboard", href: "/", icon: "overview"},
  {id: "side", name: "Side Hustles", icon: "briefcase", items: [
    {id: "naver-blog", name: "Naver"}, {id: "coupang-partners", name: "Coupang Partners"}, {id: "google-adsense", name: "Google AdSense"}, {id: "threads", name: "Threads"}, {id: "instagram", name: "Instagram"}]},
  // 계속 올라오는 자료 수집(OPS-673) — 메뉴 하나, 안에서 탭(Overview·묶음별 ?t=)으로 나눈다(사용자 2026-12-02, OPS-719)
  {id: "crawl", name: "Crawling", href: "/crawling.html", icon: "download"},
  {id: "infra", name: "Infra", href: "/infra.html", icon: "server"},
].map(m => m.items ? {...m, items: m.items.map(i => ({...i, href: i.href || `/${i.id}.html`}))} : m);
const menuName = id => MENU.flatMap(m => m.items || [m]).find(i => i.id === id)?.name;
const FAULT = new Set(["cron", "login", "bt3", "data", "scan"]);   // 고장 — 나머지 확인 칸은 할 일

// 본문 id 는 <main> 안에서 먼저 찾는다 — 스켈레톤이 기억해 둔 지난 화면 사본(같은 id)이 로딩 중·사라지는 중에 문서 앞쪽에 함께 있다
const MAIN = document.querySelector(".main");
const $ = id => MAIN.querySelector("#" + CSS.escape(id)) || document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
const ext = (url, label) => /^https?:\/\//.test(url || "") ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>` : esc(label);
const pageOf = id => PAGES.find(p => p.id === id);
const kindOf = c => c.kind || (FAULT.has(c.key) ? "고장" : "할 일");

// 데이터가 못 믿을 상태면(실패·형식 이상·15분 넘게 갱신 없음) 그 이유, 아니면 null
function dataProblem(d) {
  if (!d || d.error) return d && d.error || "데이터 없음";
  const t = Date.parse(d.generated_at);
  if (!t || !Array.isArray(d.checks)) return "형식 이상 — build.py 확인";
  if ((d.errors || []).length) return d.errors.join(" · ");
  const age = (Date.now() - t) / 60000;
  return age > 15 ? `${Math.round(age)}분째 갱신 없음 — build.py 크론 확인` : null;
}
// 화면에 쓸 확인 칸 — 못 믿을 데이터면 '데이터' 칸 하나로 바꾼다(오래된 수치로 정상·완료 판정 안 함)
function checksOf(d) {
  const why = dataProblem(d);
  return why ? [{key: "data", name: "데이터", level: "bad", value: "확인 필요", detail: why, kind: "고장"}] : d.checks;
}
// Needs Attention 목록 — 화면 전체 오류(errors)는 위 배너 대신 오류 하나에 빨간 항목 하나(사용자 2026-12-18 '네이버 블로그 화면과 맞춰', NBLOG-720).
//   그 오류가 '데이터' 칸의 이유면 그 칸 자리에 — 같은 오류를 두 번 안 보인다. 판정(dataProblem·checksOf)은 그대로
function attnOf(d) {
  const es = d && !d.error ? (d.errors || []).map((e, i) => ({key: "err-" + i, name: "데이터 오류", value: "", level: "bad", detail: String(e), kind: "고장"})) : [];
  return checksOf(d).flatMap(c => es.length && c.key === "data" && c.detail === d.errors.join(" · ") ? es : [c]);
}
// 확인할 것 = 고장(bad)·할 일(warn). info(진행 — 할당량처럼 시간이 지나면 채워지는 것)는 색만 다르고 세지 않는다
const isIssue = c => c.level === "bad" || c.level === "warn";
function levelOf(d) {
  const lv = checksOf(d).map(c => c.level);
  return lv.includes("bad") ? "bad" : lv.includes("warn") ? "warn" : "ok";
}

// 모든 플랫폼 JSON 을 따로 읽는다 — 하나가 실패해도 나머지는 그린다
// 10초마다 조건부 조회(no-cache → 바뀌지 않았으면 서버가 304 만 준다). 내용이 그대로면 SAME 을 던져 다시 그리지 않는다
//   — 날짜 칸을 고르는 중이거나 그래프에 마우스를 올린 상태가 10초마다 깨지지 않게.
const SAME = Symbol("same");
let lastSig = null;
async function loadAll() {
  const ps = PAGES.filter(p => p.data);
  const rs = await Promise.allSettled(ps.map(async p => {
    const r = await fetch(p.data, {cache: "no-cache", signal: AbortSignal.timeout(10000)});
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }));
  const all = Object.fromEntries(ps.map((p, i) => [p.id, rs[i].status === "fulfilled" ? rs[i].value : {error: rs[i].reason.message}]));
  const sig = JSON.stringify(Object.values(all).map(d => d.generated_at || d.error));
  if (sig === lastSig && !loadAll.force) throw SAME;
  lastSig = sig;
  return all;
}

// 페이지 갱신 — 처음 한 번, 그 뒤 10초마다(탭이 보일 때만), 탭으로 돌아오면 곧바로. 헤더 새로고침 단추는 서버에서 다시 만들게 한 뒤 읽는다.
function poll(load) {
  const run = async force => {
    if (document.hidden && !force) return;
    loadAll.force = force;
    try { await load(); } catch (e) {
      if (e === SAME) return;
      console.error(e);   // 그리다 죽으면 뒤 칸이 조용히 빈다 — 화면에 드러낸다
      $("errors").innerHTML = `<div class="err">화면 그리기 실패 — ${esc(e.message || e)}</div>`; showMain();
    }
  };
  run(true);
  setInterval(() => run(false), 10000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) run(false); });
  $("refresh").onclick = async () => {
    const b = $("refresh");
    if (b.disabled) return;
    b.disabled = true; b.classList.add("spin");
    // 서버가 장부·로그를 다시 읽어 JSON 을 만든다(~1초, 10초 안 같은 요청은 합친다). 실패해도 지금 있는 자료는 다시 읽는다
    await fetch("/api/refresh", {method: "POST", signal: AbortSignal.timeout(30000)}).catch(() => {});
    await run(true);
    b.disabled = false; b.classList.remove("spin");
  };
}

// 셸 — 참고 디자인 시스템 AppShell 그대로(헤더 · 2단계 LNB). 아이콘은 admin-web(G3) 선 아이콘.
//   아이콘 색은 위에서 아래 메뉴 순서로 정한다(dashboard.css .lnb>li:nth-child). 상태 점은 LNB 에 두지 않는다 — 상태는 본문 확인 칸이 말한다.
const svg = (d, o = "") => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"${o}><path d="${d}"/></svg>`;
const ICON = {
  overview: svg("M4.5 3h4a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1 -1.5 1.5h-4a1.5 1.5 0 0 1 -1.5 -1.5v-6a1.5 1.5 0 0 1 1.5 -1.5ZM15.5 3h4a1.5 1.5 0 0 1 1.5 1.5v2a1.5 1.5 0 0 1 -1.5 1.5h-4a1.5 1.5 0 0 1 -1.5 -1.5v-2a1.5 1.5 0 0 1 1.5 -1.5ZM15.5 12h4a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1 -1.5 1.5h-4a1.5 1.5 0 0 1 -1.5 -1.5v-6a1.5 1.5 0 0 1 1.5 -1.5ZM4.5 16h4a1.5 1.5 0 0 1 1.5 1.5v2a1.5 1.5 0 0 1 -1.5 1.5h-4a1.5 1.5 0 0 1 -1.5 -1.5v-2a1.5 1.5 0 0 1 1.5 -1.5Z"),
  briefcase: svg("M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z", ' stroke-linecap="round" stroke-linejoin="round"'),   // Lucide briefcase(ISC)
  server: svg("M4.5 4h15a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1 -1.5 1.5h-15a1.5 1.5 0 0 1 -1.5 -1.5v-4a1.5 1.5 0 0 1 1.5 -1.5ZM4.5 13h15a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1 -1.5 1.5h-15a1.5 1.5 0 0 1 -1.5 -1.5v-4a1.5 1.5 0 0 1 1.5 -1.5Z"),
  wallet: svg("M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4", ' stroke-linecap="round" stroke-linejoin="round"'),   // Lucide wallet(ISC)
  calendar: svg("M8 2v4M16 2v4M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM3 10h18", ' stroke-linecap="round" stroke-linejoin="round"'),   // Lucide calendar(ISC)
  download: svg("M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3", ' stroke-linecap="round" stroke-linejoin="round"'),   // Lucide download(ISC)
  settings: svg("M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4", ' stroke-linecap="round" stroke-linejoin="round"'),   // Lucide sliders-horizontal(ISC)
  menu: svg("M4 6h16M4 12h16M4 18h16", ' stroke-linecap="round"'),
  up: svg("M6 15l6-6 6 6", ' stroke-width="2"'),
  down: svg("M6 9l6 6 6-6", ' stroke-width="2"'),
  refresh: svg("M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5", ' stroke-linecap="round" stroke-linejoin="round"'),   // Lucide rotate-cw(ISC)
  bell: svg("M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0", ' stroke-linecap="round" stroke-linejoin="round"'),   // Lucide bell(ISC)
};
const PAGE = document.body.dataset.page;
// HUB 화면 설정(OPS-750, Settings 화면) — 이 브라우저 localStorage 에만. 못 읽으면 기본값.
//   tabBadges: 탭 옆 할 일 숫자(기본 켬). 끄면 문서에 no-tabn 표지 → CSS 가 숫자만 숨긴다(숫자는 그대로 계산).
// ponytail: 브라우저마다 따로 — 폰·PC 를 맞추려면 서버(refresh.py) 저장으로
const SET = (() => { try { return {tabBadges: true, ...JSON.parse(localStorage.getItem("hub.set"))}; } catch { return {tabBadges: true}; } })();
const saveSet = () => { try { localStorage.setItem("hub.set", JSON.stringify(SET)); } catch {} };
document.documentElement.classList.toggle("no-tabn", !SET.tabBadges);
const MENU_PAGE = {"clip-posts": "naver-blog"}[PAGE] || PAGE;   // 클립 게시물 목록은 Naver 메뉴 안(NBLOG-510)
const MOBILE = matchMedia("(max-width: 760px)");
const TABLET = matchMedia("(max-width: 1100px)");   // 태블릿 폭은 기본 = 아이콘만 LNB(OPS-750 시안 1안) — 단추로 바꾸면 그 값이 남는다
// 축소·접힌 묶음은 페이지를 옮겨도 남게 브라우저에만 둔다(못 읽으면 기본 = 확대·전부 펼침)
const lnb = (() => { try { return JSON.parse(localStorage.getItem("dash.lnb")) || {}; } catch { return {}; } })();
const saveLnb = () => { try { localStorage.setItem("dash.lnb", JSON.stringify(lnb)); } catch {} };
lnb.folded = (lnb.folded || []).filter(id => !MENU.find(m => m.id === id)?.items?.some(i => i.id === MENU_PAGE));   // 지금 화면이 든 묶음은 들어올 때 연다(admin-web 과 같다)

// 축소 상태에서 묶음을 누르면 LNB 는 그대로 두고 하위를 옆에 띄운다(OPS-706, 참고 디자인 시스템 LnbFlyout 과 같다).
// 화면 옮김·LNB 펴기·바깥 누름·스크롤·창 크기 변경·Esc 로 닫는다. 브라우저에 남기지 않는다.
let flyout = null;

function drawNav() {
  const narrow = !!(lnb.narrow ?? TABLET.matches) && !MOBILE.matches;              // 폰은 서랍이라 축소가 없다
  $("app").dataset.lnb = document.documentElement.dataset.lnb = narrow ? "narrow" : "wide";   // html 쪽은 페이지 head 가 첫 페인트 전에 먼저 맞춘다(OPS-707)
  $("lnbtoggle").setAttribute("aria-pressed", MOBILE.matches ? $("app").dataset.drawer === "open" : narrow);
  const tip = p => narrow ? ` title="${esc(p.name)}"` : "";
  const label = p => `${ICON[p.icon]}<span class="lnb-label">${esc(p.name)}</span>`;
  const row = p => p.soon
    ? `<li><div class="lnb-top lnb-soon" data-menu="${p.id}"${tip(p)}>${label(p)}<span class="lnb-chev">${esc(p.soon)}</span></div></li>`
    : `<li><a class="lnb-top" data-menu="${p.id}" href="${p.href}"${p.id === MENU_PAGE ? ' aria-current="page"' : ""}${tip(p)}>${label(p)}</a></li>`;
  const group = g => {
    const open = narrow ? flyout === g.id : !lnb.folded.includes(g.id);
    const sub = `<ul class="lnb-sub">${g.items.map(i => `<li><a href="${i.href}"${i.id === MENU_PAGE ? ' aria-current="page"' : ""}>${esc(i.name)}</a></li>`).join("")}</ul>`;
    return `<li${g.items.some(i => i.id === MENU_PAGE) ? ' class="lnb-current"' : ""}><button type="button" class="lnb-top lnb-group" data-menu="${g.id}" data-group="${g.id}" aria-expanded="${open}"${tip(g)}>${label(g)}<span class="lnb-chev">${ICON[open ? "up" : "down"]}</span></button>`
      + (!open ? "" : narrow ? `<div class="lnb-flyout" role="group" aria-label="${esc(g.name)}" style="visibility:hidden"><p aria-hidden="true">${esc(g.name)}</p>${sub}</div>` : sub) + "</li>";
  };
  const items = MENU.map(m => m.items ? group(m) : row(m));
  $("side").innerHTML = `${BRAND}<nav class="nav" aria-label="주 메뉴"><ul class="lnb">${items.join("")}</ul></nav>`;
  const fly = $("side").querySelector(".lnb-flyout");
  if (fly) {   // 묶음 단추 줄 높이, LNB 오른쪽 6px — position:fixed 라 LNB overflow 에 안 잘린다
    const row = fly.previousElementSibling.getBoundingClientRect(), side = $("side").getBoundingClientRect();
    Object.assign(fly.style, {top: `${row.top}px`, left: `${side.right + 6}px`, visibility: ""});
    fly.querySelector("a")?.focus();
  }
}

function closeFlyout(refocus) {
  if (!flyout) return;
  const id = flyout;
  flyout = null; drawNav();
  if (refocus) $("side").querySelector(`[data-group="${id}"]`)?.focus();
}

// HUB 표지 — LNB 맨 위(OPS-750, Vercel 처럼 사이드바가 화면 위까지). 축소 LNB 에서는 표지만 남는다
const BRAND = `<a class="brand" href="/"><svg class="ic" viewBox="0 0 24 24" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M12 12V4" style="stroke:var(--nav-7)"/><path d="m12 12 6.93-4" style="stroke:var(--nav-6)"/><path d="m12 12 6.93 4" style="stroke:var(--nav-5)"/><path d="M12 12v8" style="stroke:var(--nav-4)"/><path d="m12 12-6.93 4" style="stroke:var(--nav-2)"/><path d="m12 12-6.93-4" style="stroke:var(--nav-3)"/><circle cx="12" cy="4" r="2.4" style="fill:var(--nav-7)"/><circle cx="18.93" cy="8" r="2.4" style="fill:var(--nav-6)"/><circle cx="18.93" cy="16" r="2.4" style="fill:var(--nav-5)"/><circle cx="12" cy="20" r="2.4" style="fill:var(--nav-4)"/><circle cx="5.07" cy="16" r="2.4" style="fill:var(--nav-2)"/><circle cx="5.07" cy="8" r="2.4" style="fill:var(--nav-3)"/><circle cx="12" cy="12" r="3.4" style="fill:var(--nav-1);stroke:var(--side)" stroke-width="1.3"/></svg><span class="lnb-label">HUB</span></a>`;

// 위치 표시(OPS-750) — 페이지마다 큰 제목(h1) 대신 머리 줄에 '묶음 / 메뉴 / 하위 화면 / 탭 / 하위 탭'. 폰은 마지막 둘을 '메뉴 · 탭' 한 줄로.
//   h1 은 화면 읽기용으로만 남는다(글자는 페이지 JS 가 그대로 쓴다). 탭이 바뀌거나 탭·제목을 다시 그리면 따라 바뀐다.
const tabText = a => a && [...a.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();   // 탭 숫자(.tab-n)는 뺀다
function drawCrumb() {
  const g = MENU.find(m => m.items?.some(i => i.id === MENU_PAGE));
  const item = MENU.flatMap(m => m.items || [m]).find(i => i.id === MENU_PAGE || i.href === location.pathname);
  const self = PAGE !== MENU_PAGE ? MAIN.querySelector("h1")?.textContent : null;   // 메뉴 안 하위 화면(Clip Posts)
  const tab = tabText(MAIN.querySelector("nav.ptabs:not(.subtabs) a[aria-current]"));
  const sub = tabText(MAIN.querySelector("nav.ptabs.subtabs:not([hidden]) a[aria-current]"));
  const parts = [item && {t: item.name, href: item.href}, self && {t: self}, tab && {t: tab}, sub && {t: sub}].filter((p, i, a) => p && p.t !== a[i - 1]?.t);
  if (!parts.length) parts.push({t: MAIN.querySelector("h1")?.textContent || "HUB"});
  const last = parts.length - 1, sep = `<span class="crumb-s" aria-hidden="true">/</span>`;
  const html = (g ? `<span class="crumb-m">${esc(g.name)}</span>${sep}` : "") + parts.map((p, i) => i === last ? `<span class="crumb-c" aria-current="page">${esc(p.t)}</span>`
    : p.href ? `<a class="crumb-m" href="${p.href}">${esc(p.t)}</a>` : `<span class="crumb-m">${esc(p.t)}</span>`).join(sep);
  const mt = parts.slice(-2).map(p => esc(p.t)).join(`<span class="crumb-s"> · </span>`);
  if ($("crumb").innerHTML !== html) $("crumb").innerHTML = html;
  if ($("mtitle").innerHTML !== mt) $("mtitle").innerHTML = mt;
}

function shell() {
  $("hdr").innerHTML = `<button type="button" class="ibtn" id="lnbtoggle" aria-controls="side" aria-label="메뉴">${ICON.menu}</button>
    <nav class="crumb" id="crumb" aria-label="현재 위치"></nav><span class="mtitle" id="mtitle"></span>
    <div class="hdr-c"><time class="clock mono" id="clock"></time><button type="button" class="ibtn" id="refresh" aria-label="지금 새로고침" title="지금 새로고침">${ICON.refresh}</button></div>
    <div class="hdr-r"><button type="button" class="ibtn bell" id="bell" aria-controls="alp" aria-expanded="false" aria-label="알림" title="알림 — 디스코드 #alerts 와 같은 내용">${ICON.bell}<span class="bell-n mono" id="belln" hidden></span></button></div>`;
  const drawer = open => { $("app").dataset.drawer = open ? "open" : ""; drawNav(); };
  $("lnbtoggle").onclick = () => MOBILE.matches ? drawer($("app").dataset.drawer !== "open") : (lnb.narrow = !(lnb.narrow ?? TABLET.matches), flyout = null, saveLnb(), drawNav());
  $("scrim").onclick = () => drawer(false);
  $("side").onclick = e => {
    const g = e.target.closest("[data-group]");
    if (g) {
      const id = g.dataset.group;
      if (lnb.narrow && !MOBILE.matches) { flyout = flyout === id ? null : id; drawNav(); return; }   // 축소 폭 — 펴지 않고 옆에 띄운다
      lnb.folded = lnb.folded.includes(id) ? lnb.folded.filter(x => x !== id) : [...lnb.folded, id];
      saveLnb(); drawNav();
    } else if (e.target.closest("a")) { flyout = null; drawer(false); }
  };
  document.addEventListener("mousedown", e => { if (flyout && !e.target.closest?.(".lnb-flyout, [data-group]")) closeFlyout(); }, true);
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeFlyout(true); });
  document.addEventListener("scroll", e => { if (flyout && !(e.target instanceof Element && e.target.closest(".lnb-flyout"))) closeFlyout(); }, true);
  addEventListener("resize", () => closeFlyout());
  MOBILE.addEventListener("change", () => { flyout = null; drawer(false); });
  const two = v => String(v).padStart(2, "0"), wd = new Intl.DateTimeFormat("ko-KR", {weekday: "short"});
  const tick = () => { const n = new Date(); $("clock").innerHTML = `${n.getFullYear()}-${two(n.getMonth() + 1)}-${two(n.getDate())}(${wd.format(n)}) <strong>${two(n.getHours())}:${two(n.getMinutes())}:${two(n.getSeconds())}</strong>`; };
  tick(); setInterval(tick, 1000);
  drawNav();
  drawCrumb();
  new MutationObserver(drawCrumb).observe(MAIN, {subtree: true, childList: true, attributes: true, attributeFilter: ["aria-current", "hidden"]});
}
shell();

// 토스트(OPS-694) — 모든 화면 공용 하나. 폭 고정 360(폰은 화면 폭). 새 것이 맨 앞, 지난 것은 뒤에 카드처럼 겹친다(3장까지 보임).
//   마우스를 올리면 펼쳐지고 사라지는 시간이 멈춘다(sonner 방식 — sonner 는 React 전용이라 같은 동작을 직접).
//   top: 알림(헤더 밑) · 기본: 작업 결과(오른쪽 아래). 반환값은 토스트 칸 — toast.bye(칸) 로 바로 치운다.
const TOASTS = {};
function toast(msg, {bad = false, html = false, ms = bad ? 7000 : 3500, top = false, onclick = null} = {}) {
  const at = top ? "top" : "bot";
  let box = TOASTS[at];
  if (!box) {
    box = TOASTS[at] = document.createElement("section");
    box.className = "tst " + at; box.setAttribute("aria-live", "polite"); box.setAttribute("aria-label", "알림");
    box._exp = on => {
      if (on === box.classList.contains("exp")) return;
      box.classList.toggle("exp", on);
      tLive(box).forEach(on ? t => { clearTimeout(t._tm); t._left -= Date.now() - t._at; } : tArm);
      tLay(box);
    };
    // 마우스만 올려서 펼친다 — 폰 탭은 가짜 mouseenter 가 먼저 와서 펼침과 동시에 클릭(알림 창 열기·토스트 치우기)까지 됐다(OPS-746)
    box.onpointerenter = e => e.pointerType === "mouse" && box._exp(true);
    box.onpointerleave = e => e.pointerType === "mouse" && box._exp(false);
    // 터치: 접힌 스택의 첫 탭은 펼치기만(시간 멈춤). 펼친 뒤 탭 = 열기, X = 닫기, 바깥 탭 = 다시 접고 시간 재개
    box.addEventListener("click", e => { if (!box.classList.contains("exp") && !e.target.closest(".tst-x")) { e.stopPropagation(); e.preventDefault(); box._exp(true); } }, true);
    document.addEventListener("click", e => box.contains(e.target) || box._exp(false));
    document.body.append(box);
  }
  const t = document.createElement("div");
  t.className = "tst-t" + (bad ? " bad" : "");
  const c = document.createElement(onclick ? "button" : "span");   // 글은 늘 자식 칸 — 뒤 카드(.bk)에서 숨길 수 있게
  if (onclick) { c.type = "button"; c.className = "tst-b"; c.onclick = onclick; }
  if (html) c.innerHTML = msg; else c.textContent = msg;
  const x = Object.assign(document.createElement("button"), {type: "button", className: "tst-x", textContent: "×", onclick: () => toast.bye(t)});   // 닫기(OPS-702) — 사라질 때까지 기다리지 않게
  x.setAttribute("aria-label", "닫기");
  t.append(c, x);
  t.style.transform = `translateY(${top ? -100 : 100}%)`; t.style.opacity = 0;   // 들어오는 자리 — 바깥쪽에서 미끄러져 온다
  box.append(t);
  t._h = t.offsetHeight;   // 폭이 고정이라 높이는 한 번만 잰다(겹칠 땐 앞 카드 높이로 줄인다)
  t._left = ms;
  if (!box.classList.contains("exp")) tArm(t);
  tLay(box);
  return t;
}
const tLive = box => [...box.children].filter(t => !t.classList.contains("out"));
function tArm(t) { t._at = Date.now(); t._tm = setTimeout(() => toast.bye(t), t._left); }
function tLay(box) {
  const ts = tLive(box).reverse(), exp = box.classList.contains("exp"), s = box.classList.contains("top") ? 1 : -1, front = ts[0]?._h || 0;
  let y = 0;
  ts.forEach((t, i) => {
    t.style.height = (exp || !i ? t._h : front) + "px";
    t.style.transform = exp ? `translateY(${s * y}px)` : `translateY(${s * i * 10}px) scale(${1 - i * .05})`;
    t.style.opacity = i < 3 ? 1 : 0;
    t.style.zIndex = 99 - i;
    t.classList.toggle("bk", !exp && i > 0);   // 뒤 카드는 글을 숨긴다 — 겹친 글자가 비치지 않게
    y += t._h + 10;
  });
  box.style.height = (exp ? Math.max(y - 10, 0) : front + Math.min(ts.length - 1, 2) * 10) + "px";   // 상자 = 보이는 자리 — 펼친 사이 틈에서 마우스가 빠지지 않게
}
toast.bye = t => {
  if (t.classList.contains("out")) return;
  clearTimeout(t._tm); t.classList.add("out");
  t.style.opacity = 0; t.style.transform += " scale(.9)";
  const box = t.parentElement;
  if (!tLive(box).length) box.classList.remove("exp");   // 다 닫았으면 접는다 — 펼친 채면 다음 토스트가 안 사라진다
  tLay(box);
  setTimeout(() => t.remove(), 400);
};

// 확인 창(OPS-703, 옛 threads.js) — 모든 화면 공용 하나. await ask(...) → true/false.
//   run(비동기, {ok:false,msg} 면 실패)을 주면 '예'를 눌러도 닫지 않고 진행 표시 → 끝나면 닫힘. 실패면 사유를 띄우고 그대로(다시 시도·취소)
let DLG;
function ask(title, sub, yes, danger, run) {
  if (!DLG) {
    DLG = Object.assign(document.createElement("dialog"), {className: "t-dlg"});
    DLG.addEventListener("cancel", e => { if (DLG.dataset.busy) e.preventDefault(); });   // 기다리는 동안 Esc 로 못 닫게
    document.body.append(DLG);
  }
  DLG.innerHTML = `<form method="dialog"><h3></h3><p></p><p class="t-err" hidden></p><div class="t-foot"><span class="t-sp"></span><button class="t-btn" value="">취소</button><button class="t-btn ${danger ? "dan" : "pri"}" value="y"></button></div></form>`;
  const [h, p, err] = DLG.querySelectorAll("h3,p"), go = DLG.querySelector("[value=y]"), no = DLG.querySelector("[value='']");
  h.textContent = title; p.textContent = sub || ""; go.textContent = yes;
  if (run) go.onclick = async e => {
    e.preventDefault();
    DLG.dataset.busy = 1; go.disabled = no.disabled = true; go.classList.add("t-busy"); go.textContent = "처리 중…"; err.hidden = true;
    const r = await Promise.resolve().then(run).catch(x => ({ok: false, msg: x.message || String(x)}));
    delete DLG.dataset.busy; go.disabled = no.disabled = false; go.classList.remove("t-busy");
    if (r?.ok === false) { err.textContent = `실패 — ${r.msg || "알 수 없음"}`; err.hidden = false; go.textContent = "다시 시도"; }
    else DLG.close("y");
  };
  DLG.showModal();
  return new Promise(ok => DLG.addEventListener("close", () => ok(DLG.returnValue === "y"), {once: true}));
}

// 사진 전체보기(OPS-703) — 새 탭 대신 같은 페이지 위에. viewer(주소들, 몇 번째, 못 불러올 때 바꿀 주소 함수, pop)
//   pop = PC(761px~)에선 가운데 모달, 모바일은 그대로 전체화면(OPS-747)
//   ‹ › · 방향키 · 좌우로 밀기 = 넘김, × · 바깥 · Esc = 닫기
let LBX;
function viewer(list, i = 0, fb = null, pop = false) {
  if (!LBX) {
    LBX = Object.assign(document.createElement("dialog"), {className: "lbx"});
    LBX.innerHTML = `<img alt="" referrerpolicy="no-referrer"><button type="button" class="lbx-x" aria-label="닫기">×</button><button type="button" class="lbx-p" aria-label="이전 사진">‹</button><button type="button" class="lbx-n" aria-label="다음 사진">›</button><span class="lbx-c mono"></span>`;
    LBX.onclick = e => { const c = e.target.className; if (e.target.tagName === "IMG") return; if (c === "lbx-p") LBX._go(-1); else if (c === "lbx-n") LBX._go(1); else LBX.close(); };
    LBX.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "ArrowLeft") LBX._go(-1); if (e.key === "ArrowRight") LBX._go(1); });   // 화면 쪽 방향키(달 넘김 등)로 새지 않게
    let x0 = 0;
    LBX.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; }, {passive: true});
    LBX.addEventListener("touchend", e => { const d = e.changedTouches[0].clientX - x0; if (Math.abs(d) > 40) LBX._go(d < 0 ? 1 : -1); });
    document.body.append(LBX);
  }
  const img = LBX.querySelector("img");
  const show = () => {
    img.onerror = fb ? () => { img.onerror = null; img.src = fb(list[i]); } : null;
    img.src = list[i];
    LBX.querySelector(".lbx-c").textContent = list.length > 1 ? `${i + 1} / ${list.length}` : "";
  };
  LBX._go = d => { i = (i + d + list.length) % list.length; show(); };
  LBX.classList.toggle("one", list.length < 2);
  LBX.classList.toggle("pop", pop);
  show(); LBX.showModal();
}

// 알림함(OPS-683) — 디스코드 #alerts 에 보낸 메시지를 글자 그대로(scripts/dashboard/alert_feed.py 가 보낸 직후 data/alerts.json 에 남긴다).
//   레벨 4개(OPS-725) = 동그라미 색 — error 빨강 · warning 노랑 · success 초록 · info 파랑. 원문 오류·로그는 detail — 여기서만 펼쳐 본다.
//   벨 = 안 읽은 수(알림함을 열면 읽음) · 새 알림 = 토스트(페이지를 옮겨도 같은 알림은 한 번만) · 처음 연 브라우저는 지난 알림을 토스트로 쏟지 않는다.
//   읽음·토스트 위치는 이 브라우저에만(localStorage) — 못 읽으면 지금 가장 새 알림부터 센다.
const ALERTS = (() => {
  const key = "dash.alerts", st = (() => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } })();
  const save = () => { try { localStorage.setItem(key, JSON.stringify(st)); } catch {} };
  let all = [], items = [], sig = null, shown = 0;   // shown = 알림함을 연 순간의 읽음 위치 — 그때 새로 온 것만 강조
  const panel = document.createElement("aside");
  panel.className = "alp"; panel.id = "alp"; panel.hidden = true; panel.setAttribute("aria-label", "알림");
  document.body.append(panel);
  // **굵게** · 줄바꿈만. 링크 없음 — 옛 알림 끝의 hub 주소 줄도 지운다(OPS-692)
  const md = t => esc(t.replace(/\n?https?:\/\/(hub|dash)\.example\.com\S*/g, "")).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>");
  const WEEK = 7 * 864e5;   // 최근 7일만 보인다(OPS-692) — 파일엔 500건까지 남는다
  // 레벨 — 새 알림은 alerts.json level, 옛 알림(OPS-725 전)은 글머리 이모지로
  const lvOf = i => i.level || (/^\s*(🚨|⛔|🔴|❌)/u.test(i.content) ? "error" : /^\s*(⚠|🟡|⏸|⏰|💰)/u.test(i.content) ? "warning"
    : /^\s*(✅|🟢|🎉)/u.test(i.content) ? "success" : "info");
  const bad = i => lvOf(i) === "error";
  const when = iso => { const d = new Date(iso), two = v => String(v).padStart(2, "0"); return `${two(d.getMonth() + 1)}/${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`; };
  const row = i => `<li class="al-i ${lvOf(i)}${i.id > shown ? " new" : ""}"><div class="al-h"><time class="mono">${when(i.at)}</time>${i.sent ? "" : '<span class="al-x">디스코드 전송 실패</span>'}</div><div class="al-c">${md(i.content)}</div>`
    + (i.detail ? `<details class="al-d"><summary>상세</summary><pre>${esc(i.detail)}</pre></details>` : "") + `</li>`;
  const draw = () => {
    const n = items.filter(i => i.id > (st.read || 0)).length;
    const b = document.getElementById("belln");
    b.hidden = !n; b.textContent = n > 99 ? "99+" : n;
    document.getElementById("bell").setAttribute("aria-label", n ? `알림 ${n}건 안 읽음` : "알림");
    if (!panel.hidden) panel.innerHTML = `<div class="al-top"><strong>알림</strong><span class="sm">최근 7일 · ${items.length}건</span></div>`
      + (items.length ? `<ul class="al-l">${items.map(row).join("")}</ul>` : '<p class="sm al-none">아직 알림 없음</p>');
  };
  const pop = i => toast(`<time class="mono">${when(i.at)}</time><span class="al-tc">${md(i.content)}</span>`,
    {html: true, top: true, ms: 4000, bad: bad(i), onclick: e => { e.stopPropagation(); open(true); }});   // 폰 알림처럼 금방 사라진다 — 지난 건 벨·디스코드(OPS-746) · 바깥 클릭 처리기가 연 창을 바로 닫지 않게
  const open = on => {
    panel.hidden = !on;
    document.getElementById("bell").setAttribute("aria-expanded", on);
    if (on) { document.querySelectorAll(".tst.top .tst-t").forEach(toast.bye); shown = st.read || 0; }   // 열면 토스트는 치운다 — 같은 내용이 목록에 있다
    if (on && items.length) { st.read = items[0].id; save(); }
    draw();
  };
  const load = async () => {
    if (document.hidden) return;
    try {
      const r = await fetch("/data/alerts.json", {cache: "no-cache", signal: AbortSignal.timeout(10000)});
      if (!r.ok) return;
      const d = await r.json();
      if (d.generated_at === sig) return;
      sig = d.generated_at; all = d.items || [];
    } catch { return; }
    items = all.filter(i => Date.now() - new Date(i.at) < WEEK);
    const top = all[0]?.id || 0;
    if (st.toasted == null || top < st.toasted) { st.toasted = top; st.read ??= top; save(); }   // 처음 열었거나 파일이 새로 시작됐다
    items.filter(i => i.id > st.toasted).reverse().slice(-3).forEach(pop);   // 한 번에 많이 와도 토스트는 3개까지 — 나머지는 벨 숫자로
    if (top > st.toasted) { st.toasted = top; save(); }
    draw();
  };
  document.getElementById("bell").onclick = e => { e.stopPropagation(); open(panel.hidden); };
  document.addEventListener("click", e => { if (!panel.hidden && !panel.contains(e.target)) open(false); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !panel.hidden) open(false); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
  load(); setInterval(load, 10000);
  return {load};
})();

// 첫 조회 동안 스켈레톤 — skullet 0.0.3(MIT, assets/vendor). 본문(<main>)을 재서 그 모양대로 막대를 그린다.
//   300ms 안에 그려지면 스켈레톤을 아예 안 띄운다 — skullet 은 첫 load() 에 hold 를 걸지 않고 막대를 바로 그려서,
//   빨리 오는 화면(Infra·Threads·재방문)은 빈 본문 → 막대 → 본문으로 막대가 잠깐 번쩍였다(OPS-754).
//   못 불러와도 화면은 그대로 그린다. 10초 재조회 때는 다시 덮지 않는다.
//   제목·탭·섹션 제목은 글자 상수라 바로 보인다(skullet-own = 막대 대신 제 모습, OPS-752) — 막대는 자료 기다리는 칸에만.
//   skullet-own 이 있으면 지난번 사본 대신 지금 본문 모양으로 막대를 그린다. 로딩 동안 본문은 inert 라 탭은 보이기만, 누르기는 걷힌 뒤.
let revealed = false, reveal = null;
Promise.all([import("/assets/vendor/skullet-0.0.3.mjs"), new Promise(r => setTimeout(r, 300))]).then(([{Reveal}]) => {
  if (revealed) return;
  for (const e of MAIN.querySelectorAll("h1, nav.ptabs, .sec > .st")) e.setAttribute("skullet-own", "");
  reveal = new Reveal(MAIN.parentElement, {id: "dash-" + PAGE + location.search, label: "불러오는 중", reveal: {hold: 150, duration: 0}});   // 페이드 없이 바로 — 페이드는 본문 통째라 제목·탭이 한 번 깜빡였다
  reveal.load(MAIN);
}).catch(() => {});
function showMain() { if (!revealed) { revealed = true; reveal?.show(MAIN); } }
setTimeout(showMain, 12000);   // 그리다 죽어도 스켈레톤에 갇히지 않게(조회 시간 제한 10초 + 여유)

// 상단 '마지막 갱신' 알약은 없앴다(2026-11-06) — 자료마다 주기가 달라(5분·4시간·하루 몇 번) 한 시각으로 쓰면 거짓이 된다.
//   기준 시각은 섹션마다 at(): '확인' = 5분마다 장부·로그·공개 목록을 다시 읽은 시각, '수집' = 로그인 화면·API 에서 따로 받아 온 시각.
const at = (ts, what) => {
  if (!ts) return `— ${what}`;
  const s = String(ts), today = new Date().toLocaleDateString("en-CA", {timeZone: "Asia/Seoul"});
  return `${s.slice(0, 10) === today ? "" : s.slice(5, 10).replace("-", "/") + " "}${s.slice(11, 16)} ${what}`;
};
// 부제 — 자료 날짜 + 15분 넘게 다시 못 읽으면 경고
function stamp(d) {
  if (!d || !d.generated_at) return;
  const g = new Date(d.generated_at), age = (Date.now() - g) / 60000, stale = age > 15;
  $("sub").textContent = g.toLocaleDateString("ko-KR", {month: "long", day: "numeric", weekday: "long"}) + " · 바뀌면 바로 반영" + (stale ? ` · ⚠ ${Math.round(age)}분째 갱신 없음` : "");
}

// 탭 옆 할 일 숫자(OPS-750) — href 가 같은 .ptabs 탭에 숫자를 단다, 0·없음이면 뗀다. 보일지는 Settings(no-tabn)
function tabBadge(href, n) {
  for (const a of MAIN.querySelectorAll(".ptabs a")) {
    if (a.getAttribute("href") !== href) continue;
    let b = a.querySelector(".tab-n");
    if (!n) { b?.remove(); continue; }
    b ||= a.appendChild(Object.assign(document.createElement("span"), {className: "tab-n mono"}));
    b.textContent = n; b.title = `할 일 ${n}`;
  }
}

// 해시 대상이 늦게 그려져도 스크롤되게
// 페이지 안 탭 — <section id="sec-*"> 를 하나씩 보인다(.ptabs 의 링크가 고른다). 주소 해시가 섹션 안 칸(#ck-*·#tl-*)이면 그 칸이 든 탭을 연다.
function showTab() {
  const secs = [...MAIN.querySelectorAll("section[id^='sec-']")];
  if (!secs.length) return;
  const t = location.hash ? $(location.hash.slice(1)) : null, cur = t?.closest("section[id^='sec-']") || secs[0];
  for (const s of secs) s.hidden = s !== cur;
  const on = a => a.getAttribute("href") === "#" + cur.id || (a.dataset.group || "").split(" ").includes(cur.id);   // 묶음 탭(Pipeline — NBLOG-618)은 묶음 안 탭이면 켜짐
  for (const a of MAIN.querySelectorAll(".ptabs a")) on(a) ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current");
  for (const n of MAIN.querySelectorAll("nav.ptabs[data-group]")) n.hidden = !n.dataset.group.split(" ").includes(cur.id);
}
MAIN.addEventListener("click", e => {
  const a = e.target.closest(".ptabs a[href^='#']");
  if (!a) return;
  e.preventDefault(); history.replaceState(null, "", a.getAttribute("href")); showTab();   // 탭은 스크롤을 옮기지 않는다
});
addEventListener("hashchange", () => { showTab(); jumpHash(); });
showTab();   // 데이터 전에도 탭 하나만 — 스켈레톤도 그 탭 모양으로

function jumpHash() { showMain(); showTab(); if (location.hash && !location.hash.startsWith("#sec-")) { const t = $(location.hash.slice(1)); if (t) t.scrollIntoView(); } }

// 할당량 칸 — 공개 = 진한 칸, 예약(아직 공개 전) = 같은 색 흐린 칸. 숫자·글자는 공개만 센다(사용자 2026-11-06)
const segsHtml = t => Array.from({length: t.total}, (_, i) => `<div class="seg${i < t.done ? " done" : i < t.done + (t.sched || 0) ? " sched" : ""}"></div>`).join("");
// c.rows = 할당량 줄(이름·칸·글자) — Threads 계정별(CPS-22). 네이버 화면 할당량 칸과 같은 모양
const ckRows = rows => rows?.length ? `<div class="ckq">${rows.map(r => `<div class="ckq-r"><span class="ckq-n">${esc(r.name)}</span><div class="segs">${segsHtml(r)}</div><span class="ckq-l mono">${esc(r.label)}</span></div>`).join("")}</div>` : "";
const ckCard = (c, href, pf) => {
  const inner = `<div class="ck ${c.level}"${href ? "" : ` id="ck-${esc(c.key)}"`}>${pf ? `<span class="pf">${esc(pf)}</span>` : ""}<span class="h"><span class="dot ${c.level}"></span>${esc(c.name)}</span><span class="v mono">${esc(c.value)}</span><span class="d">${esc(c.detail)}</span>${ckRows(c.rows)}</div>`;
  return href ? `<a class="cklink" href="${href}">${inner}</a>` : inner;
};
const tlId = t => "tl-" + t.date + "-" + [...t.text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
const tlRow = (t, href) => `<a class="tl" id="${tlId(t)}" href="${href}" style="color:inherit;text-decoration:none"><span class="dd mono">${t.dday === 0 ? "오늘" : "D-" + t.dday}</span><span class="dt mono">${esc(t.date.slice(5).replace("-", "/"))}</span><div style="min-width:0"><div>${esc(t.text)}</div><div class="pm">${esc(t.label)}</div></div><span class="chip ${t.who === "사람" ? "warn" : ""}">${esc(t.who)}</span></a>`;
const dday = date => Math.round((new Date(date + "T00:00:00+09:00") - new Date(new Date().toLocaleDateString("en-CA", {timeZone: "Asia/Seoul"}) + "T00:00:00+09:00")) / 86400000);

// 커스텀 드롭다운(CPS-19, 사용자 2026-11-04 "네이티브 드롭다운 대신 커스텀") — 브라우저 <select> 대신.
//   ddHtml(이름, [[값, 글자, 설명?], …], 값, {attrs, cls, disabled, label}). 이름이 있으면 숨은 input 으로 FormData 에 들어간다.
//   고르면 감싼 요소(.dd)에 value 를 넣고 change 를 보낸다(bubbles) — 화면 코드는 e.target.value 로 읽는다.
//   ↑↓ 옮기기, Enter·Space 고르기, Esc·바깥 누름·스크롤로 닫기. 메뉴는 대화상자 안이면 그 안, 아니면 body 에 붙는다.
const ddHtml = (name, opts, value, {attrs = "", cls = "", disabled = false, label = ""} = {}) => {
  const cur = opts.find(o => String(o[0]) === String(value)) || opts[0];
  return `<div class="dd ${cls}" data-dd data-v="${esc(cur[0])}" data-o="${esc(JSON.stringify(opts))}" ${attrs}>${name ? `<input type="hidden" name="${esc(name)}" value="${esc(cur[0])}">` : ""}`
    + `<button type="button" class="dd-btn" aria-haspopup="listbox" aria-expanded="false"${label ? ` aria-label="${esc(label)}"` : ""}${disabled ? " disabled" : ""}><span class="dd-v">${esc(cur[1])}</span>`
    + `<svg class="dd-ch" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></div>`;
};
(() => {
  let menu = null, host = null, idx = 0, opts = [];
  const btn = h => h.querySelector(".dd-btn");
  function close(refocus) {
    const h = host;
    menu?.remove(); menu = host = null;
    if (h) { btn(h).setAttribute("aria-expanded", "false"); if (refocus && h.isConnected) btn(h).focus(); }
  }
  function choose(i) {
    const h = host, o = opts[i];
    close(true);
    if (!o || String(h.dataset.v) === String(o[0])) return;
    h.dataset.v = o[0]; h.value = String(o[0]);
    const inp = h.querySelector("input[type=hidden]");
    if (inp) inp.value = o[0];
    h.querySelector(".dd-v").textContent = o[1];
    h.dispatchEvent(new Event("change", {bubbles: true}));
  }
  function draw() {
    menu.innerHTML = opts.map((o, i) => `<button type="button" role="option" tabindex="-1" data-i="${i}" aria-selected="${String(o[0]) === String(host.dataset.v)}"${i === idx ? " data-active" : ""}><span>${esc(o[1])}</span>${o[2] ? `<small>${esc(o[2])}</small>` : ""}</button>`).join("");
    menu.querySelector("[data-active]")?.focus();
  }
  function open(h) {
    if (host === h) return close(true);
    close(false);
    host = h; opts = JSON.parse(h.dataset.o); idx = Math.max(0, opts.findIndex(o => String(o[0]) === String(h.dataset.v)));
    menu = document.createElement("div");
    menu.className = "dd-menu"; menu.setAttribute("role", "listbox");
    (h.closest("dialog") || document.body).append(menu);   // 달력(.cal)은 transform 이 걸린 고정 요소라 그 안에 붙이면 위치가 어긋난다
    const r = h.getBoundingClientRect(), up = innerHeight - r.bottom < 260 && r.top > innerHeight - r.bottom;
    Object.assign(menu.style, {top: `${up ? r.top - 4 : r.bottom + 4}px`, left: `${Math.max(8, Math.min(r.left, innerWidth - Math.max(r.width, 180) - 8))}px`, minWidth: `${r.width}px`, transform: up ? "translateY(-100%)" : ""});
    btn(h).setAttribute("aria-expanded", "true");
    menu.addEventListener("click", e => { const b = e.target.closest("[data-i]"); if (b) choose(+b.dataset.i); });
    menu.addEventListener("keydown", e => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return close(true); }
      if (e.key === "Tab") return close(false);
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault(); e.stopPropagation();
      idx = (idx + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length; draw();
    });
    draw();
  }
  document.addEventListener("click", e => { const b = e.target.closest(".dd-btn"); if (b && !b.disabled) open(b.closest("[data-dd]")); });
  document.addEventListener("mousedown", e => { if (menu && !menu.contains(e.target) && !host.contains(e.target)) close(false); }, true);
  document.addEventListener("scroll", e => { if (menu && !(e.target instanceof Node && menu.contains(e.target))) close(false); }, true);
  // 브라우저 <select> 가 화면에 들어오면 바로 이 드롭다운으로 바꾼다 — PC·폰 모두 커스텀만(사용자 2026-11-06).
  //   화면 코드는 ddHtml 을 쓴다. 이건 빠뜨린 곳 안전망(이름·값·data-*·disabled·aria-label 을 옮긴다)
  const upgrade = s => {
    const t = document.createElement("template");
    t.innerHTML = ddHtml(s.name, [...s.options].map(o => [o.value, o.text]), s.value, {disabled: s.disabled, label: s.getAttribute("aria-label") || "",
      attrs: [...s.attributes].filter(a => a.name.startsWith("data-")).map(a => `${a.name}="${esc(a.value)}"`).join(" ")});
    s.replaceWith(t.content);
  };
  const scan = n => n.nodeType === 1 && (n.matches("select") ? upgrade(n) : n.querySelectorAll("select").forEach(upgrade));
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(scan))).observe(document.body, {childList: true, subtree: true});
  scan(document.body);
  addEventListener("resize", () => { if (menu) close(false); });
})();

// 물음표 도움말(2026-11-06) — 칸 머리 옆 ⓘ. 마우스를 올리거나 누르면 아래에 말풍선(브라우저 title 대신 — 폰에서도 보이게).
//   helpHtml(글, 추가 클래스). 'm-only' = 폰에서만(칸 머리 줄이 없는 화면용)
const helpHtml = (text, cls = "") => `<button type="button" class="help ${cls}" data-tip="${esc(text)}" aria-label="${esc(text)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14M12 17h.01"/></svg></button>`;
(() => {
  let tip = null;
  const hide = () => { tip?.remove(); tip = null; };
  const show = b => {
    hide();
    tip = Object.assign(document.createElement("div"), {className: "tipbox", textContent: b.dataset.tip});
    tip.setAttribute("role", "tooltip");
    document.body.append(tip);
    const r = b.getBoundingClientRect(), w = tip.offsetWidth;
    Object.assign(tip.style, {top: `${r.bottom + 6}px`, left: `${Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8))}px`});
  };
  const HOVER = matchMedia("(hover: hover)");   // 폰은 탭 뒤 가상 mouseout 이 와서 말풍선이 바로 닫혔다 — 올림 동작은 마우스 기기만
  document.addEventListener("mouseover", e => { const b = HOVER.matches && e.target.closest?.(".help,[data-tip]"); if (b) show(b); });
  document.addEventListener("mouseout", e => { if (HOVER.matches && e.target.closest?.(".help,[data-tip]") && !e.relatedTarget?.closest?.(".help,[data-tip]")) hide(); });
  // 폰 = 누르면 보이고(토글 아님 — 탭이 mouseover 를 먼저 보낸다) 다른 곳을 누르면 닫힘
  document.addEventListener("click", e => { const b = e.target.closest(".help,[data-tip]"); if (b) { e.preventDefault(); show(b); } else hide(); }, true);   // 크론 표 칸도 같은 말풍선(NBLOG-523)
  addEventListener("scroll", hide, true);
})();

// 날짜+시각 칸(CPS-19) — 브라우저 datetime-local 은 언어 설정에 따라 "2026-11-04() 오후 04:20" 처럼 빈 괄호가 붙어 보였다.
//   dtHtml(이름, "YYYY-MM-DDTHH:MM", 설명) = 숨은 input + 단추(글자는 dtText). 누르면 아래 달력이 시각 줄까지 열린다.
const p2c = n => String(n).padStart(2, "0");
const dtText = v => { const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(v || ""); return m ? `${m[1]} ${+m[2] < 12 ? "오전" : "오후"} ${p2c(+m[2] % 12 || 12)}:${m[3]}` : "시각 선택"; };
const CAL_IC = `<svg class="dtf-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="8.5" cy="14.5" r=".9" fill="currentColor" stroke="none"/><circle cx="12" cy="14.5" r=".9" fill="currentColor" stroke="none"/><circle cx="15.5" cy="14.5" r=".9" fill="currentColor" stroke="none"/></svg>`;
const dtHtml = (name, value, label, cls = "") => `<span class="dtf ${cls}" data-dtf><input type="hidden" name="${esc(name)}" value="${esc(value)}"><button type="button" class="dtf-btn" aria-label="${esc(label)}"><span class="dtf-v">${esc(dtText(value))}</span>${CAL_IC}</button></span>`;
// 날짜만 칸 — 같은 모양. attrs = 숨은 input 에 붙일 속성(data-*·min·max·required — required 면 '지우기' 없음). 글자는 YYYY-MM-DD 그대로(요일 없음)
//   브라우저 date input 은 OS 날짜 형식에 요일이 있으면 "2026-11-04()" 빈 괄호를 그렸고, 폰에선 칸을 누르면 브라우저 달력이 떴다(2026-11-06)
const dHtml = (attrs, value, label) => `<span class="dtf" data-dtf><input type="hidden" data-date ${attrs} value="${esc(value)}"><button type="button" class="dtf-btn" aria-label="${esc(label)}"><span class="dtf-v">${esc(value || "날짜 선택")}</span>${CAL_IC}</button></span>`;
const HOURS = Array.from({length: 24}, (_, h) => [h, `${h < 12 ? "오전" : "오후"} ${p2c(h % 12 || 12)}시`]);
const MINS = Array.from({length: 60}, (_, i) => [i, `${p2c(i)}분`]);   // 1분 단위(CPS-21 "사람 같게")

// 공통 달력 — 참고 디자인 시스템 `ui/DatePopup.tsx` 이식(바닐라). 날짜 칸(dHtml)·날짜+시각 칸(dtHtml) 단추가 이 달력만 연다 — 폰·PC 모두 브라우저 달력 없음.
//   ←→↑↓ 하루·한 주, PageUp/Down 한 달(Shift 1년), Home/End 주 처음·끝, Enter·Space 고르기, Esc·바깥 누름·스크롤로 닫는다.
//   고른 값은 숨은 input 에 넣고 input·change 를 보낸다. min·max 밖은 못 고른다.
(() => {
  const WEEK = "일월화수목금토";
  const p2 = n => String(n).padStart(2, "0");
  const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const parse = t => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t || ""); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
  const addD = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const addM = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate()));
  const arrow = d => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  let pop = null, input = null, active = null, anchor = null, dt = false, sel = null, hh = 0, mm = 0;   // dt = 날짜+시각 칸(.dtf)
  const out = d => { const mn = parse(input.min), mx = parse(input.max); return !!((mn && iso(d) < iso(mn)) || (mx && iso(d) > iso(mx))); };
  function close(refocus) {
    const was = anchor;
    pop?.remove(); pop = input = anchor = null;
    if (refocus && was?.isConnected) was.focus();
  }
  function write(v) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, v);
    if (input.type === "hidden") input.dataset.touched = "1";   // 다시 그릴 때 고른 시각을 남기라는 표시(threads.js render)
    const shown = input.closest("[data-dtf]")?.querySelector(".dtf-v");
    if (shown) shown.textContent = dt ? dtText(v) : v || "날짜 선택";
    input.dispatchEvent(new Event("input", {bubbles: true}));
    input.dispatchEvent(new Event("change", {bubbles: true}));
  }
  function pick(d) {
    if (out(d)) return;
    if (dt) { sel = active = d; return draw(); }   // 시각 칸은 날짜를 골라도 안 닫는다 — '확인'으로
    write(iso(d)); close(true);
  }
  function draw() {
    const picked = dt ? sel : parse(input.value), now = new Date(), first = new Date(active.getFullYear(), active.getMonth(), 1);
    const start = addD(first, -first.getDay()), same = (a, b) => !!a && !!b && iso(a) === iso(b);
    const cell = d => `<span role="gridcell"><button type="button" data-d="${iso(d)}" tabindex="${same(d, active) ? 0 : -1}"${same(d, active) ? " data-active" : ""}${d.getMonth() !== active.getMonth() ? " data-other" : ""}${same(d, now) ? " data-today" : ""} aria-selected="${same(d, picked)}" aria-label="${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일"${out(d) ? " disabled" : ""}>${d.getDate()}</button></span>`;
    const ym = `${active.getFullYear()}년 ${active.getMonth() + 1}월`;
    pop.innerHTML = `<div class="cal-head"><button type="button" class="ibtn" data-m="-1" aria-label="이전 달">${arrow("M15 6l-6 6 6 6")}</button><p aria-live="polite">${ym}</p><button type="button" class="ibtn" data-m="1" aria-label="다음 달">${arrow("M9 6l6 6-6 6")}</button></div>
      <div class="cal-grid" role="grid" aria-label="${ym}"><div role="row" class="cal-week">${[...WEEK].map(w => `<span role="columnheader">${w}</span>`).join("")}</div>
      ${Array.from({length: 6}, (_, r) => `<div role="row">${Array.from({length: 7}, (_, c) => cell(addD(start, r * 7 + c))).join("")}</div>`).join("")}</div>
      ${dt ? `<div class="cal-time"><span class="cal-tl">시각</span>${ddHtml("", HOURS, hh, {attrs: 'data-t="h"', label: "시"})}<span>:</span>${ddHtml("", MINS, mm, {attrs: 'data-t="m"', label: "분"})}</div>
      <div class="cal-foot"><button type="button" data-now>지금</button><button type="button" data-ok>확인</button></div>`
      : `<div class="cal-foot">${input.required ? "<span></span>" : `<button type="button" data-clear>지우기</button>`}<button type="button" data-now${out(now) ? " disabled" : ""}>오늘</button></div>`}`;
    pop.querySelector("[data-active]")?.focus();
  }
  function open(el, at = el) {
    if (input === el) return close(true);
    close(false);
    input = el; anchor = at; dt = !("date" in el.dataset); active = parse(el.value) || new Date();
    if (dt) { sel = active; const t = /T(\d{2}):(\d{2})/.exec(el.value); hh = t ? +t[1] : 9; mm = t ? +t[2] : 0; }
    pop = document.createElement("div");
    pop.className = "cal"; pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", `${el.getAttribute("aria-label") || el.labels?.[0]?.textContent?.trim() || "날짜"} 달력`);
    (el.closest("dialog") || document.body).append(pop);
    const r = at.getBoundingClientRect(), up = innerHeight - r.bottom < 360 && r.top > innerHeight - r.bottom;
    Object.assign(pop.style, {top: `${up ? r.top - 6 : r.bottom + 6}px`, left: `${Math.max(8, Math.min(r.left, innerWidth - 304))}px`, transform: up ? "translateY(-100%)" : ""});
    pop.addEventListener("click", e => {
      const b = e.target.closest("button");
      if (!b || b.disabled) return;
      if (b.dataset.m) { active = addM(active, +b.dataset.m); draw(); }
      else if (b.dataset.d) pick(parse(b.dataset.d));
      else if ("clear" in b.dataset) { write(""); close(true); }
      else if ("ok" in b.dataset) { write(`${iso(sel)}T${p2(hh)}:${p2(mm)}`); close(true); }
      else if ("now" in b.dataset && dt) { const n = new Date(Date.now() + 5 * 6e4); sel = active = n; hh = n.getHours(); mm = n.getMinutes(); draw(); }
      else if ("now" in b.dataset) pick(new Date());
    });
    pop.addEventListener("change", e => { const t = e.target.closest("[data-t]"); if (t) t.dataset.t === "h" ? (hh = +t.value) : (mm = +t.value); });
    pop.addEventListener("keydown", e => {
      const d = active, k = {ArrowLeft: () => addD(d, -1), ArrowRight: () => addD(d, 1), ArrowUp: () => addD(d, -7), ArrowDown: () => addD(d, 7),
        PageUp: () => addM(d, e.shiftKey ? -12 : -1), PageDown: () => addM(d, e.shiftKey ? 12 : 1), Home: () => addD(d, -d.getDay()), End: () => addD(d, 6 - d.getDay())}[e.key];
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return close(true); }
      if (!k) return;
      e.preventDefault(); e.stopPropagation(); active = k(); draw();
    });
    draw();
  }
  document.addEventListener("mousedown", e => {
    if (pop && !pop.contains(e.target) && !anchor?.contains(e.target) && !e.target.closest?.(".dd-menu")) close(false);
  }, true);
  document.addEventListener("click", e => {
    const b = e.target.closest(".dtf-btn");
    if (b && !b.disabled) open(b.closest("[data-dtf]").querySelector("input[type=hidden]"), b);
  }, true);
  document.addEventListener("scroll", e => { if (pop && !(e.target instanceof Element && (pop.contains(e.target) || e.target.closest(".dd-menu")))) close(false); }, true);
  addEventListener("resize", () => { if (pop) close(false); });
})();
