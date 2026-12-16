// Fotografa todas as telas do menu (computador) e todas as abas (celular), com dados de exemplo.
// uso: node teste/visual.mjs <pasta> [usuários do computador] [usuários do celular]
import { chromium } from "playwright";
import fs from "fs";
const BASE = "http://localhost:5199/mock.html", U = n => `00000000-0000-4000-a000-${String(n).padStart(12, "0")}`;
const out = process.argv[2] || "/tmp/vis"; fs.mkdirSync(out, { recursive: true });
const desk = (process.argv[3] ?? "7").split(",").filter(Boolean), mob = (process.argv[4] ?? "").split(",").filter(Boolean);
const b = await chromium.launch(); let falhas = 0;
const abre = async (n, v) => { const p = await b.newPage(v); const e = []; p.on("pageerror", x => e.push(x.message)); p.on("dialog", d => d.dismiss()); await p.goto(BASE + "?uid=" + U(n)); return [p, e]; };
for (const n of desk) {
  const [p, e] = await abre(n, { viewport: { width: 1440, height: 900 } });
  await p.waitForSelector(".side-rolar .it", { state: "attached" });
  const tot = await p.$$eval(".side-rolar .it", l => l.length);
  for (let i = 0; i < tot; i++) {
    const nome = await p.$$eval(".side-rolar .it", (l, i) => { l[i].click(); return l[i].closest(".grupo").dataset.g + "-" + (l[i].querySelector(".it-l") || l[i]).textContent; }, i);
    await p.waitForTimeout(250);
    const larg = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (larg > 1) console.log("PASSA DA LARGURA", nome, larg);
    await p.screenshot({ path: `${out}/d${n}-${String(i).padStart(2, "0")}-${nome.replace(/[^\p{L}\d]+/gu, "_").slice(0, 50)}.jpg`, type: "jpeg", quality: 70 });
    if (e.length) { falhas++; console.log("ERRO", n, nome, e.splice(0).slice(0, 2)); }
  }
  console.log("computador", n, tot); await p.close();
}
for (const n of mob) {
  const [p, e] = await abre(n, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try { await p.waitForSelector(".mv-tabs button", { timeout: 6000 }); } catch { console.log("sem app", n); await p.close(); continue; }
  const temMenu = await p.locator(".mv-tabs button", { hasText: "Menu" }).count();
  if (temMenu) await p.locator(".mv-tabs button", { hasText: "Menu" }).click();
  if (temMenu) await p.screenshot({ path: `${out}/m${n}-menu.jpg`, type: "jpeg", quality: 75 });
  const abas = temMenu ? await p.$$eval(".mv-menu-g button", l => l.map(x => x.textContent)) : await p.$$eval(".mv-tabs button", l => l.map(x => x.textContent));
  for (let i = 0; i < abas.length; i++) {
    if (temMenu) { if (!await p.locator(".mv-menu").count()) await p.locator(".mv-tabs button", { hasText: "Menu" }).click(); await p.locator(".mv-menu-g button").nth(i).click(); } else await p.locator(".mv-tabs button").nth(i).click();
    await p.waitForTimeout(300);
    const larg = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (larg > 1) console.log("PASSA DA LARGURA", n, abas[i], larg);
    await p.screenshot({ path: `${out}/m${n}-${i}.jpg`, type: "jpeg", quality: 75 });
    if (e.length) { falhas++; console.log("ERRO", n, abas[i], e.splice(0).slice(0, 2)); }
  }
  console.log("celular", n, abas.join(" | ")); await p.close();
}
await b.close(); process.exit(falhas ? 1 : 0);
