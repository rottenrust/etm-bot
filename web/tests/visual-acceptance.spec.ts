import { createHmac } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import type { Category, Member, Profile, Task, Theme } from "../src/model";

const evidenceDir = process.env.KOTIK_EVIDENCE_DIR || "test-results/screenshots";
const today = "2026-05-10";
const tomorrow = "2026-05-11";
const token = "123456:synthetic-mini-app-browser-token";
const demoMembers = [
  { chatId: 101, name: "Дина", heroId: "hero-15" },
  { chatId: 102, name: "Саша", heroId: "hero-01" },
  { chatId: 103, name: "Паша", heroId: "hero-07" },
];

function sample(id: number, text: string, deadline: string | null, deadlineTime: string | null, listId: string, more: Partial<Task> = {}): Task {
  return { id, text, deadline, deadlineTime, listId, listTitle: null, note: null, recurrence: null, reminderEnabled: false, completedAt: null, ...more };
}

const sampleTasks = [
  sample(1, "Созвон", "2026-05-09", "18:30", "general", { note: "Обсудить планы на неделю", listTitle: "Общий" }),
  sample(2, "Йога", today, "10:30", "health"),
  sample(3, "Приборка", today, "12:30", "home"),
  sample(4, "Тренировка", today, "08:00", "general", { completedAt: today + "T08:18:00+03:00", completedByChatId: 101 }),
  sample(5, "Лейка для душа", today, "19:30", "shopping", { completedAt: today + "T08:21:00+03:00", completedByChatId: 103 }),
  sample(6, "Покормить кота", tomorrow, "08:00", "home"),
];

type State = {
  tasks: Task[]; members: Member[]; self: Member; hasFamily: boolean; invited: boolean; transfer: boolean;
  inactiveLink?: boolean; taskWrites: number; lastTask?: Record<string, unknown>; lastAccept?: Record<string, unknown>;
};

async function setup(page: Page, options: { theme?: Theme; empty?: boolean; onboarding?: boolean; invite?: boolean; transfer?: boolean; noLink?: boolean; solo?: boolean } = {}) {
  const { theme = "light", empty, onboarding, invite, transfer, noLink, solo } = options;
  const initData = signedData(invite || transfer);
  const self = invite ? { chatId: 101, name: "Новый участник", heroId: null } : { ...demoMembers[0] };
  const state: State = {
    tasks: empty ? [] : structuredClone(sampleTasks), members: structuredClone(solo ? demoMembers.slice(0, 1) : demoMembers),
    self, hasFamily: !invite, invited: Boolean(invite || transfer), transfer: Boolean(transfer), taskWrites: 0, inactiveLink: noLink,
  };
  await page.clock.install({ time: new Date("2026-05-10T10:20:00Z") });
  await page.addInitScript(({ launch, showOnboarding, scheme }) => {
    sessionStorage.setItem("test-telegram-data", launch);
    sessionStorage.setItem("test-telegram-scheme", scheme);
    if (!showOnboarding) localStorage.setItem("kotik-onboarding-seen", "1");
  }, { launch: initData, showOnboarding: onboarding, scheme: theme });
  const sdk = process.env.KOTIK_TELEGRAM_SDK_PATH;
  await page.route("https://telegram.org/js/telegram-web-app.js?64", (route) => {
    if (sdk) return route.fulfill({ path: path.resolve(sdk), contentType: "application/javascript" });
    return route.fulfill({ contentType: "application/javascript", body:
      "const listeners = new Map();" +
      "window.Telegram = { WebApp: { initData: sessionStorage.getItem('test-telegram-data')," +
      "colorScheme: sessionStorage.getItem('test-telegram-scheme'), onEvent: (n,f) => listeners.set(n,f)," +
      "offEvent: (n) => listeners.delete(n), ready(){}, expand(){}, isVersionAtLeast: () => true," +
      "isVerticalSwipesEnabled: true, disableVerticalSwipes(){ this.isVerticalSwipesEnabled = false; }," +
      "enableVerticalSwipes(){ this.isVerticalSwipesEnabled = true; } } };" +
      "window.testTheme = (scheme) => { window.Telegram.WebApp.colorScheme = scheme; listeners.get('themeChanged')?.(); };",
    });
  });
  await page.route("**/api/**", (route) => mock(route, state, initData));
  const launch = new URLSearchParams({
    tgWebAppData: initData,
    tgWebAppVersion: "8.0",
    tgWebAppPlatform: "android",
    tgWebAppThemeParams: JSON.stringify({ bg_color: theme === "dark" ? "#13171d" : "#f7efe1" }),
  });
  await page.goto("/#" + launch.toString());
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  return state;
}

