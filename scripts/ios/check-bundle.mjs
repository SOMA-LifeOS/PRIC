import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = "ios/App/App";
const config = JSON.parse(readFileSync(join(root, "capacitor.config.json"), "utf8"));
assert.equal(config.appId, "com.yeonsik.pricetracker");
assert.equal(config.appName, "PRIC");
assert.ok(!config.server?.url, "PRIC must launch the bundled export");
const web = join(root, "public");
const html = readFileSync(join(web, "index.html"), "utf8");
const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(match => match[1]);
assert.ok(scripts.length > 0);
for (const script of scripts) {
  assert.ok(script.startsWith("/_next/"), "Use CAPACITOR_BUILD=true for a root-relative mobile bundle");
  assert.ok(existsSync(join(web, script)), "Missing " + script);
}
const code = scripts.map(path => readFileSync(join(web, path), "utf8")).join("\n");
assert.ok(code.includes("/functions/v1/soma-pric/v1/"), "Missing the public PRIC API");
assert.ok(code.includes("SOMA 로그인"));
assert.doesNotMatch(code, /(?:SUPABASE_SERVICE_ROLE|sb_secret_)/);
console.log("PRIC bundle verified", config.appId, scripts.length, "scripts");
