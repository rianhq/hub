// Google AdSense › Benchmark — 2026-12-07 공개 조사, 런타임 승인 상태와 별개.
let adsenseBenchmarkLoaded = false;
async function adsenseBenchmarkMount() {
  if (adsenseBenchmarkLoaded && !loadAll.force) return;
  const plain = s => esc(s).replace(/\*\*/g, "");
  try {
    const r = await fetch("/assets/adsense-benchmark.json");
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json(), proven = d.sites.filter(s => s.classification === "공개 증거 충족").length;
    $("sub").textContent = `Benchmark · ${d.survey_date} 조사`;
    $("ab-summary").innerHTML = `<div>${d.sites.length}곳 · 공개 광고 증거 ${proven} · 승인 추정 ${d.sites.length - proven} · 조사일 ${esc(d.survey_date)} · ${ext(d.report_url, "보고서")}</div>
      <div class="sm">${plain(d.criterion.split(" 로더 URL")[0])}</div><details open><summary>증거 해석과 한계</summary><div class="sm">${plain(d.criterion)}<p>${plain(d.caveat)}</p></div></details>`;
    $("ab-list").innerHTML = `<div class="bm-r bm-h sm"><span>사이트 / 주제</span><span>고유 가치 · 전체 평가</span><span>현재 글·페이지 수</span><span>근거 구분</span></div>` + d.sites.map(s => `<details class="bm-row" open><summary class="bm-r">
      <span class="bm-c"><span class="bm-n"><b>${ext(s.url, s.name)}</b></span><span class="sm bm-l">${esc(s.topic)}</span></span>
      <span class="bm-c"><span class="bm-l">${plain(s.value)}</span></span>
      <span class="bm-c sm">${esc(s.count)}</span><span class="chip ${s.classification === "공개 증거 충족" ? "info" : "warn"}">${esc(s.classification)}</span></summary>
      <div class="bm-x">
        <div><span class="bm-lab">고유 가치</span>${plain(s.value)}<span class="bm-lab">본문 구성</span>${plain(s.structure)}</div>
        <div><span class="bm-lab">운영자 · 홈</span>${plain(s.operator_home)}<span class="bm-lab">AI · 갱신</span>${plain(s.ai_update)}</div>
        <div><span class="bm-lab">광고 증거</span>${s.evidence.publisher ? `<div class="mono">${esc(s.evidence.publisher)} · ${esc(s.evidence.slot)}</div>` : ""}${esc(s.evidence.observation)}<span class="bm-lab">현재 글·페이지 수 · 승인 당시 글 수 아님</span>${esc(s.inventory || s.count)}</div>
      </div></details>`).join("");
    $("ab-takeaway").textContent = d.takeaway.replace(/\*\*/g, "");
    $("ab-lessons").innerHTML = d.improvements.map(l => `<details class="bm-row" open><summary class="ab-lesson"><span>${esc(l.title)}</span><span class="chip ok">${esc(l.status)}</span></summary><div class="bm-mix sm">${plain(l.detail)}<div class="links">${l.sources.map(s => ext(s.url, s.label)).join("")}</div></div></details>`).join("");
    $("errors").innerHTML = "";
    adsenseBenchmarkLoaded = true;
  } catch (e) {
    $("ab-summary").textContent = `벤치마크 자료를 못 읽었다 — ${e.message}`;
  }
  showMain();
}
