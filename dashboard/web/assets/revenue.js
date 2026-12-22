// 수입 보고서 — 애드포스트 수입 보고서 화면 모양(기간 설정·그래프 지표·기간별 표, OPS-615)을 프로그램·계정 공통으로(OPS-600).
// revMount(el, cfg)
//   cfg.key      필터 상태를 기억할 이름(60초 재조회에도 유지)
//   cfg.metrics  [[키, 이름, 돈이면 true]] — 첫 번째가 기본 그래프 지표. 표는 돈 아닌 것 → 돈 순, ctr 이면 클릭 뒤에 클릭률
//   cfg.accounts [{id, name, rows, note, ts(수집 시각)}] — rows = [{date: "YYYY-MM-DD", <키>: 수}] 오름차순, 자료가 없으면 rows: null + note(승인 전 등)
// 한 화면에 여럿 둘 수 있게 id 를 쓰지 않는다.
const REV_PRESETS = [["7", "최근 7일"], ["30", "최근 30일"], ["90", "최근 90일"], ["this", "이번 달"], ["last", "지난 달"], ["all", "전체"]];
const REV = {};

const revIso = d => d.toISOString().slice(0, 10);
const revAdd = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return revIso(d); };
const revToday = () => new Date().toLocaleDateString("en-CA", {timeZone: "Asia/Seoul"});

// '이번 달'·'지난 달'은 오늘(KST) 기준, 'N일'·'전체'는 자료 끝 기준
function revRange(preset, first, last) {
  const m = revToday().slice(0, 7);
  if (preset === "all") return [first, last];
  if (preset === "this") return [m + "-01", last];
  if (preset === "last") { const end = revAdd(m + "-01", -1); return [end.slice(0, 7) + "-01", end]; }
  return [revAdd(last, 1 - Number(preset)), last];
}

const revLabel = (k, long) => {
  if (k.length === 7) return k.replace("-", ".");
  return long ? k.replace(/-/g, ".") : k.slice(5).replace("-", "/");   // 요일 괄호 없이(사용자 2026-11-03)
};
const revCtr = r => r.imp ? (100 * r.clicks / r.imp).toFixed(2) + "%" : "0%";
const revNum = (v, money) => (v || 0).toLocaleString("ko-KR") + (money ? "원" : "");

function revNice(max) {
  if (max <= 0) return [1, 1];   // 전부 0 이면 상한 0 으로 나누게 된다
  // 클릭수처럼 정수인 값에 2.5 눈금이 나오지 않게 1·2·5 단위만
  const raw = max / 4, p = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 5, 10].map(m => m * p).find(s => s >= raw));
  return [step * Math.ceil(max / step), step];
}

// 고른 계정(전체면 합)의 날짜별 합 → 일간/월간 묶음. pm[지표][계정] = 계정별 값(쌓은 막대·popover)
function revSeries(cfg, st) {
  const keys = cfg.metrics.map(m => m[0]), by = {};
  for (const a of cfg.accounts.filter(a => a.rows && (!st.sel || st.sel.includes(a.id))))
    for (const r of a.rows) {
      const g = by[r.date] || (by[r.date] = {date: r.date, pm: {}});
      for (const k of keys) { g[k] = (g[k] || 0) + (+r[k] || 0); (g.pm[k] = g.pm[k] || {})[a.id] = +r[k] || 0; }
    }
  return Object.values(by).sort((a, b) => a.date.localeCompare(b.date));
}
function revGroup(rows, st, keys) {
  rows = rows.filter(r => r.date >= st.from && r.date <= st.to);
  if (st.unit === "day") return rows.map(r => ({...r, k: r.date}));
  const by = {};
  for (const r of rows) {
    const k = r.date.slice(0, 7), g = by[k] || (by[k] = {k, pm: {}});
    for (const m of keys) { g[m] = (g[m] || 0) + r[m]; const p = g.pm[m] = g.pm[m] || {}; for (const b in r.pm[m]) p[b] = (p[b] || 0) + r.pm[m][b]; }
  }
  return Object.values(by);
}

// ── 그래프 — AdPost·쇼핑커넥트·쿠팡 파트너스 공용(OPS-737, 원래 AdPost 것 OPS-726)
const REV_IC = {   // 그래프 보기 단추 — 글자 대신 아이콘(사용자 2026-12-02)
  stack: '<rect x="4" y="13" width="4" height="7" rx="1"/><rect x="10" y="8" width="4" height="12" rx="1"/><rect x="16" y="4" width="4" height="16" rx="1"/><path d="M4 16h4M10 13h4M16 10h4"/>',
  line: '<path d="M3 17l5-6 4 3 5-7 4 4"/><path d="M3 21h18"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M7 14h2M11 14h2M15 14h2M7 17h2M11 17h2"/>'};
const REV_VIEWS = [["stack", "쌓은 막대"], ["line", "꺾은선"], ["cal", "수입 달력"]];
const revColor = b => (typeof AV !== "undefined" && AV[b]) || "var(--accent)";   // 블로그 색 = Blogs 페이지 AV(naver-blog.html)
// 그래프 값·달력 칸 — 한글 단위 짧게: 860 · 1.9천 · 2.3만. 음수(환불)는 앞에 -
const revShort = (v, pct) => pct ? v.toFixed(1) + "%" : (v < 0 ? "-" : "") + (a => a < 1000 ? Math.round(a).toLocaleString("ko-KR") : a < 1e4 ? +(a / 1000).toFixed(1) + "천" : +(a / 1e4).toFixed(1) + "만")(Math.abs(v));
// 보기 단추 — 달력은 일간만(월간이면 막혀 있고 그래프는 쌓은 막대로)
const revViewTabs = (view, month) => `<div class="tabs" role="group" aria-label="그래프 보기">${REV_VIEWS.map(([k, n]) => `<button type="button" class="tab adp-ic${view === k ? " on" : ""}" data-view="${k}" aria-pressed="${view === k}" aria-label="${n}" title="${n}"${k === "cal" && month ? " disabled" : ""}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${REV_IC[k]}</svg></button>`).join("")}</div>`;

