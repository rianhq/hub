// Naver › Runs — 시안(HUB 시안 캔버스 '시안 · Pipeline (NBLOG-591)' PipelineRuns)대로(NBLOG-616 · 10b). data/runs.json = dashboard/runs.py(5분).
// 글 1건 = 줄 1개(쓰기 → 발행, 같은 작업 번호) · 글 작업 없는 회차 = '(글 없음)' 줄. 숫자 4칸 → 거르기(날짜·실패·블로그·레시피·글 모양 팩·실험 갈래) → 줄 → 누르면 펼침.
// 읽기만 — 대기열·표지·발행을 바꾸는 버튼 없음. 토큰은 claude -p 만 잰다(Codex·GPT 봇·실패 호출은 '모름'). 레시피 = 작업 줄 표지 이름@버전(NBLOG-617), 표지 전 = 칸 이름 · 기록 전.
// 맨 아래 다시 돌리기 시험 기록(NBLOG-612 · 9단계 9c) — 읽기만.
const RN = {day: null, bad: false, blog: "", recipe: "", pack: "", exp: "", open: new Set(), more: false};
const RN_SHOW = 30, RR_SHOW = 5;   // 긴 목록은 앞쪽만 — 나머지는 접기(HUB 규칙)
const RN_SLOT = {search: "검색 칸", homefeed: "홈판 칸", issue: "이슈 칸", shop: "쇼핑 칸"};
const rnTok = (tok, unk) => unk && !tok ? "모름" : `${tok >= 1e6 ? (tok / 1e6).toFixed(2) + "M" : tok >= 1e3 ? Math.round(tok / 1e3) + "k" : tok || 0}${unk ? ` +모름 ${unk}` : ""}`;
const rnSec = v => v == null ? "-" : v >= 60 ? `${Math.floor(v / 60)}분 ${String(Math.round(v % 60)).padStart(2, "0")}초` : `${Math.round(v)}초`;
const rnFlow = r => Object.entries(r.flow || {}).map(([l, v]) => v ? `${l}@${String(v).replace(/^.*-v/, "")}` : `${l}@?`).join(" · ") || "-";
const rnRecipe = r => r.recipe ? r.recipe.split("#")[0] : (r.slot === "search" || r.slot === "homefeed") ? `${r.slot} · 기록 전` : /^쇼핑/.test(r.kind || "") ? "shop · 기록 전" : "-";   // 레시피 = 칸 종류(NBLOG-617) — 흐름 버전 아님
const rnPack = r => (r.shape || "").split("@")[0];
const rnWd = d => "일월화수목금토"[new Date(d + "T00:00:00+09:00").getDay()];

function rnRows(d) {
  return d.rows.filter(r => (r.start || "").slice(0, 10) === RN.day && (!RN.bad || r.cls === "bad" || r.cls === "warn") && (!RN.blog || r.blog === RN.blog)
    && (!RN.recipe || rnRecipe(r) === RN.recipe) && (!RN.pack || rnPack(r) === RN.pack) && (!RN.exp || r.variant === RN.exp));
}

