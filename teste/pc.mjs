// uso: node teste/pc.mjs <pasta> <uid> "Item do menu,Outro"
import { chromium } from "playwright"; import fs from "fs";
const [, , out, n, itens] = process.argv; fs.mkdirSync(out, { recursive: true }); const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const e = []; p.on("pageerror", x => e.push(x.message));
await p.goto("http://localhost:5199/mock.html?uid=00000000-0000-4000-a000-" + n.padStart(12, "0")); await p.waitForSelector(".side-rolar .it", { state: "attached" });
for (const t of itens.split(",")) { await p.$$eval(".side-rolar .it", (l, t) => l.find(x => x.textContent.includes(t)).click(), t); await p.waitForTimeout(900); await p.screenshot({ path: `${out}/${n}-${t.replace(/\W+/g, "_")}.png`, fullPage: true }); console.log(t, e.splice(0), await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)); }
const q = await b.newPage({ viewport: { width: 1280, height: 800 } }); q.on("pageerror", x => console.log("ERRO loja", x.message)); await q.goto("http://localhost:5198/mock.html?loja&k=x"); await q.waitForTimeout(800); await q.screenshot({ path: out + "/loja1.png" });
await q.click("text=Visitas realizadas"); await q.fill(".ap-vr input", "exemplo"); await q.waitForTimeout(900); await q.screenshot({ path: out + "/loja2.png" }); await q.click("text=Assumir atendimento >> nth=0"); await q.waitForTimeout(300); await q.screenshot({ path: out + "/loja3.png" }); await b.close();