// 쌓은 막대 · 꺾은선 SVG. W = 실제 그릴 폭(px) — viewBox 를 고정하면 폰에서 글자가 5px 로 줄어든다
// rows = [{lab, v, parts}] — parts = {계정: 값}(o.ids 가 2개 이상일 때 계정 색으로 쌓고 꺾은선도 계정별로 더 긋는다)
// o = {W, view, hi(고른 지점), ids, fill(한 계정 색), pct, suffix(단위 글자 '원'·'회'), label}
// 음수(쇼핑커넥트 환불)는 0 아래로 bad 색(사용자 2026-11-06)
function revBars(rows, o) {
  const H = MOBILE.matches ? 200 : 240, L = 44, R = 12, T = 22, B = 28, W = o.W, iw = W - L - R, ih = H - T - B;
  const vals = rows.map(r => r.v), multi = o.ids.length > 1, n = rows.length;
  // 쌓으면 양수끼리·음수끼리 합이 막대 끝 — 합계보다 길 수 있다
  const ends = rows.map(r => multi ? o.ids.reduce(([p, q], b) => { const v = r.parts[b] || 0; return [p + Math.max(v, 0), q + Math.min(v, 0)]; }, [0, 0]) : [Math.max(r.v, 0), Math.min(r.v, 0)]);
  const hi = Math.max(0, ...ends.map(e => e[0])), lo = Math.min(0, ...ends.map(e => e[1])), step = revNice(hi - lo)[1];
  const bot = step * Math.floor(lo / step), top = Math.max(step * Math.ceil(hi / step), bot + step);
  const bw = iw / Math.max(n, 1), y = v => T + ih - (v - bot) / (top - bot) * ih, cx = i => L + i * bw + bw / 2;
  let g = "";
  for (let v = bot; v <= top + 1e-9; v += step)
    g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" style="stroke:var(${Math.abs(v) > 1e-9 ? "--line" : "--line2"})"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" style="fill:var(--dim)" font-size="12">${revShort(v, o.pct)}</text>`;
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 64))));
  // 지점 위 값 — 다 들어가면 전부, 좁으면 아래 날짜 글자와 같은 지점만(나머지는 눌러서 popover)
  // 한글 단위가 안 들어가면 공통 단위로 나눈 숫자만(단위는 그래프 아래 줄에) — 그래도 안 들어가면 날짜 글자 지점만
  const lw = s => [...s].reduce((w, ch) => w + (/[가-힣]/.test(ch) ? 10 : 6), 0), mx = Math.max(0, ...vals.map(Math.abs));
  let unit = "", labs = vals.map(v => revShort(v, o.pct)), fitAll = Math.max(...labs.map(lw)) <= bw - 2;
  const div = o.pct ? 1 : mx >= 1e5 ? 1e4 : mx >= 1e3 ? 1e3 : 1;
  if (!fitAll) {
    const alt = vals.map(v => String(+(v / div).toFixed(div > 1 || o.pct ? 1 : 0)));
    if (Math.max(...alt.map(lw)) <= bw - 2) { labs = alt; fitAll = true; unit = o.pct ? "%" : {1e4: "만", 1e3: "천", 1: ""}[div] + o.suffix; }
  }
  rows.forEach((r, i) => { if ((n - 1 - i) % every === 0) g += `<text x="${cx(i)}" y="${H - 8}" text-anchor="middle" style="fill:var(--dim)" font-size="12">${esc(r.lab)}</text>`; });
  if (o.view === "stack") {
    const w = Math.max(2, Math.min(28, bw * 0.64));
    rows.forEach((r, i) => {
      let up = 0, dn = 0;
      for (const [b, v] of multi ? o.ids.map(b => [b, r.parts[b] || 0]) : [[null, r.v]]) {
        if (!v) continue;
        const a = v > 0 ? up : dn, z = a + v;
        if (v > 0) up = z; else dn = z;
        g += `<rect x="${cx(i) - w / 2}" y="${Math.min(y(a), y(z))}" width="${w}" height="${Math.abs(y(a) - y(z))}" style="fill:${v < 0 ? "var(--bad)" : multi ? revColor(b) : o.fill}"${multi ? ` data-b="${esc(b)}"` : ""}${i === o.hi ? ' stroke="var(--ink)" stroke-width="1.5"' : ""}/>`;
      }
    });
  } else {
    const pts = vals.map((v, i) => `${cx(i)},${y(v)}`).join(" ");
    // 0 아래는 bad 색 — 0 높이에서 색이 끊기는 세로 그라데이션 하나로 선·면을 같이 칠한다
    const neg = lo < 0, id = "revneg" + (++revBars.n), cut = (y(0) - T) / ih;
    const paint = a => neg ? `url(#${id}${a})` : `var(${a === "l" ? "--accent" : "--accentA"})`;
    if (neg) g += ["l", "f"].map(k => `<linearGradient id="${id}${k}" gradientUnits="userSpaceOnUse" x1="0" y1="${T}" x2="0" y2="${T + ih}">`
      + `<stop offset="${cut}" style="stop-color:var(${k === "l" ? "--accent" : "--accentA"})"/><stop offset="${cut}" style="stop-color:var(${k === "l" ? "--bad" : "--badA"})"/></linearGradient>`).join("");
    if (n > 1) g += `<polygon points="${cx(0)},${y(0)} ${pts} ${cx(n - 1)},${y(0)}" style="fill:${paint("f")}"/>`;
    g += `<polyline points="${pts}" fill="none" style="stroke:${paint("l")}" stroke-width="2.5" stroke-linejoin="round"/>`;
    if (multi) for (const b of o.ids)
      g += `<polyline points="${rows.map((r, i) => `${cx(i)},${y(r.parts[b] || 0)}`).join(" ")}" fill="none" style="stroke:${revColor(b)}" stroke-width="1.5" stroke-linejoin="round"/>`;
    if (n <= Math.floor(iw / 14)) rows.forEach((r, i) => { g += `<circle cx="${cx(i)}" cy="${y(vals[i])}" r="${i === o.hi ? 5 : 3}" style="fill:var(${vals[i] < 0 ? "--bad" : "--accent"});stroke:var(--panel)" stroke-width="2"/>`; });
  }
  // 값 글자 — 양수는 막대(점) 위, 음수는 아래
  rows.forEach((r, i) => { const v = vals[i]; if (v && (fitAll || (n - 1 - i) % every === 0)) {
    const at = o.view === "stack" ? (v > 0 ? y(ends[i][0]) - 4 : y(ends[i][1]) + 13) : v > 0 ? y(v) - 8 : y(v) + 17;
    g += `<text x="${cx(i)}" y="${at}" text-anchor="middle" class="mono" font-size="10" style="fill:var(${v < 0 ? "--bad" : "--ink"})${i === o.hi ? ";font-weight:700" : ""}">${esc(labs[i])}</text>`; } });
  if (o.hi >= 0 && o.hi < n) g += `<line x1="${cx(o.hi)}" x2="${cx(o.hi)}" y1="${T}" y2="${T + ih}" style="stroke:var(--ctl)" stroke-dasharray="3 3"/>`;
  rows.forEach((r, i) => { g += `<rect class="adh" data-i="${i}" x="${L + i * bw}" y="${T}" width="${bw}" height="${ih}" fill="transparent"/>`; });
  return [`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(o.label)} 그래프">${g}</svg>`, unit];
}
revBars.n = 0;   // 그라데이션 id 번호 — 한 화면에 그래프가 여럿

