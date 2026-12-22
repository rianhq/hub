// Clip Posts (NBLOG-423) — data/clip-posts/index.json(naver-blog clip/post_clip.py). 봇이 만든 클립 '게시물'(카드+본문)을 쌓아 두고,
// 사람이 폰에서 사진 저장·본문 복사 → 클립 앱 게시물 탭에 올린다(게시물 업로드는 앱 전용). 사진 저장·복사 방식은 threads.js 와 같다.
let POSTS = [];
const HUB = document.body.dataset.hub || "clip-posts", INSTA = HUB === "instagram";   // instagram.html 도 이 파일(NBLOG-430) — 데이터 폴더만 다르다
// 게시물(사진+글) 만들기·수정은 앱 전용 — 웹은 '네이버 앱에서 제공하는 기능' 안내만, 동영상만 웹 가능(NBLOG-433 11/18 화면 확인). 어느 계정·채널에 올리나 — 헷갈려서 다른 채널에 올리는 실수 방지(사용자 2026-11-17 '생각 없이 바로 실행')
const OWNER = {"blog-a": "내 계정", "blog-d": "소유자C 계정", "blog-e": "소유자C 계정", "blog-c": "소유자B 계정"};
const steps = p => INSTA ? "" : `<ol class="cp-steps">
  <li>클립 앱 → 오른쪽 위 프로필이 <b>@${esc(p.blog)} ${esc(p.name)}</b> 인지 확인 (${esc(OWNER[p.blog] || "")}${p.blog === "blog-d" || p.blog === "blog-e" ? " — 소유자C 계정 안에서 프로필 2개 중 이것" : ""})</li>
  <li>아래 <b>사진 ${p.cards.length}장 저장</b> → <b>본문 복사</b></li>
  <li>클립 앱 <b>만들기 → 게시물</b> → 사진을 1장부터 순서대로 고르기</li>
  <li>본문 붙여넣기${p.category ? ` · 카테고리 ${esc(p.category.join(" › "))}` : ""} → 올리기 (AI 활용 표시는 켜지 않음)</li></ol>`;
// 목록 먼저 → 누르면 #<id> 상세(디스코드 알림 링크도 #<id>). instagram 도 같음(NBLOG-439)
let DATA = {};
const done = p => p.posted ? (p.posted.fix.length ? `<span class="chip warn">올림 · ⚠️ ${esc(p.posted.fix.join(", "))}</span>` : `<span class="chip ok">✅ 올림</span>`) : `<span class="chip">올릴 것</span>`;
const row = p => `<a class="row cp-row" href="#${esc(p.id)}"><img src="/${esc(p.cards[0])}" loading="lazy" alt="">
  <div><div class="cp-h"><span class="chip">@${esc(p.blog)} ${esc(p.name)}</span>${done(p)}<span class="dim mono">${esc(p.ts.slice(5, 16).replace("T", " "))}</span></div>
  <div class="cp-t">${esc(p.title)}</div></div></a>`;
const item = (p, i) => `<div class="box cp" id="${esc(p.id)}">
    <div class="cp-h"><span class="chip">@${esc(p.blog)} ${esc(p.name)}</span><span class="dim mono">${esc(p.ts.slice(0, 16).replace("T", " "))}</span>
      ${p.views7 != null ? `<span class="dim">원 글 7일 조회 ${esc(p.views7)}</span>` : ""}
      ${p.posted ? `<span class="chip ${p.posted.fix.length ? "warn" : "ok"}">${ext(p.posted.url, p.posted.fix.length ? `올림 · ⚠️ ${p.posted.fix.join(", ")}` : `✅ 올림 ${p.posted.at.slice(5, 16).replace("T", " ")}`)}</span>` : ""}</div>
    ${INSTA ? "" : `<div class="cp-to">📱 올릴 곳: 클립 앱 <b>@${esc(p.blog)}</b> (${esc(p.name)} · ${esc(OWNER[p.blog] || "")})</div>`}
    <div class="cp-t">${ext(p.blog_url, p.title)}</div>
    ${steps(p)}
    <div class="cp-imgs">${p.cards.map(u => `<a href="/${esc(u)}" target="_blank"><img src="/${esc(u)}" loading="lazy" alt=""></a>`).join("")}</div>
    <div class="cp-b">
      <button class="t-btn pri" data-go="save" data-i="${i}">사진 ${p.cards.length}장 저장</button>
      <button class="t-btn" data-go="copy" data-i="${i}">${INSTA ? "캡션" : "본문"} 복사</button>
      ${p.category ? `<span class="dim">카테고리 ${esc(p.category.join(" › "))}</span>` : ""}
    </div>
    <pre class="cp-body">${esc(p.body)}</pre>${(p.photos || []).some(Boolean) ? `<div class="dim">사진 ${(p.photos || []).map((x, i) => x ? ext(x.source, `${i + 1}장 ${x.license}`) : "").filter(Boolean).join(" · ")}</div>` : ""}</div>`;
