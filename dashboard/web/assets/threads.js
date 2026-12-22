// Threads › Manage 탭(OPS-661 전 Coupang Partners › Threads) — threads.example.com(scripts/threads/review_server.py) 기능을 대시보드 디자인(G3)으로(OPS-600).
// 자료·동작은 review_server JSON API — Caddy 가 /api/threads/<경로> → threads-review:8000/<경로>. 계정 프로필 사진은 그리지 않는다.
// 화면 = 주소 해시(#v=overview|posts|post|compose|queue|reposts|insights&a=계정&id=글) — 뒤로 가기가 그대로 된다.
(() => {
const TA = "/api/threads/";
const T = {st: null, posts: null, thread: null, ins: null, ov: null, growth: null, reposts: null, repostsAll: false, onlyDrafts: true, onlyNotes: true, seq: 0}   // 초안 거르기 둘 다 기본 켬(CPS-36);
let TEL = null;
const NARROW = matchMedia("(max-width:1100px)");

const tget = async p => {
  const r = await fetch(TA + p, {cache: "no-store", signal: AbortSignal.timeout(30000)});
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};
// POST — 서버가 {ok, msg} 로 답한다(Accept: application/json). 게시는 수십 초 걸릴 수 있다
async function tpost(p, body) {
  try {
    const r = await fetch(TA + p, {method: "POST", headers: {Accept: "application/json"}, body: body instanceof FormData ? body : new URLSearchParams(body)});
    if (!r.ok) return {ok: false, msg: `서버가 거부함 (HTTP ${r.status})`};
    const d = await r.json();
    return d.error ? {ok: false, msg: d.error} : d;
  } catch (e) { return {ok: false, msg: `연결 실패 — ${e.message}`}; }
}

const route = () => { const h = new URLSearchParams(location.hash.slice(1)); return {v: h.get("v") || "posts", a: h.get("a") || "", id: h.get("id") || ""}; };
const href = r => { const n = {...route(), ...r}, h = new URLSearchParams(); for (const k of ["v", "a", "id"]) if (n[k]) h.set(k, n[k]); return "#" + h; };
const acctQ = () => "a=" + encodeURIComponent(route().a || T.st?.account || "");

// 작은 도우미
const two = n => String(n).padStart(2, "0");
const kst = ts => { const d = new Date(String(ts || "").replace(/\+0000$/, "Z")); return isNaN(d) ? null : d; };
function rel(ts) {   // Threads 처럼 '3분'·'5시간'·'2일', 7일 넘으면 날짜
  const d = kst(ts); if (!d) return "";
  const s = (Date.now() - d) / 1000;
  return s < 3600 ? `${Math.max(1, Math.floor(s / 60))}분` : s < 86400 ? `${Math.floor(s / 3600)}시간` : s < 7 * 86400 ? `${Math.floor(s / 86400)}일` : `${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
const hm = iso => iso ? String(iso).slice(5, 16).replace("T", " ") : "";
const firstLine = s => String(s || "").split("\n")[0];
const count = s => [...String(s || "").replace(/\r\n/g, "\n").trim()].length;
const imgSrc = u => /^https:\/\//.test(u) ? u : TA + "img?p=" + encodeURIComponent(u);
// 제휴(쿠팡 파트너스 상품 글)·일상 둘만, 배지는 영어·줄임말 없이(사용자 2026-11-06). kind 는 본문·댓글에 쿠팡 링크가 있나(sale/info)라
//   모음 페이지로 보내는 제휴 글도 info 였다 → 상품 칸으로 가른다
const kindChip = i => i.product || i.kind === "sale" ? `<span class="chip warn">Affiliate</span>` : `<span class="chip">Daily</span>`;
const noteText = s => String(s || "").replace(/^쿠파스 (\d+)번/, "모음 $1번");   // 큐 메모 "쿠파스 21번 · 상품" — 줄임말 대신(번호 = shop-page 모음 페이지)
const qTime = i => String(i.sched || i.at || "").slice(0, 16).replace("T", " ");   // 게시 예정 시각(없으면 만든 시각)
const soon = () => { const d = new Date(Date.now() + 36e5); d.setMinutes(Math.ceil(d.getMinutes() / 10) * 10, 0, 0); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`; };
const num = v => v == null ? "—" : Number(v).toLocaleString("ko-KR");
// Threads 앱처럼 짧게 — 999 · 1.2천 · 3.2만 · 254.3만. 소수 한 자리 내림(부풀리지 않게), .0 은 뺀다(사용자 2026-11-11)
const kNum = v => { v = Number(v) || 0; if (v < 1000) return String(v);
  const [d, u] = v < 10000 ? [1000, "천"] : v < 1e8 ? [10000, "만"] : [1e8, "억"];
  return (Math.floor(v / d * 10) / 10).toString() + u; };

// 작성기 — 본문 · 첫 댓글(스레드에 추가) · 이미지 주소. 이름이 같은 칸은 서버 폼 필드 그대로(text·reply·images·at)
function editor({text = "", reply = null, images = [], compose = false, showReply = false, ph = "새로운 소식이 있나요?"}) {
  const open = !!reply || showReply;
  return `<div class="t-ed"><textarea class="t-ta" name="text" rows="${compose ? 4 : 3}" placeholder="${esc(ph)}">${esc(text)}</textarea><div class="t-cnt" data-for="text"></div></div>
    <div class="t-ed" data-part="reply"${open ? "" : " hidden"}><div class="t-lab">첫 댓글 · 스레드에 추가</div><textarea class="t-ta" name="reply" rows="2" placeholder="쿠팡 링크는 여기 — 첫 줄에 '쿠팡 파트너스 … 수수료' 고지">${esc(reply || "")}</textarea><div class="t-cnt" data-for="reply"></div></div>
    ${compose ? `<div class="t-ed" data-part="images" hidden><div class="t-lab">이미지 주소 — 공개 https, 한 줄에 하나(2개 이상이면 캐러셀)</div><textarea class="t-ta" name="images" rows="2"></textarea></div>` : ""}
    <div class="t-imgs">${images.map(u => `<img src="${esc(imgSrc(u))}" alt="" loading="lazy">`).join("")}</div>
    <div class="t-tools">${open ? "" : `<button type="button" class="t-btn gh" data-do="add-reply">+ 첫 댓글</button>`}${compose ? `<button type="button" class="t-btn gh" data-do="add-images">+ 이미지 주소</button>` : ""}<button type="button" class="t-btn gh" data-do="spell">맞춤법 검사</button></div>
    <div class="t-spell"></div>`;
}
const when = v => dtHtml("at", v || soon(), "예약 시각", "t-at");   // v = 서버가 준 사람 시각(하루 5칸 ±20분, CPS-21)
function fit(t) { t.style.height = "auto"; t.style.height = t.scrollHeight + 2 + "px"; }
function counts(root) {
  for (const t of root.querySelectorAll("textarea.t-ta")) {
    fit(t);
    const c = t.parentNode.querySelector(`.t-cnt[data-for="${t.name}"]`);
    if (c) { const n = count(t.value); c.textContent = `${n} / 500`; c.classList.toggle("over", n > 500); }
  }
}

// ── 화면 ──
function shellHtml() {
  const r = route(), st = T.st, nd = st ? st.drafts.length : 0;
  const views = [["posts", "Posts"], ["compose", "Compose"], ["queue", "Queue"], ["reposts", "Reposts"], ["insights", "Insights"]];
  const cur = r.v === "post" ? "posts" : r.v;
  // 계정 먼저 고르고 그다음 동작(사용자 2026-11-17) — 계정 탭이 왼쪽. 다계정 합산('전체')은 Threads › Overview 로 옮겼다
  return `<div class="t-bar">
      <nav class="tabs t-accts" aria-label="계정">${(st?.accounts || []).map(a => `<a class="tab" href="${href({a: a.id, id: ""})}"${a.id === st.account ? ' aria-current="true"' : ""} title="${esc(a.id)}">@${esc(a.username)}${a.token ? "" : ` <span class="chip warn">토큰 없음</span>`}</a>`).join("")}</nav>
      <nav class="tabs" aria-label="Threads 화면" skullet-own>${views.map(([v, n]) => `<a class="tab" href="${href({v, id: ""})}"${v === cur ? ' aria-current="true"' : ""}>${n}${v === "queue" && nd ? ` <span class="t-n">${nd}</span>` : ""}</a>`).join("")}</nav>
    </div><div id="tview">${st ? "" : `<div class="box empty-li">불러오는 중…</div>`}</div>`;
}

// 조회·좋아요·답글 = 눈·하트·말풍선 아이콘 + 숫자(사용자 2026-11-11). 칸 폭 고정 — 숫자 자릿수에 따라 줄이 흩어지지 않게
const ICON = {
  views: `<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>`,
  likes: `<path d="M12 20.5s-7.5-4.6-9.3-9.2C1.5 8.1 3.6 4.5 7.1 4.5c2 0 3.6 1.1 4.9 2.9 1.3-1.8 2.9-2.9 4.9-2.9 3.5 0 5.6 3.6 4.4 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/>`,
  replies: `<path d="M20.5 11.5a8.5 8.5 0 0 1-12.4 7.6L3.5 20.5l1.4-4.4A8.5 8.5 0 1 1 20.5 11.5z"/>`,
};
const STAT_NAME = {views: "조회", likes: "좋아요", replies: "답글"};
const stats = (p, withReplies) => p.views == null ? "" : (withReplies ? ["views", "likes", "replies"] : ["views", "likes"]).map(k =>
  `<span class="t-stat" title="${STAT_NAME[k]}" aria-label="${STAT_NAME[k]} ${num(p[k] || 0)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg><b class="mono">${kNum(p[k])}</b></span>`).join("");

function postsView() {
  const r = route(), P = T.posts;
  if (!P) return `<div class="box empty-li">글 목록 불러오는 중…</div>`;
  const nd = T.st.drafts.length;
  const list = P.posts.filter(p => !T.onlyDrafts || p.drafts);
  const rows = list.map(p => `<a class="t-post${p.id === r.id ? " on" : ""}" href="${href({v: "post", id: p.id})}">
      <div class="t-txt t-clamp">${esc(p.text || "(사진·영상 글)")}</div>
      <div class="t-stats"><span class="mono">${esc(rel(p.timestamp))}</span>${stats(p, true)}${p.drafts ? `<span class="chip warn">답장 초안 ${p.drafts}</span>` : ""}</div></a>`).join("");
  const detail = r.v === "post" && r.id ? `<div id="tthread">${threadView()}</div>` : `<div class="box empty-li t-pick">글을 고르면 댓글과 답장 초안이 여기에 열린다</div>`;
  return `${nd ? `<a class="t-banner" href="${href({v: "queue", id: ""})}"><span class="dot warn"></span>승인 대기 글 ${nd}개 — Queue 에서 고치고 올리기 ›</a>` : ""}
    <div class="t-split${r.v === "post" && r.id ? " has-detail" : ""}">
      <div class="box t-list"><div class="t-lh"><span class="st">Posts ${P.posts.length}</span>
        <label class="t-chk"><input type="checkbox" data-do="only-drafts"${T.onlyDrafts ? " checked" : ""}> 답장 초안 있는 글만</label></div>
        ${P.error ? `<div class="err t-err">${esc(P.error)}</div>` : rows || `<div class="empty-li">${T.onlyDrafts ? "답장 초안이 있는 글 없음" : "아직 올린 글 없음"}</div>`}</div>
      ${detail}</div>`;
}

// 내 답장 상자 — 초안(노란 면)·예약됨·빈 상자(사람이 [답장]을 누름)
function note(c, pid, d, open) {
  const data = `data-cid="${esc(c.id)}" data-user="${esc(c.username)}" data-ctext="${esc((c.text || "").slice(0, 300))}" data-ts="${esc(c.timestamp || "")}" data-pid="${esc(pid)}"`;
  if (d && d.status === "sched") return `<form class="t-note sched" ${data}><div class="t-nl">예약됨 · ${esc(hm(d.sched))} 에 올라감</div><div class="t-txt">${esc(d.answer)}</div>
    <div class="t-foot"><span class="t-sp"></span><button type="button" class="t-btn" data-do="reply" data-act="unschedule">예약 취소</button></div></form>`;
  if (!d && !open) return "";
  return `<form class="t-note${d ? "" : " blank"}" ${data}><div class="t-nl">${d ? "내 답장 초안 · 아직 안 올라감" : `@${esc(c.username)} 에게 답장`}</div>
    ${d && d.error ? `<div class="t-ne">${esc(d.error)}</div>` : ""}
    <div class="t-ed"><textarea class="t-ta" name="text" rows="2" placeholder="@${esc(c.username)} 에게 답장">${esc(d?.draft || "")}</textarea><div class="t-cnt" data-for="text"></div></div>
    <div class="t-foot">${d ? `<button type="button" class="t-btn gh dan" data-do="reply" data-act="reject">초안 버리기</button>` : ""}<span class="t-sp"></span>${when()}<button type="button" class="t-btn" data-do="reply" data-act="schedule">예약</button><button type="button" class="t-btn pri" data-do="reply" data-act="send">올리기</button></div></form>`;
}

// '답장 초안 만들기' 마지막 요청 — 호스트 크론(1분)이 처리. 오래된 결과는 안 보인다(10분)
const reqChip = q => !q || Date.now() - Date.parse(q.at) > 600000 ? ""
  : q.status === "done" ? `<span class="chip ok">새 초안 ${num(q.n || 0)}개</span>` : q.status === "error" ? `<span class="chip bad" title="${esc(q.error || "")}">초안 실패</span>`
  : `<span class="chip warn">초안 만드는 중 · 1분 안</span>`;

function threadView() {
  const r = route(), D = T.thread;
  const back = `<a class="t-back" href="${href({v: "posts", id: ""})}">‹ 글 목록</a>`;
  if (!D || D.id !== r.id) return `<div class="box t-thread">${back}<div class="empty-li">불러오는 중…</div></div>`;
  if (D.error && !D.post) return `<div class="box t-thread">${back}<div class="err t-err">${esc(D.error)}</div></div>`;
  const p = D.post, opened = T.openReply || "";
  const nd = D.comments.filter(c => c.draft).length;
  // 초안 없는 글(다 올렸거나 처음부터 없음)은 거르지 않는다 — 체크박스도 안 보인다
  const cs = D.comments.filter(c => !T.onlyNotes || !nd || c.draft || opened === c.id).map(c => `<div class="t-c d${c.depth}${c.mine ? " mine" : ""}" id="tc-${esc(c.id)}">
      <div class="t-who"><b>${esc(c.username)}</b>${c.mine ? `<span class="chip">나</span>` : ""}<span class="t-tm mono">${esc(rel(c.timestamp))}</span><span class="t-sp"></span>
        ${c.mine ? `<button type="button" class="t-btn gh sm dan" data-do="del-reply" data-id="${esc(c.id)}">삭제</button>`
          : `<button type="button" class="t-btn gh sm" data-do="hide" data-id="${esc(c.id)}">숨기기</button>${c.draft || c.answered || opened === c.id ? "" : `<button type="button" class="t-btn gh sm" data-do="open-reply" data-id="${esc(c.id)}">답장</button>`}`}</div>
      ${c.to ? `<div class="t-to">↳ @${esc(c.to)}</div>` : ""}<div class="t-txt">${esc(c.text)}</div>
      ${c.mine ? "" : note(c, p.id, c.draft, opened === c.id)}</div>`).join("");
  const top = {id: p.id, username: p.username || "", text: "", timestamp: p.timestamp};
  return `<div class="box t-thread">
    <div class="t-th-h">${back}<span class="t-sp"></span>${p.permalink ? ext(p.permalink, "Threads 에서 열기") : ""}<button type="button" class="t-btn gh sm dan" data-do="del-post" data-id="${esc(p.id)}">글 삭제</button></div>
    <div class="t-lead">${esc(p.text || "(사진·영상 글)")}</div>
    <div class="t-meta"><span class="mono">${esc(rel(p.timestamp))}</span>${stats(p)}
      <span class="t-sp"></span>${p.draft || opened === p.id ? "" : `<button type="button" class="t-btn sm" data-do="open-reply" data-id="${esc(p.id)}">이 글에 답글</button>`}</div>
    ${note(top, p.id, p.draft, opened === p.id)}
    <div class="t-sech">답글 ${D.count}${nd ? `<label class="t-chk"><input type="checkbox" data-do="only-notes"${T.onlyNotes ? " checked" : ""}> 답장 초안 ${nd}개만</label>` : ""}<span class="t-sp"></span>${reqChip(p.req)}<button type="button" class="t-btn sm" data-do="req-drafts" title="새 첫 댓글에 답장 초안 — 30분마다 자동으로도 만든다">답장 초안 만들기</button></div>
    ${D.error ? `<div class="err t-err">${esc(D.error)}</div>` : cs || `<div class="empty-li">아직 답글 없음</div>`}</div>`;
}

function composeView() {
  const st = T.st, rc = st.reply_control;
  const lk = {pending: ["warn", "처리 대기(2분 안)"], done: ["ok", "초안 만듦 → Queue"], error: ["bad", "실패"]};
  return `<div class="t-cols">
    <form class="box t-card" data-form="compose"><div class="t-ct">새 글 <span class="sm">@${esc(st.accounts.find(a => a.id === st.account)?.username || st.account)}</span></div>
      ${editor({compose: true})}
      <div class="t-foot">${ddHtml("reply_control", Object.entries(rc).map(([k, v]) => [k, `답글: ${v}`]), Object.keys(rc)[0], {label: "답글 허용"})}
        <span class="t-sp"></span><button type="button" class="t-btn gh" data-do="compose" data-act="draft">임시 저장</button><button type="button" class="t-btn" data-do="compose" data-act="queue" title="자동 규칙대로 다음 자리에">대기열</button></div>
      <div class="t-foot"><span class="t-sp"></span>${when()}<button type="button" class="t-btn" data-do="compose" data-act="schedule">예약</button><button type="button" class="t-btn pri" data-do="compose" data-act="now">올리기</button></div>
    </form>
    <form class="box t-card" data-form="link"><div class="t-ct">쿠팡 상품 링크로 제휴 글 초안</div>
      <p class="t-hint">상품 주소 + 직접 찍은 사진 → 파트너스 링크 발급·모음 페이지 번호·초안까지 자동(2분 안). 초안은 Queue 로.</p>
      <input class="t-in" name="url" type="url" required placeholder="https://www.coupang.com/vp/products/..." aria-label="쿠팡 상품 주소">
      <input class="t-in" name="name" required placeholder="상품 이름(짧게, 예: 덴티스테 민트볼)" aria-label="상품 이름">
      <textarea class="t-ta" name="memo" rows="2" placeholder="메모(선택) — 직접 써보니 어땠는지, 어디서 쓰는지"></textarea>
      <label class="t-file">직접 찍은 사진(여러 장) <input name="photos" type="file" accept="image/*" multiple></label>
      <div class="t-foot"><span class="t-sp"></span><button type="button" class="t-btn pri" data-do="link">초안 만들기</button></div>
      <div class="t-sech">최근 요청</div>
      ${st.links.map(l => `<div class="t-req"><span class="mono t-tm">${esc(hm(l.at))}</span><span class="t-grow">${esc(l.name || "")}${l.status === "error" && l.error ? `<span class="t-ne"> · ${esc(l.error.slice(0, 80))}</span>` : ""}</span><span class="chip ${(lk[l.status] || [""])[0]}">${esc((lk[l.status] || [, l.status])[1])}</span></div>`).join("") || `<div class="t-hint">요청 없음</div>`}
    </form></div>`;
}

function queueView() {
  const st = T.st, slot = new Date(st.next_slot);
  // 게시 모드 3단계(CPS-19) — 같은 자리를 누르면 OFF → DRAFT → AUTO → OFF. 옛 서버면 auto 로 추정
  const modeOf = k => (st.mode || {})[k] || (st.auto[k] ? "auto" : "draft");
  const hint = {off: "초안 안 만듦", draft: "승인 대기에 쌓임", auto: "승인 없이 게시"};
  const MODE_OPTS = [["off", "OFF", "초안도 안 만듦"], ["draft", "DRAFT", "초안만 — 승인 대기에 쌓임"], ["auto", "AUTO", "승인 없이 게시 대기열로"]];
  const sw = (k, label) => { const m = modeOf(k), n = (st.per_day || {})[k] || 1;
    return `<div class="t-sw"><span><b>${label}</b><span class="sm">${hint[m]}</span></span>
      ${ddHtml("", MODE_OPTS, m, {cls: `t-mode ${m}`, attrs: `data-do="mode" data-kind="${k}"`, label: `${label} 게시 모드`})}
      ${ddHtml("", [1, 2, 3, 4].map(i => [i, `하루 ${i}개`]), n, {cls: "t-perday", attrs: `data-do="per-day" data-kind="${k}"`, label: `${label} 하루 초안 개수`, disabled: m === "off"})}</div>`; };
  const card = (i, n) => {
    const p = i.product;
    return `<form class="box t-card" data-form="item" data-qid="${esc(i.qid)}">
      <a class="t-back" href="${href({v: "queue", id: ""})}">‹ 목록</a>
      <div class="t-ch">${kindChip(i)}${i.status === "hold" ? `<span class="chip">On Hold</span>` : ""}<span class="mono t-tm">${esc(qTime(i))}</span><span class="t-tm">${esc(noteText(i.note))}</span></div>
      ${p && typeof p === "object" ? `<div class="t-hint">${esc(p.name)} · ${num(p.price || 0)}원 · 확인 ${esc(p.checked_at || "")}</div>` : ""}
      ${i.source_title ? `<div class="t-hint">출처 ${ext(i.source, i.source_title)} — 본문 끝 링크를 지우지 말 것</div>` : ""}
      ${editor({text: i.text, reply: i.reply, images: i.images || [], showReply: i.kind === "sale"})}
      <div class="t-foot t-phone"><span class="t-lab">폰으로 올릴 때</span><span class="t-sp"></span><button type="button" class="t-btn gh" data-do="copy" data-field="text">본문 복사</button>${i.reply ? `<button type="button" class="t-btn gh" data-do="copy" data-field="reply">첫 댓글 복사</button>` : ""}${(i.images || []).length ? `<button type="button" class="t-btn gh" data-do="save-imgs">사진 저장 ${i.images.length}장</button>` : ""}</div>
      <div class="t-foot"><button type="button" class="t-btn gh dan" data-do="item" data-act="reject">버리기</button><span class="t-sp"></span><button type="button" class="t-btn gh" data-do="item" data-act="save">저장</button><button type="button" class="t-btn gh" data-do="item" data-act="manual">폰으로 올림</button>${when((st.slots || [])[n])}<button type="button" class="t-btn" data-do="item" data-act="schedule">예약</button><button type="button" class="t-btn pri" data-do="item" data-act="now">올리기</button></div></form>`;
  };
  // 왼쪽 한 목록 = 승인 대기 → 게시 대기, 오른쪽 상세 하나(사용자 2026-11-06·11-11). 최근 게시는 Posts 탭과 같아 뺐다(11-11)
  // 고른 게 없으면 넓은 화면은 첫 글, 폰은 목록만
  const all = [...st.drafts, ...st.queued], r = route(), cur = all.find(i => i.qid === r.id) || (NARROW.matches ? null : all[0]);
  const row = i => `<a class="t-post t-qrow${i === cur ? " on" : ""}" href="${href({v: "queue", id: i.qid})}">
      <div class="t-meta">${kindChip(i)}${i.status === "hold" ? `<span class="chip">On Hold</span>` : ""}<span class="mono">${esc(i.status === "queued" ? (i.sched ? hm(i.sched) : "자동") : qTime(i))}</span></div>
      <div class="t-txt t-clamp1">${esc(noteText(i.note) || firstLine(i.text))}</div></a>`;
  const head = (name, n, sub) => `<div class="t-lh"><span class="st">${name} <span class="mono">${n}</span></span><span class="sm">${sub}</span></div>`;
  // 게시 대기 상세 — 이미 승인된 글이라 보기만(본문·첫 댓글·사진)
  const queuedCard = i => `<div class="box t-card">
      <a class="t-back" href="${href({v: "queue", id: ""})}">‹ 목록</a>
      <div class="t-ch">${kindChip(i)}<span class="chip">게시 대기</span><span class="mono t-tm">${esc(i.sched ? hm(i.sched) : "자동 — 다음 자리")}</span><span class="t-tm">${esc(noteText(i.note))}</span></div>
      <div class="t-lead">${esc(i.text)}</div>
      ${i.reply ? `<div class="t-qb"><div class="t-lab">첫 댓글</div><div class="t-txt">${esc(i.reply)}</div></div>` : ""}
      ${(i.images || []).length ? `<div class="t-qb"><div class="t-qi">${i.images.map(u => `<img src="${esc(imgSrc(u))}" alt="" loading="lazy">`).join("")}</div></div>` : ""}</div>`;
  return `<div class="box t-autos">${sw("pick", "제휴 글")}${sw("daily", "일상·정보 글")}
      <div class="t-sw t-gen"><span><b>지금 초안 만들기</b><span class="sm">2~3분 안에 승인 대기에 생김</span></span>
        ${ddHtml("", [["daily", "일상 글", "오늘 느낀 걸 1~2줄"], ["quote", "명언 글", "저장하고 싶은 짧은 문장"]], "daily", {cls: "t-gen-k", label: "글 종류"})}
        ${ddHtml("", [1, 2, 3, 4, 5].map(i => [i, `${i}개`]), 3, {cls: "t-gen-n", label: "만들 개수"})}<button type="button" class="t-btn pri" data-do="gen">만들기</button></div></div>
    <section><div class="sec"><span class="st">Queue</span><span class="sm">고친 내용은 먼저 저장 — 검사·게시에 실패해도 남는다</span></div>
      ${all.length ? `<div class="t-split${r.id && cur ? " has-detail" : ""}"><div class="t-list t-qcol">
          <div class="box t-qbox">${head("Pending Approval", st.drafts.length, "")}<div class="t-qscroll">${st.drafts.map(row).join("") || `<div class="empty-li">없음</div>`}</div></div>
          <div class="box t-qbox">${head("Scheduled", st.queued.length, `자동 글 ${two(slot.getMonth() + 1)}-${two(slot.getDate())} ${two(slot.getHours())}:${two(slot.getMinutes())} 이후 · 2~3시간 간격`)}<div class="t-qscroll">${st.queued.map(row).join("") || `<div class="empty-li">없음</div>`}</div></div></div>
        ${cur ? `<div id="tqdetail">${cur.status === "queued" ? queuedCard(cur) : card(cur)}</div>` : `<div class="box empty-li t-pick">글을 고르면 여기에 열린다</div>`}</div>` : `<div class="box empty-li">승인·게시 대기 글 없음</div>`}</section>`;
}

function insightsView() {
  const I = T.ins, h = new URLSearchParams(location.hash.slice(1));
  if (!I) return `<div class="box empty-li">불러오는 중…</div>`;
  if (I.error) return `<div class="err">${esc(I.error)}</div>`;
  // via = Reposts 탭 '보관' 출처(OPS-665·668) — 언급 글은 보관 단추 없음
  const rows = (ps, err, via) => err ? `<div class="err t-err">${esc(err)}</div>` : ps.map(p => `<div class="t-res"><div class="t-meta"><b>@${esc(p.username || "")}</b><span class="mono">${esc(rel(p.timestamp))}</span><span class="t-sp"></span>${p.permalink ? ext(p.permalink, "열기") : ""}${via && p.permalink && p.text ? `<button type="button" class="t-btn sm" data-do="save-repost" data-via="${via}" data-id="${esc(p.id)}">보관</button>` : ""}<button type="button" class="t-btn sm" data-do="repost" data-id="${esc(p.id)}">리포스트</button></div><div class="t-txt t-clamp">${esc((p.text || "(텍스트 없음)").slice(0, 300))}</div></div>`).join("") || `<div class="empty-li">없음</div>`;
  const pr = I.profile;
  const gseries = (T.growth && T.growth.series && T.growth.series[T.st.account]) || [];
  return `${I.missing.length ? `<div class="t-banner warn"><span class="dot warn"></span>권한 필요: ${esc(I.missing.map(m => `${m.feature}(${m.scope})`).join(", "))} — Meta 개발자 콘솔에서 권한 추가 후 User Token Generator 로 다시 받아 OCI ~/.config/threads-&lt;계정&gt;/token 에</div>` : ""}
    <section><div class="sec"><span class="st">Growth</span><span class="sm">@${esc(T.st.accounts.find(a => a.id === T.st.account)?.username || T.st.account)} · 하루 1회 수집</span></div>
      <div class="box">${growthChart(gseries)}</div></section>
    <section><div class="sec"><span class="st">Last 7 Days</span><span class="sm">계정 전체 · Threads API</span></div>
      ${I.stats_error ? `<div class="err">${esc(I.stats_error)}</div>` : `<div class="mets">${I.stats.map(s => `<div class="met"><div class="k">${esc(s.name)}</div><div class="v mono">${num(s.value)}</div></div>`).join("")}</div>`}</section>
    <div class="two">
      <section><div class="sec"><span class="st">Mentions</span></div><div class="box">${rows(I.mentions, I.mentions_error)}</div></section>
      <section><div class="sec"><span class="st">Keyword Search</span><span class="sm">앱 심사 전엔 내 글만</span></div>
        <form class="box t-card" data-form="search"><div class="t-foot"><input class="t-in t-grow" name="q" value="${esc(h.get("q") || "")}" placeholder="키워드 또는 #태그">${ddHtml("type", [["TOP", "인기"], ["RECENT", "최신"]], h.get("type") || "TOP", {label: "정렬"})}<button class="t-btn pri">검색</button></div>
        ${"search" in I ? `<div class="t-sub">${rows(I.search, I.search_error, "search")}</div>` : ""}</form>
        <div class="sec" style="margin-top:20px"><span class="st">Profile Lookup</span><span class="sm">앱 심사(고급 액세스) 전엔 막힘</span></div>
        <form class="box t-card" data-form="profile"><div class="t-foot"><input class="t-in t-grow" name="u" value="${esc(h.get("u") || "")}" placeholder="@계정"><button class="t-btn pri">조회</button></div>
        ${"profile_error" in I ? (I.profile_error ? `<div class="err t-err">${esc(I.profile_error)}</div>` : `<div class="t-sub"><div class="t-res"><b>@${esc(pr.username || "")}</b> ${esc(pr.name || "")} · 팔로워 <span class="mono">${num(pr.follower_count)}</span> · 조회 <span class="mono">${num(pr.views_count)}</span><div class="t-hint">${esc(pr.biography || "")}</div></div>${rows(I.profile_posts || [], "", "profile")}</div>`) : ""}</form></section>
    </div><p class="t-hint">좋아요·팔로우·DM 은 공식 API 에 없어 앱에서 직접.</p>`;
}

// Reposts 탭(OPS-665·668) — 리포스트한 남의 글 + 검색·프로필에서 보관한 글. 좋아요 순, 고른 계정으로 벤치마킹 초안
function repostsView() {
  const G = T.reposts;
  if (!G) return `<div class="box empty-li">불러오는 중…</div>`;
  if (G.error) return `<div class="err">${esc(G.error)}</div>`;
  const nOk = G.reposts.filter(g => g.ok).length, nUsed = G.reposts.filter(g => g.used).length;
  const list = G.reposts.filter(g => T.repostsAll || g.ok);
  const VIA = {search: "검색 보관", profile: "프로필 보관"};
  const row = g => `<div class="t-res"><div class="t-meta"><b>@${esc(g.author || "")}</b>${g.likes ? `<span class="sm">좋아요 <b class="mono">${kNum(g.likes)}</b></span>` : ""}
      <span class="chip">${VIA[g.via] || "리포스트"}</span>${g.used ? `<span class="chip ok">초안 씀</span>` : g.ok ? `<span class="chip">후보</span>` : ""}
      <span class="t-sp"></span>${ext(g.url, "열기")}${g.used ? "" : `<button type="button" class="t-btn sm" data-do="repost-gen" data-url="${esc(g.url)}">초안 만들기</button>`}</div>
      <div class="t-txt t-clamp">${esc(g.text || "")}</div></div>`;
  const acc = T.st.accounts.find(a => a.id === T.st.account);
  return `<section><div class="sec"><span class="st">Reposts</span><span class="sm">후보 ${nOk} · 초안 씀 ${nUsed} · 전체 ${G.reposts.length} — 후보 = 좋아요 ${num(G.min_likes)}+ 리포스트 또는 보관한 글, 아직 안 쓴 것</span></div>
      <div class="box"><div class="t-lh"><span class="sm">초안 만들기 = @${esc(acc?.username || T.st.account)} 주제로 형식만 빌려 새로 씀 → 2~3분 뒤 Queue 승인 대기</span>
        <label class="t-chk"><input type="checkbox" data-do="repost-all"${T.repostsAll ? " checked" : ""}> 전체 보기</label></div>
      ${list.map(row).join("") || `<div class="empty-li">${T.repostsAll ? "없음" : "후보 없음 — 앱에서 리포스트하거나 Insights 검색 결과를 보관"}</div>`}</div></section>`;
}

// 전체 — 다계정 통합 큐 타임라인(#1). 계정 선택과 무관, overview.json. 계정별 모드·게시 현황은 Overview Accounts(OPS-686)
const KINDS = {pick: "제휴", daily: "일상", blog: "블로그"};   // coupang_queue.PER_DAY
const acctUrl = id => `/threads.html?t=manage${href({v: "queue", a: id, id: ""})}`;
function overviewView() {
  const O = T.ov;
  if (!O) return `<div class="box empty-li">불러오는 중…</div>`;
  const uname = id => (O.accounts.find(a => a.id === id) || {}).username || id;
  const acctChip = id => `<a class="chip" href="${acctUrl(id)}" title="${esc(id)}">@${esc(uname(id))}</a>`;
  const body = i => esc(noteText(i.note) || firstLine(i.text) || "(사진·영상 글)");
  const sched = i => `<div class="t-tlrow"><span class="mono">${i.sched ? esc(hm(i.sched)) : "자동 · 다음 자리"}</span>${acctChip(i.acct)}<span class="t-txt t-clamp1">${kindChip(i)} ${body(i)}</span></div>`;
  const pend = i => `<div class="t-tlrow"><span class="mono">${esc(rel(i.at))} 전</span>${acctChip(i.acct)}<span class="t-txt t-clamp1">${kindChip(i)} ${body(i)}</span></div>`;
  return `<section><div class="sec"><span class="st">Scheduled</span><span class="sm">전 계정 예약·자동 대기 시각순</span></div>
      <div class="box">${O.scheduled.length ? O.scheduled.map(sched).join("") : `<div class="empty-li">예약·게시 대기 글 없음</div>`}</div></section>
    <section><div class="sec"><span class="st">Pending Approval</span><span class="sm">봇이 만든 초안 — 계정 탭 Queue 에서 승인·게시</span></div>
      <div class="box">${O.pending.length ? O.pending.map(pend).join("") : `<div class="empty-li">없음</div>`}</div></section>`;
}

// Overview(OPS-686) — 왼쪽 Today·Needs Attention·Revenue, 오른쪽 Accounts(리스트/카드)·Benchmarks.
// threads.json(5분 빌드) = 확인 칸·수익·벤치마크 · overview·growth API(라이브) = 계정별 게시·모드·조회·팔로워
const PERSONA = {"threads-account": "persona-1", "account-2": "persona-2", "account-3": "persona-3", "account-4": "persona-4", "account-5": "개인"};
const REV = ["쿠팡 파트너스 30일 수익", "어제 수익", "shop-page 7일 방문"];
const VIEW0 = matchMedia("(max-width:760px)").matches ? "card" : "list";   // 고른 적 없으면 폰은 카드(표는 가로 스크롤)
let VIEW = (() => { try { return localStorage.getItem("hub.threads.view") || VIEW0; } catch { return VIEW0; } })();
const ago = ts => { const r = rel(ts); return !r ? "" : /^\d{2}-\d{2}$/.test(r) ? r : r + " 전"; };   // 7일 넘으면 rel 이 날짜를 준다
function acctRows() {
  const O = T.ov, S = T.growth?.series || {};
  return O.accounts.map((a, i) => {
    const g8 = (S[a.id] || []).slice(-8), g = g8.slice(-7), v = g.map(p => p.views || 0), f = g.at(-1)?.followers, f0 = g8[0]?.followers;   // 막대·합 = 최근 7개(하루 1회 07:52 수집, 전날 24시간) · 팔로워 증감만 8번째 점 = 7일 전 대비
    const done = Math.min(a.posted_today, a.cap);
    return {...a, i, v, y: v.at(-1), p: v.at(-2), v7: v.reduce((s, x) => s + x, 0), f, fd: f != null && f0 != null ? f - f0 : null,
      pend: O.pending.filter(x => x.acct === a.id).length, seg: {total: a.cap, done, sched: Math.max(0, Math.min(a.scheduled, a.cap - done))}};
  });
}
const pct = (y, p) => { if (y == null || !p) return ""; const d = Math.round((y - p) / p * 100); return `<span class="dpct ${d >= 0 ? "up" : "down"}">${d >= 0 ? "▲" : "▼"} ${Math.abs(d)}%</span>`; };   // Blogs 표와 같은 꼴
const fdHtml = r => r.fd == null ? "" : ` <span class="mono sm${r.fd > 0 ? " up" : r.fd < 0 ? " down" : ""}">${r.fd > 0 ? "+" : ""}${r.fd || "±0"}</span>`;
const barsHtml = v => { const m = Math.max(...v, 1); return v.length ? `<div class="bars" aria-hidden="true">${v.map((x, j) => `<div class="bar${j === v.length - 1 ? " last" : ""}" style="height:${Math.max(8, Math.round(x / m * 100))}%"></div>`).join("")}</div>` : `<span class="sm">수집 전</span>`; };
const modesHtml = a => { const ms = Object.entries(a.modes || {}); return ms.length ? ms.map(([k, m]) => `<span class="chip${m.mode === "auto" ? " ok" : m.mode === "draft" ? " warn" : ""}">${esc(KINDS[k] || k)} <b class="mono">${m.mode === "off" ? "OFF" : (m.mode === "draft" ? "검토 " : "") + m.per_day}</b></span>`).join("") : `<span class="chip">수동</span>`; };
const todoHtml = r => r.pend ? `<span class="chip warn">승인 ${r.pend}</span>` : !r.token ? `<span class="chip warn">토큰 없음</span>` : `<span class="sm">—</span>`;
const avHtml = r => `<span class="av" style="background:var(--cat-${r.i % 7 + 1})">${esc((r.username || r.id)[0].toUpperCase())}</span>`;
const nameHtml = r => `<span class="tov-nm"><span class="bname">@${esc(r.username || r.id)}</span>${PERSONA[r.id] ? `<span class="brole">${PERSONA[r.id]}</span>` : ""}</span>`;
const postedL = r => `${r.posted_today}/${r.cap} · 대기 ${r.scheduled}`;
const acctList = rows => `<div class="box tov-scroll"><table class="tov-tbl"><thead><tr><th>계정</th><th>조회수 7일</th><th>팔로워</th><th>오늘 게시</th><th>자동 게시</th><th>할 일</th></tr></thead><tbody>
  ${rows.map(r => `<tr><td><a class="bn" href="${acctUrl(r.id)}">${avHtml(r)}${nameHtml(r)}</a></td>
    <td><div class="tov-vw" title="하루 ${num(r.y)} · 7일 합 ${num(r.v7)}">${barsHtml(r.v)}<span class="num mono">${num(r.y)}</span>${pct(r.y, r.p)}</div></td>
    <td><span class="mono tov-b">${num(r.f)}</span>${fdHtml(r)}</td>
    <td><div class="segs tov-segs">${segsHtml(r.seg)}</div><div class="segl mono">${postedL(r)}</div></td>
    <td><div class="tov-chips">${modesHtml(r)}</div></td><td>${todoHtml(r)}</td></tr>`).join("")}</tbody></table></div>`;
const acctCards = rows => `<div class="tov-cards">${rows.map(r => `<a class="tov-card" href="${acctUrl(r.id)}">
    <div class="bn">${avHtml(r)}${nameHtml(r)}<span class="tov-sp"></span>${todoHtml(r)}</div>
    <div class="tov-cv"><div><div class="sm">조회 7일</div><div class="mono tov-big">${num(r.v7)}</div><div class="sm">하루 ${num(r.y)}${pct(r.y, r.p)}</div></div>${barsHtml(r.v)}</div>
    <div class="tov-cg"><div><div class="sm">팔로워</div><span class="mono tov-b">${num(r.f)}</span>${fdHtml(r)}</div>
      <div><div class="sm">오늘 게시 <span class="mono">${postedL(r)}</span></div><div class="segs">${segsHtml(r.seg)}</div></div></div>
    <div class="tov-chips">${modesHtml(r)}</div></a>`).join("")}</div>`;
function drawAccounts() {
  if (!T.ov) return;
  const rows = acctRows(), last = Object.values(T.growth?.series || {}).flat().map(p => p.date).sort().at(-1);
  $("taccts").innerHTML = VIEW === "card" ? acctCards(rows) : acctList(rows);
  for (const b of document.querySelectorAll(".tov-view [data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view === VIEW));
  $("acctat").textContent = last ? `조회·팔로워 ${last.slice(5).replace("-", "/")} 수집` : "";
  drawToday();
}
function drawToday() {
  if (!T.ov) return;
  const A = T.ov.accounts, sum = f => A.reduce((s, a) => s + f(a), 0);
  const cap = sum(a => a.cap) || 1, done = sum(a => Math.min(a.posted_today, a.cap)), sched = sum(a => a.scheduled);
  const G = Object.values(T.growth?.series || {}), y = G.reduce((s, g) => s + (g.at(-1)?.views || 0), 0), w = G.reduce((s, g) => s + g.slice(-7).reduce((t, p) => t + (p.views || 0), 0), 0);
  const learn = (T.d?.metrics || []).find(m => m.k === "말투 학습");
  $("todayat").textContent = "전 계정";
  $("ttoday").innerHTML = `<div class="tov-tn"><span class="mono tov-tbig">${done}</span><span class="mono sm">/ ${cap} 게시</span><span class="tov-sp"></span><span class="sm">대기 <b class="mono">${sched}</b></span></div>
    <div class="tov-bar" aria-hidden="true"><i style="width:${done / cap * 100}%"></i><i class="s" style="width:${Math.min(sched, cap - done) / cap * 100}%"></i></div>
    <div class="sm">하루 조회 <b class="mono">${num(y)}</b> · 7일 <b class="mono">${num(w)}</b></div>${learn ? `<div class="sm">답장 말투 학습 <b class="mono">${esc(learn.v)}</b> · ${esc(learn.sub)}</div>` : ""}`;
}
function drawBench(d) {
  // 순서는 서버가 정함(조회수 → 팔로워). 조회수 = 사람이 프로필에서 읽어 적은 최근 30일 값(OPS-689)
  const B = d.bench || [], got = B.filter(b => b.followers != null || b.views != null), miss = B.filter(b => b.followers == null && b.views == null), top = Math.max(...got.map(b => b.views || 0), 1);
  const man = v => v == null ? "—" : v >= 1e4 ? `${+(v / 1e4).toFixed(1)}만` : num(v);
  $("benchsec").hidden = !B.length;
  const va = String(d.bench_views_at || "");   // 손으로 적은 값은 며칠씩 묵으니 오늘이어도 날짜까지
  $("benchat").textContent = `최근 조회수 순 · ${va ? `${va.slice(5, 10).replace("-", "/")} ${va.slice(11, 16)} 수동 입력` : "조회수 입력 없음"} · 팔로워 ${at(d.bench_at, "수집")}`;
  $("bench").innerHTML = got.map((b, i) => `<a class="tov-bt${i < 3 && b.views != null ? " top" : ""}" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">
      <span class="tov-bh"><span class="tov-rk mono">#${i + 1}</span><span class="sm${b.newest && Date.now() - Date.parse(b.newest) > 7 * 864e5 ? " down" : ""}">${esc(ago(b.newest))}</span></span>
      <span class="tov-bu">${esc(b.label)}${b.tag ? ` <span class="sm">${esc(b.tag)}</span>` : ""}</span>
      <span class="tov-bf"><span class="mono">${man(b.views)}</span><span class="sm">${b.views == null ? "조회수 확인 불가" : "최근 조회수"}</span></span>
      <span class="tov-bb"><i style="width:${Math.round((b.views || 0) / top * 100)}%"></i></span>
      <span class="sm">팔로워 <b class="mono">${num(b.followers)}</b> · 좋아요 최고 <b class="mono">${num(b.likes_max)}</b></span></a>`).join("")
    + (miss.length ? `<div class="tov-bt miss"><span class="sm">${miss.some(b => b.missing) ? "공개 페이지 없음" : "규모 수집 전"} ${miss.length}</span><span class="sm">${miss.map(b => ext(b.url, b.label.slice(1))).join(" · ")}</span></div>` : "")
    // 후보(CPS-31) — 확인 전이라 정식 카드 아님. 칸 하나만 차지하고 목록은 모달로
    + ((d.bench_cand || []).length ? `<button type="button" class="tov-bt miss tov-cand" id="benchcand"><span class="tov-bf"><span class="mono">${d.bench_cand.length}</span><span class="sm">후보 · 확인 전</span></span><span class="sm">${esc(d.bench_cand.slice(0, 3).map(c => c.u).join(" · "))} …</span><span class="sm acc">더 보기 ›</span></button>` : "");
  const cb = $("benchcand");
  if (cb) cb.onclick = () => candDlg(d.bench_cand, man);
}

// 후보 목록 모달(CPS-31) — 최근 글 10개 조회 중앙값 순. 바깥·Esc·닫기로 닫음
let CDLG;
function candDlg(list, man) {
  if (!CDLG) {
    CDLG = Object.assign(document.createElement("dialog"), {className: "t-dlg tov-cdlg"});
    CDLG.addEventListener("click", e => { if (e.target === CDLG) CDLG.close(); });
    document.body.append(CDLG);
  }
  CDLG.innerHTML = `<form method="dialog"><h3>벤치마크 후보 ${list.length}</h3>
    <p>구글 쿠파스 검색으로 찾은 계정 · 확인 전 · 조회 = Apify 최근 글 10개</p>
    <div class="tov-clist"><table class="tov-tbl"><thead><tr><th>#</th><th>계정</th><th>중앙값</th><th>최고</th></tr></thead><tbody>
    ${list.map((c, i) => `<tr><td class="mono sm">${i + 1}</td><td>${ext(`https://www.threads.com/@${c.u}`, c.u)}</td><td class="mono">${man(c.views_med)}</td><td class="mono sm">${man(c.views_max)}</td></tr>`).join("")}
    </tbody></table></div><div class="t-foot"><span class="t-sp"></span><button class="t-btn">닫기</button></div></form>`;
  CDLG.showModal();
}

// 팔로워 추이 — growth.jsonl(하루 1회). 점이 2개 미만이면 안내만. 선 하나(팔로워) + 끝점·증감
function growthChart(series) {
  const pts = (series || []).filter(p => p.followers != null);
  if (pts.length < 2) return `<div class="t-hint" style="padding:12px 2px">팔로워 추이는 이틀 이상 모이면 그려져요 (지금 ${pts.length}일치 · 하루 1회 수집).</div>`;
  const W = 640, H = 120, pad = 10, ys = pts.map(p => p.followers);
  const lo = Math.min(...ys), hi = Math.max(...ys), yr = hi - lo || 1;
  const X = i => pad + i * (W - 2 * pad) / (pts.length - 1);
  const Y = v => H - pad - (v - lo) * (H - 2 * pad) / yr;
  const d = pts.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(p.followers).toFixed(1)}`).join(" ");
  const last = ys[ys.length - 1], diff = last - ys[0];
  return `<svg class="t-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="팔로워 추이">
      <path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke"/>
      <circle cx="${X(pts.length - 1).toFixed(1)}" cy="${Y(last).toFixed(1)}" r="3.5" fill="var(--accent)"/></svg>
    <div class="t-cap"><span class="mono">${esc(pts[0].date.slice(5))}</span>→<span class="mono">${esc(pts[pts.length - 1].date.slice(5))}</span><span class="t-sp"></span>팔로워 <b class="mono">${num(last)}</b> <span class="mono" style="color:var(${diff >= 0 ? "--ok" : "--bad"})">${diff >= 0 ? "+" : ""}${num(diff)}</span></div>`;
}

// 다시 그려도 쓰던 글은 남긴다 — 고친 칸(기본값과 다른 값)을 카드 키로 기억했다가 되돌린다
function render() {
  if (!TEL) return;
  const keep = new Map();
  for (const t of TEL.querySelectorAll("form textarea, form input[name=at]")) if (t.value !== t.defaultValue || t.dataset.touched) keep.set(cardKey(t) + "|" + t.name, t.value);
  const r = route();
  const tops = [...TEL.querySelectorAll(".t-qscroll")].map(e => e.scrollTop);   // Queue 카드 안 스크롤 — 다시 그려도 유지
  TEL.innerHTML = shellHtml();
  const v = $("tview");
  if (T.st) v.innerHTML = {overview: overviewView, posts: postsView, post: postsView, compose: composeView, queue: queueView, reposts: repostsView, insights: insightsView}[r.v]?.() || postsView();
  for (const t of TEL.querySelectorAll("form textarea, form input[name=at]")) {
    const k = cardKey(t) + "|" + t.name;
    if (keep.has(k)) { t.value = keep.get(k); if (t.type === "hidden") { t.dataset.touched = "1"; const v = t.closest("[data-dtf]")?.querySelector(".dtf-v"); if (v) v.textContent = dtText(t.value); } const part = t.closest("[data-part]"); if (part && t.value) part.hidden = false; }
  }
  counts(TEL);
  TEL.querySelectorAll(".t-qscroll").forEach((e, n) => { e.scrollTop = tops[n] || 0; });
  const on = TEL.querySelector(".t-qscroll .t-qrow.on");
  if (on) { const box = on.closest(".t-qscroll"), a = on.offsetTop;   // 고른 줄이 카드 밖이면 카드 안에서만 옮긴다(페이지는 그대로)
    if (a < box.scrollTop || a + on.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = a - 8; }
}
const cardKey = t => { const f = t.closest("form"); return f ? (f.dataset.qid || f.dataset.cid || f.dataset.form || "") : ""; };

// 자료 — 상태(계정·큐)는 늘, 나머지는 지금 화면 것만
async function refresh() {
  const r = route(), seq = ++T.seq, a = r.a ? "?a=" + encodeURIComponent(r.a) : "";
  try {
    const st = await tget("state.json" + a);
    if (seq !== T.seq) return;
    if (T.st && T.st.account !== st.account) { T.posts = T.thread = T.ins = null; }
    T.st = st; render();
    const q = "?" + acctQ();
    if (r.v === "overview") {
      const O = await tget("overview.json");
      if (seq !== T.seq) return;
      T.ov = O;
    } else if (r.v === "posts" || r.v === "post") {
      const [P, D] = await Promise.all([tget("posts.json" + q), r.v === "post" && r.id ? tget(`thread.json${q}&id=${encodeURIComponent(r.id)}`) : null]);
      if (seq !== T.seq) return;
      T.posts = P; if (D) T.thread = {...D, id: r.id};
    } else if (r.v === "reposts") {
      const G = await tget("reposts.json");
      if (seq !== T.seq) return;
      T.reposts = G;
    } else if (r.v === "insights") {
      const h = new URLSearchParams(location.hash.slice(1)), x = new URLSearchParams();
      for (const k of ["q", "type", "u"]) if (h.get(k)) x.set(k, h.get(k));
      const [I, G] = await Promise.all([tget(`insights.json${q}&${x}`), tget("growth.json")]);
      if (seq !== T.seq) return;
      T.ins = I; T.growth = G;
    }
    render();
  } catch (e) {
    if (seq === T.seq) $("tview").innerHTML = `<div class="err">Threads 자료를 못 읽었다 — threads-review 컨테이너 확인 (${esc(e.message)})</div>`;
  }
  if (seq === T.seq) showMain();   // 첫 화면 스켈레톤(skullet, common.js) 걷기 — 두 번째부터는 아무 일 없음
}

// ── 동작 ──
async function busy(el, fn) {
  const ctl = [...el.querySelectorAll("button,textarea,input,select")].filter(x => !x.disabled);
  el.classList.add("t-busy"); ctl.forEach(x => x.disabled = true);
  try { return await fn(); } finally { el.classList.remove("t-busy"); ctl.forEach(x => x.disabled = false); }
}
async function send(el, path, body, after) {
  const res = await busy(el, () => tpost(path, body));
  toast(res.ok ? res.msg : String(res.msg || "실패").replace(/^실패:\s*/, "실패 — "), {bad: !res.ok});
  if (res.ok) { if (after) after(); else { el.reset?.(); } await refresh(); }
  return res.ok;
}
const formFields = f => Object.fromEntries([...new FormData(f)].filter(([, v]) => typeof v === "string"));

async function onClick(e) {
  const b = e.target.closest("[data-do]");
  if (!b || b.tagName === "INPUT") return;
  const f = b.closest("form"), a = T.st?.account || "", act = b.dataset.act;
  const go = b.dataset.do;
  if (go === "add-reply" || go === "add-images") {
    const part = f.querySelector(`[data-part="${go === "add-reply" ? "reply" : "images"}"]`);
    part.hidden = false; b.remove(); const t = part.querySelector("textarea"); fit(t); t.focus();
  } else if (go === "spell") spell(f, b);
  else if (go === "open-reply") { T.openReply = b.dataset.id; render(); TEL.querySelector(`form[data-cid="${CSS.escape(b.dataset.id)}"] textarea`)?.focus(); }
  else if (go === "compose") {
    const x = formFields(f);
    if (!x.text.trim()) return toast("본문을 써 주세요", {bad: true});
    if (act === "now" && !await ask("이 글을 지금 올릴까요?", x.text.slice(0, 80), "올리기")) return;
    await send(f, "compose", {...x, a, action: act}, () => { f.reset(); f.querySelectorAll("[data-part]").forEach(p => p.hidden = true); });
  } else if (go === "copy") {   // 폰 앱에 붙여넣기용(CPS-19) — 지금 칸에 고친 내용 그대로
    const t = f.querySelector(`textarea[name="${b.dataset.field}"]`)?.value || "";
    try { await navigator.clipboard.writeText(t); }
    catch { const x = Object.assign(document.createElement("textarea"), {value: t}); document.body.append(x); x.select(); document.execCommand("copy"); x.remove(); }
    toast(b.dataset.field === "reply" ? "첫 댓글 복사됨" : "본문 복사됨");
  } else if (go === "save-imgs") {   // 폰 = 공유 시트(사진에 저장), PC = 파일로 받기
    const urls = [...f.querySelectorAll(".t-imgs img")].map(im => im.src);
    try {
      const files = await Promise.all(urls.map(async (u, n) => { const bl = await (await fetch(u)).blob(); return new File([bl], `threads-${f.dataset.qid}-${n + 1}.${(bl.type.split("/")[1] || "jpg").replace("jpeg", "jpg")}`, {type: bl.type}); }));
      if (navigator.canShare?.({files})) await navigator.share({files});
      else for (const fl of files) { const a = Object.assign(document.createElement("a"), {href: URL.createObjectURL(fl), download: fl.name}); a.click(); URL.revokeObjectURL(a.href); }
    } catch (err) {   // 쿠팡 CDN 등 다른 도메인 사진은 브라우저가 받기를 막는다(CORS) — 새 탭으로 열어 길게 눌러 저장
      if (err?.name === "AbortError") return;
      urls.forEach(u => open(u, "_blank", "noopener"));
      toast("새 탭에서 사진을 길게 눌러 저장해 주세요");
    }
  } else if (go === "gen") {   // CPS-20 — 호스트 크론(2분)이 claude 로 만든다
    const g = b.closest(".t-gen");
    await send(b.closest(".t-autos"), "gen", {a, kind: g.querySelector(".t-gen-k").dataset.v, n: g.querySelector(".t-gen-n").dataset.v});
  } else if (go === "item") {
    const x = formFields(f), url = "item/" + encodeURIComponent(f.dataset.qid);
    if (act === "manual" && !await ask("폰 앱에서 직접 올렸나요?", "승인 대기에서 빠지고, 제휴 상품이면 번호가 몇 분 안에 모음 페이지에 올라가요", "올렸어요")) return;
    if (act === "reject" && !await ask("이 글을 버릴까요?", x.text.slice(0, 80), "버리기", true)) return;
    if (act === "now") { if (!x.text.trim()) return toast("본문을 써 주세요", {bad: true}); if (!await ask("이 글을 지금 올릴까요?", x.text.slice(0, 80), "올리기")) return; }
    if (!f.querySelector("[data-part=reply]:not([hidden])")) delete x.reply;   // 댓글 칸을 안 연 카드 = 기존 댓글 유지
    await send(f, url, {...x, action: act});
  } else if (go === "reply") {
    const x = formFields(f), d = f.dataset, text = (x.text || "").trim();
    if (act === "send") { if (!text) return toast("답장 내용을 써 주세요", {bad: true}); if (!await ask("이 답장을 올릴까요?", `@${d.user} 에게 · ${text.slice(0, 80)}`, "올리기")) return; }
    if (act === "schedule" && !text) return toast("답장 내용을 써 주세요", {bad: true});
    if (act === "reject" && !await ask("이 답장 초안을 버릴까요?", text.slice(0, 80), "버리기", true)) return;
    await send(f, "reply/" + encodeURIComponent(d.cid), {a, post_id: d.pid, user: d.user, ctext: d.ctext, ts: d.ts, text: x.text || "", at: x.at || "", action: act}, () => { T.openReply = ""; });
  } else if (go === "hide") {
    if (!await ask("이 댓글을 숨길까요?", "다른 사람에게 안 보이게 된다(작성자에겐 보임). 악플·스팸일 때만.", "숨기기", true)) return;
    await send(b.closest(".t-c"), "reply/" + encodeURIComponent(b.dataset.id), {a, post_id: route().id, action: "hide"});
  } else if (go === "del-reply" || go === "del-post") {
    const post = go === "del-post";
    if (!await ask(post ? "이 글을 삭제할까요?" : "내 답장을 삭제할까요?", "Threads 에서 바로 지워지고 되돌릴 수 없다.", "삭제", true)) return;
    await send(post ? b.closest(".t-thread") : b.closest(".t-c"), "delete", {a, id: b.dataset.id, post_id: route().id},
      post ? () => { T.thread = null; history.replaceState(null, "", href({v: "posts", id: ""})); } : null);
  } else if (go === "req-drafts") {   // 지금 이 글 답장 초안 — 끝나면(1분 안팎) 다시 읽어 초안을 보인다
    const pid = route().id;
    await send(b, "reply-draft", {a, post_id: pid}, () => [70000, 150000].forEach(ms => setTimeout(() => { if (route().id === pid) refresh(); }, ms)));
  } else if (go === "save-repost") {   // 검색·프로필 결과 → Reposts 탭(OPS-665·668)
    const p = [...(T.ins?.search || []), ...(T.ins?.profile_posts || [])].find(x => x.id === b.dataset.id);
    if (p) await send(b.closest(".t-res"), "save-repost", {a, url: p.permalink, author: p.username || "", text: p.text || "", via: b.dataset.via});
  } else if (go === "repost-gen") {
    await send(b.closest(".t-res"), "gen", {a, kind: "bench", url: b.dataset.url});
  } else if (go === "repost") {
    if (!await ask("리포스트할까요?", "", "리포스트")) return;
    await send(b.closest(".t-res"), "repost", {a, id: b.dataset.id});
  } else if (go === "link") {
    if (!f.reportValidity()) return;
    const fd = new FormData(f); fd.set("a", a);
    await send(f, "link", fd, () => f.reset());
  }
}

async function onChange(e) {
  const t = e.target;
  if (t.dataset.do === "only-drafts") { T.onlyDrafts = t.checked; render(); }
  else if (t.dataset.do === "repost-all") { T.repostsAll = t.checked; render(); }
  else if (t.dataset.do === "only-notes") { T.onlyNotes = t.checked; render(); }
  else if (t.dataset.do === "mode") {
    if (t.value === "auto" && !await ask("AUTO 로 바꿀까요?", "승인 없이 자동으로 게시돼요", "AUTO")) return render();
    await send(t.closest(".t-autos"), "auto", {a: T.st.account, kind: t.dataset.kind, mode: t.value});
  } else if (t.dataset.do === "per-day") {
    await send(t.closest(".t-autos"), "auto", {a: T.st.account, kind: t.dataset.kind, count: t.value});
  } else if (t.dataset.do === "auto") {
    const box = t.closest(".t-autos");
    await send(box, "auto", {a: T.st.account, kind: t.dataset.kind, on: t.checked ? "1" : ""});
  } else if (t.name === "images") {   // 이미지 주소 미리보기
    t.closest("form").querySelector(".t-imgs").innerHTML = t.value.split(/\s+/).filter(x => /^https:\/\//.test(x)).map(u => `<img src="${esc(u)}" alt="">`).join("");
  }
}

// 맞춤법(네이버) — 본문·첫 댓글을 검사해 고를 수 있게, 고른 것만 적용. 실패해도 게시는 막지 않는다
async function spell(f, b) {
  const box = f.querySelector(".t-spell");
  box.innerHTML = `<div class="t-hint">검사 중…</div>`;
  const areas = [...f.querySelectorAll("textarea[name=text],textarea[name=reply]")].filter(t => t.value.trim());
  let html = "", n = 0;
  for (const t of areas) {
    const r = await tpost("spell", {text: t.value});
    if (!r.changes) { html += `<div class="t-ne">검사 실패 — ${esc(r.msg || r.error || "")}</div>`; continue; }
    for (const c of r.changes) {
      n++;
      const fix = c.after !== c.before;
      html += `<label>${fix ? `<input type="checkbox" checked data-t="${t.name}" data-b="${esc(c.before)}" data-a="${esc(c.after)}">` : "·"} <del>${esc(c.before)}</del>${fix ? ` → <ins>${esc(c.after)}</ins>` : ""} <span class="sm">${esc(c.kind)}</span></label>`;
    }
  }
  box.innerHTML = n ? html + `<div class="t-foot"><span class="t-sp"></span><button type="button" class="t-btn sm" data-apply>고른 것 적용</button></div>` : html || `<div class="t-hint">고칠 곳 없음</div>`;
  const ap = box.querySelector("[data-apply]");
  if (ap) ap.onclick = () => {
    const pos = {};
    for (const c of box.querySelectorAll("input:checked")) {
      const t = f.querySelector(`textarea[name=${c.dataset.t}]`), i = t.value.indexOf(c.dataset.b, pos[c.dataset.t] || 0);
      if (i < 0) continue;
      t.value = t.value.slice(0, i) + c.dataset.a + t.value.slice(i + c.dataset.b.length);
      pos[c.dataset.t] = i + c.dataset.a.length;
    }
    counts(f); box.innerHTML = `<div class="t-hint">적용함 — 저장·예약·올리기를 눌러야 반영</div>`;
  };
}

function onSubmit(e) {   // 검색·프로필 조회는 주소 해시에 남긴다(뒤로 가기·새로고침에도 유지)
  const f = e.target;
  e.preventDefault();
  if (f.dataset.form !== "search" && f.dataset.form !== "profile") return;
  const h = new URLSearchParams(location.hash.slice(1));
  for (const [k, v] of new FormData(f)) v ? h.set(k, v) : h.delete(k);
  location.hash = h;
}

// platform.js 가 Manage 탭에서 한 번 부른다
function threadsMount(el) {
  if (route().v === "overview") return location.replace("/threads.html");   // 옛 Manage '전체' 주소 → Overview 탭
  TEL = el;
  el.addEventListener("click", onClick);
  el.addEventListener("change", onChange);
  el.addEventListener("submit", onSubmit);
  el.addEventListener("input", e => { if (e.target.matches("textarea.t-ta")) counts(e.target.closest("form") || el); });
  let lastV = route().v;
  addEventListener("hashchange", () => {
    const v = route().v, grp = x => x === "post" ? "posts" : x;   // Posts·Queue = 목록 ↔ 상세 두 칸
    T.openReply = ""; render(); refresh();
    // 넓은 화면에서 같은 화면 안 목록 ↔ 상세는 두 칸이라 스크롤을 그대로 둔다. 그 밖엔 화면 맨 위로
    if (!(grp(v) === grp(lastV) && (v === "posts" || v === "post" || v === "queue") && !NARROW.matches)) { document.querySelector(".content")?.scrollTo({top: 0}); scrollTo({top: 0}); }
    lastV = v;
  });
  render(); refresh();
}
window.threadsMount = threadsMount;
// Threads › Overview 탭 — 다계정 합산(예전 Manage '전체'). Accounts·Today 는 오른쪽·왼쪽 칸, 예약·승인 대기는 아래(el)
window.threadsOverview = async el => {
  for (const b of document.querySelectorAll(".tov-view [data-view]")) b.addEventListener("click", () => {
    VIEW = b.dataset.view; try { localStorage.setItem("hub.threads.view", VIEW); } catch {} drawAccounts();
  });
  try {
    [T.ov, T.growth] = await Promise.all([tget("overview.json"), tget("growth.json").catch(() => null)]);   // 추이가 없어도 계정 칸은 그린다
    el.innerHTML = overviewView(); drawAccounts();
  } catch (e) {
    const m = `<div class="err">계정 합산 못 읽음 — ${esc(e.message || e)}</div>`;
    el.innerHTML = $("taccts").innerHTML = $("ttoday").innerHTML = m;
  }
};
// platform.js 가 threads.json 을 받을 때마다(10초 조건부) — 확인 칸·수익·벤치마크·최근 글
window.threadsTop = d => {
  T.d = d;
  showMain();
  const cs = attnOf(d).filter(c => c.key !== "quota"), bad = cs.filter(c => c.level === "bad").length, todo = cs.filter(c => c.level === "warn").length;   // 할당량은 Today·Accounts 로
  $("needn").textContent = bad || ""; $("needn").style.color = "var(--bad)";
  $("needsplit").textContent = [bad ? `고장 ${bad}` : "고장 없음", todo ? `할 일 ${todo}` : "", at(d.generated_at, "확인")].filter(Boolean).join(" · ");
  $("checks").innerHTML = cs.map(c => `<div class="tov-ck" id="ck-${esc(c.key)}"><span class="dot ${esc(c.level)}"></span><span class="tov-ckn">${esc(c.name)} <span class="sm">${esc(c.detail)}</span></span><span class="mono tov-ckv ${esc(c.level)}">${esc(c.value)}</span></div>`).join("");
  if (d.error) return;
  stamp(d);
  $("links").innerHTML = d.links.map(l => ext(l.url, l.label)).join("");
  const rev = REV.map(k => d.metrics.find(m => m.k === k)).filter(Boolean);
  $("mets").innerHTML = rev.map(m => `<div><div class="sm">${esc(m.k.replace("쿠팡 파트너스 ", ""))}</div><div class="mono tov-rv">${esc(m.v)}</div><div class="sm">${esc(m.sub || "")}</div></div>`).join("");
  $("metsat").textContent = at(rev.find(m => m.at)?.at, "수집");
  drawBench(d);
  drawToday();
  $("itemsnote").textContent = [pageOf("threads")?.itemsNote, at(d.generated_at, "확인")].filter(Boolean).join(" · ");
  $("items").innerHTML = d.items.length ? d.items.map(p => `<div class="li"><span class="tm mono">${esc(p.time)}</span><div style="min-width:0"><div class="pt">${ext(p.url, p.title)}</div><div class="pm">${esc(p.meta)}</div></div><span class="chip ok">${esc(p.stage)}</span></div>`).join("") : `<div class="empty-li">기록 없음</div>`;
  jumpHash();
};
window.threadsRefresh = refresh;
})();
