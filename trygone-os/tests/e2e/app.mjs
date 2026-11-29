// Browser end-to-end test of a running app. Creates throwaway users on
// resend.dev test addresses and organizations, and deletes everything it
// created at the end. Needs Microsoft Edge or Chrome installed.
//
//   pnpm build && pnpm start            (in another terminal)
//   E2E_ALLOW_WRITES=1 pnpm test:e2e [appUrl] [outDir]
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { chromium } from "playwright-core";

// These tests WRITE to the Supabase project in .env.local (and clean up).
// Use a separate test project. To run anyway: set E2E_ALLOW_WRITES=1.
if (process.env.E2E_ALLOW_WRITES !== "1") {
  console.error("Refusing to run: this writes to the Supabase project in .env.local.\nSet E2E_ALLOW_WRITES=1 to continue.");
  process.exit(1);
}

const dir = path.join(import.meta.dirname, "..", "..");
const [appUrl = "http://localhost:3000", outDir = path.join(dir, "test-results")] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const require = createRequire(path.join(dir, "package.json"));
const { createClient } = require("@supabase/supabase-js");
const env = Object.fromEntries(
  readFileSync(path.join(dir, ".env.local"), "utf8")
    .split(/\r?\n/)
    .map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*)$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].trim().replace(/\s+#.*$/, "").replace(/^"|"$/g, "")]),
);
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const run = randomBytes(3).toString("hex");
const password = `T3st-${randomBytes(9).toString("base64url")}`;
const email = (who) => `delivered+tge2e-${run}-${who}@resend.dev`;
const PEOPLE = {
  owner: { email: email("owner"), name: "Olivia Owner" },
  employee: { email: email("employee"), name: "Ethan Employee" },
  orgadmin: { email: email("admin"), name: "Adam Admin" },
  client: { email: email("client"), name: "Clara Client" },
  staff: { email: email("superadmin"), name: "Sana Superadmin" },
};
const slug = `tge2e-${run}`;
const orgName = `E2E Test ${run}`;
const base = `/o/${slug}`;

const results = [];
const problems = []; // console errors, page crashes, 5xx responses
let current = "setup";

function record(status, name, detail = "") {
  results.push({ status, name, detail });
  console.log(`${status}  ${name}${detail ? `  — ${detail}` : ""}`);
}

const browser = await chromium.launch({ channel: process.env.E2E_BROWSER ?? "msedge", headless: true });
const startedAt = new Date().toISOString();
const sessions = {};

async function session(who) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    baseURL: appUrl,
    acceptDownloads: true,
    timezoneId: "Asia/Karachi",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => problems.push({ who, step: current, kind: "crash", text: e.message.slice(0, 300) }));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push({ who, step: current, kind: "console", text: m.text().slice(0, 300) });
  });
  page.on("response", (r) => {
    if (r.status() >= 500) problems.push({ who, step: current, kind: `http ${r.status()}`, text: r.url().slice(0, 200) });
  });
  page.on("dialog", (d) => d.accept());
  sessions[who] = page;
  return page;
}

async function step(who, name, fn) {
  current = name;
  try {
    await fn(sessions[who]);
    record("PASS", name);
    return true;
  } catch (e) {
    const file = path.join(outDir, `fail-${results.length}.png`);
    await sessions[who]?.screenshot({ path: file }).catch(() => {});
    record("FAIL", name, `${e.message.split("\n").slice(0, 3).join(" ").slice(0, 400)} [${path.basename(file)}]`);
    await sessions[who]?.keyboard.press("Escape").catch(() => {});
    return false;
  }
}

const expect = (condition, message) => {
  if (!condition) throw new Error(message);
};
const send = (page) => page.getByRole("button", { name: "Send", exact: true }).click();
const visible = async (page, text) => {
  await page.getByText(text, { exact: false }).filter({ visible: true }).first().waitFor();
};
const bodyText = (page) => page.locator("body").innerText();
const settle = async (page) => {
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
};
const timings = [];
async function open(page, url) {
  const started = Date.now();
  await page.goto(url, { timeout: 60000 });
  // Pages stream: wait until the loading placeholders are gone.
  await page.locator('[data-slot="skeleton"]').first().waitFor({ state: "detached", timeout: 60000 }).catch(() => {});
  timings.push({ url: url.replace(/tge2e-[0-9a-f]+/, "org"), ms: Date.now() - started });
  await settle(page);
}
const dialog = (page) => page.getByRole("dialog");

/** Works for a native <select> and for a shadcn/base-ui select. */
async function choose(page, control, optionText) {
  const tag = await control.evaluate((el) => el.tagName);
  if (tag === "SELECT") {
    const value = await control.evaluate(
      (el, text) => [...el.options].find((o) => o.textContent.trim().includes(text))?.value,
      optionText,
    );
    expect(value !== undefined, `no option containing "${optionText}"`);
    await control.selectOption(value);
  } else {
    await control.click();
    await page.getByRole("option").filter({ hasText: optionText }).first().click();
  }
}