function render(d) {
  DATA = d; POSTS = d.posts || [];
  $("sub").textContent = `${POSTS.length}건 · ${at(d.generated_at, "만듦")}`;
  const i = POSTS.findIndex(p => "#" + p.id === decodeURIComponent(location.hash));
  $("posts").innerHTML = !POSTS.length ? `<div class="box" style="padding:16px">아직 만든 게시물 없음</div>`
    : i >= 0 ? `<a class="cp-back" href="#">‹ 목록</a>${item(POSTS[i], i)}`
    : `<div class="box">${POSTS.map(row).join("")}</div>`;
}
addEventListener("hashchange", () => { render(DATA); scrollTo(0, 0); });
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-go]");
  if (!b) return;
  const p = POSTS[+b.dataset.i];
  if (b.dataset.go === "copy") {
    try { await navigator.clipboard.writeText(p.body); }
    catch { const x = Object.assign(document.createElement("textarea"), {value: p.body}); document.body.append(x); x.select(); document.execCommand("copy"); x.remove(); }
    toast(INSTA ? "캡션 복사됨" : "본문 복사됨");
  } else {   // 폰 = 공유 시트(사진에 저장), PC = 파일로 받기
    const files = await Promise.all(p.cards.map(async (u, n) => await (await fetch("/" + u)).blob().then(b => new File([b], `${p.id}-${n + 1}.${u.split(".").pop()}`, {type: b.type}))));
    try {
      if (navigator.canShare?.({files})) await navigator.share({files});
      else for (const f of files) { const a = Object.assign(document.createElement("a"), {href: URL.createObjectURL(f), download: f.name}); a.click(); URL.revokeObjectURL(a.href); }
    } catch (err) { if (err?.name !== "AbortError") toast("저장 실패 — 사진을 길게 눌러 저장해 주세요"); }
  }
});
async function load() {
  try {
    const r = await fetch(`data/${HUB}/index.json`, {cache: "no-cache", signal: AbortSignal.timeout(10000)});
    if (r.status === 404) render({posts: [], generated_at: null});
    else if (!r.ok) throw new Error(`HTTP ${r.status}`);
    else render(await r.json());
    const c = INSTA ? null : await fetch("data/clip-posts/channels.json", {cache: "no-cache"}).then(r => r.ok ? r.json() : null).catch(() => null);
    if (c) $("chans").innerHTML = Object.entries(c).map(([k, v]) => `<span class="chip ${v.sig?.length ? "bad" : (v.post_month ?? 0) >= 15 ? "ok" : ""}">@${esc(k)} 이번 달 게시물 ${esc(v.post_month ?? "?")}/15${v.sig?.length ? " · ⚠️ " + esc(v.sig.join(", ")) : ""}</span>`).join(" ")
      + ` <span class="dim">15건 = 클립 크리에이터 월 활동 미션 · 제재 감시 매시 · ${esc(at(Object.values(c)[0]?.ts, "확인"))}</span>`;
  } catch (e) {
    $("errors").innerHTML = `<div class="err">불러오기 실패 — ${esc(e.message || e)}</div>`;
  }
  showMain();
}
load();
$("refresh").onclick = load;
