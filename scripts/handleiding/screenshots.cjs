/**
 * Maakt de screenshots voor de handleiding (public/handleiding/*.jpg) met genummerde rode kaders om de knoppen die in de
 * uitleg genoemd worden. De nummers horen bij de stappen in het bijschrift (`images` in src/lib/manual.ts).
 *
 * Gebruik (lokaal, met Playwright geïnstalleerd):
 *   1. Lege database "ims_handleiding", `npx prisma migrate deploy`, `SEED_DEMO=true npm run db:seed`,
 *      `npx tsx scripts/handleiding/demo-data.ts` (alleen verzonnen voorbeeldgegevens).
 *   2. `npm run build` en de app starten op die database in de lokale modus met LOCAL_USER_NAME="QHSE-coördinator".
 *   3. `node scripts/handleiding/screenshots.cjs http://127.0.0.1:3000`
 * Nooit maken op een database met echte gegevens: de repository is openbaar.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- los Node-script, Playwright staat niet in package.json */
const { chromium } = require("playwright");
const path = require("node:path");

const BASE = process.argv[2] || "http://127.0.0.1:3000";
const OUT = path.join(__dirname, "../../public/handleiding");
const ONLY = process.argv[3]; // optioneel: één screenshot opnieuw maken

/**
 * name: bestandsnaam; url: pad (of functie die het pad zoekt); region: "main" (standaard), "page" (met menu) of een selector;
 * width: breedte van het venster (standaard 1280); maxHeight: afkappen; marks: [nummer, selector of {text, role}] voor de kaders.
 */
const SHOTS = [
  {
    name: "dashboard",
    url: "/",
    region: "page",
    maxHeight: 820,
    marks: [
      [1, "aside nav >> text=Mijn werk"],
      [2, "aside input[type=search], aside input[name=q]"],
    ],
  },
  {
    name: "knoppen-pagina",
    url: "/acties",
    maxHeight: 300,
    marks: [
      [1, "button[title='Terug naar de vorige pagina'], a[title='Terug naar de vorige pagina']"],
      [2, "parent:button:has-text('Afdrukken / PDF')"],
      [3, ".tabs"],
    ],
  },
  {
    name: "filters",
    url: "/acties",
    region: "div.print\\:hidden:has(> button[aria-expanded])",
    maxHeight: 400,
    marks: [
      [1, "div.print\\:hidden:has(> button[aria-expanded]) > div button >> nth=0"],
      [2, { role: "button", name: "Filteren" }],
    ],
  },
  { name: "mijn-werk", url: "/mijn-werk", maxHeight: 760 },
  { name: "normen", url: "/normen", maxHeight: 760 },
  { name: "audit-ready", url: "/normen/matrix", maxHeight: 760 },
  { name: "proces", url: async (p) => firstLink(p, "/processen", /^\/processen\/[^/?]+$/), maxHeight: 900, marks: [[1, { role: "link", name: "Bewerken" }]] },
  { name: "documenten", url: "/documenten", maxHeight: 560 },
  { name: "risicos", url: "/risicos", maxHeight: 900 },
  {
    name: "risico-herbeoordelen",
    url: async (p) => firstLink(p, "/risicos", /^\/risicos\/c[^/?]+$/),
    maxHeight: 760,
    marks: [[1, { role: "link", name: /Wijzigen of herbeoordelen/ }]],
  },
  { name: "doelstellingen", url: "/doelstellingen", maxHeight: 900 },
  {
    name: "doelstelling-beoordelen",
    url: async (p) => firstLink(p, "/doelstellingen", /^\/doelstellingen\/c[^/?]+$/),
    maxHeight: 900,
    marks: [
      [1, "aside select[name=status]"],
      [2, "aside input[name=currentValue]"],
      [3, "aside [contenteditable]"],
      [4, { role: "button", name: "Beoordeling vastleggen" }],
      [5, { role: "link", name: /^✎ Wijzigen$/ }],
    ],
  },
  {
    name: "smart-overzicht",
    url: "/doelstellingen?weergave=smart",
    region: "div.card:has(table[data-export-name='SMART-overzicht'])",
    width: 1700,
    maxHeight: 640,
  },
  { name: "audits", url: "/audits", maxHeight: 760 },
  { name: "auditprogramma", url: "/audits/cyclus", maxHeight: 1100, marks: [[1, { role: "link", name: "Planning voorstellen" }]] },
  { name: "auditprogramma-tijdlijn", url: "/audits/cyclus", region: "section.card:has(a:has-text('Per onderdeel / locatie'))", maxHeight: 700 },
  { name: "wetgeving", url: "/wetgeving", maxHeight: 820 },
  {
    name: "wetgeving-toetsen",
    url: async (p) => firstLink(p, "/wetgeving?toetsing=verlopen", /^\/wetgeving\/c[^/?]+$/),
    region: "#toetsing",
    maxHeight: 900,
    marks: [
      [1, "#toetsing input[name=date]"],
      [2, "#toetsing select[name=status], #toetsing fieldset"],
      [3, "#toetsing [contenteditable]"],
      [4, "#toetsing button[type=submit]"],
    ],
  },
  { name: "milieuaspecten", url: "/milieuaspecten", maxHeight: 820 },
  { name: "co2", url: "/co2", maxHeight: 1080 },
  { name: "meldingen", url: "/meldingen", maxHeight: 820 },
  {
    name: "melding-nieuw",
    url: "/meldingen",
    before: (p) => p.locator("summary", { hasText: "Melding doen" }).click(),
    region: "details:has(summary:has-text('Melding doen'))",
    maxHeight: 900,
    marks: [
      [1, "details [name=type]"],
      [2, "details [name=title]"],
      [3, "details [contenteditable] >> nth=0"],
      [4, "details [contenteditable] >> nth=1"],
      [5, "details button[type=submit]"],
    ],
  },
  { name: "leveranciers", url: "/leveranciers", maxHeight: 820 },
  { name: "acties", url: "/acties", maxHeight: 900, marks: [[1, "tbody input[type=checkbox] >> nth=0"]] },
  {
    name: "actie-afwerken",
    url: async (p) => firstLink(p, "/acties", /^\/acties\/c[^/?]+$/),
    maxHeight: 700,
    marks: [
      [1, { role: "button", name: "Start uitvoering" }],
      [2, { role: "button", name: "Gereed melden" }],
      [3, { role: "link", name: /^✎ Wijzigen$/ }],
    ],
  },
  { name: "directiebeoordeling", url: "/directiebeoordeling", maxHeight: 640, marks: [[1, { role: "link", name: /Nieuwe directiebeoordeling/ }]] },
  { name: "stamgegevens", url: "/beheer", maxHeight: 760 },
];

