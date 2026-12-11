import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import {
  addDays, dateLabel, datesBetween, greeting, monthLabel, monthOf, monthRange, relativeDate,
  taskCount, weekLabel, type Category, type Member, type Task, type Theme,
} from "./model";

const assets = import.meta.glob<string>("./assets/kotik/*", { eager: true, import: "default", query: "?url" });
export const UiError = createContext("");

export function art(name: string, theme: Theme = "light") {
  const candidates = theme === "dark" ? [name + "-dark", name] : [name];
  for (const candidate of candidates) {
    const url = assets["./assets/kotik/" + candidate + ".svg"] ?? assets["./assets/kotik/" + candidate + ".png"];
    if (url) return url;
  }
}

export function Img({ name, theme, className }: { name: string; theme?: Theme; className?: string }) {
  const src = art(name, theme);
  return src ? <img className={className} src={src} alt="" draggable={false} /> : null;
}

export function categoryArt(id: string) {
  if (id === "dacha") return "icon-home";
  if (id === "vacation") return "icon-shopping";
  return "icon-" + id;
}

export const HERO_NAMES = [
  "Привидение", "Тыква", "Мухоловка", "Кукла", "Рыба-удильщик", "Гаргулья", "Вампир", "Старый вампир",
  "Франкенштейн", "Невеста Франкенштейна", "Оборотень", "Мумия", "Монстр-рыба", "Человек-невидимка",
  "Демонесса", "Ведьма", "Чумной доктор", "Смерть", "Катрина", "Ктулху",
];
export const heroId = (index: number) => "hero-" + String(index + 1).padStart(2, "0");

export function Avatar({ hero, name, theme }: { hero: string | null | undefined; name: string; theme: Theme }) {
  const index = Number(hero?.slice(5)) - 1;
  if (!(index >= 0 && index < HERO_NAMES.length)) {
    return <span className="avatar avatar-initial" aria-hidden="true">{Array.from(name.trim())[0]?.toLocaleUpperCase("ru") ?? "?"}</span>;
  }
  return <span className="avatar" aria-hidden="true">
    <img src={art("heroes", theme)} alt="" style={{ left: -100 * (index % 10) + "%", top: -100 * Math.floor(index / 10) + "%" }} />
  </span>;
}

export function Header({ title, back, theme, trailing, icon, subtitle }: {
  title: string; back?: () => void; theme: Theme; trailing?: ReactNode; icon?: string; subtitle?: string;
}) {
  return <header className="screen-header">
    {back && <button className="icon-btn back-btn" aria-label="Назад" onClick={back}><Img name="back" theme={theme} /></button>}
    {icon && <Img className="screen-icon" name={icon} theme={theme} />}
    <div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
    {trailing}
  </header>;
}

export function PaperButton({ children, onClick, disabled, type = "button", outline = false }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; type?: "button" | "submit"; outline?: boolean;
}) {
  return <button className={"paper-button" + (outline ? " paper-outline" : "")} onClick={onClick} disabled={disabled} type={type}>{children}</button>;
}