async function mock(route: Route, state: State, expectedInitData: string) {
  const request = route.request();
  expect(request.headers()["x-telegram-init-data"]).toBe(expectedInitData);
  const url = new URL(request.url());
  const endpoint = url.pathname;
  const method = request.method();
  const me = () => ({ user: state.self, hasFamily: state.hasFamily, hasInvite: state.invited, familyId: state.hasFamily ? "test-family" : null });
  const payload = (request.postDataJSON() ?? {}) as Record<string, unknown>;
  let response: unknown;
  let status = 200;
  if (endpoint === "/api/me") {
    if (method === "PATCH") {
      Object.assign(state.self, payload);
      Object.assign(state.members[0], payload);
    }
    response = me();
  } else if (endpoint === "/api/family/invite/preview") {
    response = { status: state.transfer ? "transfer" : "ready", inviter: demoMembers[2] };
  } else if (endpoint === "/api/family/invite/accept") {
    state.lastAccept = payload;
    Object.assign(state.self, payload.profile as Profile | undefined);
    state.hasFamily = true;
    state.members = [state.self, { ...demoMembers[2] }];
    response = { status: "success", me: me() };
  } else if (!state.hasFamily) {
    response = { error: "No family" };
    status = 403;
  } else if (endpoint === "/api/home") {
    const chosen = url.searchParams.get("date");
    const start = chosen ?? today;
    const sections = [
      { id: "overdue", date: null, tasks: state.tasks.filter((item) => item.deadline && item.deadline < today) },
      { id: start, date: start, tasks: state.tasks.filter((item) => item.deadline === start) },
      { id: "later", date: tomorrow, tasks: start === today ? state.tasks.filter((item) => item.deadline === tomorrow) : [] },
      { id: "no-deadline", date: null, tasks: state.tasks.filter((item) => item.deadline === null) },
    ];
    response = { today, selectedDate: start, hasAnyTasks: state.tasks.length > 0, sections, calendar: [] };
  } else if (endpoint === "/api/calendar") {
    const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "";
    response = { dates: state.tasks.flatMap((item) => item.deadline && item.deadline >= from && item.deadline <= to ? [item.deadline] : []) };
  } else if (endpoint === "/api/lists") {
    const categories: Category[] = [
      ["general", "Общий"], ["shopping", "Покупки"], ["home", "Дом"], ["health", "Здоровье"], ["work", "Работа"],
    ].map(([id, title]) => {
      const tasks = state.tasks.filter((item) => item.listId === id);
      return { id, title, tasks, count: tasks.filter((item) => !item.completedAt).length };
    });
    response = { categories, missingPresets: [] };
  } else if (endpoint === "/api/family") {
    response = { ownerChatId: state.members[0]?.chatId, canManageMembers: true, members: state.members };
  } else if (endpoint === "/api/family/invite") {
    response = { code: "ABC12345", miniAppLink: state.inactiveLink ? null : "https://t.me/easy_task_manager_bot?startapp=invite_ABC12345", botLink: null };
  } else if (endpoint.startsWith("/api/family/members/") && method === "DELETE") {
    state.members = state.members.filter((member) => member.chatId !== Number(endpoint.split("/").at(-1)));
    response = { ownerChatId: state.members[0]?.chatId, canManageMembers: true, members: state.members };
  } else if (endpoint.startsWith("/api/tasks/") && method === "DELETE") {
    state.taskWrites++;
    state.tasks = state.tasks.filter((item) => item.id !== Number(endpoint.split("/")[3]));
    response = { deleted: true };
  } else if (endpoint.endsWith("/complete")) {
    state.taskWrites++;
    const task = state.tasks.find((item) => item.id === Number(endpoint.split("/")[3]));
    if (task) Object.assign(task, { completedAt: today + "T13:20:00+03:00", completedByChatId: 101 });
    response = { task };
  } else if (endpoint.startsWith("/api/tasks") && ["PATCH", "POST"].includes(method)) {
    const task = method === "PATCH" ? state.tasks.find((item) => item.id === Number(endpoint.split("/")[3])) : sample(100, "", null, null, "general");
    state.lastTask = payload;
    state.taskWrites++;
    if (task) Object.assign(task, payload);
    if (task && method === "POST") state.tasks.push(task);
    response = { task };
  } else {
    response = { error: "Unexpected fixture route: " + endpoint };
    status = 404;
  }
  await route.fulfill({ json: response, status });
}