async function login(page, who) {
  await open(page, "/login");
  await page.locator("#email").fill(PEOPLE[who].email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  await settle(page);
}

async function createUser(who) {
  const { data, error } = await admin.auth.admin.createUser({
    email: PEOPLE[who].email,
    password,
    email_confirm: true,
    user_metadata: { full_name: PEOPLE[who].name },
  });
  if (error) throw new Error(error.message);
  PEOPLE[who].id = data.user.id;
}

const fixtureFile = path.join(outDir, "sample.txt");
writeFileSync(fixtureFile, "TryGone OS end-to-end attachment\n");

const links = {};

try {
  await createUser("owner");
  await createUser("employee");
  await createUser("orgadmin");
  await session("owner");

  // ── Owner: organization ───────────────────────────────────────────────
  await step("owner", "auth: owner signs in", (p) => login(p, "owner"));
  await step("owner", "access: there is no public sign-up", async (p) => {
    await open(p, "/onboarding");
    await visible(p, "No organization yet");
    expect((await p.locator("#slug").count()) === 0, "the create form is offered to a normal user");
    const visitor = await browser.newPage({ baseURL: appUrl });
    const response = await visitor.goto("/signup");
    await visitor.getByText(/not found|could not be found|find that/i).first().waitFor();
    await visitor.close();
    expect(response.status() < 500, "signup page errored");
  });
  {
    const { error } = await admin.from("platform_admins").insert({ user_id: PEOPLE.owner.id, note: `e2e ${run}` });
    if (error) throw new Error(error.message);
  }
  await step("owner", "onboarding: create organization", async (p) => {
    await open(p, "/onboarding");
    await p.locator("#name").fill(orgName);
    await p.locator("#slug").fill(slug);
    await p.getByRole("button", { name: /create/i }).last().click();
    await p.waitForURL(`**${base}`, { timeout: 30000 });
    await visible(p, orgName);
  });
  await admin.from("platform_admins").delete().eq("user_id", PEOPLE.owner.id);
  await step("owner", "settings: time zone comes from the browser", async (p) => {
    await open(p, `${base}/hr`);
    await visible(p, "Asia/Karachi");
  });

  await step("owner", "projects: create a private project", async (p) => {
    await open(p, `${base}/projects`);
    await p.getByRole("button", { name: "New project" }).click();
    await dialog(p).locator("#p-name").fill("Website Redesign");
    await dialog(p).locator("#p-key").fill("WEB");
    await dialog(p).getByRole("button", { name: "Create project" }).click();
    await p.waitForURL("**/projects/WEB/access");
    await visible(p, "Add by role");
  });

  await step("owner", "projects: quick-add a task on the board", async (p) => {
    await open(p, `${base}/projects/WEB`);
    const input = p.getByRole("textbox", { name: "Add a task to To do" });
    await input.fill("Design the landing page");
    await input.press("Enter");
    await visible(p, "Design the landing page");
    await visible(p, "WEB-1");
  });

  await step("owner", "projects: new task dialog", async (p) => {
    await p.getByRole("button", { name: "New task" }).click();
    await dialog(p).locator("#t-title").fill("Fix the login bug");
    await choose(p, dialog(p).locator("#t-type"), "Bug");
    await choose(p, dialog(p).locator("#t-priority"), "High");
    await dialog(p).locator("#t-due").fill("2027-01-15");
    await dialog(p).getByRole("button", { name: "Create task" }).click();
    await visible(p, "Fix the login bug");
  });

  await step("owner", "board: drag a task to In progress", async (p) => {
    const card = p.locator("li[draggable=true]").filter({ hasText: "Design the landing page" });
    const column = p.getByRole("region", { name: "In progress" });
    await card.dragTo(column);
    await column.getByText("Design the landing page").waitFor();
    await p.reload();
    await settle(p);
    await p.getByRole("region", { name: "In progress" }).getByText("Design the landing page").waitFor();
  });

  await step("owner", "task: edit title and description", async (p) => {
    await open(p, `${base}/projects/WEB/tasks/1`);
    await p.getByRole("button", { name: "Edit", exact: true }).click();
    await p.getByRole("textbox", { name: "Description" }).fill("Hero, pricing and footer.");
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await p.getByRole("button", { name: "Edit", exact: true }).waitFor();
    await visible(p, "Hero, pricing and footer.");
  });

  await step("owner", "task: change priority", async (p) => {
    await choose(p, p.locator("#d-priority"), "Urgent");
    await visible(p, "changed the priority");
  });

  await step("owner", "task: assign myself", async (p) => {
    await p.getByRole("checkbox", { name: PEOPLE.owner.name }).check();
    await visible(p, `assigned ${PEOPLE.owner.name}`);
  });

  await step("owner", "task: subtask", async (p) => {
    await p.getByRole("textbox", { name: "New subtask" }).fill("Write the copy");
    await p.getByRole("button", { name: "Add", exact: true }).click();
    await p.getByRole("link", { name: /Write the copy/ }).waitFor();
  });

  await step("owner", "board: subtasks sit inside their parent", async (p) => {
    await open(p, `${base}/projects/WEB`);
    expect((await p.locator("li[draggable=true]").filter({ hasText: "Write the copy" }).count()) === 1, "no parent card");
    await p.getByText("Subtasks 0/1").click();
    await p.getByRole("link", { name: /Write the copy/ }).waitFor();
    await open(p, `${base}/projects/WEB/tasks/1`);
  });

  await step("owner", "task: internal note and client comment", async (p) => {
    await p.getByRole("textbox", { name: "Comment" }).fill("Internal note from the owner");
    await p.getByRole("button", { name: "Add internal note" }).click();
    await visible(p, "Internal note from the owner");
    await p.getByRole("checkbox", { name: "Show this comment to clients" }).check();
    await p.getByRole("textbox", { name: "Comment" }).fill("Update for the customer");
    await p.getByRole("button", { name: "Comment", exact: true }).click();
    await visible(p, "Update for the customer");
    await visible(p, "Clients can see this");
  });

  await step("owner", "labels: create on a task and filter the board", async (p) => {
    await p.getByRole("button", { name: "New label" }).click();
    await dialog(p).getByLabel("Name").fill("Marketing");
    await dialog(p).getByRole("button", { name: "Add label" }).click();
    await p.getByRole("checkbox", { name: "Marketing" }).waitFor();
    await open(p, `${base}/projects/WEB`);
    await choose(p, p.getByLabel("Filter by label"), "Marketing");
    await p.getByRole("link", { name: "Design the landing page" }).waitFor();
    expect((await p.getByRole("link", { name: "Fix the login bug" }).count()) === 0, "filter did nothing");
  });

  await step("owner", "sprints: create, start, plan and complete", async (p) => {
    await open(p, `${base}/projects/WEB/sprints`);
    await p.getByRole("button", { name: "New sprint" }).click();
    await dialog(p).getByLabel("Name").fill("Sprint 1");
    await dialog(p).getByLabel("Starts").fill("2027-01-04");
    await dialog(p).getByLabel("Ends").fill("2027-01-15");
    await dialog(p).getByRole("button", { name: "Create sprint" }).click();
    await p.getByRole("button", { name: "Start" }).click();
    await visible(p, "active");
    await open(p, `${base}/projects/WEB/tasks/1`);
    await choose(p, p.locator("#d-sprint"), "Sprint 1");
    await visible(p, "updated the task");
    await open(p, `${base}/projects/WEB/sprints`);
    await visible(p, "0 of 1 tasks done");
    await p.getByRole("button", { name: "Complete" }).click();
    await dialog(p).getByRole("button", { name: "Complete sprint" }).click();
    await visible(p, "No tasks yet");
    await open(p, `${base}/projects/WEB/tasks/1`);
  });

  await step("owner", "files: attach to a task and download", async (p) => {
    await p.locator('input[type="file"][aria-label="Attach files"]').setInputFiles(fixtureFile);
    await visible(p, "sample.txt");
    const download = p.waitForEvent("download");
    await p.getByRole("button", { name: "Download sample.txt" }).click();
    const file = await download;
    expect((await file.path()) !== null, "nothing downloaded");
  });

  await step("owner", "projects: list view and my tasks", async (p) => {
    await open(p, `${base}/projects/WEB/list`);
    await visible(p, "Design the landing page");
    await open(p, `${base}/tasks`);
    await visible(p, "Design the landing page");
  });

  // ── Invitations ───────────────────────────────────────────────────────
  async function invite(p, who, role, project) {
    await open(p, `${base}/people`);
    await p.locator("#invite-emails").fill(PEOPLE[who].email);
    await choose(p, p.locator("#invite-role"), role);
    if (project) await p.getByRole("checkbox", { name: /Website Redesign/ }).check();
    await p.getByRole("button", { name: /Send invitations|Create invite links/ }).click();
    const box = p.getByRole("textbox", { name: `Invitation link for ${PEOPLE[who].email}` }).first();
    await box.waitFor({ timeout: 30000 });
    links[who] = new URL(await box.inputValue()).pathname;
    await visible(p, "invitation emailed");
  }
  await step("owner", "invite: employee (existing account) is emailed", (p) => invite(p, "employee", "Employee", false));
  await step("owner", "invite: administrator", (p) => invite(p, "orgadmin", "Administrator", false));
  await step("owner", "invite: client into the project", (p) => invite(p, "client", "Client", true));

  async function accept(who) {
    await session(who);
    await step(who, `invite: ${who} signs in from the link and accepts`, async (p) => {
      expect(links[who], "no invitation link");
      await open(p, links[who]);
      await p.getByRole("link", { name: "Sign in to accept" }).click();
      await p.locator("#email").fill(PEOPLE[who].email);
      await p.locator("#password").fill(password);
      await p.getByRole("button", { name: "Sign in", exact: true }).click();
      await p.getByRole("button", { name: `Join ${orgName}` }).click();
      await p.waitForURL(`**${base}`, { timeout: 30000 });
    });
  }
  await accept("employee");
  await accept("orgadmin");

  await session("client");
  await step("client", "invite: new client creates an account from the link", async (p) => {
    expect(links.client, "no invitation link");
    await open(p, links.client);
    await p.locator("#fullName").fill(PEOPLE.client.name);
    await p.locator("#password").fill(password);
    await p.getByRole("button", { name: "Create account" }).click();
    await visible(p, "We sent a link to");
  });
  await step("client", "invite: client confirms, signs in and joins", async (p) => {
    // Stand in for clicking the emailed confirmation link.
    const { data } = await admin.from("profiles").select("id").eq("email", PEOPLE.client.email).single();
    PEOPLE.client.id = data.id;
    const { error } = await admin.auth.admin.updateUserById(data.id, { email_confirm: true });
    if (error) throw new Error(error.message);
    await open(p, `/login?next=${links.client}`);
    await p.locator("#email").fill(PEOPLE.client.email);
    await p.locator("#password").fill(password);
    await p.getByRole("button", { name: "Sign in", exact: true }).click();
    await p.getByRole("button", { name: `Join ${orgName}` }).click();
    await p.waitForURL(`**${base}`, { timeout: 30000 });
    await visible(p, "Website Redesign");
  });

  await step("owner", "invite: a used link is refused", async (p) => {
    const visitor = await browser.newPage({ baseURL: appUrl });
    await visitor.goto(links.employee);
    await visitor.getByText("Invitation unavailable").waitFor();
    await visitor.close();
    await p.reload();
  });

  await step("owner", "projects: add the employee to the project", async (p) => {
    await open(p, `${base}/projects/WEB/access`);
    await p.getByRole("checkbox", { name: new RegExp(PEOPLE.employee.name) }).check();
    await p.getByRole("button", { name: /^Add 1/ }).click();
    await p.getByRole("table").getByText(PEOPLE.employee.name).waitFor();
  });

  await step("owner", "task: assign the employee", async (p) => {
    await open(p, `${base}/projects/WEB/tasks/1`);
    await p.getByRole("checkbox", { name: PEOPLE.employee.name }).check();
    await visible(p, `assigned ${PEOPLE.employee.name}`);
  });

  // ── Client privacy ────────────────────────────────────────────────────
  const internalNames = [PEOPLE.owner.name, PEOPLE.employee.name, PEOPLE.orgadmin.name];
  const internalEmails = [PEOPLE.owner.email, PEOPLE.employee.email, PEOPLE.orgadmin.email];
  async function noInternalPeople(p, where) {
    expect(!new URL(p.url()).pathname.startsWith("/login"), "the client is not signed in");
    await visible(p, orgName);
    const text = await bodyText(p);
    const leaked = [...internalNames, ...internalEmails].filter((x) => text.includes(x));
    expect(!leaked.length, `${where} shows ${leaked.join(", ")}`);
  }
  for (const [label, url] of [
    ["dashboard", base],
    ["board", `${base}/projects/WEB`],
    ["list", `${base}/projects/WEB/list`],
    ["task", `${base}/projects/WEB/tasks/1`],
  ]) {
    await step("client", `privacy: client ${label} shows no staff`, async (p) => {
      await open(p, url);
      await noInternalPeople(p, label);
    });
  }
  await step("client", "client: sees progress of the work", async (p) => {
    await open(p, `${base}/projects/WEB`);
    await visible(p, "Design the landing page");
    await visible(p, "Progress");
  });
  await step("client", "client: cannot open organization pages", async (p) => {
    for (const url of ["people", "teams", "hr", "settings", "settings/roles", "projects/WEB/access", "projects/WEB/settings"]) {
      await open(p, `${base}/${url}`);
      const text = await bodyText(p);
      expect(/could not be found|can.t find|find that|not found/i.test(text), `${url} did not show "not found"`);
    }
  });
  await step("client", "privacy: client reads client comments only", async (p) => {
    await open(p, `${base}/projects/WEB/tasks/1`);
    await visible(p, "Update for the customer");
    expect(!(await bodyText(p)).includes("Internal note from the owner"), "internal note is visible");
  });
  await step("client", "client: comments on a task", async (p) => {
    await open(p, `${base}/projects/WEB/tasks/1`);
    await p.getByRole("textbox", { name: "Comment" }).fill("Looks great, thank you");
    await p.getByRole("button", { name: "Comment", exact: true }).click();
    await visible(p, "Looks great, thank you");
  });
  await step("client", "client: writes in the project discussion", async (p) => {
    await open(p, `${base}/projects/WEB/discussion`);
    await p.getByRole("textbox", { name: "Message" }).fill("Hello team, client here");
    await send(p);
    await visible(p, "Hello team, client here");
  });
  await step("owner", "discussion: team chat is separate", async (p) => {
    await open(p, `${base}/projects/WEB/discussion`);
    await visible(p, "Only your team can read this.");
    expect(!(await bodyText(p)).includes("Hello team, client here"), "client message in the team thread");
    await p.getByRole("textbox", { name: "Message" }).fill("Team-only planning");
    await send(p);
    await visible(p, "Team-only planning");
  });
  await step("owner", "discussion: owner reads and replies", async (p) => {
    await open(p, `${base}/projects/WEB/discussion?tab=client`);
    await visible(p, "Hello team, client here");
    await p.getByRole("textbox", { name: "Message" }).fill("Welcome aboard");
    await send(p);
    await visible(p, "Welcome aboard");
  });
  await step("client", "privacy: client discussion shows no staff", async (p) => {
    await open(p, `${base}/projects/WEB/discussion`);
    await visible(p, "Welcome aboard");
    expect(!(await bodyText(p)).includes("Team-only planning"), "team chat is visible to the client");
    await noInternalPeople(p, "discussion");
  });
  await step("client", "privacy: client messages and notifications show no staff", async (p) => {
    await open(p, `${base}/messages`);
    await noInternalPeople(p, "messages");
    await p.getByRole("button", { name: /^Notifications/ }).click();
    await p.waitForTimeout(1500);
    await noInternalPeople(p, "notifications");
    await p.keyboard.press("Escape");
  });

  // ── Search ────────────────────────────────────────────────────────────
  async function find(p, query) {
    await open(p, base);
    await p.getByRole("button", { name: /Search/ }).first().click();
    await dialog(p).getByRole("textbox", { name: "Search" }).fill(query);
    await dialog(p).getByRole("listitem").first().or(dialog(p).getByText("Nothing found.")).waitFor();
    const text = await dialog(p).innerText();
    return text;
  }
  await step("owner", "search: task number, project and person", async (p) => {
    expect((await find(p, "WEB-1")).includes("Design the landing page"), "task number not found");
    await p.keyboard.press("Escape");
    expect((await find(p, "Redesign")).includes("Website Redesign"), "project not found");
    await p.keyboard.press("Escape");
    expect((await find(p, "Ethan")).includes(PEOPLE.employee.email), "person not found");
    await p.keyboard.press("Escape");
  });
  await step("client", "search: client finds no staff or internal text", async (p) => {
    for (const query of ["Ethan", "planning"]) {
      expect((await find(p, query)).includes("Nothing found."), `client found something for ${query}`);
      await p.keyboard.press("Escape");
    }
    expect((await find(p, "landing")).includes("Design the landing page"), "own task not found");
    await p.keyboard.press("Escape");
  });

  // ── Messages ──────────────────────────────────────────────────────────
  await step("owner", "messages: create a channel and post a file", async (p) => {
    await open(p, `${base}/messages`);
    await p.getByRole("button", { name: "Channel" }).click();
    await dialog(p).getByLabel("Name").fill("announcements");
    await dialog(p).getByRole("button", { name: "Create channel" }).click();
    await p.waitForURL("**/messages/*-*");
    await p.getByRole("textbox", { name: "Message" }).fill("First announcement");
    await p.locator('input[type="file"][aria-label="Attach files"]').setInputFiles(fixtureFile);
    await send(p);
    await visible(p, "First announcement");
    await visible(p, "sample.txt");
  });
  await step("employee", "messages: join the channel and reply", async (p) => {
    await open(p, `${base}/messages`);
    await p.getByRole("link", { name: "announcements" }).click();
    await p.getByRole("button", { name: "Join channel" }).click();
    await p.getByRole("textbox", { name: "Message" }).fill("Got it");
    await send(p);
    await visible(p, "Got it");
  });
  await step("owner", "messages: direct message", async (p) => {
    await open(p, `${base}/messages`);
    await p.getByRole("button", { name: "Message", exact: true }).click();
    await choose(p, dialog(p).getByLabel("Person"), PEOPLE.employee.name);
    await dialog(p).getByRole("button", { name: "Open conversation" }).click();
    await p.waitForURL("**/messages/*-*");
    await p.getByRole("textbox", { name: "Message" }).fill("Can we talk?");
    await send(p);
    await visible(p, "Can we talk?");
  });
  await step("employee", "messages: reads the direct message", async (p) => {
    await open(p, `${base}/messages`);
    await p.getByRole("link", { name: new RegExp(PEOPLE.owner.name) }).click();
    await visible(p, "Can we talk?");
  });
  await step("owner", "messages: group", async (p) => {
    await open(p, `${base}/messages`);
    await p.getByRole("button", { name: "Group" }).click();
    await dialog(p).getByLabel("Group name").fill("Launch crew");
    await dialog(p).getByRole("checkbox", { name: PEOPLE.employee.name }).check();
    await dialog(p).getByRole("button", { name: "Create group" }).click();
    await visible(p, "Launch crew");
  });
  await step("owner", "messages: clients are not offered for direct messages", async (p) => {
    await open(p, `${base}/messages`);
    await p.getByRole("button", { name: "Message", exact: true }).click();
    await dialog(p).getByLabel("Person").click();
    await p.getByRole("option").first().waitFor();
    const text = (await p.getByRole("option").allInnerTexts()).join(" | ");
    await p.keyboard.press("Escape");
    await p.keyboard.press("Escape");
    expect(!text.includes(PEOPLE.client.name), `the client is offered: ${text}`);
  });

  await step("owner", "ui: no browser-native dropdowns remain", async (p) => {
    const native = [];
    for (const url of ["/projects/WEB", "/projects/WEB/tasks/1", "/projects/WEB/access", "/projects/WEB/settings", "/people", "/messages"]) {
      await open(p, base + url);
      if (await p.locator("select:visible").count()) native.push(url);
    }
    expect(!native.length, native.join(", "));
  });

  // ── Teams and roles ───────────────────────────────────────────────────
  await step("owner", "teams: department and team", async (p) => {
    await open(p, `${base}/teams`);
    await p.getByRole("button", { name: "New department" }).click();
    await dialog(p).getByLabel("Name").fill("Engineering");
    await dialog(p).getByRole("button", { name: "Save" }).click();
    await visible(p, "Engineering");
    await p.getByRole("button", { name: "New team" }).click();
    await dialog(p).getByLabel("Name", { exact: true }).fill("Platform");
    await choose(p, dialog(p).getByLabel("Department"), "Engineering");
    await dialog(p).getByRole("button", { name: "Create team" }).click();
    await p.waitForURL("**/teams/*-*");
    await p.getByRole("button", { name: "Add people" }).click();
    await dialog(p).getByRole("checkbox", { name: new RegExp(PEOPLE.employee.name) }).check();
    await dialog(p).getByRole("button", { name: "Add" }).click();
    await visible(p, PEOPLE.employee.email);
    await p.getByRole("button", { name: "Make lead" }).click();
    await visible(p, "Make member");
  });
  await step("owner", "teams: share the project with the team", async (p) => {
    await open(p, `${base}/projects/WEB/settings`);
    await choose(p, p.locator("#s-team"), "Platform");
    await p.getByRole("button", { name: "Save changes" }).click();
    await visible(p, "Project saved");
  });
  await step("owner", "roles: create, edit and delete a role", async (p) => {
    await open(p, `${base}/settings/roles`);
    await p.getByRole("button", { name: "New role" }).click();
    await dialog(p).getByLabel("Role name").fill("Team Lead");
    await dialog(p).getByRole("checkbox", { name: "Create projects" }).check();
    await dialog(p).getByRole("button", { name: "Create role" }).click();
    const row = p.locator("li").filter({ hasText: "Team Lead" }).first();
    await row.waitFor();
    await row.getByRole("button", { name: "Edit" }).click();
    await dialog(p).getByRole("checkbox", { name: "Create and edit any team" }).check();
    await dialog(p).getByRole("button", { name: "Save" }).click();
    await dialog(p).waitFor({ state: "hidden" });
    await row.getByRole("button", { name: "Delete" }).click();
    await dialog(p).getByRole("button", { name: "Delete" }).click();
    await row.waitFor({ state: "detached" });
  });

  // ── HR ────────────────────────────────────────────────────────────────
  await step("owner", "hr: add a holiday and a leave type", async (p) => {
    await open(p, `${base}/hr/settings`);
    await p.getByRole("button", { name: "Add holiday" }).click();
    await dialog(p).getByLabel("Date").fill("2027-03-23");
    await dialog(p).getByLabel("Name").fill("Pakistan Day");
    await dialog(p).getByRole("button", { name: "Add" }).click();
    await visible(p, "Pakistan Day");
    await p.getByRole("button", { name: "New type" }).click();
    await dialog(p).getByLabel("Name").fill("Study leave");
    await dialog(p).getByLabel(/Days per year/).fill("5");
    await dialog(p).getByRole("button", { name: "Save" }).click();
    await visible(p, "Study leave");
  });
  await step("employee", "hr: check in and out", async (p) => {
    await open(p, `${base}/hr`);
    await p.getByRole("button", { name: "Check in", exact: true }).click();
    await p.getByRole("button", { name: "Check out" }).click();
    await visible(p, "out ");
  });
  await step("employee", "hr: request leave (5 weekdays counted)", async (p) => {
    await p.getByRole("button", { name: "Request leave" }).click();
    await dialog(p).getByLabel("First day").fill("2027-02-01");
    await dialog(p).getByLabel(/Last day/).fill("2027-02-07");
    await dialog(p).getByRole("button", { name: "Send request" }).click();
    const row = p.getByRole("row").filter({ hasText: "1 Feb 2027" });
    await row.waitFor();
    expect((await row.innerText()).split(/\s+/).includes("5"), `days not 5: ${await row.innerText()}`);
  });
  await step("employee", "hr: leave beyond the allowance is refused", async (p) => {
    await open(p, `${base}/hr`);
    await p.getByRole("button", { name: "Request leave" }).click();
    await dialog(p).getByLabel("First day").fill("2027-03-01");
    await dialog(p).getByLabel(/Last day/).fill("2027-03-26");
    await dialog(p).getByRole("button", { name: "Send request" }).click();
    await visible(p, "Not enough leave left");
    await p.keyboard.press("Escape");
  });
  await step("owner", "hr: approve the leave", async (p) => {
    await open(p, `${base}/hr/leave`);
    await p.getByRole("button", { name: "Approve" }).first().click();
    await dialog(p).getByRole("button", { name: "Approve" }).click();
    await visible(p, "approved");
  });
  await step("owner", "hr: correct attendance", async (p) => {
    await open(p, `${base}/hr/attendance`);
    await p.getByRole("row").filter({ hasText: PEOPLE.orgadmin.name }).getByRole("button", { name: "Record" }).click();
    await dialog(p).getByLabel("Check in").fill("09:00");
    await dialog(p).getByLabel("Check out").fill("17:30");
    await dialog(p).getByRole("button", { name: "Save" }).click();
    await visible(p, "8h 30m");
  });
  await step("owner", "hr: employee details and pay record", async (p) => {
    await open(p, `${base}/hr/employees`);
    await p.getByRole("link", { name: PEOPLE.employee.name }).click();
    await p.getByRole("button", { name: "Edit details" }).click();
    await dialog(p).getByLabel("Job title").fill("Developer");
    await choose(p, dialog(p).getByLabel("Manager"), PEOPLE.owner.name);
    await dialog(p).getByRole("button", { name: "Save" }).click();
    await visible(p, "Developer");
    await p.getByRole("button", { name: "Add record" }).click();
    await dialog(p).getByLabel("Effective date").fill("2026-11-01");
    await dialog(p).getByLabel(/Pay amount/).fill("150000");
    await dialog(p).getByLabel("Currency").fill("PKR");
    await dialog(p).getByRole("button", { name: "Add record" }).click();
    await visible(p, "150,000");
  });
  await step("owner", "hr: start a performance review", async (p) => {
    await open(p, `${base}/hr/reviews`);
    await p.getByRole("button", { name: "Start a review" }).click();
    await choose(p, dialog(p).getByLabel("Employee"), PEOPLE.employee.name);
    await choose(p, dialog(p).getByLabel("Reviewer"), PEOPLE.owner.name);
    await dialog(p).getByLabel("Cycle").fill("2026-H2");
    await dialog(p).getByRole("button", { name: "Start" }).click();
    await p.waitForURL("**/hr/reviews/*-*");
    links.review = new URL(p.url()).pathname;
  });
  await step("employee", "hr: write the self review", async (p) => {
    await open(p, links.review);
    await p.getByRole("button", { name: "Write" }).click();
    await dialog(p).getByLabel("Self review").fill("Shipped the redesign.");
    await dialog(p).getByRole("button", { name: "Save" }).click();
    await visible(p, "Shipped the redesign.");
  });
  await step("owner", "hr: assess and share the review", async (p) => {
    await open(p, links.review);
    await p.getByRole("button", { name: "Start my assessment" }).click();
    await p.getByRole("button", { name: "Write" }).click();
    await dialog(p).getByLabel("Assessment").fill("Strong half.");
    await dialog(p).getByLabel(/Rating/).fill("4");
    await dialog(p).getByRole("button", { name: "Save" }).click();
    await p.getByRole("button", { name: "Share with the employee" }).click();
    await visible(p, "4 / 5");
  });
  await step("employee", "hr: employee sees the shared review", async (p) => {
    await open(p, links.review);
    await visible(p, "Strong half.");
  });
  await step("employee", "access: employee cannot open HR admin pages", async (p) => {
    for (const url of ["hr/settings", "hr/employees"]) {
      await open(p, `${base}/${url}`);
      expect(/could not be found|can.t find|find that|not found/i.test(await bodyText(p)), `${url} is open to employees`);
    }
  });

  // ── Organization administrator has full control ───────────────────────
  await step("orgadmin", "admin: can use every organization area", async (p) => {
    for (const [url, text] of [
      ["people", "Invite people"],
      ["teams", "New team"],
      ["settings/roles", "Manage roles"],
      ["settings/email", "Send test email"],
      ["hr/settings", "Leave types"],
      ["hr/employees", PEOPLE.employee.name],
      ["projects/WEB/settings", "Delete project"],
    ]) {
      await open(p, `${base}/${url}`);
      await visible(p, text);
    }
  });

  // ── Account pages, notifications, member management ───────────────────
  await step("employee", "notifications: bell lists items", async (p) => {
    await open(p, base);
    await p.getByRole("button", { name: /^Notifications/ }).click();
    await p.getByText("Mark all read").waitFor();
    await p.keyboard.press("Escape");
  });
  await step("employee", "account: profile and notification settings", async (p) => {
    await open(p, "/account");
    await visible(p, PEOPLE.employee.email);
    await open(p, "/account/notifications");
    await visible(p, "Digest email");
    await choose(p, p.locator("#digest"), "Weekly");
    await p.waitForTimeout(800);
  });
  await step("owner", "people: change a role and remove a member", async (p) => {
    await open(p, `${base}/people`);
    const row = p.getByRole("row").filter({ hasText: PEOPLE.orgadmin.email });
    await choose(p, row.getByLabel(`Role of ${PEOPLE.orgadmin.email}`), "Project manager");
    await visible(p, "Role changed");
    await row.getByRole("button", { name: "Remove" }).click();
    await dialog(p).getByRole("button", { name: "Remove" }).click();
    await visible(p, "Member removed");
    await row.waitFor({ state: "detached" });
  });
  await step("orgadmin", "people: a removed member loses access", async (p) => {
    await open(p, `${base}/projects`);
    expect(!(await bodyText(p)).includes("Website Redesign"), "still sees the project");
  });

  // ── Passwords and sign-in codes ───────────────────────────────────────
  const accountEmails = async (who) =>
    (await admin.from("email_logs").select("id", { count: "exact", head: true }).eq("to_email", PEOPLE[who].email).eq("template", "ACCOUNT_ACCESS")).count ?? 0;
  const waitForEmail = async (who, before) => {
    for (let i = 0; i < 30; i++) {
      if ((await accountEmails(who)) > before) return;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error("no email was sent");
  };
  await session("visitor");
  await step("visitor", "auth: password reset email and new password", async (p) => {
    const before = await accountEmails("employee");
    await open(p, "/forgot-password");
    await p.locator('input[type="email"]').fill(PEOPLE.employee.email);
    await p.getByRole("button").filter({ hasText: /send|reset/i }).click();
    await visible(p, "we sent it a link");
    await waitForEmail("employee", before);
    // Stand in for opening the emailed link.
    const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email: PEOPLE.employee.email });
    if (error) throw new Error(error.message);
    await open(p, `/auth/confirm?token_hash=${data.properties.hashed_token}&type=recovery&next=/account/reset-password`);
    await p.locator('input[name="password"]').fill(`${password}-new`);
    await p.locator('input[name="confirm"]').fill(`${password}-new`);
    await p.getByRole("button").filter({ hasText: /password/i }).click();
    await p.waitForURL((u) => !u.pathname.startsWith("/account/reset-password"), { timeout: 30000 });
    await p.context().clearCookies();
  });
  await step("visitor", "auth: sign in with an emailed code", async (p) => {
    const before = await accountEmails("client");
    await open(p, "/login");
    await p.getByRole("tab", { name: "Email code" }).click();
    await p.locator("#code-email").fill(PEOPLE.client.email);
    await p.getByRole("button", { name: "Email me a code" }).click();
    await p.locator("#otp").waitFor();
    await waitForEmail("client", before);
    // Stand in for reading the email: a fresh code replaces the sent one.
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: PEOPLE.client.email });
    if (error) throw new Error(error.message);
    await p.locator("#otp").fill(data.properties.email_otp);
    await p.getByRole("button", { name: "Sign in", exact: true }).click();
    await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 });
  });

  await createUser("staff");
  {
    const { error } = await admin.from("platform_admins").insert({ user_id: PEOPLE.staff.id, note: `e2e ${run}` });
    if (error) throw new Error(error.message);
  }
  await session("staff");
  await step("staff", "super admin: platform pages", async (p) => {
    await login(p, "staff");
    for (const [url, text] of [
      ["/admin", "Platform overview"],
      ["/admin/organizations", "New organization"],
      ["/admin/users", PEOPLE.owner.email],
      ["/admin/email", "Email"],
      ["/admin/errors", "Errors"],
      ["/admin/audit", "Audit log"],
    ]) {
      await open(p, url);
      await visible(p, text);
    }
  });
  await step("staff", "super admin: opens an organization without joining", async (p) => {
    await open(p, `${base}/projects/WEB`);
    await visible(p, "Design the landing page");
    await visible(p, "Super admin");
    await open(p, `${base}/people`);
    await visible(p, "Invite people");
  });
  await step("employee", "super admin: others get no platform pages", async (p) => {
    await p.context().clearCookies();
    await open(p, "/login");
    await p.locator("#email").fill(PEOPLE.employee.email);
    await p.locator("#password").fill(`${password}-new`);
    await p.getByRole("button", { name: "Sign in", exact: true }).click();
    await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 });
    await open(p, "/admin/errors");
    expect(/not found|could not be found|find that/i.test(await bodyText(p)), "admin page is open");
  });

  // ── Phone-sized screen ────────────────────────────────────────────────
  await step("owner", "mobile: no page scrolls sideways", async (p) => {
    await p.setViewportSize({ width: 390, height: 844 });
    const wide = [];
    for (const url of ["", "/projects", "/projects/WEB", "/projects/WEB/tasks/1", "/projects/WEB/sprints", "/projects/WEB/discussion", "/people", "/messages", "/hr", "/teams", "/settings/roles"]) {
      await open(p, base + url);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) wide.push(`${url || "/"} (+${over}px)`);
      await p.screenshot({ path: path.join(outDir, `mobile${(url || "/home").replaceAll("/", "-")}.png`) });
    }
    await p.setViewportSize({ width: 1440, height: 900 });
    expect(!wide.length, wide.join(", "));
  });
  await step("owner", "ui: dropdown opens and looks right", async (p) => {
    await open(p, `${base}/projects/WEB/tasks/1`);
    await p.locator("#d-priority").click();
    await p.getByRole("option").first().waitFor();
    await p.waitForTimeout(700); // let the open animation finish
    await p.screenshot({ path: path.join(outDir, "desktop-dropdown.png") });
    await p.keyboard.press("Escape");
  });

  await step("owner", "screenshots: desktop", async (p) => {
    for (const [name, url] of [["board", "/projects/WEB"], ["task", "/projects/WEB/tasks/1"], ["people", "/people"], ["hr", "/hr"], ["messages", "/messages"], ["roles", "/settings/roles"], ["dashboard", ""]]) {
      await open(p, base + url);
      await p.screenshot({ path: path.join(outDir, `desktop-${name}.png`) });
    }
  });
  await step("client", "screenshots: client", async (p) => {
    await open(p, `${base}/projects/WEB`);
    await p.screenshot({ path: path.join(outDir, "client-board.png") });
  });
} catch (e) {
  record("FAIL", "test script stopped", e.message);
} finally {
  await browser.close();
  // ── Cleanup: only what this run created ───────────────────────────────
  const left = [];
  const { data: org } = await admin.from("organizations").select("id").eq("slug", slug).maybeSingle();
  if (org) {
    const [a, b] = await Promise.all([
      admin.from("task_attachments").select("storage_path").eq("organization_id", org.id),
      admin.from("message_attachments").select("storage_path").eq("organization_id", org.id),
    ]);
    const paths = [...(a.data ?? []), ...(b.data ?? [])].map((x) => x.storage_path);
    if (paths.length) {
      const { error } = await admin.storage.from("org-files").remove(paths);
      if (error) left.push(`files: ${error.message}`);
    }
    await admin.from("email_logs").delete().eq("organization_id", org.id);
    await admin.from("email_outbox").delete().eq("organization_id", org.id);
    const { error } = await admin.from("organizations").delete().eq("id", org.id);
    if (error) left.push(`organization ${slug}: ${error.message}`);
  }
  const addresses = Object.values(PEOPLE).map((x) => x.email);
  const ids = Object.values(PEOPLE).map((x) => x.id).filter(Boolean);
  if (ids.length) await admin.from("platform_admins").delete().in("user_id", ids);
  const errors = await admin.from("app_errors").select("message, path").gte("created_at", startedAt);
  if (errors.data?.length) {
    console.log(`server errors recorded during the run: ${errors.data.length}`);
    for (const e of errors.data.slice(0, 10)) console.log(`  ${e.path}: ${e.message.slice(0, 200)}`);
    await admin.from("app_errors").delete().gte("created_at", startedAt);
  }
  await admin.from("email_logs").delete().in("to_email", addresses);
  await admin.from("email_outbox").delete().in("to_email", addresses);
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 200 });
  for (const u of users?.users ?? []) {
    if (!addresses.includes(u.email)) continue;
    const { error } = await admin.auth.admin.deleteUser(u.id);
    if (error) left.push(`user ${u.email}: ${error.message}`);
  }
  console.log(left.length ? `CLEANUP INCOMPLETE:\n${left.join("\n")}` : "cleanup: complete");
  const passed = results.filter((r) => r.status === "PASS").length;
  console.log(`\n${passed} passed, ${results.length - passed} failed`);
  const sorted = timings.map((t) => t.ms).sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  console.log(`page loads: ${sorted.length}, median ${at(0.5)} ms, 90th percentile ${at(0.9)} ms, slowest ${sorted.at(-1)} ms`);
  for (const t of [...timings].sort((a, b) => b.ms - a.ms).slice(0, 5)) console.log(`  ${t.ms} ms  ${t.url}`);
  writeFileSync(path.join(outDir, "report.json"), JSON.stringify({ run, results, problems }, null, 2));
  if (results.some((r) => r.status === "FAIL")) process.exitCode = 1;
  const unique = [...new Map(problems.map((p) => [`${p.kind}|${p.text.slice(0, 120)}`, p])).values()];
  console.log(`\nbrowser problems: ${problems.length} (${unique.length} distinct)`);
  for (const p of unique.slice(0, 25)) console.log(`- [${p.kind}] ${p.who} @ ${p.step}: ${p.text.slice(0, 220)}`);
}
