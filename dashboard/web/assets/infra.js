// Infra (OPS-657·659·660) — data/infra.json(infra.py). 기기(kind host) 디스크·가동 + files.example.com 공유 폴더 + 흩어진 외부 API 사용량·한도. 기준은 각 서비스 관리 화면.
const lv = (u, l) => !l || u == null ? "" : u / l >= .9 ? "bad" : u / l >= .7 ? "warn" : "";
const num = v => v == null ? "—" : Number(v).toLocaleString();
const amt = (v, unit) => unit === "$" ? "$" + num(v) : num(v) + (unit === "%" ? "%" : "");

function render(d) {
  const bad = d.checks.filter(c => c.level !== "ok"), hosts = d.services.filter(s => s.kind === "host");
  $("sub").textContent = `기기 ${hosts.length}대 · 외부 서비스 ${d.services.length - hosts.length}곳` + (bad.length ? ` · 확인 필요 ${bad.length}` : " · 모두 한도 안");
  $("at").textContent = at(d.generated_at, "확인") + " · 70% 노랑 · 90% 빨강";
  $("errors").innerHTML = d.services.filter(s => s.error).map(s => `<div class="err">${esc(s.name)} 조회 실패 — ${esc(s.error)}</div>`).join("");
  $("hosts").innerHTML = `<table><thead><tr><th class="l">기기</th><th>디스크 사용</th><th class="l"></th><th class="l">남음 · 가동 · 부하</th></tr></thead><tbody>${
    hosts.map(s => {
      const r = s.rows[0], c = r ? lv(r.used, r.limit) : "", p = r ? Math.min(100, Math.round(r.used / r.limit * 100)) : 0;
      return `<tr><td class="l"><b>${ext(s.console, s.name)}</b><div class="dim">${esc(s.used_by)}</div></td>${r
        ? `<td class="mono ${c === "bad" ? "down" : ""}" style="white-space:nowrap">${num(r.used)} / ${num(r.limit)} GB</td><td class="l"><div class="pbar"><i class="${c}" style="width:${p}%"></i></div></td><td class="l dim">${esc(r.note)}</td>`
        : `<td colspan="3" class="l"><span class="chip warn">조회 실패</span></td>`}</tr>`;
    }).join("")}</tbody></table>`;
  $("shares").innerHTML = shares(d.shares);
  $("usage").innerHTML = table(d.services.filter(s => s.kind !== "host"));
}

// 읽기 전용 — 이 화면에서 켜고 끄지 않는다(OPS-660). 링크는 files.example.com 첫 화면과 같은 정보.
function shares(list) {
  if (!Array.isArray(list)) return `<div class="err">공유 목록 조회 실패</div>`;
  if (!list.length) return `<table><tbody><tr><td class="l dim">공유 중인 폴더 없음</td></tr></tbody></table>`;
  return `<table><thead><tr><th class="l">폴더</th><th>켠 시각</th><th class="l"></th></tr></thead><tbody>${
    list.map(x => `<tr><td class="l mono">${ext(x.url, x.path)}</td><td class="mono">${esc(at(x.since, ""))}</td><td class="l">${x.ok ? "" : `<span class="chip warn">대상 없음</span>`}</td></tr>`).join("")
  }</tbody></table>`;
}

function table(list) {
  return `<table><thead><tr><th class="l">서비스</th><th class="l">항목</th><th>사용 / 한도</th><th class="l"></th><th>초기화</th><th class="l">메모</th></tr></thead><tbody>${
    list.map(s => s.rows.map((r, i) => {
      const c = lv(r.used, r.limit), p = r.limit && r.used != null ? Math.min(100, Math.round(r.used / r.limit * 100)) : 0;
      return `<tr>${i ? "<td></td>" : `<td class="l"><b>${ext(s.console, s.name)}</b><div class="dim">${esc(s.used_by)}</div>${s.status ? `<span class="chip ${s.status === "ACTIVE_HEALTHY" ? "ok" : "bad"}">${esc(s.status)}</span>` : ""}</td>`}
        <td class="l">${esc(r.label)}</td>
        <td class="mono ${c === "bad" ? "down" : ""}">${amt(r.used, r.unit)}${r.limit ? " / " + amt(r.limit, r.unit) : ""}${r.unit && !["$", "%"].includes(r.unit) ? " " + esc(r.unit) : ""}</td>
        <td class="l">${r.limit ? `<div class="pbar"><i class="${c}" style="width:${p}%"></i></div>` : ""}</td>
        <td class="mono">${r.reset ? at(r.reset, "") : "—"}</td>
        <td class="l dim">${esc(r.note)}</td></tr>`;
    }).join("") || `<tr><td class="l"><b>${ext(s.console, s.name)}</b></td><td class="l dim" colspan="5">자료 없음</td></tr>`).join("")
  }</tbody></table>`;
}

let sig = null;
async function load(force) {
  if (document.hidden && !force) return;
  try {
    const r = await fetch("data/infra.json", {cache: "no-cache", signal: AbortSignal.timeout(10000)});
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json();
    if (d.generated_at === sig && !force) return;
    sig = d.generated_at;
    render(d);
  } catch (e) {
    console.error(e);
    $("errors").innerHTML = `<div class="err">불러오기 실패 — ${esc(e.message || e)}</div>`;
  }
  showMain();
}
load(true);
setInterval(() => load(false), 60000);   // 5분 빌드가 다시 만든다
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(false); });
$("refresh").onclick = () => load(true);