function signedData(invite?: boolean) {
  const fields = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 101, first_name: "Тест" }) });
  if (invite) fields.set("start_param", "invite_ABC12345");
  const check = [...fields.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => key + "=" + value).join("\n");
  const key = createHmac("sha256", "WebAppData").update(token).digest();
  fields.set("hash", createHmac("sha256", key).update(check).digest("hex"));
  return fields.toString();
}

function dialog(page: Page, name: string) {
  return page.getByRole("dialog", { name, exact: true });
}

async function capture(page: Page, name: string) {
  await mkdir(evidenceDir, { recursive: true });
  const status = await page.evaluate(async () => {
    const faces = await Promise.all([document.fonts.load('700 28px Piazzolla', "Котик"), document.fonts.load('500 16px "Sofia Sans"', "Котик")]);
    return faces.map((family) => family.map((face) => face.status));
  });
  expect(status).toEqual([["loaded"], ["loaded"]]);
  const images = await page.locator("img:visible").evaluateAll(async (items) => {
    const pictures = items as HTMLImageElement[];
    await Promise.all(pictures.map((item) => item.decode()));
    return pictures.map((item) => ({ width: item.naturalWidth, height: item.naturalHeight }));
  });
  expect(images.every(({ width, height }) => width > 1 && height > 1)).toBe(true);
  await page.screenshot({ path: path.join(evidenceDir, name + ".png"), animations: "disabled" });
}

