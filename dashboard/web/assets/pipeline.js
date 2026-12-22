// Naver › Pipeline › Composition · Versions — 시안(HUB 시안 캔버스 '시안 · Pipeline (NBLOG-591)' PipelineComposition · PipelineVersions)대로(NBLOG-618 · 10c-2).
// data/pipeline.json = dashboard/pipeline.py(5분). 실제 기록만 — 레시피 파일 · 낸 액션 · 연결부 해시 · 회차 기록 · git 기록. 시안의 예시 값(개정 번호·버전) 없음.
// 읽기만 — 레시피·액션·편성을 바꾸는 버튼 없음(바꾸기는 git PR + 점검 C20).
const PL = {blog: "blog-a", recipe: ""};
const PL_LOG = 5;   // git 기록 앞 5개만 — 나머지 접기(HUB 규칙)
const PL_KO = {search: "검색", homefeed: "홈판", shop: "쇼핑"};
const plFn = r => r ? `<span class="mono">${esc(r.split(":")[1])}</span><div class="sm mono">${esc(r.split(":")[0])}</div>` : '<span class="sm">이 길엔 없음</span>';
const plAv = b => `<span class="av" style="background:${AV[b] || "var(--dim)"}">${esc(b[0].toUpperCase())}</span>`;

function plLog(rows, empty) {
  if (!rows.length) return `<div class="empty-li">${empty}</div>`;
  const tr = r => `<tr><td class="l mono">${esc(r.at.slice(5, 16).replace("T", " "))}</td><td class="l mono">${esc(r.sha)}</td><td class="l pl-subj">${esc(r.subject)}</td></tr>`;
  const tbl = rs => `<div class="scroll"><table><tbody>${rs.map(tr).join("")}</tbody></table></div>`;
  return tbl(rows.slice(0, PL_LOG)) + (rows.length > PL_LOG ? `<details class="ffold"><summary>나머지 ${rows.length - PL_LOG}개</summary>${tbl(rows.slice(PL_LOG))}</details>` : "");
}

function plUses(b) {   // 이 블로그 칸에 쓰는 레시피 — 회차가 남긴 칸 계획 먼저, 없으면 설정 칸
  const slots = b.plan?.slots ?? (b.form === "info" ? null : b.slots);
  const u = new Set(slots || (b.form === "info" ? ["search"] : []));
  if (b.form === "info") u.add("search");
  if (b.plan?.shop || b.form === "info") u.add("shop");
  return u;
}