export function Modal({ title, theme, close, centered, children }: {
  title: string; theme: Theme; close: () => void; centered?: boolean; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const error = useContext(UiError);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    titleRef.current?.focus();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className={centered ? "modal centered" : "modal sheet"} aria-label={title} onCancel={(event) => {
    event.preventDefault();
    close();
  }} onClick={(event) => {
    if (event.target !== event.currentTarget) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
  }}>
    <header className="modal-header">
      <h2 tabIndex={-1} ref={titleRef}>{title}</h2>
      <button className="icon-btn" type="button" aria-label="Закрыть" onClick={close}><Img name="close" theme={theme} /></button>
    </header>
    {error && <p className="field-error" role="alert">{error}</p>}
    {children}
  </dialog>;
}

export function Confirm({ title, theme, children, confirm, close, busy }: {
  title: string; theme: Theme; children?: ReactNode; confirm: () => void; close: () => void; busy: boolean;
}) {
  return <Modal title={title} theme={theme} close={close} centered>
    {children && <div className="confirm-copy">{children}</div>}
    <div className="confirm-actions">
      <button className="secondary-button" onClick={close}>Отмена</button>
      <button className="danger-button" onClick={confirm} disabled={busy}>Удалить</button>
    </div>
  </Modal>;
}

export function Footer({ page, theme, done, empty, onLists, onAdd, onFamily }: {
  page: "home" | "lists" | "family"; theme: Theme; done?: boolean; empty?: boolean;
  onLists: () => void; onAdd: () => void; onFamily: () => void;
}) {
  const cat = page === "home" ? done ? "nav-cat-done" : empty ? "nav-cat-empty" : "nav-home" : "nav-cat-" + page;
  return <nav className="bottom-nav" aria-label="Разделы">
    <button className="nav-tab" aria-current={page === "lists" ? "page" : undefined} onClick={onLists}>
      <Img name={page === "lists" ? "nav-list-active" : "nav-list"} theme={theme} />Списки
    </button>
    <button className="nav-cat" aria-label="Добавить дело" onClick={onAdd}>
      {page !== "home" && theme === "dark" && <Img className={"nav-outline nav-outline-" + page} name={cat + "-outline"} />}
      {page === "home" ? <Img className="nav-portrait" name={cat} theme={theme} />
        : <Img className="nav-portrait nav-portrait-tab" name={cat + (theme === "dark" ? "-dark" : "") + "-art"} />}
      <Img className="nav-plus" name="nav-plus" />
    </button>
    <button className="nav-tab" aria-current={page === "family" ? "page" : undefined} onClick={onFamily}>
      <Img name={page === "family" ? "nav-family-active" : "nav-family"} theme={theme} />Семья
    </button>
  </nav>;
}

const sundayFirst = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const mondayFirst = [...sundayFirst.slice(1), sundayFirst[0]];

function DateGrid({ days, dates, marks, selected, month, minDate, choose }: {
  days: string[]; dates: string[]; marks?: Set<string>; selected: string | null; month?: string;
  minDate?: string; choose: (value: string) => void;
}) {
  return <div className="date-grid">
    {days.map((day) => <span className="weekday" key={day}>{day}</span>)}
    {dates.map((day) => month && day.slice(0, 7) !== month.slice(0, 7)
      ? <span key={day} />
      : <button key={day} className="date-cell" aria-pressed={day === selected} disabled={minDate !== undefined && day < minDate}
        aria-label={dateLabel(day, true)} onClick={() => choose(day)}>
        {Number(day.slice(8))}{marks?.has(day) && <i className="date-dot" />}
      </button>)}
  </div>;
}

function CalendarArrows({ theme, label, previous, next, unit }: {
  theme: Theme; label: string; previous?: () => void; next?: () => void; unit: "week" | "month";
}) {
  return <div className="calendar-arrows">
    <button className="icon-btn" aria-label={unit === "week" ? "Предыдущая неделя" : "Предыдущий месяц"} onClick={previous} disabled={!previous}><Img name="previous" theme={theme} /></button>
    <strong>{label}</strong>
    <button className="icon-btn" aria-label={unit === "week" ? "Следующая неделя" : "Следующий месяц"} onClick={next} disabled={!next}><Img name="next" theme={theme} /></button>
  </div>;
}

export function WeekStrip({ start, selected, theme, marks, change, choose }: {
  start: string; selected: string; theme: Theme; marks: Set<string>; change: (start: string) => void; choose: (date: string) => void;
}) {
  return <section className="week-strip" aria-label="Дела по датам">
    <CalendarArrows theme={theme} label={weekLabel(start)} unit="week" previous={() => change(addDays(start, -7))} next={() => change(addDays(start, 7))} />
    <DateGrid days={sundayFirst} dates={datesBetween({ from: start, to: addDays(start, 6) })} selected={selected} marks={marks} choose={choose} />
  </section>;
}

export function MonthCalendar({ month, selected, theme, marks, minDate, maxDate, change, choose, today, close }: {
  month: string; selected: string | null; theme: Theme; marks?: Set<string>; minDate?: string; maxDate?: string;
  change: (offset: number) => void;
  choose: (date: string) => void; today: () => void; close: () => void;
}) {
  const previous = !minDate || month > monthOf(minDate) ? () => change(-1) : undefined;
  const next = !maxDate || month < monthOf(maxDate) ? () => change(1) : undefined;
  return <Modal title="Выбрать дату" theme={theme} close={close} centered>
    <CalendarArrows theme={theme} label={monthLabel(month)} unit="month" previous={previous} next={next} />
    <DateGrid days={mondayFirst} dates={datesBetween(monthRange(month, maxDate))} selected={selected} marks={marks}
      month={month} minDate={minDate} choose={choose} />
    <button className="secondary-button calendar-today" onClick={today}>Сегодня</button>
  </Modal>;
}

export function HomeHeader({ openCalendar, theme, toggleTheme }: {
  openCalendar: () => void; theme: Theme; toggleTheme: () => void;
}) {
  return <header className="home-header">
    <h1>{greeting()},<br />как ваши ДЕЛА?</h1>
    <div className="home-header-actions">
      <button className="icon-btn theme-toggle" onClick={toggleTheme}
        aria-label={theme === "light" ? "Включить тёмную тему" : "Включить светлую тему"}>
        <Img name={theme === "light" ? "theme-moon" : "theme-sun"} />
      </button>
      <button className="icon-btn calendar-toggle" onClick={openCalendar} aria-label="Календарь"><Img name="calendar" theme={theme} /></button>
    </div>
    <h2>Что дальше?</h2>
  </header>;
}

export function EmptyState({ image, theme, title, caption, arrow, icon }: {
  image: string; theme: Theme; title: string; caption: string; arrow?: boolean; icon?: string;
}) {
  return <div className={"empty-state" + (arrow ? " empty-with-arrow" : "")}>
    <div className="empty-figure">
      <Img className="empty-art" name={image} theme={theme} />
      {icon && <Img className="empty-folder-icon" name={icon} theme={theme} />}
    </div>
    <h2>{title}</h2><p>{caption}</p>
    {arrow && <><p className="empty-tip">Нажми на котика, чтобы добавить дело</p><Img className="empty-arrow" name="empty-arrow" theme={theme} /></>}
  </div>;
}

export type RowActions = { onTask?: (task: Task) => void; onComplete: (task: Task) => void; busy: boolean };
type RowOptions = RowActions & { today: string; theme: Theme; members: Member[]; layout: "home" | "category" | "overdue" };

export function TaskRow({ task, theme, today, members, layout, onTask, onComplete, busy }: RowOptions & { task: Task }) {
  const done = Boolean(task.completedAt);
  const overdue = layout === "overdue" || (task.deadline && task.deadline < today && !done);
  const author = done ? members.find((member) => member.chatId === task.completedByChatId) : undefined;
  const when = overdue ? [relativeDate(task.deadline, today), task.deadlineTime].filter(Boolean).join(", ") : task.deadlineTime;
  const content = <>
      <span className="task-title">{task.text}</span>
      {when && !done && <span className="task-when">{when}</span>}
      {author ? <span className="completed-author" title={author.name} aria-label={"Выполнил: " + author.name}><Avatar name={author.name} hero={author.heroId} theme={theme} /></span>
        : layout === "home" && !done && <Img className="task-category" name={categoryArt(task.listId)} theme={theme} />}
  </>;
  return <article className={"task-row task-" + layout + (done ? " task-done" : "")}>
    <button className="task-check" disabled={done || busy} aria-label={done ? task.text + " — выполнено" : "Отметить выполненным: " + task.text} onClick={() => onComplete(task)}>
      <Img name={done ? "check-done" : layout === "overdue" ? "check-overdue" : "check"} theme={theme} />
    </button>
    {onTask ? <button className="task-main" onClick={() => onTask(task)} aria-label={task.text}>{content}</button>
      : <div className="task-main">{content}</div>}
  </article>;
}

export function DoneRows({ tasks, label, ...options }: RowOptions & { tasks: Task[]; label: string }) {
  if (!tasks.length) return null;
  return <details className="done-rows">
    <summary>{label} · {tasks.length}<Img name="chevron" theme={options.theme} /></summary>
    {tasks.map((task) => <TaskRow key={task.id} task={task} {...options} />)}
  </details>;
}

export function Overdue({ tasks, ...options }: Omit<RowOptions, "layout"> & { tasks: Task[] }) {
  if (!tasks.length) return null;
  return <section className="overdue">
    <div className="overdue-title"><Img name="warning" /><h2>Просрочено!</h2></div>
    {tasks.map((task) => <TaskRow key={task.id} task={task} layout="overdue" {...options} />)}
    <div className="overdue-bottom" />
  </section>;
}

export function CategoryGrid({ categories, theme, onChoose }: {
  categories: Category[]; theme: Theme; onChoose: (id: string) => void;
}) {
  return <div className="category-grid">{categories.map((category) => <button className="category-tile" key={category.id} onClick={() => onChoose(category.id)}>
    <Img className="category-tile-icon" name={categoryArt(category.id)} theme={theme} />
    <strong>{category.title}</strong><span>{taskCount(category.count)}</span>
  </button>)}</div>;
}

export function CategoryTasks({ category, ...options }: Omit<RowOptions, "layout"> & { category: Category }) {
  const active = category.tasks.filter((task) => !task.completedAt);
  const sections = new Map<string, Task[]>();
  const today = options.today;
  for (const task of active) {
    const key = !task.deadline ? "no-date" : task.deadline < today ? "overdue" : task.deadline;
    const group = sections.get(key);
    if (group) group.push(task);
    else sections.set(key, [task]);
  }
  const ordered = [...sections].sort(([a], [b]) => a === "overdue" || b === "no-date" ? -1 : b === "overdue" || a === "no-date" ? 1 : a.localeCompare(b));
  const folderId = ["home", "health", "work", "shopping"].includes(category.id) ? "-" + category.id : "";
  return <>
    {!category.tasks.length && <EmptyState image={"empty-folder" + folderId} icon={categoryArt(category.id)} theme={options.theme}
      title="Здесь пока нет дел" caption="Добавь первое дело в эту категорию" arrow />}
    {ordered.map(([key, tasks]) => <section className={"category-section group-" + key} key={key}>
      <h2>{key === "overdue" ? "Просрочено" : key === "no-date" ? "Без срока" : relativeDate(key, today)}</h2>
      {tasks.map((task) => <TaskRow key={task.id} task={task} layout="category" {...options} />)}
    </section>)}
    <DoneRows tasks={category.tasks.filter((task) => task.completedAt)} label="Выполненные" layout="category" {...options} />
  </>;
}