for (const theme of ["light", "dark"] as const) {
  test("visual reference states in " + theme, async ({ page }) => {
    await setup(page, { theme });
    await expect(page.getByRole("heading", { name: "Просрочено!" })).toBeVisible();
    await capture(page, theme + "-home");
    await page.getByText("Выполнено · 2", { exact: true }).click();
    await expect(page.getByRole("button", { name: "Тренировка", exact: true })).toBeVisible();
    await capture(page, theme + "-completed");
    await page.getByRole("button", { name: "Календарь", exact: true }).click();
    await expect(dialog(page, "Выбрать дату")).toBeVisible();
    await capture(page, theme + "-calendar");
    await dialog(page, "Выбрать дату").getByRole("button", { name: /12 мая/ }).click();
    await expect(page.getByText("На этот день дел нет")).toBeVisible();
    await capture(page, theme + "-empty-date");
    await page.getByRole("button", { name: "Списки", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Списки" })).toBeVisible();
    await expect(page.locator(".nav-portrait")).toHaveAttribute("src", /nav-cat-lists|data:image/);
    await capture(page, theme + "-lists");
    await page.getByRole("button", { name: /Работа.*0/ }).click();
    await expect(page.getByText("Здесь пока нет дел")).toBeVisible();
    await capture(page, theme + "-empty-list");
    await page.getByRole("button", { name: "Семья", exact: true }).click();
    await expect(page.getByText("Саша", { exact: true })).toBeVisible();
    await expect(page.locator(".nav-portrait")).toHaveAttribute("src", /nav-cat-family|data:image/);
    await capture(page, theme + "-family");
    await page.getByRole("button", { name: "Пригласить", exact: true }).click();
    await expect(dialog(page, "Пригласить домашних")).toBeVisible();
    await capture(page, theme + "-invitation-share");
    await dialog(page, "Пригласить домашних").getByRole("button", { name: "Готово", exact: true }).click();
    await page.getByRole("button", { name: "Добавить дело", exact: true }).click();
    await expect(dialog(page, "Добавить дело")).toBeVisible();
    await capture(page, theme + "-form");
  });
}

test("creates, completes, edits, moves and deletes a task, preserving the category", async ({ page }) => {
  const state = await setup(page);
  await page.getByRole("button", { name: "Списки", exact: true }).click();
  await page.getByRole("button", { name: /Здоровье/ }).click();
  await page.getByRole("button", { name: "Добавить дело" }).click();
  const form = dialog(page, "Добавить дело");
  await form.getByLabel("Что нужно сделать?").fill("Тестовое дело");
  await form.getByRole("button", { name: /^Время/ }).click();
  const timePicker = dialog(page, "Выбрать время");
  const hours = timePicker.getByRole("listbox", { name: "Часы" });
  await hours.press("End");
  await hours.press("PageUp");
  await timePicker.getByRole("listbox", { name: "Минуты" }).getByRole("option", { name: "30", exact: true }).click();
  await timePicker.getByRole("button", { name: "Готово" }).click();
  await expect(form.getByRole("button", { name: /^Время/ })).toContainText("18:30");
  await form.getByRole("button", { name: "Напомнить" }).click();
  await form.getByRole("button", { name: /За сколько/ }).click();
  await form.getByRole("button", { name: "За час" }).click();
  await form.getByRole("button", { name: /Повтор:/ }).click();
  await form.getByRole("button", { name: "Каждую неделю" }).click();
  await form.getByRole("button", { name: "Добавить заметку" }).click();
  await form.getByLabel("Заметка").fill("Примечание");
  await capture(page, "light-reminder-and-repeat");
  await form.getByRole("button", { name: "Добавить дело" }).click();
  await expect(page.getByRole("heading", { name: "Здоровье" })).toBeVisible();
  expect(state.lastTask).toMatchObject({ deadlineTime: "18:30", listId: "health", reminderEnabled: true, reminderOffsetMinutes: 60, recurrence: "weekly" });
  await page.getByRole("button", { name: "Тестовое дело", exact: true }).click();
  await capture(page, "light-task");
  await dialog(page, "Тестовое дело").getByRole("button", { name: "Перенести" }).click();
  await capture(page, "light-reschedule");
  await dialog(page, "Перенести дело").getByRole("button", { name: "На завтра" }).click();
  await expect.poll(() => state.lastTask).toEqual({ deadline: tomorrow });
  await page.getByRole("button", { name: "Отметить выполненным: Тестовое дело" }).click();
  await page.getByText(/Выполненные · 1/).click();
  await page.getByRole("button", { name: "Тестовое дело", exact: true }).click();
  await dialog(page, "Тестовое дело").getByRole("button", { name: "Редактировать" }).click();
  const edit = dialog(page, "Редактировать дело");
  await edit.getByLabel("Что нужно сделать?").fill("Новое название");
  await capture(page, "light-edit");
  await edit.getByRole("button", { name: "Сохранить изменения" }).click();
  await page.getByRole("button", { name: "Новое название", exact: true }).click();
  await dialog(page, "Новое название").getByRole("button", { name: "Редактировать" }).click();
  await edit.getByRole("button", { name: "Удалить дело" }).click();
  await capture(page, "light-delete-confirm");
  await dialog(page, "Удалить дело?").getByRole("button", { name: "Удалить", exact: true }).click();
  await expect(page.getByRole("button", { name: "Новое название", exact: true })).toHaveCount(0);
});

test("calendar can browse weeks and months and reset to today", async ({ page }) => {
  await setup(page);
  const week = page.getByRole("region", { name: "Дела по датам" });
  await expect(week.getByRole("button", { name: /10 мая/ })).toHaveAttribute("aria-pressed", "true");
  await week.getByRole("button", { name: "Следующая неделя" }).click();
  await week.getByRole("button", { name: /17 мая/ }).click();
  await expect(page.getByText("На этот день дел нет")).toBeVisible();
  await page.getByRole("button", { name: "Календарь" }).click();
  const calendar = dialog(page, "Выбрать дату");
  await calendar.getByRole("button", { name: "Следующий месяц" }).click();
  await calendar.getByRole("button", { name: /15 июня/ }).click();
  await expect(page.getByRole("heading", { name: /15 июня/ })).toBeVisible();
  await page.getByRole("button", { name: "Календарь" }).click();
  await calendar.getByRole("button", { name: "Сегодня" }).click();
  await expect(page.getByRole("heading", { name: "Просрочено!" })).toBeVisible();
});

test("the tutorial task stays local and returning users keep their choice", async ({ page }) => {
  const state = await setup(page, { onboarding: true, empty: true });
  await page.clock.setSystemTime(new Date("2026-06-10T10:20:00Z"));
  await expect(page.getByRole("heading", { name: "Добавь первое дело" })).toBeVisible();
  await capture(page, "light-onboarding-start");
  await page.getByRole("button", { name: "Добавить дело" }).click();
  const form = dialog(page, "Добавить дело");
  await form.getByRole("button", { name: /Подставить/ }).click();
  await form.getByRole("button", { name: "Без срока" }).click();
  await form.getByRole("button", { name: "Дата", exact: true }).click();
  await dialog(page, "Выбрать дату").getByRole("button", { name: /12 мая$/ }).click();
  await expect(form.getByText("12 мая", { exact: true })).toBeVisible();
  await form.getByRole("button", { name: "Добавить дело" }).click();
  await page.getByRole("button", { name: "Отметить выполненным: Покормить кота" }).click();
  await expect(page.getByText("Готово! Котик доволен.")).toBeVisible();
  await capture(page, "light-onboarding-date");
  await page.getByRole("button", { name: "Перейти в «Семью»" }).click();
  await capture(page, "light-onboarding-family");
  await page.getByRole("button", { name: "Позже" }).click();
  await expect(page.getByText("Дел пока нет")).toBeVisible();
  await capture(page, "light-empty-home");
  expect(state.taskWrites).toBe(0);
  await page.reload();
  await expect(page.getByText("Дел пока нет")).toBeVisible();
});

test("accepts a Mini App invitation with a new profile and skips profile for a transfer", async ({ page, browser }) => {
  const state = await setup(page, { invite: true });
  await expect(page.getByRole("heading", { name: /приглашает тебя в семью/ })).toBeVisible();
  await capture(page, "light-invitation-start");
  await page.getByRole("button", { name: "Принять приглашение" }).click();
  await capture(page, "light-profile-name");
  await page.getByRole("textbox", { name: "Имя или никнейм" }).fill("Паша");
  await page.getByRole("button", { name: "Дальше" }).click();
  await page.getByRole("button", { name: "Тыква", exact: true }).click();
  await capture(page, "light-profile-hero");
  await page.getByRole("button", { name: "Готово" }).click();
  await expect(page.getByRole("status")).toContainText("Ты в семье");
  expect(state.lastAccept).toEqual({ profile: { name: "Паша", heroId: "hero-02" } });

  const other = await browser.newPage();
  try {
    const transfer = await setup(other, { transfer: true, theme: "dark" });
    await other.getByRole("button", { name: "Принять приглашение" }).click();
    await dialog(other, "Перейти в другую семью?").getByRole("button", { name: "Перейти" }).click();
    await expect(other.getByRole("status")).toContainText("Ты в семье");
    expect(transfer.lastAccept).toEqual({ transferFrom: "test-family" });
  } finally {
    await other.close();
  }
});

test("supports family removal, invite code fallback and profile settings", async ({ page }) => {
  const state = await setup(page, { noLink: true });
  await page.getByRole("button", { name: "Семья" }).click();
  await page.getByRole("button", { name: "Действия с участником Саша" }).click();
  await page.getByRole("button", { name: "Удалить Саша" }).click();
  await capture(page, "light-remove-member");
  await dialog(page, "Удалить участника?").getByRole("button", { name: "Удалить", exact: true }).click();
  await expect(page.getByText("Саша", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Пригласить", exact: true }).click();
  await expect(page.getByLabel("Код приглашения")).toHaveValue("ABC12345");
  await dialog(page, "Пригласить домашних").getByRole("button", { name: "Готово" }).click();
  await page.getByRole("button", { name: "Мой профиль" }).click();
  await page.getByRole("textbox", { name: "Имя или никнейм" }).fill("Лена");
  await page.getByRole("button", { name: "Дальше" }).click();
  await page.getByRole("button", { name: "Гаргулья" }).click();
  await page.getByRole("button", { name: "Готово" }).click();
  await expect(page.getByText("Лена", { exact: true })).toBeVisible();
  expect(state.self.heroId).toBe("hero-06");
});

test("keeps the edit draft on background refresh and fits narrow or wide layouts", async ({ page }) => {
  const state = await setup(page);
  await page.getByRole("button", { name: "Созвон", exact: true }).click();
  await dialog(page, "Созвон").getByRole("button", { name: "Редактировать" }).click();
  const edit = dialog(page, "Редактировать дело");
  await edit.getByRole("button", { name: "Дата", exact: true }).click();
  const calendar = dialog(page, "Выбрать дату");
  await expect(calendar.getByRole("button", { name: /\b9 мая$/ })).toBeEnabled();
  await expect(calendar.getByRole("button", { name: /\b8 мая$/ })).toBeDisabled();
  await calendar.getByRole("button", { name: "Закрыть" }).click();
  await edit.getByLabel("Что нужно сделать?").fill("Черновик");
  state.tasks[0].text = "Переписано другим участником";
  await page.clock.runFor(6000);
  await expect(edit.getByLabel("Что нужно сделать?")).toHaveValue("Черновик");
  await edit.getByRole("button", { name: /^Время/ }).click();
  const timePicker = dialog(page, "Выбрать время");
  await expect(timePicker.getByRole("listbox", { name: "Часы" }).getByRole("option", { name: "18", selected: true })).toBeVisible();
  await timePicker.getByRole("listbox", { name: "Часы" }).press("Home");
  await page.keyboard.press("Escape");
  await expect(timePicker).toHaveCount(0);
  await expect(edit.getByRole("button", { name: /^Время/ })).toContainText("18:30");
  expect(state.taskWrites).toBe(0);
  for (const width of [320, 402, 1024]) {
    await page.setViewportSize({ width, height: 640 });
    const dimensions = await page.evaluate(() => ({
      dialog: document.querySelector("dialog[open]")!.getBoundingClientRect().width, viewport: innerWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    expect(dimensions.dialog).toBeLessThanOrEqual(dimensions.viewport);
    expect(dimensions.scroll).toBe(dimensions.viewport);
  }
  state.hasFamily = false;
  await page.clock.runFor(6000);
  await expect(page.getByText("Доступ к этой семье закрыт.", { exact: false })).toBeVisible();
});

test("live theme changes and help remain reachable", async ({ page }) => {
  test.skip(Boolean(process.env.KOTIK_TELEGRAM_SDK_PATH), "The deterministic SDK fixture emits theme changes");
  await setup(page, { solo: true });
  await page.evaluate(() => (window as Window & { testTheme: (theme: string) => void }).testTheme("dark"));
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Помощь", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Помощь" })).toBeVisible();
  await capture(page, "dark-help");
  await page.getByRole("button", { name: "Вернуться к делам" }).click();
  await expect(page.getByRole("heading", { name: "Что дальше?" })).toBeVisible();
});

test.describe("touchscreen", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 740 } });

  test("opens and saves a task date if the native picker silently does nothing", async ({ page }) => {
    const state = await setup(page);
    await page.evaluate(() => { HTMLInputElement.prototype.showPicker = () => {}; });
    await page.getByRole("button", { name: "Списки", exact: true }).tap();
    await page.getByRole("button", { name: /Общий/ }).tap();
    await page.getByRole("button", { name: "Добавить дело", exact: true }).tap();
    const form = dialog(page, "Добавить дело");
    const title = form.getByLabel("Что нужно сделать?");
    const taskTitle = "Дело на выбранную дату";
    await title.fill(taskTitle);
    const dateButton = form.getByRole("button", { name: "Дата", exact: true });
    const calendar = dialog(page, "Выбрать дату");

    await dateButton.tap();
    await expect(calendar).toBeVisible();
    await expect(calendar.getByRole("button", { name: /\b9 мая$/ })).toBeDisabled();
    await capture(page, "light-task-date-calendar");
    await page.keyboard.press("Escape");
    await expect(calendar).toBeHidden();
    await expect(dateButton).toBeFocused();
    await expect(title).toHaveValue(taskTitle);
    await expect(form.getByRole("button", { name: "Без срока" })).toHaveAttribute("aria-pressed", "true");

    await dateButton.tap();
    await calendar.getByRole("button", { name: "Следующий месяц" }).tap();
    await calendar.getByRole("button", { name: /15 июня$/ }).tap();
    await expect(form.getByText("15 июня", { exact: true })).toBeVisible();
    await expect(dateButton).toBeFocused();
    expect(state.taskWrites).toBe(0);
    const createRequest = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/tasks");
    await form.getByRole("button", { name: "Добавить дело", exact: true }).tap();
    await createRequest;
    await expect.poll(() => state.lastTask).toMatchObject({ deadline: "2026-06-15", deadlineTime: null });

    await page.getByRole("button", { name: taskTitle, exact: true }).tap();
    await dialog(page, taskTitle).getByRole("button", { name: "Редактировать" }).tap();
    const edit = dialog(page, "Редактировать дело");
    await edit.getByRole("button", { name: "Дата", exact: true }).tap();
    await expect(calendar.getByRole("button", { name: /15 июня$/ })).toHaveAttribute("aria-pressed", "true");
    await calendar.getByRole("button", { name: /16 июня$/ }).tap();
    const updateRequest = page.waitForRequest((request) => request.method() === "PATCH" && new URL(request.url()).pathname === "/api/tasks/100");
    await edit.getByRole("button", { name: "Сохранить изменения" }).tap();
    await updateRequest;
    await expect.poll(() => state.lastTask).toMatchObject({ deadline: "2026-06-16", deadlineTime: null });
    expect(state.taskWrites).toBe(2);
  });
});

