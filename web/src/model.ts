export type Mode = "nearest" | "calendar";
export type Theme = "light" | "dark";
export type Recurrence = "daily" | "weekly" | "monthly";
export type ReminderOffset = 0 | 15 | 60;

export type Task = {
  id: number;
  text: string;
  deadline: string | null;
  deadlineTime: string | null;
  listId: string;
  listTitle: string | null;
  note: string | null;
  recurrence: Recurrence | null;
  reminderEnabled: boolean;
  reminderOffsetMinutes?: ReminderOffset;
  completedAt: string | null;
  completedByChatId?: number | null;
};

export type TaskDraft = Pick<Task, "text" | "deadline" | "deadlineTime" | "listId" | "note" | "recurrence" | "reminderEnabled"> & {
  reminderOffsetMinutes: ReminderOffset;
};

export type HomeSection = { id: string; title: string; date: string | null; tasks: Task[] };
export type Home = {
  today: string;
  hasAnyTasks?: boolean;
  selectedDate: string;
  calendar: { date: string; hasTasks?: boolean }[];
  sections: HomeSection[];
};
export type Category = { id: string; title: string; count: number; tasks: Task[] };
export type ListPreset = { id: string; title: string };
export type Lists = { categories: Category[]; missingPresets: ListPreset[] };
export type Profile = { name: string; heroId: string | null };
export type Member = Profile & { chatId: number };
export type Family = { ownerChatId: number | null; canManageMembers: boolean; members: Member[] };
export type Me = { user: Member; hasFamily: boolean; familyId?: string | null; hasInvite?: boolean };
export type Invite = { code: string; botLink: string | null; miniAppLink?: string | null };
export type InviteStatus = "ready" | "transfer" | "already_member" | "sole_owner" | "used" | "invalid" | "success" | "profile_required";
export type InvitePreview = { status: InviteStatus; inviter: Profile | null };
export type DateRange = { from: string; to: string };

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData?: string;
        initDataUnsafe?: { user?: { allows_write_to_pm?: boolean } };
        colorScheme?: Theme;
        ready?: () => void;
        expand?: () => void;
        close?: () => void;
        isVersionAtLeast?: (version: string) => boolean;
        isVerticalSwipesEnabled?: boolean;
        disableVerticalSwipes?: () => void;
        enableVerticalSwipes?: () => void;
        setHeaderColor?: (color: string) => void;
        setBackgroundColor?: (color: string) => void;
        openTelegramLink?: (url: string) => void;
        requestWriteAccess?: (callback: (granted: boolean) => void) => void;
        onEvent?: (event: "themeChanged", handler: () => void) => void;
        offEvent?: (event: "themeChanged", handler: () => void) => void;
      };
    };
  }
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function api<T>(path: string, method = "GET", data?: unknown, signal?: AbortSignal): Promise<T> {
  const headers = new Headers();
  const initData = window.Telegram?.WebApp?.initData;
  if (initData) headers.set("X-Telegram-Init-Data", initData);
  if (data !== undefined) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { method, headers, body: JSON.stringify(data), cache: "no-store", signal });
  const body = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) {
    const message = response.status === 401
      ? "Открой мини-приложение через бота"
      : response.status >= 500 ? "Не удалось выполнить запрос" : body.error || "Не удалось выполнить запрос";
    throw new ApiError(message, response.status);
  }
  return body as T;
}

export const BOT_LINK = "https://t.me/easy_task_manager_bot";
const moscow = "Europe/Moscow";
const iso = new Intl.DateTimeFormat("en-CA", { timeZone: moscow, year: "numeric", month: "2-digit", day: "2-digit" });
const human = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("ru-RU", { timeZone: "UTC", ...options });
const asDate = (date: string) => new Date(date + "T00:00:00Z");
const asIso = (date: Date) => date.toISOString().slice(0, 10);

export function todayMoscow() {
  return iso.format(new Date());
}

export function timeMoscow() {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: moscow, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date());
}