function plSchedule(d, b) {
  const p = b.plan, chips = xs => xs.map(s => `<span class="chip">${esc(PL_KO[s] ? `${PL_KO[s]} 칸` : s)}</span>`).join(" ");
  const plan = p ? `<div>마지막 회차 <span class="mono">${esc(p.at.slice(5).replace("T", " "))}</span> 기준 · 하루 상한 <b class="mono">${p.cap ?? "-"}</b>${p.ramp ? ' <span class="chip warn">재개 계단 중</span>' : ""}</div>
      <div class="pl-chips">${p.slots ? chips(p.slots) : `<span class="sm">정보형 — 검색 칸 하루 ${p.cap ?? "-"}건(이슈 ${esc(b.issue_slots ?? "-")} + 꾸준 나머지)</span>`}${p.shop ? ' <span class="chip">쇼핑 칸 — 쇼핑 러너</span>' : ""}</div>`
    : `<div class="sm">칸 계획 기록 없음 — 회차 기록에 칸 계획이 남기 시작한 뒤(NBLOG-617 배포 뒤 첫 회차부터). 아래 설정 칸이 기본</div>`;
  const kv = (k, v) => `<tr><td class="l sm">${k}</td><td class="l">${v}</td></tr>`;
  const rows = [
    kv("설정 칸", b.form === "info" ? `<span class="sm">정보형(search_form=info) — 칸 대신 하루 건수 · 이슈 ${esc(b.issue_slots ?? "-")}</span>` : chips(b.slots) || '<span class="sm">없음</span>'),
    b.lanes.length ? kv("검색 칸 갈래", `<span class="mono">${esc(b.lanes.join(" · "))}</span>`) : "",
    kv("발행 시간대", b.windows.length ? `<span class="mono">${esc(b.windows.join(" · "))}</span>` : '<span class="sm">러너 기본 시간대</span>'),
    kv("검수 발행", b.review ? '<span class="chip ok">켬 — 사람이 승인한 글만</span>' : '<span class="chip warn">끔</span>'),
    kv("글 모양 팩", b.shape ? `<span class="mono">${esc(b.shape)}</span>` : '<span class="sm">없음</span>'),
    kv("실험 갈래", b.ab.length ? b.ab.map(a => `<span class="mono">${esc(a.name)}</span> <span class="sm">${esc(a.slots.join("·"))} 칸 · 갈래 ${esc(a.arms.join(" / "))}</span>`).join("<br>") : '<span class="sm">없음</span>'),
    b.writer ? kv("홈판 칸 작성기", `<span class="mono">${esc(b.writer)}</span>`) : "",
    b.news ? kv("이슈 소재", `<span class="mono">${esc(b.news)}</span> <span class="sm">최신 기사 직접</span>`) : "",
  ].join("");
  return `<div class="sec"><span class="st">Schedule</span><span class="sm">${esc(b.id)} · 회차가 정한 오늘 칸 + config 설정</span></div>
    <div class="box"><div class="pl-plan">${plan}</div><div class="scroll"><table class="pl-kv"><tbody>${rows}</tbody></table></div></div>`;
}

function plRecipe(d, b) {
  const uses = plUses(b);
  if (!PL.recipe || !d.recipes[PL.recipe]) PL.recipe = [...uses][0] || "search";
  const n = PL.recipe, rec = d.recipes[n], path = b.paths[n], ran = Object.entries(b.recipes).filter(([l]) => l.startsWith(n + "@"));
  const steps = rec.steps.map((s, i) => {
    const p = path[i], swapped = p.src !== "recipe";
    const src = !p.impl ? `<span class="chip">${swapped ? `${esc(p.src)} — 이 길엔 없음` : "이 길엔 없음"}</span>`
      : swapped ? `<span class="chip warn">블로그 설정이 바꿔 낌 · ${esc(p.src)}</span>` : '<span class="chip info">레시피 그대로</span>';
    const rel = p.action ? `<span class="chip ok">${esc(p.action)} · 낸 액션</span>` : p.impl ? '<span class="chip">코드 안 · 릴리스 없음</span>' : '<span class="sm">-</span>';
    const notes = (swapped ? [p.note] : [s.note, s.fallback && `대체 길: ${s.fallback}`]).filter(Boolean);   // 단계 메모·대체 길은 기본 길 이야기 — 바꿔 낀 길은 그 자리 메모만
    return `<tr><td class="mono">${i + 1}</td><td class="l"><b>${esc(s.step)}</b>${notes.length ? `<div class="sm pl-note">${notes.map(esc).join("<br>")}</div>` : ""}</td>
      <td class="l">${plFn(p.impl)}${p.impl && s.via ? `<div class="sm">감싸는 고리 <span class="mono">${esc(s.via.split(":")[1])}</span></div>` : ""}</td><td class="l">${src}</td><td class="l">${rel}</td>
      <td class="l">${s.outside ? '<span class="chip">바깥</span>' : '<span class="sm">-</span>'}</td><td class="l">${s.run && p.impl ? `<span class="mono">${esc(s.run)}</span>` : '<span class="sm">기록 없음</span>'}</td></tr>`;
  }).join("");
  return `<div class="sec"><span class="st">Recipe</span><span class="sm">칸 종류마다 단계 순서와 실제 자리 · 이 블로그 설정을 적용한 길</span></div>
    <div class="box"><div class="pl-plan"><nav class="tabs">${Object.keys(d.recipes).map(k => `<button type="button" class="tab${k === n ? " on" : ""}" data-r="${esc(k)}">${esc(k)}${uses.has(k) ? "" : ' <span class="sm">안 씀</span>'}</button>`).join("")}</nav>
      <div><span class="mono">${esc(rec.label)}</span> <span class="sm">${esc(rec.about)}</span></div>
      <div class="sm">최근 ${d.days}일 이 블로그 작업 — ${ran.length ? ran.map(([l, c]) => `<span class="mono">${esc(l)}</span> ${c}건`).join(" · ") : "이 레시피 표지 없음"}${b.unlabeled ? ` · 표지 기록 전 작업 ${b.unlabeled}건` : ""}</div></div>
      <div class="scroll"><table class="pl-steps"><thead><tr><th>#</th><th class="l">단계</th><th class="l">자리</th><th class="l">어디서 온 자리</th><th class="l">릴리스</th><th class="l">바깥</th><th class="l">기록 이름</th></tr></thead><tbody>${steps}</tbody></table></div></div>
    <div class="note">실행기는 아직 이 지도를 읽어 단계를 돌리지 않는다 — 점검(C20)이 기록되는 단계의 차례·자리를 코드와 맞춘다. 기록 없는 단계(고르기·형식 검사·쇼핑 전부)의 차례는 사람 글. Policy·연결부는 설계도 밖 → Versions.</div>`;
}

