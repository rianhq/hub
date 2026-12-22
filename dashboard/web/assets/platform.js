// wp-site·Threads·shop-blog 상세 공통(OPS-610). 각 HTML 이 <body data-page="..."> 로 자기 플랫폼을 고른다.
// 채널 탭 — 이 화면(body data-page)에 속한 채널 중 ?t= 로 고른 것, 없으면 첫 채널
// 데이터 없는 탭(app) — 화면이 자기 API 로 그린다(threads.js)
// rev = 데이터는 src 채널 것, 수익 칸만(쿠팡 수익은 Threads 장부의 파트너스 리포트 — OPS-661)
const APPS = [{page: "google-adsense", tab: "benchmark", label: "Benchmark", href: "/google-adsense.html?t=benchmark", research: true},
  {page: "threads", tab: "manage", label: "Manage", name: "Threads", href: "/threads.html?t=manage", app: true},
  {page: "coupang-partners", tab: "revenue", label: "Revenue", name: "Coupang Partners", href: "/coupang-partners.html", rev: true, src: "threads"}];
const OLD_T = {overview: "overview", threads: "manage"}[new URLSearchParams(location.search).get("t")];   // OPS-661 전 Coupang Partners 탭 주소
if (document.body.dataset.page === "coupang-partners" && OLD_T) location.replace(`/threads.html?t=${OLD_T}${location.hash}`);
const TABS = [...PAGES, ...APPS].filter(p => p.page === document.body.dataset.page);
const CH = TABS.find(p => p.tab === new URLSearchParams(location.search).get("t")) || TABS[0], PID = CH.app ? "threads" : CH.src || CH.id;
if (CH.research) {
  for (const s of MAIN.querySelectorAll("section")) s.hidden = s.id !== "adsense-benchmark";
  $("links").hidden = true;
}
if (CH.app) {   // 데이터 칸들은 숨기고 앱 칸만 — 확인 칸은 Overview 에만(OPS-662). 데이터를 기다리지 않고 바로 그린다
  for (const s of MAIN.querySelectorAll("section")) s.hidden = s.id !== "tapp";
  $("links").hidden = $("tov").hidden = true;
  threadsMount($("tapp"));   // 첫 자료가 그려지면 threads.js 가 showMain() — 그동안 스켈레톤
}
if (CH.rev) { for (const s of MAIN.querySelectorAll("section")) s.hidden = s.id !== "revsec"; $("links").hidden = true; }

async function load() {
  $("title").textContent = menuName(CH.page);
  document.title = `${menuName(CH.page)} · ${CH.label || CH.tabName} · HUB`;
  if (!$("ptabs").children.length) $("ptabs").innerHTML = TABS.map(t => `<a class="tab" href="${t.href}"${t === CH ? ' aria-current="true"' : ""}>${esc(t.label || t.tabName)}</a>`).join("");
  if (CH.research) { await adsenseBenchmarkMount(); return; }
  const all = await loadAll();
  const d = all[PID];
  for (const t of TABS) if (all[t.id]) tabBadge(t.href, attnOf(all[t.id]).filter(isIssue).length);   // 채널 탭 옆 = 그 채널 고장·할 일 수(OPS-750)
  if (CH.app) { if (!d.error) stamp(d); if (loadAll.force) threadsRefresh(); return; }
  if (CH.page === "threads" && $("tall") && !$("tall").dataset.done) { $("tall").dataset.done = 1; threadsOverview($("tall")); }   // 다계정 합산(옛 Manage '전체')   // 헤더 새로고침 단추 = Threads 자료도 다시
  if (CH.rev) {
    showMain();
    if (d.error || !d.report) $("revbox").innerHTML = `<div class="empty-li">파트너스 리포트 자료 없음${d.error ? ` (${esc(d.error)})` : ""}</div>`;
    else revMount($("revbox"), REV_COUPANG(d));
    stamp(d);
    return;
  }
  if (CH.page === "threads") return threadsTop(d);   // Overview 는 threads.js 가 그린다(OPS-686 두 열 배치)
  $("itemsnote").textContent = [CH.itemsNote, at(d.generated_at, "확인")].filter(Boolean).join(" · ");
  if (d.error) { showMain(); checks(d); return; }   // 못 읽음·화면 전체 오류는 배너 대신 Needs Attention 항목(NBLOG-720)
  stamp(d);
  checks(d);
  $("metsat").textContent = $("tlat").textContent = at(d.generated_at, "확인") + (d.metrics.some(m => m.at) ? " · 따로 받아 온 값은 카드에 수집 시각" : "");
  $("links").innerHTML = d.links.map(l => ext(l.url, l.label)).join("");
  if ($("benchsec")) {
    $("benchsec").hidden = !(d.bench || []).length;
    $("bench").innerHTML = (d.bench || []).map(l => ext(l.url, l.label)).join("");
  }
  $("revsec").hidden = true;   // 쿠팡 수익은 Coupang Partners 화면에만(OPS-661)
  $("mets").innerHTML = d.metrics.map(m => `<div class="met"><div class="k">${esc(m.k)}</div><div class="v mono">${esc(m.v)}</div>${m.sub || m.at ? `<div class="s">${esc([m.sub, m.at && at(m.at, "수집")].filter(Boolean).join(" · "))}</div>` : ""}</div>`).join("");
  const tl = d.timeline.map(t => ({...t, dday: dday(t.date), label: pageOf(PID).name})).filter(t => t.dday >= 0);
  $("timeline").innerHTML = tl.length ? tl.map(t => tlRow(t, "#" + tlId(t))).join("") : `<div class="empty-li">예정 없음</div>`;
  $("items").innerHTML = d.items.length ? d.items.map(p => `<div class="li"><span class="tm mono">${esc(p.time)}</span><div style="min-width:0"><div class="pt">${ext(p.url, p.title)}</div><div class="pm">${esc(p.meta)}</div></div><span class="chip ok">${esc(p.stage)}</span></div>`).join("") : `<div class="empty-li">기록 없음</div>`;
  jumpHash();
}
function checks(d) {
  const why = dataProblem(d), cs = attnOf(d);
  // 숫자 = 고장(bad)만. 할 일은 옆 글자로만
  const faults = cs.filter(c => c.level === "bad").length, todos = cs.filter(c => c.level === "warn").length;
  $("needn").textContent = faults || ""; $("needn").style.color = "var(--bad)";
  $("needsplit").textContent = [faults ? `고장 ${faults}` : "고장 없음", todos ? `할 일 ${todos}` : "", at(d.generated_at, "확인")].filter(Boolean).join(" · ");
  $("checks").innerHTML = cs.map(c => ckCard(c)).join("") + (why && d.generated_at ? `<div class="ck"><span class="d">아래 수치는 ${esc(String(d.generated_at).slice(5, 16).replace("T", " "))} 마지막 성공 자료</span></div>` : "");
}
poll(load);
