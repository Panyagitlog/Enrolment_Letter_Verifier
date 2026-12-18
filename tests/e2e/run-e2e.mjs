// End-to-end smoke test: launches the Electron app with Playwright, uses the native-dialog test hooks
// (ELV_E2E=1) to load a FICTIONAL master CSV and the three real sample letters, runs verification and checks the results page.
// Requires a display (use xvfb-run on Linux CI). Run with: npm run e2e
import { _electron as electron } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCsv } from "../helpers/make-excel.mjs";
import { FICTIONAL } from "../helpers/fictional.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const work = fs.mkdtempSync(path.join(os.tmpdir(), "elv-e2e-"));
const excelPath = path.join(work, "master.csv");
const outDir = path.join(work, "out");
fs.writeFileSync(excelPath, buildCsv(FICTIONAL));
fs.mkdirSync(outDir, { recursive: true });
const pdfs = ["DMCFSJU27399", "DMCFSJU27400", "DMCFSJU27401"].map((n) => path.join(root, "tests/fixtures/real", `${n}.pdf`));
const shots = process.env.ELV_E2E_SHOTS || path.join(work, "shots");
fs.mkdirSync(shots, { recursive: true });

const app = await electron.launch({
  args: ["--no-sandbox", root], // --no-sandbox only because CI containers run as root; the app itself keeps sandbox:true
  env: { ...process.env, ELV_E2E: "1", ELV_E2E_EXCEL: excelPath, ELV_E2E_PDFS: pdfs.join("|"), ELV_E2E_OUT: outDir, NODE_OPTIONS: "" },
  timeout: 90000,
});
const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); };
try {
  const page = await app.firstWindow({ timeout: 60000 });
  const consoleErrors = [];
  page.on("pageerror", (e) => consoleErrors.push(String(e.message || e)));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  await page.getByRole("heading", { name: "Welcome Back", exact: true }).waitFor({ timeout: 30000 });
  check(await page.getByRole("heading", { name: "Verify Documents", exact: true }).count() === 0, "unauthenticated users cannot access the workspace");
  check(await page.evaluate(() => typeof window.elv === "object" && typeof window.elv.pickExcel === "function"), "preload bridge exposes window.elv");
  check(await page.evaluate(() => window.require === undefined && typeof process === "undefined"), "renderer has no Node integration");
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const fits = await page.locator(".cyber-form-wrapper").evaluate((card) => {
      const bounds = card.getBoundingClientRect();
      return bounds.width <= window.innerWidth && document.documentElement.scrollWidth <= window.innerWidth;
    });
    check(fits, `login page fits viewport at ${width}px`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: path.join(shots, "01-start.png") });
  const hasAuthCredentials = !!(process.env.ELV_E2E_EMAIL && process.env.ELV_E2E_PASSWORD);
  if (!hasAuthCredentials) {
    check(true, "login gate is shown (set ELV_E2E_EMAIL and ELV_E2E_PASSWORD to run authenticated workflow checks)");
  } else {
    await page.getByLabel("Email").fill(process.env.ELV_E2E_EMAIL);
    await page.getByLabel("Password").fill(process.env.ELV_E2E_PASSWORD);
    await page.getByRole("button", { name: "Secure Sign In" }).click();
    await page.getByRole("button", { name: "Open Lot Checker" }).click({timeout:30000});
    await page.getByRole("heading", { name: "Verify Documents", exact: true }).waitFor({ timeout: 30000 });
    const getStarted = page.getByRole("button", { name: "Get started" });
    if (await getStarted.count()) await getStarted.click(); // dismiss the first-run guide

    await page.getByRole("button", { name: /Choose Excel \/ CSV/ }).click();
    await page.waitForSelector("text=Student records", { timeout: 30000 });
    check(true, "master CSV imported (Student records card shown)");

    await page.getByRole("button", { name: /Add PDF files/ }).click();
    await page.waitForTimeout(1500);
    const runBtn = page.locator("button", { hasText: /^(Start|Run)/ }).first();
    if (!(await runBtn.count())) {
      const labels = await page.locator("button").allInnerTexts();
      throw new Error("Start button not found. Buttons: " + JSON.stringify(labels));
    }
    await runBtn.click();
    await page.waitForSelector("text=View results & export reports", { timeout: 600000 });
    check(true, "verification run completed");
    await page.screenshot({ path: path.join(shots, "02-run-complete.png") });

    await page.getByRole("button", { name: /View results & export reports/ }).click();
    await page.waitForTimeout(800);
    const body = await page.locator("body").innerText();
    check(/DMCFSJU27399/.test(body) && /DMCFSJU27400/.test(body) && /DMCFSJU27401/.test(body), "results list shows all three enrolment numbers");
    check(!/\b\d{12}\b/.test(body), "no unmasked 12-digit Aadhaar number appears on the results page");
    await page.screenshot({ path: path.join(shots, "03-results.png") });

    const pages = [
    ["Verify Documents", "Verify Documents"],
    ["Results & Reports", "Results & Reports"],
    ["Settings", "Settings"],
    ["About", "About"],
  ];
    for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [label, heading] of pages) {
      await page.getByRole("button", { name: label }).click();
      await page.getByRole("heading", { name: heading, exact: true }).waitFor();
      const fits = await page.evaluate(() => {
        const root = document.querySelector(".app");
        return root.scrollWidth <= window.innerWidth && document.documentElement.scrollWidth <= window.innerWidth;
      });
      check(fits, `${heading} has no viewport overflow at ${width}px`);
    }
  }

    await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Results & Reports" }).click();
  await page.getByRole("button", { name: /Save documents & reports/ }).click();
  const saveDialog = page.getByRole("dialog", { name: "Save documents & reports" });
  await saveDialog.waitFor();
  check(await saveDialog.count() === 1, "save dialog opens with an accessible name");
  await page.keyboard.press("Escape");
  await saveDialog.waitFor({ state: "detached" });
  const focusRestored = await page.evaluate(() => document.activeElement?.textContent?.includes("Save documents & reports"));
  check(focusRestored, "Escape closes the dialog and restores focus");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Settings" }).click();
  const motionOff = await page.locator(".page").evaluate((element) => {
    const style = window.getComputedStyle(element);
    return style.animationName === "none" && style.transitionDuration === "0s";
  });
  check(motionOff, "reduced-motion preference disables page animation and transitions");

    const sidebar = page.locator(".sidebar");
  const collapseButton = page.locator(".side-foot > .nav");
  const collapsed = await sidebar.evaluate((element) => element.classList.contains("collapsed"));
  if (collapsed) await collapseButton.click();
  const expandedNav = await page.locator(".sidebar nav .nav").evaluateAll((buttons) => buttons.every((button) => {
    const label = button.querySelector("span");
    const icon = button.querySelector("svg");
    const labelStyle = window.getComputedStyle(label);
    const iconStyle = window.getComputedStyle(icon);
    const bounds = icon.getBoundingClientRect();
    return labelStyle.visibility === "visible" && Number(labelStyle.opacity) > 0.9
      && labelStyle.color !== "rgba(0, 0, 0, 0)"
      && iconStyle.visibility === "visible" && Number(iconStyle.opacity) > 0.9
      && iconStyle.stroke !== "none" && bounds.width >= 16 && bounds.height >= 16;
  }));
  check(expandedNav, "sidebar labels and icons are visible with explicit high-contrast colors");
  await collapseButton.click();
  const collapsedIconState = await sidebar.evaluate((element) => ({
    collapsed: element.classList.contains("collapsed"),
    icons: [...element.querySelectorAll("nav .nav svg")].map((icon) => {
      const style = window.getComputedStyle(icon);
      const bounds = icon.getBoundingClientRect();
      return { visibility: style.visibility, opacity: style.opacity, stroke: style.stroke, width: bounds.width, height: bounds.height };
    }),
  }));
  check(collapsedIconState.collapsed && collapsedIconState.icons.every((icon) => icon.visibility === "visible" && Number(icon.opacity) > 0.9 && icon.stroke !== "none" && icon.width >= 16 && icon.height >= 16), `sidebar icons remain visible when labels are collapsed (${JSON.stringify(collapsedIconState)})`);
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("heading", { name: "Welcome Back", exact: true }).waitFor();
    check(await page.getByRole("heading", { name: "Verify Documents", exact: true }).count() === 0, "sign-out returns to the login gate");
  }
  check(consoleErrors.length === 0, `no browser console or renderer errors (${consoleErrors.length})`);
} catch (e) {
  failures.push(String(e.message || e));
  console.log("FAIL  " + (e.message || e));
} finally {
  await app.close();
  fs.rmSync(work, { recursive: true, force: true });
}
console.log(failures.length ? `E2E FAILED (${failures.length})` : "E2E PASSED");
process.exit(failures.length ? 1 : 0);
