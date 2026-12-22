// 전체(OPS-610) — 플랫폼 JSON 을 합쳐 확인 필요·플랫폼 카드·일정을 그린다. 계산 규칙은 각 플랫폼 build 가 정본.
const NAVER_LINKS = [{label: "blog-a", url: "https://blog.naver.com/blog-a"}, {label: "blog-b", url: "https://blog.naver.com/blog-b"},
                     {label: "blog-c", url: "https://blog.naver.com/blog-c"},
                     {label: "blog-d", url: "https://blog.naver.com/blog-d"}, {label: "blog-e", url: "https://blog.naver.com/blog-e"},
                     {label: "blog-f", url: "https://blog.naver.com/blog-f"}, {label: "blog-g", url: "https://blog.naver.com/blog-g"},
                     {label: "blog-h", url: "https://blog.naver.com/blog-h"}];
const WHO = {"사람": 0, "세션": 1, "자동": 2};
const STATUS = {ok: "정상", warn: "할 일", bad: "고장"};


async function load() {
  const all = await loadAll();
  const ps = PAGES.filter(p => p.data);
  const built = ps.map(p => all[p.id]).filter(d => d && d.generated_at).sort((a, b) => b.generated_at.localeCompare(a.generated_at));
  stamp(built[0]);
  const checked = at(built.length && built[built.length - 1].generated_at, "확인");   // 플랫폼을 합친 칸은 가장 오래된 확인 시각
  $("alertat").textContent = $("todoat").textContent = $("tlat").textContent = checked;

  // 경고(고장·제재 = bad)는 있을 때만 맨 위, 할 일(warn)은 추이 아래 — 둘 다 없으면 칸째 숨긴다
  const need = ps.flatMap(p => checksOf(all[p.id]).filter(isIssue).map(c => ({...c, p})));
  const short = t => (t = String(t || "")).length > 90 ? t.slice(0, 88) + "…" : t;   // 전체 화면은 결론만 — 긴 사유는 상세 화면에서
  const card = c => ckCard({...c, detail: short(c.detail)}, c.href || `${c.p.href}#ck-${encodeURIComponent(c.key)}`, c.p.name);
  const alerts = need.filter(c => c.level === "bad"), todos = need.filter(c => c.level !== "bad");
  $("alerts").hidden = !alerts.length; $("alertn").textContent = alerts.length || "";
  $("alertlist").innerHTML = alerts.map(card).join("");
  $("todos").hidden = !todos.length; $("needn").textContent = todos.length || "";
  $("checks").innerHTML = todos.map(card).join("");

  const rev = revenue(all);

  // 일정 — 플랫폼별 배열을 합쳐 중복 제거, 날짜 → 사람·세션·자동 순
  const seen = new Set();
  const tl = ps.flatMap(p => (all[p.id].timeline || []).map(t => ({...t, p, label: t.blog || p.name, dday: dday(t.date)})))
    .filter(t => t.dday >= 0 && !seen.has(`${t.p.id}:${t.date}:${t.text}`) && seen.add(`${t.p.id}:${t.date}:${t.text}`))
    .sort((a, b) => a.date.localeCompare(b.date) || (WHO[a.who] ?? 3) - (WHO[b.who] ?? 3));
  $("timeline").innerHTML = tl.length ? tl.map(t => tlRow({...t, label: `${t.p.name}${t.blog ? " · " + t.blog : ""}`}, `${t.p.href}#${tlId(t)}`)).join("") : `<div class="empty-li">예정 없음</div>`;

  $("pfs").innerHTML = ps.map(p => {
    const d = all[p.id], lv = levelOf(d), cs = checksOf(d).filter(isIssue);
    const todo = cs.filter(c => kindOf(c) === "할 일"), fault = cs.filter(c => kindOf(c) === "고장");
    const nx = tl.find(t => t.p.id === p.id);
    const links = p.id === "naver-blog" ? NAVER_LINKS : (d.links || []);
    const chip = d.error ? "데이터 실패" : cs.length ? [fault.length && `고장 ${fault.length}`, todo.length && `할 일 ${todo.length}`].filter(Boolean).join(" · ") : STATUS.ok;
    return `<div class="pfc ${lv === "ok" ? "" : lv}">
      <div class="oh"><a class="nm" href="${p.href}"><span class="dot ${lv}" style="display:inline-block;margin-right:8px"></span>${esc(p.name)} ›</a><span class="chip ${lv === "ok" ? "ok" : lv}">${esc(chip)}</span></div>
      ${rev[p.page] && rev[p.page][1] != null ? `<div class="ln">7일 수익 <b class="mono">${rev[p.page][1].toLocaleString("ko-KR")}원</b></div>` : ""}
      ${p.id === "naver-blog" && d.clip_auto ? `<div class="ln">클립 게시물 자동 업로드 <a href="/naver-blog.html#sec-clip">오늘 ${d.clip_auto.rows.filter(r => r.today).length}/${d.clip_auto.rows.length}${d.clip_auto.rows.some(r => r.level === "bad") ? " · 실패" : ""} ›</a></div>` : ""}
      <div class="ln">다음 일정 ${nx ?`<a href="${p.href}#${tlId(nx)}">${nx.dday === 0 ? "오늘" : "D-" + nx.dday} ${esc(nx.text)}</a>` : "없음"}</div>
      <div class="ln" style="color:var(--dim)">${esc(at(d.generated_at, "확인"))}</div>
      <div class="lk"><a href="${p.href}">상세 보기</a>${links.map(l => ext(l.url, l.label)).join("")}</div></div>`;
  }).join("");
  jumpHash();
}
// 수익 — 부업(메뉴)마다 한 줄 + 합계. 채널별 줄·추이는 각 메뉴 화면이 정본(사용자 2026-11-17 '전체는 결론만, 상세는 링크로').
function revenue(all) {
  const yday = new Date(Date.now() - 86400000).toLocaleDateString("en-CA", {timeZone: "Asia/Seoul"});
  const back = n => new Date(Date.parse(yday + "T00:00:00+09:00") - (n - 1) * 86400000).toLocaleDateString("en-CA", {timeZone: "Asia/Seoul"});
  const sum = (rows, n) => rows.filter(r => r.date >= back(n) && r.date <= yday).reduce((a, r) => a + (r.won || 0), 0);
  const add = (a, b) => a.map((v, i) => b[i] == null ? v : (v || 0) + b[i]);
  const nb = all["naver-blog"] && !all["naver-blog"].error ? all["naver-blog"] : null;
  const progs = [];
  if (nb) {
    let v = [null, null, null];
    const ad = (nb.adposts || []).filter(x => x.rows), sc = (nb.shopping || []).filter(x => x.connected);
    for (const x of ad) v = add(v, [1, 7, 30].map(n => sum(x.rows, n)));
    for (const x of sc) v = add(v, [x.y, x.d7, x.d30]);
    progs.push({page: "naver-blog", v, note: `애드포스트 ${ad.length}/${(nb.adposts || []).length} 승인 · 쇼핑커넥트 ${sc.length}/${(nb.shopping || []).length} 연결`});
  }
  const met = (d, k) => { const m = (d && d.metrics || []).find(m => m.k === k); return m ? +String(m.v).replace(/[^\d]/g, "") : null; };
  const th = all.threads;   // 쿠팡 수익 = Threads 장부(OPS-661)
  progs.push({page: "coupang-partners", v: [met(th, "어제 수익"), null, met(th, "쿠팡 파트너스 30일 수익")], note: "Threads 쿠파스"});
  progs.push({page: "google-adsense", v: [null, null, null], note: "WordPress · Tistory — 수익 수집 전"});
  const won = n => n == null ? "—" : n.toLocaleString("ko-KR") + "원";
  const tot = progs.reduce((a, p) => add(a, p.v), [null, null, null]);
  $("rev").innerHTML = progs.map(p => `<tr><td class="l"><a href="/${p.page}.html">${esc(menuName(p.page))} ›</a></td>${p.v.map(v => `<td class="mono">${won(v)}</td>`).join("")}<td class="l dim">${esc(p.note)}</td></tr>`).join("")
    + `<tr class="aptot"><td class="l">합계</td>${tot.map(v => `<td class="mono">${won(v)}</td>`).join("")}<td></td></tr>`;
  return Object.fromEntries(progs.map(p => [p.page, p.v]));
}

poll(load);