export function greeting() {
  const hour = Number(new Intl.DateTimeFormat("ru-RU", { timeZone: moscow, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  return hour < 12 ? "Доброе утро" : hour < 18 ? "Добрый день" : "Добрый вечер";
}

export function addDays(date: string, days: number) {
  const value = asDate(date);
  value.setUTCDate(value.getUTCDate() + days);
  return asIso(value);
}

export function weekOf(date: string) {
  return addDays(date, -asDate(date).getUTCDay());
}

export function weekLabel(from: string) {
  const to = addDays(from, 6);
  const start = from.slice(0, 7) === to.slice(0, 7) ? Number(from.slice(8)) : human({ day: "numeric", month: "short" }).format(asDate(from));
  return start + "–" + human({ day: "numeric", month: "long" }).format(asDate(to));
}

export function monthOf(date: string, offset = 0) {
  const value = asDate(date.slice(0, 7) + "-01");
  value.setUTCMonth(value.getUTCMonth() + offset);
  return asIso(value);
}

export function monthRange(date: string, maxDate?: string): DateRange {
  const start = monthOf(date);
  const from = addDays(start, -((asDate(start).getUTCDay() + 6) % 7));
  if (maxDate && start === monthOf(maxDate)) return { from, to: maxDate };
  const end = addDays(monthOf(date, 1), -1);
  return { from, to: addDays(end, (7 - asDate(end).getUTCDay()) % 7) };
}

export function datesBetween({ from, to }: DateRange) {
  const dates: string[] = [];
  for (let cursor = from; cursor <= to; cursor = addDays(cursor, 1)) {
    dates.push(cursor);
    if (cursor === to) break;
  }
  return dates;
}

export function monthLabel(date: string) {
  return human({ month: "long", year: "numeric" }).format(asDate(date)).replace(/\s*г\.$/, "");
}

export function dateLabel(date: string, withWeekday = false) {
  return human({ day: "numeric", month: "long", ...(withWeekday ? { weekday: "long" } : {}) }).format(asDate(date));
}

export function relativeDate(date: string | null, today: string) {
  if (!date) return "Без срока";
  if (date === today) return "Сегодня";
  if (date === addDays(today, 1)) return "Завтра";
  if (date === addDays(today, -1)) return "Вчера";
  return dateLabel(date);
}

export function normalizeTime(value: string) {
  const raw = value.trim();
  if (!raw) return "";
  const parts = raw.includes(":") ? raw.match(/^(\d{1,2}):(\d{2})$/)?.slice(1) : raw.match(/^(\d{1,2})(\d{2})$/)?.slice(1);
  if (!parts || Number(parts[0]) > 23 || Number(parts[1]) > 59) return null;
  return parts[0].padStart(2, "0") + ":" + parts[1];
}

export function reminderLabel(date: string, time: string, offset: ReminderOffset) {
  const value = new Date(Date.parse(date + "T" + time + ":00Z") - offset * 60_000);
  const timeLabel = human({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(value);
  return asIso(value) === date ? timeLabel : human({ day: "numeric", month: "long" }).format(value) + " в " + timeLabel;
}

export const BASE_CATEGORIES: ListPreset[] = [
  { id: "general", title: "Общий" }, { id: "shopping", title: "Покупки" }, { id: "home", title: "Дом" },
  { id: "health", title: "Здоровье" }, { id: "work", title: "Работа" },
];

export function categoriesFor(lists: Lists): Category[] {
  const byId = new Map(lists.categories.map((category) => [category.id, category]));
  const base = BASE_CATEGORIES.map((entry) => byId.get(entry.id) ?? { ...entry, count: 0, tasks: [] });
  const others = lists.categories.filter((entry) => !BASE_CATEGORIES.some((preset) => preset.id === entry.id));
  return [...base, ...others];
}

export function taskCount(count: number, active = false) {
  const ones = count % 10, tens = count % 100;
  const many = tens >= 11 && tens <= 14;
  if (!many && ones === 1) return count + (active ? " активное дело" : " дело");
  if (!many && ones >= 2 && ones <= 4) return count + (active ? " активных дела" : " дела");
  return count + (active ? " активных дел" : " дел");
}