// 그래프 칸(.adp-plotw 안 .adp-plot·.adp-pop, 바로 뒤 .adp-tip)에 그리고 popover 를 붙인다 — 마우스면 올린 지점, 누르면 o.pick(i) 로 고정
// o = revBars 것 + txt(값 글자) · per(row) → [[이름, 값]] · foot(row) → popover 아래 줄(html) · tip(그래프 아래 안내) · pick(i)
// o.detail = {kind: "ad"|"sc", src: {블로그: {날짜: [항목]}}, st(고정 말풍선 탭·블로그 거르기 기억)} 이면 누른 막대는 그래프 아래로
// 내려온 고정 말풍선 — 그날 수익 출처(글별 추정 | 상품별 공식) · 블로그별 탭 · ‹ › 옆 날짜 · ✕ (NBLOG-724 시안 B2)
function revPlot(wrap, rows, o) {
  const plot = wrap.querySelector(".adp-plot"), pop = wrap.querySelector(".adp-pop"), D = o.detail;
  const [svg, unit] = revBars(rows, {...o, W: Math.max(280, plot.clientWidth)});
  plot.innerHTML = svg;
  const tip = wrap.nextElementSibling, what = D && (D.kind === "ad" ? "글" : "상품");
  if (tip && tip.classList.contains("adp-tip")) tip.textContent = D ? (unit ? `막대 위 값 단위: ${unit}` : "") : `${unit ? `막대 위 값 단위: ${unit} · ` : ""}${o.tip}`;
  // 지점의 반대쪽에 띄워 막대를 가리지 않는다
  const show = i => {
    pop.classList.remove("adp-fix"); pop.style.top = "";
    if (i < 0 || i >= rows.length) { pop.hidden = true; return; }
    const r = rows[i], h = plot.querySelector(`.adh[data-i="${i}"]`), x = +h.getAttribute("x"), w = +h.getAttribute("width");
    pop.innerHTML = `<div class="adp-poh"><b>${esc(r.lab)}</b><span class="sm">${esc(o.label)}</span><b class="mono">${esc(o.txt(r.v))}</b></div>`
      + o.per(r).sort((p, q) => q[1] - p[1]).map(([b, v]) => `<div class="adp-por"><span><i class="adp-sw" style="background:${revColor(b)}"></i>${esc(b)}</span><span class="mono">${esc(o.txt(v))}</span></div>`).join("")
      + `<div class="sm">${o.foot(r)}</div>`;
    pop.hidden = false;
    const pw = pop.offsetWidth, W = plot.clientWidth;
    pop.style.left = (x + w / 2 < W / 2 ? Math.min(x + w + 4, W - pw) : Math.max(0, x - pw - 4)) + "px";
  };
  const fix = i => {
    const r = rows[i], P = D.st, ad = D.kind === "ad", ids = o.ids.length ? o.ids : D.ids || [];
    const all = revItems(D.src, r.d, ids), fb = P.pinFb && ids.includes(P.pinFb) ? P.pinFb : null, items = fb ? all.filter(x => x.b === fb) : all;
    const won = r.pm && r.pm.won || {}, tot = fb ? won[fb] || 0 : r.won ?? r.v, tab = P.pinTab === "blog" && ids.length > 1 ? "blog" : "item";
    const blogs = ids.filter(b => won[b]).sort((p, q) => won[q] - won[p]);
    const empty = `<div class="sm apin-e">${!tot ? (ad ? "이날 애드포스트 수익 없음" : "이날 판매 없음") : ad ? "글별 비율 못 받음 — 그날 어드바이저 수집 실패" : "상품 목록 없음 — 다음 수집 회차에 채워짐"}</div>`;
    const row = (x, j) => `<div class="apin-it${ad ? "" : " img"}"><span class="mono sm">${j + 1}</span>${ad ? "" : x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy">` : "<i></i>"}
      <span class="apin-tt">${ad ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" title="${esc(x.t)}">${esc(x.t)}</a>` : `<b title="${esc(x.t)}">${esc(x.t)}</b>`}
      <span class="sm"><i class="adp-sw" style="background:${revColor(x.b)}"></i> ${esc(x.b)} · ${ad ? `광고 클릭 약 ${+x.clk.toFixed(1)}회` : `${esc(x.store || "")} · ${x.cnt}개 · 판매액 ${revNum(x.sales, true)}`}</span></span>
      <span class="apin-w"><b class="mono">${revNum(x.won, true)}</b><span class="sm mono">${tot > 0 ? Math.round(100 * x.won / tot) + "%" : ""}</span></span></div>`;
    const tb = (k, n, c) => `<button type="button" class="tab${tab === k ? " on" : ""}" data-pin="tab-${k}" aria-pressed="${tab === k}">${n} <span class="mono sm">${c}</span></button>`;
    pop.innerHTML = `<div class="adp-poh"><b>${esc(r.lab)}</b><span class="sm">${esc(o.label)}</span><b class="mono">${esc(o.txt(r.v))}</b>
        <span class="apin-nav"><button type="button" data-pin="prev" aria-label="앞 날짜"${i ? "" : " disabled"}>‹</button><button type="button" data-pin="next" aria-label="다음 날짜"${i < rows.length - 1 ? "" : " disabled"}>›</button><button type="button" data-pin="close" aria-label="닫기">✕</button></span></div>
      <div class="tabs apin-tabs">${tb("item", ad ? "글별" : "상품별", items.length)}${ids.length > 1 ? tb("blog", "블로그별", blogs.length) : ""}<span class="chip ${ad ? "warn" : "ok"}">${ad ? "글별 금액 추정" : "공식 값"}</span></div>`
      + (tab === "blog" ? blogs.map(b => `<button type="button" class="adp-por apin-b${fb === b ? " on" : ""}" data-pinb="${esc(b)}"><span><i class="adp-sw" style="background:${revColor(b)}"></i>${esc(b)}</span><span class="mono">${revNum(won[b], true)}</span></button>`).join("") + `<div class="sm">블로그를 누르면 그 블로그 ${what}만</div>`
        : (fb ? `<button type="button" class="apin-fb" data-pin="all"><i class="adp-sw" style="background:${revColor(fb)}"></i>${esc(fb)} 만 · ${revNum(tot, true)} ✕</button>` : "")
          + `<div class="apin-l">${items.length ? items.map(row).join("") : empty}</div>`
          + `<div class="sm">${ad ? "글별 금액 = 그날 글별 광고 클릭 비율 × 그날 수입(추정) · 제목 누르면 글" : "브랜드커넥트 판매 실적 · 구매 확정 전 예상 수익"}</div>`);
    pop.hidden = false; pop.classList.add("adp-fix");
    const h = plot.querySelector(`.adh[data-i="${i}"]`), x = +h.getAttribute("x") + +h.getAttribute("width") / 2, W = plot.clientWidth, pw = pop.offsetWidth;
    const left = MOBILE.matches ? 0 : Math.max(0, Math.min(x - pw / 2, W - pw));
    pop.style.left = left + "px"; pop.style.top = MOBILE.matches ? "" : plot.offsetHeight + 8 + "px"; pop.style.setProperty("--tail", Math.max(12, Math.min(pw - 12, x - left)) + "px");
  };
  const at = i => D && i >= 0 && i < rows.length ? fix(i) : show(i);
  if (D) pop.onclick = e => {   // 말풍선 안 단추 — 그래프는 그대로 두고 말풍선만 새로(바깥 누름·보고서 단추로 번지지 않게)
    const b = e.target.closest("button"); e.stopPropagation(); if (!b) return;
    const a = b.dataset.pin, P = D.st;
    if (a === "prev" || a === "next") { P.pinFb = null; o.pick(o.hi + (a === "prev" ? -1 : 1)); return; }
    if (a === "close") { o.pick(-1); return; }
    if (a === "all") P.pinFb = null;
    else if (a && a.startsWith("tab-")) P.pinTab = a.slice(4);
    else if (b.dataset.pinb) { P.pinFb = b.dataset.pinb; P.pinTab = "item"; }
    fix(o.hi);
  };
  const hover = matchMedia("(pointer:fine)").matches;
  plot.querySelectorAll(".adh").forEach(h => { const i = +h.dataset.i;
    if (hover) h.addEventListener("mouseenter", () => { if (!D || o.hi < 0) show(i); });
    h.addEventListener("click", e => {
      if (D) {   // 쌓은 막대의 블로그 색 조각을 눌렀으면 그 블로그로 거른다
        const seg = document.elementsFromPoint(e.clientX, e.clientY).find(n => n.dataset && n.dataset.b);
        D.st.pinFb = seg ? seg.dataset.b : null; D.st.pinTab = "item";
        o.pick(o.hi === i && !seg ? -1 : i);
      } else o.pick(o.hi === i ? -1 : i); }); });
  plot.addEventListener("mouseleave", () => at(o.hi));
  at(o.hi);
}

// 그날(월간이면 그 달 — key 'YYYY-MM') 수익 출처 — src[블로그][YYYY-MM-DD] = [{t, won, …}] 를 고른 블로그만 모아 같은 글·상품은 합친다
function revItems(src, key, ids) {
  const by = {};
  for (const b of ids) for (const [d, xs] of Object.entries(src[b] || {})) if (d === key || d.slice(0, 7) === key)
    for (const x of xs) { const k = b + "|" + (x.url || x.t), g = by[k] || (by[k] = {...x, b, won: 0, clk: 0, cnt: 0, sales: 0});
      g.won += x.won || 0; g.clk += x.clk || 0; g.cnt += x.cnt || 0; g.sales += x.sales || 0; }
  return Object.values(by).sort((p, q) => q.won - p.won);
}

// 수입 달력(일간) — 한 색 진하기, 월요일 시작. rows = [{d, lab, v}], 음수(환불)는 bad 색
function revCal(rows, o) {
  const mx = Math.max(1e-9, ...rows.map(r => Math.abs(r.v)));
  const lead = rows.length ? (new Date(rows[0].d + "T00:00:00Z").getUTCDay() + 6) % 7 : 0;
  const cell = r => { const v = r.v, p = v ? Math.round(18 + 70 * Math.abs(v) / mx) : 0;
    return `<div class="adc-c" style="background:${v ? `color-mix(in srgb,var(${v < 0 ? "--bad" : "--accent"}) ${p}%,var(--panel))` : "var(--hi)"};color:${p > 55 ? "var(--side)" : "var(--ink)"}" title="${esc(r.lab)} ${esc(o.txt(v))}"><span>${esc(r.lab)}</span><b class="mono">${revShort(v, o.pct)}</b></div>`; };
  return `<div class="adc">${["월", "화", "수", "목", "금", "토", "일"].map(w => `<span class="adc-w">${w}</span>`).join("")}${'<span></span>'.repeat(lead)}${rows.map(cell).join("")}</div><div class="sm">진할수록 많음 · 위 지표 탭을 바꾸면 달력도 바뀜 · 일 단위</div>`;
}

// 금액 가리기 — AdPost Balance 와 같은 기억(이 브라우저, dash.adHide)
const revHidden = () => { try { return localStorage.getItem("dash.adHide") === "1"; } catch { return false; } };
const revMw = v => revNum(v, true);   // 가리기는 맨 위 큰 금액만(사용자 2026-12-08) — 나머지 금액은 늘 보임
// 큰 금액 + 눌러서 가리기 단추(AdPost Balance 모양). 숨기면 금액 자리에 '눌러서 표시'만 크게·연하게
const revBig = v => revHidden()
  ? `<button type="button" class="adp-bigb" data-hide="1" aria-pressed="true" aria-label="금액 보기"><span class="adp-big adp-hid">눌러서 표시</span></button>`
  : `<button type="button" class="adp-bigb" data-hide="1" aria-pressed="false" aria-label="금액 숨기기"><span class="adp-big mono">${revNum(v, true)}</span><span class="adp-hint">눌러서 숨기기</span></button>`;

// 맨 위 요약 줄 — 어제 · 이번 달 · 월 예상 · 최근 30일. 필터와 떨어져 있어 늘 전체 계정 합. rows = revSeries 결과(날짜 오름차순)
function revSumm(rows, mk) {
  if (!rows.length || !mk) return "";
  const v = d => (rows.find(r => r.date === d) || {})[mk] || 0, last = rows[rows.length - 1].date, mon = last.slice(0, 7);
  const sumR = (a, z) => rows.filter(r => r.date >= a && r.date <= z).reduce((t, r) => t + (r[mk] || 0), 0);
  const y = v(last), y0 = v(revAdd(last, -1)), lastEnd = revAdd(mon + "-01", -1);
  const thisM = sumR(mon + "-01", last), lastM = sumR(lastEnd.slice(0, 8) + "01", lastEnd);
  const d30 = sumR(revAdd(last, -29), last), n30 = Math.min(30, rows.length), dim = new Date(Date.UTC(+mon.slice(0, 4), +mon.slice(5), 0)).getUTCDate();
  const tile = (k, val, sub) => `<div class="box adp-sm"><span class="sm">${k}</span><span class="adp-kv mono">${revNum(Math.round(val), true)}</span>${sub}</div>`;
  return `<div class="adp-summ">${tile(`어제 · ${last.slice(5).replace("-", "/")}`, y, `<span class="adp-kd ${y >= y0 ? "up" : "down"}">${y >= y0 ? "▲" : "▼"} ${revNum(Math.abs(y - y0), true)} <span class="sm">전날 대비</span></span>`)}
    ${tile("이번 달", thisM, `<span class="sm">지난 달 ${revNum(lastM, true)}</span>`)}
    ${tile(`${+mon.slice(5)}월 예상`, d30 / Math.max(1, n30) * dim, `<span class="sm">최근 30일 하루 평균 × ${dim}일</span>`)}
    ${tile("최근 30일", d30, `<span class="sm">하루 평균 ${revNum(Math.round(d30 / Math.max(1, n30)), true)}</span>`)}</div>`;
}

// 계정(블로그)별 — 고른 기간 합 · 전체 중 몫 · 하루 평균. 막대 = 가장 많은 계정 대비
function revByAcct(live, _rows, st, mk, mn) {
  const n = Math.round((Date.parse(st.to) - Date.parse(st.from)) / 864e5) + 1;
  const xs = live.map(a => ({a, v: a.rows.filter(r => r.date >= st.from && r.date <= st.to).reduce((t, r) => t + (+r[mk] || 0), 0)})).sort((p, q) => q.v - p.v);
  const tot = xs.reduce((t, x) => t + x.v, 0), mx = Math.max(1, ...xs.map(x => x.v));
  return `<div class="box adp-card"><div class="adp-ch"><b>By Blog</b><span class="sm">${esc(revLabel(st.from))} ~ ${esc(revLabel(st.to))} · ${esc(mn)}</span></div>${xs.map(({a, v}) =>
    `<div class="adp-pb"><div class="adp-pbh"><i class="adp-sw" style="background:${revColor(a.id)}"></i><b>${esc(a.name)}</b><span class="adp-r"><b class="mono">${revNum(v, true)}</b></span></div>
      <div class="adp-prog"><i style="width:${Math.max(0, 100 * v / mx)}%;background:${revColor(a.id)}"></i></div><span class="sm">전체의 ${tot ? Math.round(100 * v / tot) : 0}% · 하루 평균 ${revNum(Math.round(v / n), true)}</span></div>`).join("")}</div>`;
}

// 블로그 고르기 공통(OPS-741) — '전체' 아이콘은 4색 하나로 고정, 목록은 명의별 소제목
// 아바타 = 색 칸 2x2(최대 4색, 넘으면 '+N' 배지 — 사용자 2026-12-08 '피자 모양 별로'). ids = null(전체 → 고정 4색) | 고른 블로그
const REV_ALL_COLS = ["var(--cat-1)", "var(--cat-3)", "var(--cat-2)", "var(--cat-4)"];
const revPickAv = ids => {
  const cs = ids ? ids.map(revColor) : REV_ALL_COLS;
  if (!cs.length) return `<i class="adp-av" style="background:var(--hi)"></i>`;
  if (cs.length === 1) return `<i class="adp-av" style="background:${cs[0]}"></i>`;
  return `<i class="adp-av adp-avg n${Math.min(4, cs.length)}">${cs.slice(0, 4).map(c => `<span style="background:${c}"></span>`).join("")}${cs.length > 4 ? `<b class="adp-avm">+${cs.length - 4}</b>` : ""}</i>`;
};
const REV_OWN = ["본인", "소유자B", "소유자C", "소유자D"];
const revOwner = b => (typeof OWN !== "undefined" && OWN[b]) || "기타";
// xs 를 명의 순서로 묶어 소제목 + opt(x) 줄
const revGroups = (xs, idOf, opt) => [...REV_OWN, "기타"].map(o => [o, xs.filter(x => revOwner(idOf(x)) === o)]).filter(([, g]) => g.length)
  .map(([o, g]) => `<div class="adp-grp">${esc(o)} 명의</div>${g.map(opt).join("")}`).join("");

// 블로그 고르기 — AdPost 드롭다운 그대로(체크박스 여러 개, OPS-740). 자료 있는 계정만 고를 수 있다. 전체 해제·0곳도 된다(OPS-742)
function revDrop(cfg, live, st) {
  const ids = st.sel || live.map(a => a.id), one = ids.length === 1 && live.find(a => a.id === ids[0]);
  const opt = a => { const ok = live.includes(a), ck = ok && ids.includes(a.id);
    return `<label class="adp-opt${ok ? "" : " dim"}"><input type="checkbox" data-acct="${esc(a.id)}"${ck ? " checked" : ""}${!ok ? " disabled" : ""}><i class="adp-av" style="background:${revColor(a.id)}"></i><span class="adp-ot"><b>${esc(a.name)}</b><span class="sm">${esc([a.sub, ok ? "" : a.note || "자료 없음"].filter(Boolean).join(" · "))}</span></span></label>`; };
  const av = revPickAv(st.sel && ids);
  const title = !st.sel ? "전체 블로그" : !ids.length ? "고른 블로그 없음" : one ? one.name : `${ids[0]} 등 ${ids.length}곳`;
  const sub = !st.sel ? `연결된 ${live.length}곳 합산` : !ids.length ? "목록에서 고르기" : one ? one.sub || "" : "고른 블로그 합산";
  return `<div class="adp-dd"><button type="button" class="adp-ddb" aria-haspopup="true" aria-expanded="${st.open}" data-dd="1">${av}
    <span class="adp-ot"><b>${esc(title)}</b><span class="sm">${esc(sub)}</span></span><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
    ${st.open ? `<div class="adp-ddp" role="group" aria-label="볼 블로그 고르기"><label class="adp-opt"><input type="checkbox" data-all="1"${st.sel ? "" : " checked"}>${revPickAv(null)}<span class="adp-ot"><b>전체 블로그</b><span class="sm">연결된 블로그 모두</span></span></label>
      ${revGroups(cfg.accounts, a => a.id, opt)}</div>` : ""}</div>`;
}

// Revenue by Product · est. — AdPost Revenue by Post 카드 모양. 고른 블로그·기간(st.rp, 그래프와 별개)의 상품을 블로그+상품명으로 합쳐 예상 수익 순 10개
function revProducts(cfg, st, ids, first, last) {
  const [a0, z] = revRange(st.rp, first, last), a = a0 < first ? first : a0, by = {};
  let miss = 0;
  for (const acc of cfg.accounts) if (ids.includes(acc.id)) {
    const days = cfg.items[acc.id] || {};
    for (const r of acc.rows || []) if (r.date >= a && r.date <= z && r.won && !days[r.date]) miss++;   // 수익은 있는데 그날 상품 목록이 없음
    for (const [d, xs] of Object.entries(days)) if (d >= a && d <= z) for (const x of xs) {
      const k = [acc.id, x.t, x.store].join("|"), g = by[k] || (by[k] = {b: acc.id, t: x.t, store: x.store, won: 0, cnt: 0, sales: 0});
      g.won += x.won || 0; g.cnt += x.cnt || 0; g.sales += x.sales || 0;
    }
  }
  const top = Object.values(by).sort((p, q) => q.won - p.won).slice(0, 10), warn = miss ? `상품 목록 못 받은 날 ${miss}일` : "";
  const pick = MOBILE.matches ? ddHtml("", AD_PRESETS, st.rp, {attrs: 'data-rp="1"', cls: "adp-sel", label: "기간"})   // AdPost adPick 과 같은 모양 — PC 탭, 모바일 드롭다운
    : `<div class="tabs adp-pre" role="group" aria-label="기간">${AD_PRESETS.map(([v, t]) => `<button type="button" class="tab${st.rp === v ? " on" : ""}" data-rp="${v}">${t}</button>`).join("")}</div>`;
  return `<div class="box adp-card adp-posts"><div class="adp-ch"><b>Revenue by Product · est.${warn ? helpHtml(warn) : ""}</b>${pick}</div>${top.length
    ? top.map((t, i) => `<div class="adp-tp"><span class="mono sm">${i + 1}</span><span class="adp-tt"><span class="pt" title="${esc(t.t)}">${esc(t.t)}</span><span class="sm"><i class="adp-sw" style="background:${revColor(t.b)}"></i> ${esc(t.b)}${t.store ? ` · ${esc(t.store)}` : ""} · 판매 ${revNum(t.cnt)}건 · 판매액 ${revNum(t.sales, true)}</span></span><span class="mono adp-r">${revNum(t.won, true)}</span></div>`).join("")
    : `<span class="sm">자료 없음 — 이 기간에 받은 상품 목록이 없음</span>`}</div>`;
}

// 화면 — AdPost 그래프 카드 모양(OPS-737): 필터 · 지표 탭(합계·이전 같은 기간 대비) · 보기 단추 · 그래프/달력 · 기간별 표
function revRender(el) {
  const {cfg, st} = el._rev, keys = cfg.metrics.map(m => m[0]), money = Object.fromEntries(cfg.metrics.map(m => [m[0], !!m[2]]));
  const live = cfg.accounts.filter(a => a.rows && a.rows.length);
  if (!live.length) { el.innerHTML = `<div class="empty-li">자료 없음 — ${esc(cfg.accounts.map(a => `${a.name} ${a.note || ""}`).join(" · "))}</div>`; return; }
  if (st.sel) { st.sel = live.map(a => a.id).filter(b => st.sel.includes(b)); if (st.sel.length === live.length) st.sel = null; }   // 다 고르면 전체, 0곳 = [](전체 해제)
  const allRows = revSeries(cfg, {sel: null}), rows = revSeries(cfg, st), first = allRows[0].date, last = allRows[allRows.length - 1].date;
  if (st.preset) [st.from, st.to] = revRange(st.preset, first, last);   // 프리셋이면 새 날짜가 오면 따라간다(직접 고른 기간만 고정)
  const picked = live.filter(a => !st.sel || st.sel.includes(a.id)), ts = (picked.length ? picked : live).map(a => a.ts).sort()[0];   // 전체면 가장 오래된 수집 시각
  const s = revGroup(rows, st, keys), sumOf = xs => Object.fromEntries(keys.map(k => [k, xs.reduce((a, r) => a + r[k], 0)])), sum = sumOf(s);
  if (st.hi >= s.length) st.hi = -1;
  const name = Object.fromEntries(cfg.metrics.map(m => [m[0], m[1]]));
  const cols = [...keys.filter(k => !money[k]), ...keys.filter(k => money[k])];
  if (cfg.ctr) cols.splice(cols.indexOf("clicks") + 1, 0, "ctr");
  const cell = (r, k) => k === "ctr" ? revCtr(r) : revNum(r[k], money[k]);
  const head = k => k === "ctr" ? "클릭률(CTR)" : name[k];
  const btn = (attr, v, on, label, dis) => `<button type="button" class="tab${on ? " on" : ""}" data-${attr}="${v}"${dis ? ` disabled title="${esc(dis)}"` : ""}>${label}</button>`;
  // 이전 같은 기간 — 자료가 그 앞까지 있을 때만. 이번 달·지난 달이면 그 전달 첫날부터 같은 일수
  const n0 = Math.round((Date.parse(st.to) - Date.parse(st.from)) / 864e5) + 1;
  const pa = st.preset === "this" || st.preset === "last" ? revAdd(st.from, -1).slice(0, 8) + "01" : revAdd(st.from, -n0), pz = revAdd(pa, n0 - 1);
  const pv = pa >= first ? sumOf(rows.filter(r => r.date >= pa && r.date <= pz)) : null;
  const m = st.metric;
  const kpi = `<div class="adp-mt" role="tablist" aria-label="그래프 지표" style="grid-template-columns:repeat(${keys.length},minmax(0,1fr))">${cfg.metrics.map(([k, n]) => {
    const v = sum[k], p = pv && pv[k], x = p ? 100 * (v - p) / Math.abs(p) : null;
    return `<button type="button" class="adp-kpi${m === k ? " on" : ""}" role="tab" data-metric="${k}" aria-selected="${m === k}"><span class="adp-kl">${esc(n)}</span><span class="adp-kv mono">${revNum(v, money[k])}</span>
      <span class="adp-kd ${x == null ? "" : x >= 0 ? "up" : "down"}" title="이전 같은 기간 대비">${x == null ? "—" : `${x >= 0 ? "▲" : "▼"} ${Math.abs(x).toFixed(0)}% <span class="sm">이전 기간</span>`}</span></button>`; }).join("")}</div>`;
  const ids = picked.map(a => a.id), month = st.unit === "month", view = st.view === "cal" && month ? "stack" : st.view;
  const leg = ids.length > 1 ? `<div class="adp-leg">${picked.map(a => `<span><i class="adp-sw" style="background:${revColor(a.id)}"></i>${esc(a.name)}</span>`).join("")}</div>` : "";
  const pts = s.map(r => ({...r, lab: revLabel(r.k), d: r.k, v: r[m], parts: r.pm[m]}));
  const card = `
    ${cfg.accounts.length > 1 ? `<div class="adp-bar">${revDrop(cfg, live, st)}</div>` : ""}
    <div class="apbar">
      <div class="tabs">${btn("unit", "day", !month, "일간")}${btn("unit", "month", month, "월간")}</div>
      <div class="tabs">${REV_PRESETS.map(([k, n]) => btn("preset", k, st.preset === k, n)).join("")}</div>
      <span class="apdates">${dHtml(`data-d="from" min="${first}" max="${last}" required`, st.from, "시작 날짜")} ~ ${dHtml(`data-d="to" min="${first}" max="${last}" required`, st.to, "끝 날짜")}</span>
    </div>
    ${kpi}
    ${s.length ? `<div class="adp-ch"><b>${esc(name[m])} · ${esc(pts[0].lab)} ~ ${esc(pts[pts.length - 1].lab)} <span class="sm">${esc(at(ts, "수집"))}</span></b>${revViewTabs(st.view, month)}</div>${leg}
      ${view === "cal" ? revCal(pts, {txt: v => revNum(v, money[m])}) : `<div class="adp-plotw"><div class="adp-plot"></div><div class="adp-pop" role="tooltip" hidden></div></div><div class="sm adp-tip"></div>`}`
      : `<div class="empty-li">${ids.length ? "이 기간에 자료 없음" : "고른 블로그 없음 — 위 목록에서 하나 이상 고르면 보임"}</div>`}`;
  const report = `<div class="box adp-card ${cfg.items ? "adp-bal" : "rv-2"}"><div class="adp-ch"><b>Report</b><span class="sm">${s.length ? `${esc(pts[0].lab)} ~ ${esc(pts[pts.length - 1].lab)}` : ""}</span></div>
    <div class="adp-tbl scroll"><table><thead><tr><th class="l">날짜</th>${cols.map(k => `<th>${head(k)}</th>`).join("")}</tr></thead><tbody>
      ${s.map(r => `<tr><td class="l mono">${revLabel(r.k, !cfg.items)}</td>${cols.map(k => `<td class="mono">${cell(r, k)}</td>`).join("")}</tr>`).join("")}
      <tr class="aptot"><td class="l">합계</td>${cols.map(k => `<td class="mono">${cell(sum, k)}</td>`).join("")}</tr>
    </tbody></table></div></div>`;
  // AdPost 처럼(OPS-738·NBLOG-735) — 맨 위 요약 줄 · 4열 그리드: 그래프 3 | 정산 1 → 상품 순위 2 | 블로그별 1 | 기간별 표 1(쿠팡은 표 2)
  const mk = keys.find(k => money[k]), settle = (cfg.side ? cfg.side(revMw, ids) : "").replace("adp-card", "adp-card adp-bal"),
    byb = live.length > 1 && picked.length ? revByAcct(picked, rows, st, mk, name[mk]) : "",
    prod = cfg.items ? revProducts(cfg, st, ids, first, last).replace("adp-card", "adp-card rv-2") : "";
  el.innerHTML = revSumm(allRows, mk) + `<div class="adp-g4"><div class="box appanel adp-chart">${card}</div>${settle}${prod}${byb}${report}</div>`;
  const wrap = el.querySelector(".adp-plotw");
  if (wrap) {
    const nm = Object.fromEntries(live.map(a => [a.id, a.name]));
    revPlot(wrap, pts, {view, hi: st.hi, ids, fill: ids.length === 1 ? revColor(ids[0]) : "var(--accent)", pct: false, suffix: money[m] ? "원" : "", label: name[m],
      txt: v => revNum(v, money[m]), per: r => ids.length > 1 ? ids.filter(b => r.parts[b]).map(b => [nm[b], r.parts[b]]) : [],
      foot: r => esc(cols.map(c => `${head(c)} ${cell(r, c)}`).join(" · ")), tip: `막대·점을 누르면 ${ids.length > 1 ? "계정별 값" : "그날 값"}`,
      detail: cfg.items && {kind: "sc", src: cfg.items, st},
      pick: i => { st.hi = i; revRender(el); }});
  }
}

function revMount(el, cfg) {
  // 기본 기간 = PC 최근 30일 · 모바일(760px 이하) 최근 7일 — AdPost 와 같은 기준(NBLOG-723). 고른 기간은 이 페이지 안에서만 기억(새로고침하면 기본값)
  const st = REV[cfg.key] || (REV[cfg.key] = {sel: null, open: false, unit: "day", preset: MOBILE.matches ? "7" : "30", from: null, to: null, metric: cfg.metrics[0][0], view: "stack", hi: -1, rp: "30"});
  if (!cfg.metrics.some(m => m[0] === st.metric)) st.metric = cfg.metrics[0][0];
  el._rev = {cfg, st};
  if (!el.dataset.bound) {
    el.dataset.bound = "1";
    // 창이 아니라 칸 폭을 본다 — LNB 축소/펼침·탭 전환·스켈레톤 걷힘 때도 다시 그린다
    let rz, w = el.clientWidth;
    new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; clearTimeout(rz); rz = setTimeout(() => revRender(el), 150); } }).observe(el);
    el.addEventListener("click", e => {
      const b = e.target.closest("button.tab, button.adp-kpi, button.adp-bigb, button.adp-ddb"), st = el._rev.st;   // 날짜 칸 단추(.dtf-btn)는 달력이 맡는다 — 여기서 다시 그리면 달력이 붙은 칸이 사라진다
      if (!b || b.disabled) return;
      const d = b.dataset;
      if (d.dd) st.open = !st.open;
      if (d.unit) st.unit = d.unit;
      if (d.metric) st.metric = d.metric;
      if (d.preset) st.preset = d.preset;
      if (d.view) st.view = d.view;
      if (d.rp) st.rp = d.rp;
      if (d.hide) try { localStorage.setItem("dash.adHide", revHidden() ? "0" : "1"); } catch {}
      if (d.unit || d.preset) st.hi = -1;
      revRender(el);
      if (d.dd && st.open) el.querySelector(".adp-ddp input:not(:disabled)")?.focus();
    });
    el.addEventListener("change", e => {
      const t = e.target, st = el._rev.st, d = t.dataset.d;
      if (t.dataset.all || t.dataset.acct) {   // 블로그 체크박스(AdPost 방식) — 전체 선택·전체 해제(OPS-742)
        const live = el._rev.cfg.accounts.filter(a => a.rows && a.rows.length).map(a => a.id), sel = new Set(st.sel || live);
        if (t.dataset.all) st.sel = t.checked ? null : []; else { t.checked ? sel.add(t.dataset.acct) : sel.delete(t.dataset.acct); st.sel = live.filter(b => sel.has(b)); }
        st.hi = -1; revRender(el);
        el.querySelector(t.dataset.all ? ".adp-ddp input[data-all]" : `.adp-ddp input[data-acct="${CSS.escape(t.dataset.acct)}"]`)?.focus();
        return;
      }
      if (t.dataset.rp) { st.rp = t.value; revRender(el); return; }   // 모바일 Revenue by Product 기간 드롭다운
      if (!d || !t.value) return;
      st[d] = e.target.value; st.preset = null; st.hi = -1;
      if (st.from > st.to) [st.from, st.to] = [st.to, st.from];
      revRender(el);
    });
    // 바깥을 누르면 그래프 popover 닫기
    // 바깥을 누르면 블로그 목록도 닫기
    document.addEventListener("click", e => { const st = el._rev.st; let ch = false;
      if (st.hi >= 0 && !e.target.closest(".adp-plotw")) { st.hi = -1; ch = true; }
      if (st.open && !e.target.closest(".adp-dd")) { st.open = false; ch = true; }
      if (ch) revRender(el); });
    el.addEventListener("keydown", e => { const st = el._rev.st; if (e.key === "Escape" && st.open) { st.open = false; revRender(el); el.querySelector(".adp-ddb")?.focus(); } });
  }
  revRender(el);
}

// 프로그램별 보고서 설정 — 데이터는 플랫폼 JSON 에 있는 그대로
// side(mw) = 오른쪽 정산 칸 html(mw = 가리기 반영 금액 글자, OPS-738)
const REV_ST = {CONFIRMED: ["확정", "ok"], AGGREGATING: ["집계 중", "warn"]};
const revMonth = m => `${+m.slice(5)}월`;
const revRows = rs => `<div class="adp-kv2">${rs.map(([k, v, cls]) => `<div><span>${k}</span><span class="${cls || "mono"}">${v}</span></div>`).join("")}</div>`;
const REV_SHOPPING = nb => ({key: "shopping", metrics: [["won", "예상 수익", true], ["clicks", "클릭수"]],
  items: nb.sc_daily || {},   // 그날 판매 상품(NBLOG-724) — 막대 누르면 상품별 말풍선
  accounts: (nb.shopping || []).map(x => ({id: x.blog, name: x.blog, sub: ((nb.adposts || []).find(a => a.blog === x.blog) || {}).name,   // 블로그 한글 이름 — AdPost 목록과 같게
    rows: x.connected ? x.daily : null, note: "연결 안 됨", ts: x.ts})),
  // 브랜드커넥트 정산 화면의 월별 수익 리포트(블로그 space 마다) — 달이 끝나면 '집계 중' → 확정일(다음 달 22일 전후)에 '확정'.
  // 기준이 구매 확정일이라 주문일 기준 일별 예상 수익(그래프)과 달별 합이 다르다
  side: (mw, ids) => {
    const es = (nb.shopping || []).filter(x => x.earn && x.earn.length && ids.includes(x.blog)), all = es.flatMap(x => x.earn.map(m => ({...m, blog: x.blog})));
    if (!all.length) return `<div class="box adp-card"><b>Settlement</b><span class="sm">${ids.length ? "월별 수익 리포트 없음 — 다음 수집 회차에 채워짐" : "고른 블로그 없음"}</span></div>`;
    const pend = all.filter(m => m.status !== "CONFIRMED"), conf = all.filter(m => m.status === "CONFIRMED"), yr = new Date().getFullYear() + "";
    const sum = xs => xs.reduce((t, m) => t + (m.won || 0), 0), by = {};
    for (const m of all) { const g = by[m.month] || (by[m.month] = {won: 0, st: m.status, confirm: m.confirm}); g.won += m.won || 0; if (m.status !== "CONFIRMED") g.st = m.status; }
    const next = pend.map(m => m.confirm).filter(Boolean).sort()[0];
    return `<div class="box adp-card"><div class="adp-ch"><b>Settlement</b><span class="sm">브랜드커넥트 월별 수익 리포트 · 블로그 ${es.length}곳</span></div>
      ${revBig(sum(pend))}<span class="sm">${pend.length ? `확정 기다리는 수익 · ${next ? `${+next.slice(5, 7)}/${+next.slice(8)} 확정 예정` : ""}` : "확정 기다리는 수익 없음"}</span>
      ${es.map(x => { const p = x.earn.filter(m => m.status !== "CONFIRMED"), c = x.earn.filter(m => m.status === "CONFIRMED").pop();
        return `<div class="adp-ar adp-acc"><span><i class="adp-sw" style="background:${revColor(x.blog)}"></i>${esc(x.blog)}</span><span class="mono">${mw(sum(p))}</span><span class="sm">${p.length ? "집계 중" : ""}</span>
          <span class="sm">${c ? `최근 확정 ${revMonth(c.month)} ${mw(c.won)}` : "확정 없음"} · 누적 확정 ${mw(sum(x.earn.filter(m => m.status === "CONFIRMED")))}</span></div>`; }).join("")}
      ${revRows([[`올해 확정 (${yr})`, mw(sum(conf.filter(m => m.month.startsWith(yr))))], ["누적 확정", mw(sum(conf))]])}
      <div class="adp-sub">월별</div>${revRows(Object.entries(by).sort((p, q) => q[0].localeCompare(p[0])).slice(0, 6).map(([k, g]) =>
        [`${esc(k.replace("-", "."))} <span class="chip ${(REV_ST[g.st] || ["", ""])[1]}">${esc((REV_ST[g.st] || [g.st || "—"])[0])}</span>`, mw(g.won)]))}
      <span class="sm">구매 확정된 달 기준 지급 대상 — 왼쪽 그래프(주문일 기준 예상 수익)와 달이 다르다(10월 주문이 11월 확정 등) · 확정 금액은 정산 계좌로 지급 · 집계 중 금액은 취소 반영 전 값</span></div>`;
  }});
const REV_COUPANG = th => ({key: "coupang", metrics: [["won", "수익", true], ["clicks", "클릭수"], ["orders", "주문수"], ["gmv", "구매액", true]],
  accounts: [{id: "partners", name: "쿠팡 파트너스", rows: th.report || null, note: "리포트 없음", ts: th.report_ts}],
  // 파트너스 수익 요약·정산·지급 리포트 — 월 1만 원 이상이면 발생 다음 달 말 확정, 다다음 달 15일 지급
  side: mw => {
    const x = th.settle;
    if (!x) return `<div class="box adp-card"><b>Settlement</b><span class="sm">정산 요약 없음 — 다음 수집(16:40)에 채워짐</span></div>`;
    const mo = m => m ? [`${revMonth(m.month)} 수익`, `${mw(m.won)} <span class="sm">· 클릭 ${m.clicks} · 주문 ${m.orders}</span>`] : ["—", "—"];
    const n = xs => xs == null ? "못 읽음" : xs.length ? `${xs.length}건` : "아직 없음";
    return `<div class="box adp-card"><div class="adp-ch"><b>Settlement</b><span class="sm">파트너스 수익 요약 · ${esc(at(th.report_ts, "수집"))}</span></div>
      ${revBig(x.paid || 0)}<span class="sm">누적 지급액</span>
      ${revRows([mo(x.this), mo(x.prev), ["정산 내역", n(x.settlements), " "], ["지급 내역", n(x.payouts), " "]])}
      <span class="sm">월 1만 원 이상 · 발생 다음 달 말 확정 → 다다음 달 15일 지급</span>
      <div class="adp-links"><a class="tab" href="https://partners.coupang.com/#affiliate/ws/report/earning" target="_blank" rel="noopener noreferrer">수익 보고서 ↗</a></div></div>`;
  }});