function plComp(el, d) {
  const b = d.blogs.find(x => x.id === PL.blog) || d.blogs[0];
  const shared = b.config_shared.length ? ` · 세 블로그 한 묶음 칸 — ${esc(b.config_shared.join("·"))} 와 같은 기록` : "";
  el.querySelector(".pl-body").innerHTML = `<nav class="tabs pl-blogs">${d.blogs.map(x => `<button type="button" class="tab${x.id === b.id ? " on" : ""}" data-b="${esc(x.id)}">${plAv(x.id)} ${esc(x.id)}</button>`).join("")}</nav>
    <div class="pl-grid"><div>${plSchedule(d, b)}</div>
      <div><div class="sec"><span class="st">Blog config revisions</span><span class="sm">config.py 이 블로그 칸이 바뀐 커밋${shared}</span></div>
      <div class="box">${plLog(b.config_log, "기록 없음")}</div></div></div>
    ${plRecipe(d, b)}
    <div class="sec" style="margin-top:20px"><span class="st">Recipe revisions</span><span class="sm">recipes/${esc(PL.recipe)}.json 이 바뀐 커밋 — 고치면 버전을 올린다(C20)</span></div>
    <div class="box">${plLog(d.recipes[PL.recipe].log, "기록 없음")}</div>`;
}

