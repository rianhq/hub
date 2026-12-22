// Crawling (OPS-673) — data/crawling.json(scripts/crawling/crawl.py). 소스별 자동 수집 스위치(기본 꺼짐) + 지난 새벽 실행·토큰.
//   스위치 → POST /api/refresh?crawl=<id>&on=1|0 (dashboard/refresh.py → crawl.py toggle). 자동화 대상이 아니면 서버도 거부한다.
const TITLE = {overview: "Overview", youtube: "Youtube", nefcon: "Naver Premium Contents", fashion: "Fashion", misc: "Misc"};
const Q = new URLSearchParams(location.search), G = TITLE[Q.get("t") || Q.get("g")] ? Q.get("t") || Q.get("g") : "overview";
const num = v => v == null ? "—" : Number(v).toLocaleString();
const STATUS = {"완료": "ok", "초기 정리 중": "warn", "일부 정리": "warn"};

function cell(i) {
  const l = i.last;
  const run = !i.last_run ? `<span class="dim">아직 없음</span>`
    : `<span class="mono">${esc(at(i.last_run, ""))}</span>` + (l ? `<div class="dim">새 ${l.found} · 정리 ${l.processed} · 실패 ${l.failed}${l.pending ? ` · 대기 ${l.pending}` : ""}</div>` : "");
  const st = i.error ? `<span class="chip bad">실패</span><div class="dim">${esc(i.error)}</div>`
    : i.late ? `<span class="chip bad">새벽 실행 없음</span>`
    : i.warn ? `<span class="chip warn">경고</span><div class="dim">${esc(i.warn)}</div>`
    : i.on ? `<span class="chip ok">정상</span>` : "";
  return `<tr>
    <td class="l"><b>${i.link ? ext(i.link, i.name) : esc(i.name)}</b>${i.synth ? `<div class="dim">${ext(i.synth, "종합 정리본")}</div>` : ""}${i.group === "youtube" ? `<div class="dim">대기 ${num(i.unmerged)}편 · 오늘 반영 ${num(i.merged_today)}편 · ${num(i.merge_tokens_today)} 토큰</div>` : ""}${i.note ? `<div class="dim">${esc(i.note)}</div>` : ""}</td>
    <td class="l">${i.runnable
      ? `<button type="button" class="sw" role="switch" aria-checked="${i.on}" data-id="${esc(i.id)}" aria-label="${esc(i.name)} 자동 수집"><i></i></button>`
      : `<span class="chip">보류</span>`}</td>
    <td class="l"><span class="chip ${STATUS[i.status] || ""}">${esc(i.status)}</span></td>
    <td class="l">${run}</td>
    <td class="mono">${l ? num(l.tokens) : "—"}<div class="dim">누적 ${num(i.tokens_total)}</div></td>
    <td class="mono">${num(i.done)}</td>
    <td class="l">${st}</td></tr>`;
}

function table(list) {
  if (!list.length) return `<table><tbody><tr><td class="l dim">없음</td></tr></tbody></table>`;
  return `<table><thead><tr><th class="l">채널 · 자료</th><th class="l">자동 수집</th><th class="l">초기 정리</th><th class="l">지난 실행</th><th>토큰 (지난번)</th><th>자동 정리 누적</th><th class="l">상태</th></tr></thead><tbody>${list.map(cell).join("")}</tbody></table>`;
}

