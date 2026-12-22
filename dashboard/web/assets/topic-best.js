// Naver › Labs › 주제별 Best 5(OPS-758) — 어드바이저 '주제별 인기 유입 검색어' 32주제의 하루 상위 5 + 월 검색량.
// 자료 = monitoring.category_inflow 하루 한 번(03:50·08:40) → build.py → data/topic-best.json. 우리 블로그 주제가 앞, 나머지는 '더 보기'.
// 맨 앞 = 연예 묶음(NBLOG-630): 엔터 많이 본 뉴스 Top 5(build.py ent_news, 빌드 때 10분마다 조회) + 연예 주제(build.py ENT_TOPICS).
// 변동 표기·색 = advisor.js caChg, 검색량 = caMan. 검색어를 누르면 Labs › Keyword 어드바이저 상세(그 주제·그 날짜) — caRun 재사용.
const TB = {d: undefined, more: false};

const TB_ENT = `<span class="chip tb-b">연예 묶음</span>`;

function tbNews(n) {
  if (!n) return "";
  return `<div class="bg-c"><div class="tb-h"><b>엔터 많이 본 뉴스</b>${TB_ENT}<span class="sm mono tb-d">${n.error ? `${caHm(n.ts)} 시도` : `${caMD(n.date)} 순위 · ${n.ts.slice(11, 16)} 수집`}</span></div>
    <ol class="tb-l">${n.error ? `<li class="sm">못 받음 — ${esc(n.error)}</li>` : n.rows.map((r, i) =>
      `<li><span class="mono tb-rk">${i + 1}</span><a class="tb-q" href="${esc(r.url)}" target="_blank" rel="noopener" title="${esc(r.title)}">${esc(r.title)}</a>
        <span class="sm tb-ch">${esc(r.office)}</span><span class="mono tb-v" title="조회">${caMan(r.count)}</span></li>`).join("") || `<li class="sm">기사 없음</li>`}</ol></div>`;
}

function tbCard(c, day, ent) {
  const badge = b => `<span class="chip tb-b"><i style="background:${AV[b] || "var(--dim)"}"></i>${esc(b)}</span>`;
  return `<div class="bg-c"><div class="tb-h"><b>${esc(c.name)}</b>${ent ? TB_ENT : ""}${c.blogs.map(badge).join("")}<span class="sm mono tb-d">${caMD(day)}</span></div>
    <ol class="tb-l">${c.rows.map((r, i) => { const [t, col] = caChg(r.chg);
      return `<li><span class="mono tb-rk">${i + 1}</span><button class="tb-q" type="button" data-cat="${esc(c.name)}" data-q="${esc(r.q)}" title="${esc(r.q)} — 어드바이저 상세">${esc(r.q)}</button>
        <span class="mono tb-ch" style="color:${col}">${t}</span><span class="mono tb-v">${r.vol == null ? `<span class="sm">-</span>` : `<span style="color:var(--warn);font-weight:600">월 ${caMan(r.vol)}</span>`}</span></li>`; }).join("")
      || `<li class="sm">검색어 없음</li>`}</ol></div>`;
}

function tbDraw(el) {
  const D = TB.d;
  if (!D) { el.innerHTML = `<div class="empty-li">${D === null ? "아직 기록 없음 — monitoring.category_inflow 크론(03:50·08:40) 확인" : "불러오는 중…"}</div>`; return; }
  const ours = D.cats.slice(0, D.ours), rest = D.cats.slice(D.ours), noVol = D.cats.every(c => c.rows.every(r => r.vol == null));
  el.innerHTML = `<div class="sec"><span class="st">주제별 Best 5 <span class="sm mono">${D.cats.length}</span></span>
      <span class="sm">맨 앞 = 연예 묶음(엔터 많이 본 뉴스 + 연예 주제) · 어드바이저 주제별 인기 유입 검색어 · ${caMD(D.date)} 하루 · 변동 = 그 전날 순위 대비 · 월 검색량 = 검색광고 최근 30일${noVol ? "(이 기록엔 없음 — 다음 수집부터)" : ""} · ${caHm(D.ts)} 수집 · 검색어를 누르면 상세</span></div>
    <div class="tb-grid">${tbNews(D.news)}${ours.map((c, i) => tbCard(c, D.date, i < (D.ent || 0))).join("")}</div>
    ${rest.length ? `<details class="tb-more"${TB.more ? " open" : ""}><summary class="sm">다른 주제 ${rest.length}개 더 보기</summary><div class="tb-grid">${rest.map(c => tbCard(c, D.date)).join("")}</div></details>` : ""}`;
}

function tbOpen(cat, kw) {
  Object.assign(CA, {src: 1, mode: "topic", cat, iv: "day", day: TB.d.date, view: "detail", dirty: false, msg: ""});
  try { localStorage.setItem("labs.src", "1"); } catch {}
  caSrcDraw($("labsrc"));
  history.replaceState(null, "", "#sec-labs"); showTab(); scrollTo(0, 0);
  caTopics();
  caRun(false, kw);
}

async function tbMount(el) {
  if (!el.dataset.on) {
    el.dataset.on = 1;
    el.addEventListener("toggle", e => { if (e.target.classList.contains("tb-more")) TB.more = e.target.open; }, true);
    el.addEventListener("click", e => { const b = e.target.closest(".tb-q"); if (b) tbOpen(b.dataset.cat, b.dataset.q); });
  }
  let d;
  try { d = await (await fetch("data/topic-best.json", {cache: "no-cache"})).json(); } catch { d = TB.d ?? null; }
  if (TB.d && d && d.ts === TB.d.ts && d.news?.ts === TB.d.news?.ts) return;   // 하루 한 번(뉴스 카드는 10분) 바뀌는 자료 — 10초 갱신마다 다시 그리지 않음(접기 상태·스크롤 유지)
  TB.d = d;
  tbDraw(el);
}