function plVers(el, d) {
  const R = Object.entries(d.recipes), order = [];
  for (const [, r] of R) r.steps.forEach((s, i) => {   // 줄 차례 — 처음 나온 레시피 차례, 다른 레시피에만 있는 단계는 그 레시피의 바로 앞 단계 뒤에
    if (order.includes(s.step)) return;
    const prev = i ? order.indexOf(r.steps[i - 1].step) : -1;
    order.splice(prev + 1, 0, s.step);
  });
  const cells = R.flatMap(([, r]) => r.steps.filter(s => s.impl)), free = cells.filter(s => !s.action).length;
  const ran = {}, plats = {};
  let unl = 0;
  for (const b of d.blogs) {
    for (const [l, c] of Object.entries(b.recipes)) ran[l] = (ran[l] || 0) + c;
    for (const [p, c] of Object.entries(b.platforms)) plats[p] = (plats[p] || 0) + c;
    unl += b.unlabeled;
  }
  const met = (k, v, s) => `<div class="met"><div class="k">${k}</div><div class="v mono">${v}</div><div class="s">${s}</div></div>`;
  const cell = (r, name) => {
    const s = r.steps.find(x => x.step === name);
    if (!s) return '<td class="l sm">—</td>';
    const sw = (s.swap || []).map(w => `<div class="sm">${esc(w.when)} → ${w.impl ? `<span class="mono" title="${esc(w.impl)}">${esc(w.impl.split(":")[1])}</span>` : "없음"}${w.blogs.length ? ` (${esc(w.blogs.join("·"))})` : ""}</div>`).join("");
    return `<td class="l">${s.impl ? `<span class="mono" title="${esc(s.impl)}">${esc(s.impl.split(":")[1])}</span>` : '<span class="sm">기본 길엔 없음</span>'}
      <div>${s.action ? `<span class="chip ok">${esc(s.action)}</span>` : s.impl ? '<span class="chip">릴리스 없음</span>' : ""}</div>${sw}</td>`;
  };
  const matrix = `<div class="scroll"><table class="pl-mx"><thead><tr><th class="l">단계</th>${R.map(([n, r]) => `<th class="l">${esc(n)}<div class="sm mono">${esc(r.label.split("#")[0])}</div></th>`).join("")}</tr></thead>
    <tbody>${order.map(st => `<tr><td class="l"><b>${esc(st)}</b></td>${R.map(([, r]) => cell(r, st)).join("")}</tr>`).join("")}</tbody></table></div>`;
  const last = log => log[0] ? `<span class="mono">${esc(log[0].sha)}</span> <span class="sm">${esc(log[0].at.slice(5, 10))} ${esc(log[0].keys.join(" "))}</span>` : '<span class="sm">기록 없음</span>';
  const rel = `<div class="scroll"><table><thead><tr><th class="l">종류</th><th class="l">이름</th><th class="l">버전 · 해시</th><th class="l">마지막 커밋</th><th>최근 ${d.days}일 작업</th></tr></thead><tbody>
    ${d.actions.map(a => `<tr><td class="l">액션</td><td class="l mono">${esc(a.name)}</td><td class="l mono">${a.versions.map(([v, h]) => `${esc(v)} · ${esc(h)}${v === a.latest ? " (최신)" : ""}`).join("<br>")}</td><td class="l">${last(a.log)}</td><td class="sm">회차 기록 전</td></tr>`).join("")}
    ${R.map(([n, r]) => `<tr><td class="l">레시피</td><td class="l mono">${esc(n)}</td><td class="l mono">${esc(r.label)}</td><td class="l">${last(r.log)}</td><td class="mono">${ran[r.label] || 0}</td></tr>`).join("")}
    </tbody></table></div>${Object.keys(ran).some(l => !R.some(([, r]) => r.label === l)) ? `<div class="pl-plan sm">옛 표지로 돈 작업 — ${Object.entries(ran).filter(([l]) => !R.some(([, r]) => r.label === l)).map(([l, c]) => `<span class="mono">${esc(l)}</span> ${c}건`).join(" · ")}</div>` : ""}
    ${unl ? `<div class="pl-plan sm">표지 기록 전 작업 ${unl}건 — 레시피 표지는 NBLOG-617 배포 뒤 회차부터</div>` : ""}`;
  const files = `<details class="ffold"><summary>연결부 파일 ${d.platform.files.length}개</summary><div class="pl-plan mono sm">${d.platform.files.map(esc).join("<br>")}</div></details>`;
  const pl = Object.entries(plats).sort((a, b) => b[1] - a[1]);
  const pol = d.policy.always.map(p => `<tr><td class="l"><b>${esc(p.rule)}</b>${p.note ? `<div class="sm">${esc(p.note)}</div>` : ""}</td><td class="l">${p.at.map(r => `<span class="mono">${esc(r.split(":")[1])}</span> <span class="sm mono">${esc(r.split(":")[0])}</span>`).join("<br>")}</td></tr>`).join("");
  el.querySelector(".pl-body").innerHTML = `<div class="mets">${met("액션 · 레시피", `${d.actions.length} · ${R.length}`, `낸 액션 ${esc(d.actions.map(a => a.name).join(" · "))} · 레시피 ${esc(R.map(([n]) => n).join(" · "))}`)}
      ${met("릴리스 없는 단계", free, `레시피 단계 ${cells.length}개 중 — 코드 안(액션 추출 전)`)}
      ${met("연결부", esc(d.platform.now), `파일 ${d.platform.files.length}개 · 최근 ${d.days}일 회차 값 ${pl.length}가지`)}
      ${met("Policy", "버전 없음", `항상 강제 ${d.policy.always.length}개 · 자리만 기록`)}</div>
    <div class="sec"><span class="st">Action × Recipe</span><span class="sm">칸 = 그 레시피 단계의 자리 · 낸 액션이면 버전 · 블로그 설정이 바꿔 끼우는 자리와 그 블로그</span></div>
    <div class="box">${matrix}</div>
    <div class="sec"><span class="st">Releases</span><span class="sm">낸 버전 — 액션은 actions/RELEASES.json(C12), 레시피는 이름@버전#파일 해시(C20)</span></div>
    <div class="box">${rel}</div>
    <div class="pl-grid"><div><div class="sec"><span class="st">Platform</span><span class="sm">연결부 해시 <span class="mono">${esc(d.platform.now)}</span> · 회차 시작 때 고정해 회차 줄에</span></div>
      <div class="box"><div class="pl-plan sm">최근 ${d.days}일 회차 — ${pl.length ? pl.map(([p, c]) => `<span class="mono">${esc(p)}</span> ${c}회${p === d.platform.now ? " (지금)" : ""}`).join(" · ") : "연결부 값 기록 전(NBLOG-617 배포 뒤 회차부터)"}</div>${files}${plLog(d.platform.log, "기록 없음")}</div></div>
      <div><div class="sec"><span class="st">Policy</span><span class="sm">${esc(d.policy.about || "")}</span></div>
      <div class="box"><div class="scroll"><table><tbody>${pol}</tbody></table></div></div></div></div>
    <div class="note">올리기·고정은 HUB 가 아니라 git PR(레시피 파일 + 점검 C20). HUB 는 보여 주기만.</div>`;
}