test("switches the theme manually and remembers the selection", async ({ page }) => {
  await setup(page);
  const moon = page.getByRole("button", { name: "Включить тёмную тему" });
  const sun = page.getByRole("button", { name: "Включить светлую тему" });
  const calendar = page.getByRole("button", { name: "Календарь" });
  await expect(moon.locator("img")).toBeVisible();
  const moonBox = (await moon.boundingBox())!;
  const calendarBox = (await calendar.boundingBox())!;
  expect(moonBox).toMatchObject({ width: 48, height: 48 });
  expect(calendarBox.x - moonBox.x - moonBox.width).toBe(8);
  await page.getByText("Выполнено · 2", { exact: true }).click();
  await moon.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(sun.locator("img")).toBeVisible();
  await expect(page.getByRole("button", { name: "Тренировка", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await sun.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  if (!process.env.KOTIK_TELEGRAM_SDK_PATH) {
    await page.evaluate(() => (window as Window & { testTheme: (theme: string) => void }).testTheme("dark"));
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  }
});

test("scrolls hours and minutes, saves the selected time and can clear it", async ({ page }) => {
  const state = await setup(page, { theme: "dark" });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole("button", { name: "Добавить дело" }).click();
  const form = dialog(page, "Добавить дело");
  await form.getByLabel("Что нужно сделать?").fill("Полить цветы");
  const field = form.getByRole("button", { name: /^Время/ });
  await field.click();
  const picker = dialog(page, "Выбрать время");
  const hours = picker.getByRole("listbox", { name: "Часы" });
  const minutes = picker.getByRole("listbox", { name: "Минуты" });
  await expect(hours.getByRole("option", { name: "13", selected: true })).toBeVisible();
  await expect(minutes.getByRole("option", { name: "20", selected: true })).toBeVisible();
  await hours.hover();
  await page.mouse.wheel(0, 88);
  await expect(hours.getByRole("option", { name: "15", selected: true })).toBeVisible();
  await minutes.hover();
  await page.mouse.wheel(0, -220);
  await expect(minutes.getByRole("option", { name: "15", selected: true })).toBeVisible();
  await capture(page, "dark-scrolling-time");
  await picker.getByRole("button", { name: "Готово" }).click();
  await expect(field).toContainText("15:15");
  await expect(field).toBeFocused();
  await expect(form.getByRole("button", { name: "Сегодня" })).toHaveAttribute("aria-pressed", "true");
  await field.click();
  await picker.getByRole("button", { name: "Без времени" }).click();
  await expect(field).toContainText("Не указано");
  await expect(form.getByRole("button", { name: "Напомнить" })).toBeDisabled();
  await field.click();
  await hours.press("Home");
  await minutes.press("End");
  await picker.getByRole("button", { name: "Готово" }).click();
  await form.getByRole("button", { name: "Добавить дело" }).click();
  await expect.poll(() => state.lastTask).toMatchObject({ deadline: today, deadlineTime: "00:59" });
});

test("scrolls the time wheel with a touch swipe", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    await setup(page);
    await page.getByRole("button", { name: "Добавить дело" }).tap();
    await dialog(page, "Добавить дело").getByRole("button", { name: /^Время/ }).tap();
    const picker = dialog(page, "Выбрать время");
    const hours = picker.getByRole("listbox", { name: "Часы" });
    await expect(hours.getByRole("option", { name: "13", selected: true })).toBeVisible();
    expect(await page.evaluate(() => window.Telegram?.WebApp?.isVerticalSwipesEnabled)).toBe(false);
    const previous = await hours.getAttribute("aria-activedescendant");
    const box = (await hours.boundingBox())!;
    const session = await context.newCDPSession(page);
    const point = (fraction: number) => ({ x: box.x + box.width / 2, y: box.y + box.height * fraction });
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point(.8)] });
    for (const fraction of [.7, .6, .5, .4, .3]) {
      await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(fraction)] });
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(hours).not.toHaveAttribute("aria-activedescendant", previous!);
    await picker.getByRole("button", { name: "Готово" }).tap();
    expect(await page.evaluate(() => window.Telegram?.WebApp?.isVerticalSwipesEnabled)).toBe(true);
  } finally {
    await context.close();
  }
});