async function firstLink(page, listUrl, re) {
  await page.goto(BASE + listUrl, { waitUntil: "networkidle" });
  const hrefs = await page.$$eval("main a[href]", (as) => as.map((a) => a.getAttribute("href")));
  const href = hrefs.find((h) => h && re.test(h));
  if (!href) throw new Error(`Geen link ${re} op ${listUrl}`);
  return href;
}

function locate(page, target) {
  if (typeof target === "string" && target.startsWith("parent:")) return page.locator(target.slice(7)).first().locator("xpath=..");
  if (typeof target === "string") return page.locator(target).first();
  return page.getByRole(target.role, { name: target.name }).first();
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
  for (const shot of SHOTS) {
    if (ONLY && shot.name !== ONLY) continue;
    const url = typeof shot.url === "function" ? await shot.url(page) : shot.url;
    const vw = shot.width ?? 1280; // breder venster voor brede tabellen
    await page.setViewportSize({ width: vw, height: 860 });
    await page.goto(BASE + url, { waitUntil: "networkidle" });
    await page.addStyleTag({ content: "nextjs-portal{display:none!important} *{transition:none!important;animation:none!important}" });
    // Meldingen die niets met de uitleg te maken hebben (bijv. back-up) weglaten.
    await page.evaluate(() => document.querySelectorAll("main div[role=alert]").forEach((el) => /back-up/.test(el.textContent ?? "") && el.remove()));
    if (shot.before) await shot.before(page);
    await page.waitForTimeout(300);
    for (const [n, target] of shot.marks ?? []) {
      const loc = locate(page, target);
      if (!(await loc.count())) {
        console.warn(`  ${shot.name}: kader ${n} niet gevonden`);
        continue;
      }
      await loc.evaluate((el, n) => {
        const r = el.getBoundingClientRect();
        const box = document.createElement("div");
        box.style.cssText = `position:absolute;z-index:9999;pointer-events:none;border:3px solid #e30613;border-radius:8px;left:${r.left + scrollX - 5}px;top:${r.top + scrollY - 5}px;width:${r.width + 10}px;height:${r.height + 10}px;box-shadow:0 0 0 3px rgba(255,255,255,.8)`;
        const badge = document.createElement("div");
        badge.textContent = String(n);
        badge.style.cssText = `position:absolute;z-index:10000;pointer-events:none;left:${r.left + scrollX - 16}px;top:${r.top + scrollY - 16}px;width:24px;height:24px;border-radius:50%;background:#e30613;color:#fff;font:700 14px/24px system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px #fff`;
        document.body.append(box, badge);
      }, n);
    }
    let clip;
    if (shot.region === "page") clip = { x: 0, y: 0, width: vw, height: shot.maxHeight ?? 860 };
    else {
      const el = page.locator(shot.region ?? "main").first();
      const b = await el.boundingBox();
      const sy = await page.evaluate(() => scrollY);
      clip = {
        x: Math.max(0, b.x - 12),
        y: Math.max(0, b.y + sy - 12),
        width: Math.min(b.width + 24, vw - Math.max(0, b.x - 12)),
        height: Math.min(b.height + 24, shot.maxHeight ?? 900),
      };
    }
    await page.screenshot({ path: path.join(OUT, `${shot.name}.jpg`), type: "jpeg", quality: 82, fullPage: true, clip });
    console.log(`✓ ${shot.name}`);
  }
  await browser.close();
})();