async function plMount(comp, vers) {
  let d;
  try { d = await (await fetch("data/pipeline.json", {cache: "no-store"})).json(); } catch (e) { d = null; }
  const head = (t, s) => `<div class="sec"><span class="st">${t}</span><span class="sm">${s} · ${d ? at(d.generated_at, "확인") : "자료 없음"}</span></div>`;
  comp.innerHTML = head("Composition", "레시피 = 칸 종류마다 단계 순서와 실제 자리 · 블로그 설정이 바꿔 끼우는 자리 · 바꾸기는 git PR") + '<div class="pl-body"></div>';
  vers.innerHTML = head("Versions", "액션 버전 = 액션 코드를 얼린 릴리스 · 연결부는 해시로 따로 · 올리기·고정은 git PR") + '<div class="pl-body"></div>';
  if (!d || !Array.isArray(d.blogs)) {
    for (const el of [comp, vers]) el.querySelector(".pl-body").innerHTML = '<div class="box"><div class="empty-li">data/pipeline.json 없음 — dashboard/pipeline.py</div></div>';
    return;
  }
  plComp(comp, d);
  plVers(vers, d);
  comp.querySelector(".pl-body").addEventListener("click", e => {   // 새로 그린 몸통에만 — 5분마다 다시 그려도 처리기가 안 쌓임(Codex 618)
    const t = e.target.closest("[data-b],[data-r]");
    if (!t) return;
    if (t.dataset.b) { PL.blog = t.dataset.b; PL.recipe = ""; } else PL.recipe = t.dataset.r;
    plComp(comp, d);
  });
}