test("opens the first and last supported months for saved deadlines", async ({ page }) => {
  const state = await setup(page, { empty: true });
  const cases = [
    { title: "Последний срок", date: "9999-12-31", day: /\b31 декабря$/, arrow: "Следующий месяц" },
    { title: "Первый срок", date: "0001-01-01", day: /\b1 января$/, arrow: "Предыдущий месяц" },
  ];
  state.tasks.push(...cases.map(({ title, date }, index) => sample(51 + index, title, date, null, "general")));
  await page.getByRole("button", { name: "Списки", exact: true }).click();
  await page.getByRole("button", { name: /Общий/ }).click();

  for (const { title, day, arrow } of cases) {
    await page.getByRole("button", { name: title, exact: true }).click();
    const details = dialog(page, title);
    await details.getByRole("button", { name: "Редактировать" }).click();
    const edit = dialog(page, "Редактировать дело");
    await edit.getByRole("button", { name: "Дата", exact: true }).click();
    const calendar = dialog(page, "Выбрать дату");
    const selected = calendar.getByRole("button", { name: day });
    await expect(selected).toBeEnabled();
    await expect(selected).toHaveAttribute("aria-pressed", "true");
    await expect(calendar.getByRole("button", { name: arrow })).toBeDisabled();
    await selected.click();
    await expect(calendar).toBeHidden();
    await edit.getByRole("button", { name: "Закрыть" }).click();
    await details.getByRole("button", { name: "Закрыть" }).click();
  }
});
