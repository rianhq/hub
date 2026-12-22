// ingest-worker — 공개 수신함. 폰·외부 기기가 VPN 없이 JSON 을 넣어 두면 서버가 cron 으로 가져가고 지운다.
//   POST   /n  (Bearer SEND_SECRET, 아무 JSON)   → 원문 그대로 보관. 파싱은 서버가 한다(형식이 바뀌어도 다시 읽을 수 있게)
//   GET    /n  (Bearer PULL_SECRET)              → 쌓인 것 [{k, recv, body}]
//   DELETE /n?k=a,b (Bearer PULL_SECRET)         → 가져간 것 지움
// 보내는 쪽 토큰(SEND)이 새도 넣기만 되고 읽기·지우기는 안 된다. 오래 못 가져가도 30일 뒤 KV 가 지운다.
const TTL = 30 * 86400;
const auth = (req, s) => !!s && req.headers.get("Authorization") === `Bearer ${s}`;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname !== "/n") return new Response("not found", { status: 404 });
    if (req.method === "POST") {
      if (!auth(req, env.SEND_SECRET)) return new Response("forbidden", { status: 403 });
      const body = (await req.text()).slice(0, 4000);
      const k = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
      await env.BOX.put(k, JSON.stringify({ recv: new Date().toISOString(), body }), { expirationTtl: TTL });
      return new Response("ok");
    }
    if (!auth(req, env.PULL_SECRET)) return new Response("forbidden", { status: 403 });
    if (req.method === "GET") {
      const { keys } = await env.BOX.list({ limit: 200 });
      const out = await Promise.all(keys.map(async ({ name }) => ({ k: name, ...JSON.parse((await env.BOX.get(name)) || "{}") })));
      return Response.json(out.filter(x => x.body !== undefined));
    }
    if (req.method === "DELETE") {
      const ks = (url.searchParams.get("k") || "").split(",").filter(Boolean).slice(0, 200);
      await Promise.all(ks.map(k => env.BOX.delete(k)));
      return new Response(String(ks.length));
    }
    return new Response("method not allowed", { status: 405 });
  },
};