function rnKpi(d, rows) {
  const n = k => rows.filter(k).length, blogs = new Set(rows.map(r => r.blog));
  const pub = n(r => /^발행됨/.test(r.result)), unk = n(r => r.result === "결과 모름");
  const q = Object.entries(d.queued || {}).filter(([b]) => !RN.blog || b === RN.blog).reduce((a, [, v]) => a + v, 0);
  const re = rows.reduce((a, r) => a + (r.rewrite || 0), 0), top = rows.reduce((a, r) => (r.rewrite || 0) > (a?.rewrite || 0) ? r : a, null);
  const tok = rows.reduce((a, r) => a + (r.tok || 0), 0), unkT = rows.reduce((a, r) => a + (r.unknown || 0), 0), usd = rows.reduce((a, r) => a + (r.usd || 0), 0);
  const flows = [...new Set(rows.flatMap(r => Object.values(r.flow || {}).filter(Boolean)))].sort();
  const met = (k, v, s) => `<div class="met"><div class="k">${k}</div><div class="v mono">${v}</div><div class="s">${s}</div></div>`;
  return `<div class="mets">${met("Run", rows.length, `블로그 ${blogs.size}곳 · 발행 ${pub} · 대기열 ${q} · 결과 모름 ${unk}`)}
    ${met("실패", n(r => r.cls === "bad"), `멈춤 ${n(r => /^멈춤/.test(r.result))} · 못 씀 ${n(r => r.result === "못 씀")} · 할 일 없음 ${n(r => r.result === "할 일 없음")}`)}
    ${met("다시 쓰기", re, re ? `작성 단계 합계 · ${esc(top.blog)} #${esc(String(top.id).slice(-8))} 이 ${top.rewrite}회` : "작성 단계 합계")}
    ${met("토큰", rnTok(tok, unkT), `$${usd.toFixed(2)} · 흐름 ${esc(flows.join(" · ") || "-")}`)}</div>`;
}

function rnSteps(j) {
  const rows = j.steps.map(([k, n, sec, calls, tok, usd, unk]) => `<tr><td class="l">${esc(k)}</td><td class="mono">${esc(String(n))}</td><td class="mono">${rnSec(sec)}</td><td class="mono">${esc(String(calls))}</td>
    <td class="mono">${rnTok(tok, unk)}</td><td class="mono">$${(usd || 0).toFixed(3)}</td>
    <td class="l">${n > 1 ? `<span class="chip warn">다시 함 ${n - 1}회</span>` : unk ? `<span class="chip">토큰 모름 ${unk}</span>` : '<span class="sm">-</span>'}</td></tr>`).join("");
  const chip = j.kind === "회차 공통" ? '<span class="sm">글 작업 밖 단계(후보 고르기 등) — 이 회차 몫 한 번만</span>'
    : `<span class="chip ${/^(씀|발행)$/.test(j.outcome) ? "ok" : j.outcome === "못 씀" ? "warn" : j.outcome ? "bad" : "info"}">${esc(j.outcome || "진행 중")}</span>`;
  return `<div class="rn-job"><b>${esc(j.kind)}</b> ${chip}
    <span class="sm mono">${esc(j.run || "")}${j.start ? ` · ${esc(j.start.slice(5, 16).replace("T", " "))}` : ""} · ${rnSec(j.sec)}</span></div>
    ${j.steps.length ? `<div class="scroll"><table><thead><tr><th class="l">단계</th><th>횟수</th><th>시간</th><th>AI 호출</th><th>토큰</th><th>비용</th><th class="l">판정</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="sm" style="padding:4px 0 8px">단계 기록 없음</div>'}`;
}

function rnDetail(r) {
  const p = r.post, q = r.queue, bits = [];
  if (p) bits.push(`<div>글 <a href="${esc(p.url)}" target="_blank" rel="noopener" class="mono">${esc(p.log_no)}</a> · ${p.views == null ? '7일 조회 <span class="sm">공개일 모름 — 글 통계·공개 글 기록에 아직 없음(5분마다 다시 봄)</span>'
    : `7일 조회 <b class="mono">${p.days >= 7 ? p.views : `관측 중 ${p.days}일째 · 지금까지 ${p.views}`}</b>회${p.missing ? ` <span class="chip warn">조회 기록 빈 날 ${p.missing}</span>` : ""} <span class="sm">(공개일부터 글 통계 하루치 합 — 오늘 것은 내일)</span>`}</div>`);
  else if (/^발행됨/.test(r.result)) bits.push(`<div class="sm">글 번호 못 찾음 — 공개 글 기록·조회 기록에 아직 이 제목이 없음(5분마다 다시 봄)</div>`);
  bits.push(`<div class="sm">Run 라벨 <span class="mono">${esc(r.runs.join(" · "))}</span>${r.nojob ? "" : ` · 작업 번호 <span class="mono">${esc(r.id)}</span>`} · 레시피 <span class="mono">${esc(r.recipe || rnRecipe(r))}</span> · 흐름 <span class="mono">${esc(rnFlow(r))}</span> · 회차 종류 ${esc(r.kind || "-")}${r.shape ? ` · 글 모양 팩 <span class="mono">${esc(r.shape)}</span>` : ""}${r.variant ? ` · 실험 갈래 <span class="mono">${esc(r.variant)}</span>` : ""}${r.method ? ` · 방식 ${esc(r.method)}` : ""}</div>`);
  if (q) bits.push(`<div class="rn-q">대기열 · 파일 <span class="mono">${esc(q.file)}</span> · ${esc(q.state)}${q.state === "대기" ? ` · ${q.ok ? `승인 ${esc(q.ok === "바로" ? "바로" : q.ok.slice(5, 16).replace("T", " "))}` : "승인 전"}` : ""}
    <div class="sm">HUB 는 대기열을 못 바꿈 · HUB 발행 끔(2026-12-16, NBLOG-696) — 발행은 Claude 요청 예약 발행 또는 모바일 즉시 발행</div></div>`);
  if (r.result === "결과 모름") bits.push(`<div class="rn-unk"><b>결과 모름</b> — 발행 버튼은 눌렀는데 공개 글 목록에서 새 글을 아직 못 봄.
    <div class="sm">복구 순서 — ① 다음 발행 회차가 네이버 공개 글 목록부터 다시 확인 → ② 있으면 그 글로 기록하고 표지를 지움 → ③ 30분 넘게 안 보이면 대기열로 되돌려 다시. 확인 없이 다시 발행하지 않음(같은 글이 두 번 올라갈 수 있음)</div></div>`);
  if (r.ends.length) bits.push(`<div class="sm">끝난 사연 · ${r.ends.map(e => esc(e)).join(" / ")}</div>`);
  return `<div class="rn-det">${bits.join("")}${r.jobs.map(rnSteps).join("")}${rnRerun(r, RN.d || {})}
    <div class="note">단계 입력·출력 요약은 아직 기록 안 함. 단계마다 실제 자리·낸 액션은 Pipelines › Composition — 지금 레시피라 이 글 표지와 버전·해시가 다르면 그 뒤 바뀐 것. Run 원본(바깥 응답 원문·쿠키·원고·파일 경로)은 HUB 로 안 보냄.</div></div>`;
}

function rnRerun(r, d) {   // 다시 돌리기 칸(NBLOG-619 · 10d, 시안 PipelineRerun) — 회차 통째 단위, HUB 엔 실행 버튼 없음
  const head = `<div><b>Step re-run</b> <span class="sm">시험 기록만 — 대기열·키워드 예약·임시저장·발행 안 건드림 · HUB 엔 실행 버튼 없음(실행 권한 = 터미널의 사람·세션 — AI 비용·Live 바깥 읽기가 생기는 일)</span></div>`;
  const ts = r.tapes || [];
  if (!ts.length) return `<div class="rn-q">${head}<div class="sm">${(d.tape_on || {})[r.blog] ? "이 글 회차엔 테이프 없음 — 쓰기 회차만 남기고, 바깥 호출 없이 끝난 회차(휴식·중단)는 안 남긴다. 블로그마다 최근 40개·7일만 보관"
    : "이 블로그는 테이프 기록 표지(tape_record)가 없어 다시 돌릴 기록이 없음"}</div>${rnRrList(r.reruns || [])}</div>`;
  const n = (s, k) => s[k] || 0;
  const tbl = t => {
    if (!t.steps) return '<div class="sm">단계별 바깥 호출 건수 기록 전 테이프(NBLOG-619 배포 전 회차)</div>';
    const rows = Object.entries(t.steps).map(([k, s]) => {
      const ai = n(s, "ai"), http = n(s, "http"), st = n(s, "state"), tp = n(s, "tape");
      const now = [ai && "AI", http && "바깥 GET 읽기", st && "상태 읽기"].filter(Boolean).join(" · ");
      return `<tr><td class="l">${esc(k)}</td><td class="mono">${ai}</td><td class="mono">${http}</td><td class="mono">${st}</td><td class="mono">${tp}</td>
        <td class="l sm">전부 기록</td><td class="l sm">${ai ? "AI 지금 다시" : "기록 그대로"}</td>
        <td class="l sm">${now ? `${esc(now)} 지금` : "기록 그대로"}${!ai && !http && !st && tp ? ' <span class="chip">어느 방식이든 기록에서만</span>' : ""}</td></tr>`;
    }).join("");
    return `<div class="scroll"><table><thead><tr><th class="l">단계</th><th>기록된 AI</th><th>기록된 바깥 HTTP</th><th>기록된 상태 읽기</th><th>기록에서만</th><th class="l">재생</th><th class="l">새로 생성</th><th class="l">Live</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="sm">건수 = 이 회차에 기록된 호출 — 다시 돌리면 AI 재시도·지금 읽은 결과에 따라 수가 달라질 수 있음. Live 도 POST·로그인 실린 요청·기록 전용 주소(판다랭크·노션·디스코드 등)는 기록된 응답을 쓰고, 지금 부른 GET 이 리다이렉트로 그런 곳에 닿으면 막고 '막힘'으로 남김. 기록에서만 = 브라우저·판다랭크·임시저장·발행 등</div>`;
  };
  const cmd = t => t.kept ? `<div class="sm" style="margin-top:6px">터미널(scripts/naver-blog) — 재생 · 새로 생성 · Live</div>${["", " --mode regen", " --mode live --yes"].map(m => `<div class="mono sm">python -m runner.replay ${esc(t.run)}${m}</div>`).join("")}`
    : '<div class="sm" style="margin-top:6px"><span class="chip warn">테이프 지움</span> 블로그마다 최근 40개·7일만 보관 — 이 회차는 다시 돌릴 수 없음(다시 돌린 기록은 그대로)</div>';
  return `<div class="rn-q">${head}${ts.map(t => `<div style="margin-top:8px"><span class="sm">회차</span> <span class="mono">${esc(t.run)}</span> <span class="sm">${esc(t.kind || "")}</span></div>${tbl(t)}${cmd(t)}`).join("")}${rnRrList(r.reruns || [])}</div>`;
}

function rnRrList(rr) {
  return `<div class="sm" style="margin-top:8px">이 글 회차를 다시 돌린 기록 — ${rr.length ? `${rr.length}건` : "없음"}</div>${rr.length ? rnRrTable(rr) : ""}`;
}

function rnTable(rows) {
  const tr = r => {
    const key = `${r.blog}/${r.id}`, open = RN.open.has(key);
    return `<tr class="rn-row" data-k="${esc(key)}" tabindex="0" aria-expanded="${open}"><td class="l mono">${esc((r.start || "").slice(11, 16))}<div class="sm">#${esc(String(r.id).slice(-8))}</div></td>
      <td class="l rn-b"><span class="av" style="background:${AV[r.blog] || "var(--dim)"}">${esc(r.blog[0].toUpperCase())}</span> ${esc(r.blog)}</td>
      <td class="l">${esc(RN_SLOT[r.slot] || r.kind || "")}<div class="sm mono">${esc(rnRecipe(r))}</div></td>
      <td class="l rn-t">${r.title ? esc(r.title) : '<span class="sm">(글 없음)</span>'}${r.variant || rnPack(r) ? `<div class="sm mono">${esc([rnPack(r), r.variant].filter(Boolean).join(" · "))}</div>` : ""}</td>
      <td class="mono">${rnSec(r.sec)}</td><td class="mono">${rnTok(r.tok, r.unknown)}</td>
      <td class="l"><span class="chip ${r.cls}">${esc(r.result)}</span></td></tr>
      <tr class="rn-dr"${open ? "" : " hidden"}><td colspan="7">${open ? rnDetail(r) : ""}</td></tr>`;
  };
  const head = `<thead><tr><th class="l">Run</th><th class="l">블로그</th><th class="l">편성 칸 · 레시피</th><th class="l">글 · 팩 · 갈래</th><th>걸린 시간</th><th>토큰</th><th class="l">결과</th></tr></thead>`;
  const tbl = rs => `<div class="scroll"><table class="rn-tbl">${head}<tbody>${rs.map(tr).join("")}</tbody></table></div>`;
  return rows.length ? tbl(rows.slice(0, RN_SHOW)) + (rows.length > RN_SHOW ? `<details class="ffold" data-more${RN.more || rows.slice(RN_SHOW).some(r => RN.open.has(`${r.blog}/${r.id}`)) ? " open" : ""}><summary>나머지 ${rows.length - RN_SHOW}건</summary>${tbl(rows.slice(RN_SHOW))}</details>` : "")
    : '<div class="empty-li">이 날짜·거르기에 맞는 Run 없음</div>';
}

function rnRrTable(rows) {
  const mode = {replay: "재생", regen: "새로 생성", live: "Live"};
  const row = r => `<tr>
      <td class="mono">${esc(String(r.at || "").slice(5, 16).replace("T", " "))}</td><td class="l">${esc(r.blog || "")}</td><td class="l">${esc(mode[r.mode] || r.mode || "")}</td>
      <td class="l mono">${esc(r.of || "")} → ${esc(r.rerun || "")}</td>
      <td class="l"><span class="chip ${r.clean ? "ok" : "warn"}">${r.clean ? "깨끗이 끝남" : r.error ? "오류로 끝남" : "막힘·빠짐"}</span></td>
      <td class="mono">${r.same ? "같음" : "다름"}</td>${["live", "blocked", "misses", "problems"].map(k => `<td class="mono"${k === "blocked" ? ` title="${esc((r.why || []).join(" · "))}"` : ""}>${(r.n || {})[k] ?? "-"}</td>`).join("")}
      <td class="l sm">${esc(Object.entries(r.actions || {}).map(([k, v]) => `${k}@${v}`).join(", "))}</td></tr>`;
  return `<div class="scroll"><table><thead><tr><th>시각</th><th class="l">블로그</th><th class="l">모드</th><th class="l">원래 회차 → 다시 돌린 회차</th><th class="l">결과</th><th>원래와 같나</th><th>지금 부름</th><th>막힘</th><th>빠짐</th><th>다른 점</th><th class="l">옛 액션</th></tr></thead><tbody>${rows.map(row).join("")}</tbody></table></div>`;
}

function rnReruns(rr) {
  const tbl = rnRrTable;
  return `<div class="sec" style="margin-top:20px"><span class="st">Reruns</span><span class="sm">다시 돌리기 시험 기록 · 기록된 쓰기 회차를 격리 안에서 다시 돌린 결과(구조 개편 9단계) · 바깥 쓰기 없음 · 여기서 실행 버튼 없음 — 터미널 <span class="mono">python -m runner.replay &lt;테이프&gt; --mode regen|live</span> · 최근 ${rr.length}건</span></div>
    <div class="box">${rr.length ? tbl(rr.slice(0, RR_SHOW)) + (rr.length > RR_SHOW ? `<details class="ffold"><summary>나머지 ${rr.length - RR_SHOW}건</summary>${tbl(rr.slice(RR_SHOW))}</details>` : "")
      : '<div class="empty-li">아직 없음 — 다시 돌리면 여기에 쌓인다</div>'}</div>`;
}

function rnDraw(el, d) {
  const opt = (all, xs) => [["", all], ...[...new Set(xs.filter(Boolean))].sort().map(x => [x, x])];
  const day = d.rows.filter(r => (r.start || "").slice(0, 10) === RN.day);
  for (const [k, f] of [["recipe", rnRecipe], ["pack", rnPack], ["exp", r => r.variant]]) if (RN[k] && !day.some(r => f(r) === RN[k])) RN[k] = "";   // 날짜를 바꿔 선택지에서 빠진 값은 풀기(안 보이는 거르기 금지)
  const rows = rnRows(d);
  const unk = (d.unknown || []).filter(u => !RN.blog || u.blog === RN.blog);
  el.querySelector(".rn-body").innerHTML = `${rnKpi(d, rows)}
    <div class="rn-f"><nav class="tabs">${d.days.map(x => `<button type="button" class="tab${x === RN.day ? " on" : ""}" data-day="${esc(x)}">${esc(x.slice(5).replace("-", "/"))} ${rnWd(x)}</button>`).join("")}</nav>
      <nav class="tabs"><button type="button" class="tab${RN.bad ? "" : " on"}" data-bad="0">전체</button><button type="button" class="tab${RN.bad ? " on" : ""}" data-bad="1">실패·멈춤만</button></nav>
      ${ddHtml("", [["", "블로그 전체 8곳"], ...d.blogs.map(b => [b, b])], RN.blog, {attrs: 'data-f="blog"', label: "블로그"})}
      ${ddHtml("", opt("레시피 전체", day.map(rnRecipe)), RN.recipe, {attrs: 'data-f="recipe"', label: "레시피"})}
      ${ddHtml("", opt("글 모양 팩 전체", day.map(rnPack)), RN.pack, {attrs: 'data-f="pack"', label: "글 모양 팩"})}
      ${ddHtml("", opt("실험 갈래 전체", day.map(r => r.variant)), RN.exp, {attrs: 'data-f="exp"', label: "실험 갈래"})}
      <span class="sm">줄을 누르면 단계별 기록 · ${rows.length}개</span></div>
    ${unk.length ? `<div class="box rn-unkbox"><div style="padding:12px 16px"><b>결과 모름 ${unk.length}건</b> <span class="sm">발행 버튼 뒤 공개 목록에서 못 본 글 — 다음 발행 회차가 먼저 맞춘다(확인 없이 다시 발행 안 함)</span></div>
      ${unk.map(u => `<div class="rn-uli"><span class="av" style="background:${AV[u.blog] || "var(--dim)"}">${esc(u.blog[0].toUpperCase())}</span> ${esc(u.blog)} · ${esc(u.title || u.file)} <span class="sm mono">${esc(u.file)} · ${esc(u.state)}</span></div>`).join("")}</div>` : ""}
    <div class="box">${rnTable(rows)}</div>`;
}

async function rnMount(el) {
  let d;
  try { d = await (await fetch("data/runs.json", {cache: "no-store"})).json(); } catch (e) { d = null; }
  const head = `<div class="sec"><span class="st">Runs</span><span class="sm">글 1건 = 줄 1개(쓰기 → 발행) · HUB 는 읽기만 — 대기열·발행은 러너에서, 레시피 수정은 git PR · 토큰은 claude -p 만 · ${d ? at(d.generated_at, "확인") : "자료 없음"}</span></div>`;
  if (!d || !Array.isArray(d.rows)) { el.innerHTML = head + '<div class="box"><div class="empty-li">data/runs.json 없음 — dashboard/runs.py</div></div>'; return; }
  RN.day = RN.day || d.days[0];
  RN.d = d;   // 펼침의 다시 돌리기 칸이 블로그 테이프 표지(tape_on)를 본다
  el.innerHTML = `${head}<div class="rn-body"></div>${rnReruns(d.reruns || [])}`;
  rnDraw(el, d);
  const body = el.querySelector(".rn-body");
  body.addEventListener("click", e => {
    const t = e.target.closest("[data-day],[data-bad]");
    if (t) { if (t.dataset.day) RN.day = t.dataset.day; else RN.bad = t.dataset.bad === "1"; return rnDraw(el, d); }
    const row = e.target.closest(".rn-row");
    if (row && !e.target.closest("a")) {
      const k = row.dataset.k;
      RN.open.has(k) ? RN.open.delete(k) : RN.open.add(k);
      rnDraw(el, d);
      el.querySelector(`.rn-row[data-k="${CSS.escape(k)}"]`)?.focus();   // 다시 그린 뒤 키보드 자리 그대로
    }
  });
  body.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("rn-row")) { e.preventDefault(); e.target.click(); } });
  body.addEventListener("toggle", e => { if (e.target.matches && e.target.matches("details[data-more]")) RN.more = e.target.open; }, true);   // 다시 그려도 펼친 나머지 목록 그대로
  body.addEventListener("change", e => { const f = e.target.closest("[data-f]"); if (f) { RN[f.dataset.f] = f.value; rnDraw(el, d); } });
}
