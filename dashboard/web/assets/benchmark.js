// Naver › Benchmark (OPS-687) — 메인 유입 트렌드 TOP20 7일 블로그 비교. 데이터: data/benchmark.json (benchmark.py, 매일 04:30)
// 시안: HUB 시안 캔버스 Bench2A(틀·Winning Patterns) + Bench2B(Blog Comparison 두 줄 행)
(() => {
  const n = v => v == null ? "–" : Number(v).toLocaleString("ko-KR");
  const md = s => s ? s.slice(5).replace("-", "/") : "";
  const bar = (k, w, l, c) => `<div class="bm-b"><span>${esc(k)}</span><i><b style="width:${w}%;background:${c}"></b></i><span class="mono">${esc(l)}</span></div>`;
  const strip = b => `<span class="bm-strip" aria-hidden="true">${b.strip.map(([w, h, k]) => `<i class="k-${k}" style="width:${w}px;height:${h}px"></i>`).join("")}</span>`;
  let d = null, cat = "전체", all = false, day = null;

  // Daily TOP20(OPS-756) — 고른 날의 1~20위 + 같은 소재(같은 글 또는 같은 핵심어)가 그날까지 7일 중 며칠 올랐나. 날짜 칸은 Pipelines › Runs 와 같은 모양
  function top() {
    const ds = d.daily || [];
    if (!ds.length) return;
    const wd = x => "일월화수목금토"[new Date(x + "T00:00:00+09:00").getDay()];
    const cur = ds.find(x => x.date === day) || ds[0];
    day = cur.date;
    $("bm-day").innerHTML = `<div class="sec"><span class="st">Daily TOP20 <span class="sm" style="font-weight:400">${md(day)} 메인 유입 트렌드 1~20위</span></span>
        <nav class="tabs">${ds.map(x => `<button type="button" class="tab${x.date === day ? " on" : ""}" data-day="${esc(x.date)}">${md(x.date)} ${wd(x.date)}</button>`).join("")}</nav></div>
      <div class="box">${cur.items.map(([r, t, u, b, c, k, seen]) => `<div class="li"><span class="tm mono">${r}위</span><div style="min-width:0">
          <div class="pt">${/^https:\/\//.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>` : esc(t)}</div>
          <div class="pm">${esc([b, c, k > 1 && "오른 날 " + seen.join(", ")].filter(Boolean).join(" · "))}</div></div>
          ${k > 1 ? `<span class="chip warn">🔁 7일 중 ${k}일</span>` : "<span></span>"}</div>`).join("")}</div>
      <div class="note">🔁 = 같은 소재가 이날까지 최근 7일 중 TOP20 에 오른 날 수(같은 글이거나, 글마다 뽑은 핵심어가 같은 글)</div>`;
  }

  function mix() {
    const m = d.meta;
    $("bm-mixat").textContent = `오늘 기준 최근 7일(${md(d.period[0])}~${md(d.period[1])}) · TOP20 ${m.slots}칸(같은 글이 여러 날이면 칸마다) · ${at(d.generated_at, "수집")}`;
    $("bm-mix").innerHTML = `<div class="bm-stack">${d.cats.map(c => `<i style="width:${c.slots / m.slots * 100}%;background:${c.color}" title="${esc(c.cat)} ${c.slots}칸"></i>`).join("")}</div>
      <div class="bm-leg">${d.cats.map(c => `<span><i style="background:${c.color}"></i>${esc(c.cat)} <b class="mono">${c.pct}%</b> <span class="mono">${c.slots}칸</span></span>`).join("")}
      <span class="bm-sp"></span><span>고유 글 <b class="mono">${m.posts}</b> · 블로그 <b class="mono">${m.blogs}</b> · 방문 공개 <b class="mono">${m.visible}</b></span></div>`;
  }

  function patterns() {
    const a = d.agg, tot = a.sub.reduce((s, x) => s + x[1], 0) || 1, SC = ["var(--cat-3)", "var(--ink)", "var(--cat-1)", "var(--line2)"];
    const haeyo = (a.tones.find(t => t[0] === "해요체") || [0, 0])[1];
    $("bm-patat").textContent = `고유 글 ${d.meta.posts} · 본문 구조는 블로그별 TOP20 최고 순위 글 ${a.n}곳`;
    $("bm-pat").innerHTML = `<div class="box bm-card"><div class="bm-ch"><b>Title</b><span class="sm">제목 길이 중앙 <b class="mono">${a.title_len}자</b></span></div>
        ${a.title.map(([k, v]) => bar(k, v, v + "%", "var(--accent)")).join("")}
        ${a.title_ex.map(t => `<span class="bm-ex">${esc(t)}</span>`).join("")}</div>
      <div class="box bm-card"><div class="bm-ch"><b>Body</b></div>
        <div class="bm-kv"><div><span class="sm">본문 글자 중앙</span><b class="mono">${n(a.chars)}</b></div><div><span class="sm">사진 중앙</span><b class="mono">${n(a.images)}장</b></div>
        <div><span class="sm">사진 사이 글</span><b class="mono">${a.gap}줄</b></div><div><span class="sm">해요체</span><b class="mono">${haeyo}<span class="sm">/${a.toned}</span></b></div></div>
        <span class="sm">말투: ${a.tones.map(([k, v]) => `${esc(k)} ${v}`).join(" · ")}</span></div>
      <div class="box bm-card"><div class="bm-ch"><b>Structure</b><span class="sm">대표 글 ${a.n}곳</span></div>
        ${a.struct.map(([k, v]) => bar(k, Math.round(v / a.n * 100), v + "/" + a.n, "var(--cat-2)")).join("")}
        <span class="sm">소제목 방식</span>
        <div class="bm-stack thin">${a.sub.map(([k, v], i) => `<i style="width:${v / tot * 100}%;background:${SC[i]}"></i>`).join("")}</div>
        <div class="bm-leg">${a.sub.map(([k, v], i) => `<span><i style="background:${SC[i]}"></i>${esc(k)} <b class="mono">${v}</b></span>`).join("")}</div>
        <div class="bm-chips">${a.qstyle.map(([k, v]) => `<span class="chip">인용구 ${esc(k)} <b class="mono">&nbsp;${v}</b></span>`).join("")}</div></div>`;
  }

  function row(b) {
    const vis = b.avg != null ? `일 ${n(b.avg)}` : `비공개 · 오늘 ${n(b.today)}`;
    const SEQ = {img: "k-img", quote: "k-quote", head: "k-head", link: "k-link", text: ""};
    return `<details class="bm-row"><summary class="bm-r">
        <span class="bm-c"><span class="bm-n"><i style="background:${(d.cats.find(c => c.cat === b.cat) || {}).color || "var(--ctl)"}"></i><b>${esc(b.name)}</b></span><span class="mono sm${b.avg != null ? " ink" : ""}">${vis}</span></span>
        <span class="bm-c"><span class="bm-t">${esc(b.title)}${b.listed.length > 1 ? ` <span class="sm mono">+${b.listed.length - 1}</span>` : ""}</span><span class="sm bm-l">${esc(b.lead || "본문 열람 불가")}</span></span>
        <span class="bm-c">${strip(b)}<span class="sm mono">${n(b.chars)}자 · 사진 ${n(b.images)} · 소제목 ${n(b.subN)}</span></span>
        <span class="mono bm-rk">${b.slots} · ${b.best}위</span></summary>
      <div class="bm-x">
        <div><span class="bm-lab">TOP20 글</span>${b.listed.map(([t, u, dt, r]) => `<div class="bm-li">${/^https:\/\//.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>` : esc(t)} <span class="sm mono">${dt.replace("-", "/")} ${r}위</span></div>`).join("")}</div>
        <div><span class="bm-lab">본문 해설${b.tone ? " · " + esc(b.tone) : ""}</span>${esc(b.bs || "해설 없음(다음 회차에 채움)")}</div>
        <div><span class="bm-lab">구성</span><div class="bm-chips">${b.tags.map(t => `<span class="chip">${esc(t)}</span>`).join("")}</div>
          <div class="bm-seq">${b.seq.map(([t, k]) => `<span class="${SEQ[k] || ""}">${esc(t)}</span>`).join("")}</div></div>
        <div><span class="bm-lab">방문 ${d.visit_days ? d.visit_days.join("~") : ""}</span>${b.visits.length ? b.visits.map(([dt, v]) => `<div class="mono">${dt} ${n(v)}</div>`).join("") : '<div class="sm">비공개</div>'}
          <div class="sm">이웃 ${n(b.subs)} · 하루 ${b.ppd ?? "–"}건</div><a href="https://blog.naver.com/${esc(b.id)}" target="_blank" rel="noopener noreferrer">blog.naver.com/${esc(b.id)} ↗</a></div>
      </div></details>`;
  }

  // Saved Blogs(OPS-744) — 직접 고른 블로그(보기 전용, 목록은 Claude 가 benchmark_saved.json 에 넣는다). 행 모양은 Blog Comparison 그대로, 오른쪽 칸만 주제. 데이터: data/benchmark-saved.json
  let sv = {blogs: []}, topic = "전체";

  function srow(b) {
    if (b.err) return `<div class="bm-r" style="border-top:1px solid var(--line)"><span class="bm-c"><b>${esc(b.id)}</b></span><span class="sm">못 읽음(${esc(b.err)}) — 아이디 확인</span><span></span>
      <span class="bm-rk"><span class="chip">${esc(b.topic)}</span></span></div>`;
    const vis = b.avg != null ? `일 ${n(b.avg)}` : `비공개 · 오늘 ${n(b.today)}`;
    const SEQ = {img: "k-img", quote: "k-quote", head: "k-head", link: "k-link", text: ""};
    return `<details class="bm-row"><summary class="bm-r">
        <span class="bm-c"><span class="bm-n"><b>${esc(b.name)}</b></span><span class="mono sm${b.avg != null ? " ink" : ""}">${vis}</span></span>
        <span class="bm-c"><span class="bm-t">${esc(b.title)}</span><span class="sm bm-l">${esc(b.lead || "본문 열람 불가")}</span></span>
        <span class="bm-c">${strip(b)}<span class="sm mono">${n(b.chars)}자 · 사진 ${n(b.images)} · 소제목 ${n(b.subN)}</span></span>
        <span class="bm-rk"><span class="chip">${esc(b.topic)}</span></span></summary>
      <div class="bm-x">
        <div><span class="bm-lab">최근 글</span>${b.recent.map(([t, u, dt]) => `<div class="bm-li"><a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a> <span class="sm mono">${dt}</span></div>`).join("")}</div>
        <div><span class="bm-lab">대표 글 · 공감 ${n(b.likes)}</span><a href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">${esc(b.title)}</a>
          <div class="sm">네이버 분류 ${esc(b.dir || "–")} · 보관 ${esc(b.at || "")}</div></div>
        <div><span class="bm-lab">구성</span><div class="bm-chips">${b.tags.map(t => `<span class="chip">${esc(t)}</span>`).join("")}</div>
          <div class="bm-seq">${b.seq.map(([t, k]) => `<span class="${SEQ[k] || ""}">${esc(t)}</span>`).join("")}</div></div>
        <div><span class="bm-lab">방문</span>${b.visits.length ? b.visits.map(([dt, v]) => `<div class="mono">${dt} ${n(v)}</div>`).join("") : '<div class="sm">비공개</div>'}
          <div class="sm">이웃 ${n(b.subs)} · 하루 ${b.ppd ?? "–"}건</div><a href="https://blog.naver.com/${esc(b.id)}" target="_blank" rel="noopener noreferrer">blog.naver.com/${esc(b.id)} ↗</a></div>
      </div></details>`;
  }

  function saved() {
    const ts = [...new Set(sv.blogs.map(b => b.topic))].sort((a, b) => a.localeCompare(b, "ko"));
    if (topic !== "전체" && !ts.includes(topic)) topic = "전체";
    $("bm-stopics").innerHTML = ["전체", ...ts].map(k => `<button type="button" class="tab${k === topic ? " on" : ""}" data-k="${esc(k)}">${esc(k)}<span class="sm mono">${k === "전체" ? sv.blogs.length : sv.blogs.filter(b => b.topic === k).length}</span></button>`).join("");
    $("bm-savedat").textContent = sv.generated_at ? at(sv.generated_at, "수집") : "";
    const bs = sv.blogs.filter(b => topic === "전체" || b.topic === topic).sort((a, b) => a.topic.localeCompare(b.topic, "ko") || (b.avg ?? -1) - (a.avg ?? -1));
    $("bm-saved").innerHTML = `<div class="bm-r bm-h sm"><span>블로그</span><span>대표 제목 / 본문 첫 문장</span><span>구성</span><span class="bm-rk">주제</span></div>`
      + (bs.length ? bs.map(srow).join("") : '<div class="note" style="padding:12px 16px">아직 없음</div>');
  }

  $("bm-stopics").addEventListener("click", e => { const k = e.target.closest("[data-k]")?.dataset.k; if (k) { topic = k; saved(); } });

  function list() {
    const keys = ["전체", ...d.cats.map(c => c.cat).filter(k => d.blogs.some(b => b.cat === k))];
    $("bm-cats").innerHTML = keys.map(k => `<button type="button" class="tab${k === cat ? " on" : ""}" data-k="${esc(k)}">${esc(k)}<span class="sm mono">${k === "전체" ? d.blogs.length : d.blogs.filter(b => b.cat === k).length}</span></button>`).join("");
    const bs = d.blogs.filter(b => cat === "전체" || b.cat === cat);
    $("bm-listat").textContent = `제목 = TOP20 최고 순위 글 · 아래 줄 = 본문 첫 문장 · 일평균 = ${d.visit_days ? d.visit_days.join("~") : ""} 완결 4일`;
    $("bm-list").innerHTML = `<div class="bm-r bm-h sm"><span>블로그</span><span>대표 제목 / 본문 첫 문장</span><span>구성</span><span class="bm-rk">칸 · 최고</span></div>` + (all ? bs : bs.slice(0, 20)).map(row).join("");
    $("bm-more").hidden = bs.length <= 20;
    $("bm-more").textContent = all ? "접기" : `${bs.length}곳 모두 보기`;
  }

  $("bm-cats").addEventListener("click", e => { const k = e.target.closest("[data-k]")?.dataset.k; if (k) { cat = k; all = false; list(); } });
  $("bm-more").addEventListener("click", () => { all = !all; list(); });
  $("bm-day").addEventListener("click", e => { const k = e.target.closest("[data-day]")?.dataset.day; if (k) { day = k; top(); } });
  (async () => {
    try { sv = await (await fetch("data/benchmark-saved.json", {cache: "no-store"})).json(); } catch (e) { /* 아직 보관 없음 */ }
    saved();
    try { d = await (await fetch("data/benchmark.json", {cache: "no-store"})).json(); }
    catch (e) { $("bm-list").innerHTML = '<div class="note" style="padding:12px 16px">벤치마크 자료 없음 — benchmark.py(매일 04:30) 로그 확인</div>'; return; }
    top(); mix(); patterns(); list();
  })();
})();