// Overview — 묶음마다 켜짐·고장 한 줄 + 고장·한도 칸 목록(crawl.py status 의 checks). 관리(스위치)는 각 탭에서
function overview(d) {
  const grp = Object.fromEntries(d.items.map(i => [i.id, i.group]));
  const rows = Object.keys(TITLE).filter(g => g !== "overview").map(g => {
    const mine = d.items.filter(i => i.group === g), auto = mine.filter(i => i.runnable), bad = d.checks.filter(c => grp[c.key] === g);
    return `<tr><td class="l"><b><a href="?t=${g}">${esc(TITLE[g])}</a></b></td>
      <td class="mono">${auto.filter(i => i.on).length} / ${auto.length}</td><td class="mono">${mine.length - auto.length}</td>
      <td class="l">${bad.length ? bad.map(c => `<span class="chip bad">${esc(c.name)} · ${esc(c.value)}</span><div class="dim">${esc(c.detail)}</div>`).join("") : auto.some(i => i.on) ? `<span class="chip ok">정상</span>` : `<span class="dim">켜진 것 없음</span>`}</td></tr>`;
  });
  return `<table><thead><tr><th class="l">묶음</th><th>자동 수집 켜짐</th><th>목록만</th><th class="l">상태</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

function render(d) {
  $("ptabs").innerHTML = Object.keys(TITLE).map(g => `<a class="tab" href="?t=${g}"${g === G ? ' aria-current="true"' : ""}>${esc(TITLE[g])}</a>`).join("");
  $("title").textContent = G === "overview" ? "Crawling" : TITLE[G];
  document.title = `${TITLE[G]} · Crawling · HUB`;
  $("ov-sec").hidden = G !== "overview";
  $("auto-sec").hidden = $("hold-sec").hidden = G === "overview";
  if (G === "overview") {
    $("sub").textContent = `고장 ${d.checks.length}`;
    $("ov-at").textContent = at(d.generated_at, "확인");
    $("ov").innerHTML = overview(d);
    return;
  }
  const mine = d.items.filter(i => i.group === G), auto = mine.filter(i => i.runnable);
  $("title").textContent = TITLE[G];
  document.title = `${TITLE[G]} · Crawling · HUB`;
  $("sub").textContent = `자동 수집 켜짐 ${auto.filter(i => i.on).length} / 대상 ${auto.length} · 목록만 ${mine.length - auto.length}`;
  $("at").textContent = `${at(d.generated_at, "확인")} · ${G === "nefcon" ? "켜진 것만 소스별 02:00·03:00(각자 크론)" : "켜진 것만 매일 03:00 한꺼번에"} · 기본 꺼짐`;
  $("auto").innerHTML = table(auto);
  $("hold").innerHTML = table(mine.filter(i => !i.runnable));
}

// Fashion(OPS-674) — data/fashion.json(crawling/fashion.py). 3칸: 코디 사진 | 로즈앤로즈 상의·하의 | 무신사 판매수량순(전체) 1위 상의·하의
const won = v => v == null ? "—" : `${Number(v).toLocaleString()}원`;
const pic = (u, cls) => u ? `<img class="${cls}" src="${esc(u)}" loading="lazy" referrerpolicy="no-referrer" alt="">` : `<span class="${cls}"></span>`;
const BOTTOM = /팬츠|슬랙스|바지|스커트|쇼츠|조거|숏츠/, NOT_TOP = /슬리퍼|부츠|신발|스니커즈|로퍼|슈즈|뮬|더비|백$|가방|벨트|넥타이|모자|캡|비니|머플러|목도리|양말|장갑|안경|목걸이|반지/;
// 사진 = 미리보기(아래 looks 클릭), 이름·가격 = 상품 링크(OPS-747)
const cellOf = (g, sub, v) => g ? `<span class="fl-c" title="${esc(g.name + (v?.why ? "\n" + v.why : ""))}">${pic(g.image, "fl-t")}<a href="${esc(g.url)}" target="_blank" rel="noopener noreferrer"><b>${esc(g.name)}</b><span class="dim">${sub ? esc(sub) + " · " : ""}${won(g.price)} ↗</span></a></span>`
  : `<span class="fl-c dim">${v ? "비슷한 상품 없음" : "—"}</span>`;

function look(lk) {
  const its = lk.set.items, ms = Object.fromEntries(lk.musinsa.map(m => [m.for, m]));
  // 세트 아이템 순서 = 본품(아우터·하의) 먼저 → 상의 = 하의·잡화 아닌 첫 아이템, 하의 = 이름에 팬츠·슬랙스… 든 첫 아이템
  // 사진 비교(visual, codex 가 색·형태로 고른 것)가 있으면 그것, 없으면 이름 규칙 + 검색어 1위
  const vis = lk.visual || {}, byId = id => its.find(i => i.id === id);
  const bot = vis.bottom ? byId(vis.bottom.for) : its.find(i => BOTTOM.test(i.name) && !/자켓|재킷|점퍼|코트/.test(i.name));
  const top = vis.top ? byId(vis.top.for) : its.find(i => i !== bot && !BOTTOM.test(i.name) && !NOT_TOP.test(i.name));
  const vk = i => i && (i === top ? vis.top : i === bot ? vis.bottom : null);
  const mu = i => i && (vk(i) ? vk(i).picks[0] : ms[i.id]?.picks[0]);
  const sum = [top, bot].reduce((a, i) => a + (mu(i)?.price || 0), 0);
  return `<div class="fl"><div class="fl-h dim">로즈앤로즈 ${won(lk.set.price)} · 무신사 ${won(sum)}</div>
    <div class="fl-photo" title="${esc(lk.set.name)}">${pic(lk.photo, "fl-p")}<a class="fl-l" href="${esc(lk.set.url)}" target="_blank" rel="noopener noreferrer">세트 보기 ↗</a></div>
    ${cellOf(top)}${cellOf(mu(top), mu(top)?.brand, vk(top))}${cellOf(bot)}${cellOf(mu(bot), mu(bot)?.brand, vk(bot))}</div>`;
}

async function looks() {
  const r = await fetch("data/fashion.json", {cache: "no-cache", signal: AbortSignal.timeout(10000)});
  if (r.status === 404) { $("looks").innerHTML = `<div class="box"><table><tbody><tr><td class="l dim">아직 수집 전</td></tr></tbody></table></div>`; return; }
  if (!r.ok) throw new Error(`fashion.json HTTP ${r.status}`);
  const d = await r.json();
  $("looks-at").textContent = `글 ${d.posts.length}건 · ${at(d.generated_at, "수집")} · 무신사 판매수량순(기간 전체) 상위 중 색·형태 비슷한 것${(() => { const n = d.posts.reduce((a, p) => a + p.looks.filter(l => !l.visual).length, 0); return n ? ` · 사진 비교 대기 ${n}코디` : ""; })()}`;
  $("looks").innerHTML = d.posts.map((p, n) => `<details class="box fl-post"${n ? "" : " open"}><summary><span class="mono">${esc((p.date || "").replace(/(\d{4})(\d\d)(\d\d)/, "$1-$2-$3"))}</span> <b>${esc(p.title)}</b> <span class="dim">코디 ${p.looks.length}</span> ${ext(p.url, "원글")}</summary>${p.looks.map(look).join("")}</details>`).join("");
}

// 사진 클릭 = 같은 코디 사진들(코디·상의·하의) 미리보기 — PC 모달, 모바일 전체화면(OPS-747)
$("looks").onclick = e => {
  const im = e.target.closest("img.fl-p, img.fl-t");
  if (!im) return;
  const all = [...im.closest(".fl").querySelectorAll("img.fl-p, img.fl-t")];
  viewer(all.map(x => x.src), all.indexOf(im), null, true);
};

let sig = null;
async function load(force) {
  if (document.hidden && !force) return;
  try {
    const r = await fetch("data/crawling.json", {cache: "no-cache", signal: AbortSignal.timeout(10000)});
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json();
    if (d.generated_at === sig && !force) return;
    sig = d.generated_at;
    $("errors").innerHTML = "";
    render(d);
    if (G === "fashion") { $("looks-sec").hidden = false; await looks(); }
  } catch (e) {
    console.error(e);
    $("errors").innerHTML = `<div class="err">불러오기 실패 — ${esc(e.message || e)}</div>`;
  }
  showMain();
}

$("auto").onclick = async e => {
  const b = e.target.closest(".sw");
  if (!b || b.disabled) return;
  const on = b.getAttribute("aria-checked") !== "true";
  b.disabled = true;
  try {
    const r = await fetch(`/api/refresh?crawl=${encodeURIComponent(b.dataset.id)}&on=${on ? 1 : 0}`, {method: "POST", signal: AbortSignal.timeout(15000)});
    const j = await r.json();
    if (!j.ok) throw new Error(j.msg || "실패");
  } catch (x) {
    $("errors").innerHTML = `<div class="err">스위치 실패 — ${esc(x.message || x)}</div>`;
  }
  await load(true);
};

load(true);
setInterval(() => load(false), 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(false); });
$("refresh").onclick = () => load(true);
