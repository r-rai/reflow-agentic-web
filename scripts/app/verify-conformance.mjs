// Lightweight HTTP/CORS/Spec conformance verifier for the 3 live Reflow origins.
// Usage: node scripts/app/verify-conformance.mjs [hostUrl] [ergonomicsUrl] [lexiconUrl]
const hostUrl = (process.argv[2] || "https://reflow-host-a25.pages.dev").replace(/\/+$/, "");
const ergUrl = (process.argv[3] || "https://reflow-ergonomics-9gm.pages.dev").replace(/\/+$/, "");
const lexUrl = (process.argv[4] || "https://reflow-lexicon-d6r.pages.dev").replace(/\/+$/, "");

async function checkFile(url, expectJson = true) {
  const res = await fetch(url, {
    headers: { Origin: "https://caller.example" },
  });
  const acao = res.headers.get("access-control-allow-origin") || "";
  if (res.status !== 200) {
    throw new Error(`${url} -> HTTP ${res.status}`);
  }
  if (acao !== "*" && acao !== "https://caller.example") {
    throw new Error(`${url} missing CORS ACAO (got "${acao}")`);
  }
  const body = expectJson ? await res.json() : await res.text();
  console.log(`PASS 200 ACAO=${acao} ${url}`);
  return body;
}

async function checkOrigin(baseUrl) {
  const manifest = await checkFile(`${baseUrl}/agent-manifest.json`, true);
  await checkFile(`${baseUrl}/links.json`, true);
  for (const net of manifest.networks || []) {
    const netUrl = new URL(net.hocon, `${baseUrl}/`).toString();
    const netJson = await checkFile(netUrl, true);
    const names = new Set((netJson.tools || []).map((t) => t.name));
    if (!names.has(net.front_man)) {
      throw new Error(`${netUrl}: front_man "${net.front_man}" missing from tools`);
    }
  }
}

async function main() {
  for (const origin of [hostUrl, ergUrl, lexUrl]) {
    await checkOrigin(origin);
  }

  // Verify Spec §4 BYOK proxy fails closed (401) with missing key
  for (const route of [
    "/api/byok/minimax/v1/chat/completions",
    "/api/byok/gemini/v1beta/openai/chat/completions",
  ]) {
    const res = await fetch(`${hostUrl}${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "probe", messages: [] }),
    });
    if (res.status !== 401) {
      throw new Error(`${hostUrl}${route} without key returned HTTP ${res.status} (expected 401)`);
    }
    console.log(`PASS 401 (no key rejected) ${hostUrl}${route}`);
  }

  // Verify live Federal Register proxy endpoint
  const fr = await checkFile(`${hostUrl}/api/fedreg-body?doc=2026-25756`, true);
  if (!fr.paragraphs || fr.paragraphs.length < 1) {
    throw new Error(`${hostUrl}/api/fedreg-body returned zero paragraphs`);
  }
  console.log(`PASS fedreg-body paragraphs=${fr.paragraphs.length}`);
  console.log("ALL 3-ORIGIN CHECKS PASSED");
}

main().catch((err) => {
  console.error("FAIL:", err.message || err);
  process.exit(1);
});
