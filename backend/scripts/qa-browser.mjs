import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";

export async function browse(port, password) {
  assert(Number.isInteger(port) && port > 1024 && port <= 65535);
  const origin = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({
    executablePath: execFileSync("which", ["chromium"], { encoding: "utf8" }).trim(),
    chromiumSandbox: true,
    args: ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, serviceWorkers: "block" });
    page.setDefaultTimeout(20000);
    const faults = [];
    let authenticated = false;
    await page.route("**/*", route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    page.on("pageerror", () => faults.push("JS"));
    page.on("console", msg => {
      if (/echarts|invalid dom|container.*null/i.test(msg.text()) && ["error","warning"].includes(msg.type()))
        faults.push("ECharts");
    });
    page.on("requestfailed", req => {
      if (req.failure()?.errorText !== "net::ERR_ABORTED") faults.push("rede");
    });
    page.on("response", res => {
      if (!authenticated && res.status() === 401 && res.url().endsWith("/auth/session")) return;
      if (res.status() >= 300 && res.status() !== 304) faults.push(res.status());
    });
    // Observe a legenda realmente desenhada pelo ECharts no canvas do espectro.
    await page.addInitScript(() => {
      const proto = CanvasRenderingContext2D.prototype;
      const paths = new WeakMap();
      for (const method of ["moveTo", "lineTo", "stroke"]) {
        const original = proto[method];
        proto[method] = function (...args) {
          const result = original.apply(this, args);
          if (!this.canvas.closest(".wifi-analysis-panel")) return result;
          if (method === "moveTo") paths.set(this, [args]);
          const points = paths.get(this);
          if (method === "lineTo") points?.push(args);
          if (method === "stroke" && points?.length >= 15) {
            const [x, y] = points[0];
            const [end, bottom] = points.at(-1);
            const [mid, peak] = points[Math.floor(points.length / 2)];
            if (x < mid && mid < end && Math.abs(y - bottom) < 3 && peak < y - 20)
              this.canvas.dataset.curve = "true";
          }
          return result;
        };
      }
      const draw = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (...args) {
        const result = draw.apply(this, args);
        if (/canal 11.*-53 dBm/.test(args[0])) this.canvas.dataset.survey = "11";
        return result;
      };
    });
    await page.goto(origin + "/analytics/");
    await page.fill("#username", "admin");
    await page.fill("#password", password);
    authenticated = true;
    await page.click(".auth-submit");
    const card = page.locator('.stat-card-devices[aria-label*="100"]');
    await card.waitFor();
    await page.reload();
    await card.waitFor();
    const colors = [];
    for (const theme of ["gacs", "netbox"]) {
      await page.locator(".theme-picker button").filter({ hasText: new RegExp(theme, "i") }).click();
      const shell = page.locator(".app-shell.theme-" + theme);
      colors.push(await shell.evaluate(el => getComputedStyle(el).backgroundColor));
    }
    assert.notEqual(...colors);
    console.log("OK navegador sessão recarregada, dashboard=100, cores", ...colors);
    await card.click();
    const sn = "cpe-demo-001";
    await page.fill(".cpe-search input", sn);
    await page.click(".cpe-search button");
    await page.locator(".cpe-name-link", { hasText: sn }).click();
    await page.locator(".cpe-identity h1", { hasText: sn }).waitFor();
    await page.locator('[role=tab][aria-selected=true]', { hasText: "Resumo" }).waitFor();
    await page.getByRole("tab", { name: "CPU e telemetria" }).click();
    await page.locator(".cpe-workspace canvas").first().waitFor();
    await page.getByRole("tab", { name: "Histórico", exact: true }).click();
    await page.locator(".cpe-cpu-panel article strong", { hasText: "first_seen" }).waitFor();
    await page.getByRole("tab", { name: "Wi-Fi Analyzer" }).click();
    await page.waitForURL("**/#/cpe/cpe-demo-001/wifi-analysis*");
    await page.locator('.wifi-analysis-panel canvas[data-survey="11"]').waitFor();
    await page.locator('.wifi-analysis-panel canvas[data-curve="true"]').waitFor();
    assert.equal(await page.locator(".error-banner:visible").count(), 0);
    await page.getByRole("button", {name: "Sair", exact: true}).first().click();
    await page.locator("#username").waitFor();
    assert.deepEqual(faults, []);
    console.log("OK ficha", sn, "CPU, ECharts canal=11 sinal=-53, logout, falhas=0");
  } finally {
    await browser.close();
  }
}
