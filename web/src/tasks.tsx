import { useEffect, useId, useRef, useState } from "react";
import {
  addDays, monthOf, normalizeTime, relativeDate, reminderLabel, timeMoscow, type Category, type Recurrence,
  type ReminderOffset, type Task, type TaskDraft, type Theme,
} from "./model";
import { categoryArt, Confirm, Img, Modal, MonthCalendar, PaperButton } from "./ui";

const repeatOptions: { value: Recurrence | null; label: string }[] = [
  { value: null, label: "Не повторять" }, { value: "daily", label: "Каждый день" },
  { value: "weekly", label: "Каждую неделю" }, { value: "monthly", label: "Каждый месяц" },
];
const reminderOptions: { value: ReminderOffset; label: string }[] = [
  { value: 0, label: "В указанное время" }, { value: 15, label: "За 15 минут" }, { value: 60, label: "За час" },
];

function ChoiceMenu<T extends string | number | null>({ label, options, value, open, onToggle, choose, theme, disabled }: {
  label: string; options: { value: T; label: string; icon?: string }[]; value: T; open: boolean; onToggle: () => void;
  choose: (value: T) => void; theme: Theme; disabled?: boolean;
}) {
  const active = options.find((option) => option.value === value);
  return <div className="choice-menu">
    <button className="form-line line-button" type="button" aria-expanded={open} aria-label={label + ": " + (active?.label ?? "")} onClick={onToggle} disabled={disabled}>
      {active?.icon ? <><Img name={active.icon} theme={theme} />{active.label}</> : <>{label}<span>{active?.label}</span></>}
      <Img name="chevron" theme={theme} />
    </button>
    {open && <div className="choice-options">
      {options.map((option) => <button key={String(option.value)} type="button" onClick={() => choose(option.value)} aria-pressed={option.value === value}>
        {option.icon && <Img name={option.icon} theme={theme} />}{option.label}
        {option.value === value && <span>Выбрано</span>}
      </button>)}
    </div>}
  </div>;
}

function DateField({ deadline, today, change, openCalendar, theme }: {
  deadline: string | null; today: string; change: (value: string | null) => void;
  openCalendar: (button: HTMLButtonElement) => void; theme: Theme;
}) {
  const tomorrow = addDays(today, 1);
  const custom = !!deadline && deadline !== today && deadline !== tomorrow;
  return <fieldset className="date-field">
    <legend>Когда?</legend>
    <div className="date-choices">
      <button type="button" aria-pressed={!deadline} onClick={() => change(null)}>Без срока</button>
      <button type="button" aria-pressed={deadline === today} onClick={() => change(today)}>Сегодня</button>
      <button type="button" aria-pressed={deadline === tomorrow} onClick={() => change(tomorrow)}>Завтра</button>
      <button type="button" aria-pressed={custom} aria-describedby={custom ? "custom-date" : undefined} aria-haspopup="dialog"
        onClick={(event) => openCalendar(event.currentTarget)}>Дата</button>
    </div>
    {custom && <small id="custom-date"><Img name="calendar" theme={theme} />{relativeDate(deadline, today)}</small>}
  </fieldset>;
}

const clockDigits = (value: number) => String(value).padStart(2, "0");

function TimeWheel({ label, count, initial, value, change }: {
  label: string; count: number; initial: number; value: number; change: (value: number) => void;
}) {
  const wheel = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const current = wheel.current;
      const rowHeight = current?.firstElementChild?.getBoundingClientRect().height;
      if (current && rowHeight) current.scrollTop = initial * rowHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [initial]);

  function select(index: number) {
    const bounded = Math.min(count - 1, Math.max(0, index));
    const current = wheel.current;
    const rowHeight = current?.firstElementChild?.getBoundingClientRect().height;
    if (current && rowHeight) current.scrollTop = bounded * rowHeight;
    change(bounded);
  }

  return <div className="time-wheel-column">
    <span aria-hidden="true">{label}</span>
    <div className="time-wheel" ref={wheel} role="listbox" aria-label={label} tabIndex={0}
      aria-activedescendant={id + "-" + value}
      onScroll={(event) => {
        const current = event.currentTarget;
        const rowHeight = current.firstElementChild?.getBoundingClientRect().height;
        if (rowHeight) change(Math.min(count - 1, Math.max(0, Math.round(current.scrollTop / rowHeight))));
      }}
      onKeyDown={(event) => {
        const keys: Record<string, number> = {
          ArrowUp: value - 1, ArrowDown: value + 1, PageUp: value - 5, PageDown: value + 5, Home: 0, End: count - 1,
        };
        const index = keys[event.key];
        if (typeof index !== "number") return;
        event.preventDefault();
        select(index);
      }}>
      {Array.from({ length: count }, (_, index) =>
        <div className="time-wheel-option" key={index} id={id + "-" + index} role="option"
          aria-selected={value === index} onClick={() => select(index)}>{clockDigits(index)}</div>
      )}
    </div>
  </div>;
}

function TimePicker({ value, theme, close, choose }: {
  value: string | null; theme: Theme; close: () => void; choose: (value: string | null) => void;
}) {
  const [initial] = useState(() => (value ?? timeMoscow()).split(":").map(Number));
  const [hour, setHour] = useState(initial[0]);
  const [minute, setMinute] = useState(initial[1]);
  useEffect(() => {
    const telegram = window.Telegram?.WebApp;
    if (!telegram?.isVerticalSwipesEnabled || !telegram.isVersionAtLeast?.("7.7") || !telegram.disableVerticalSwipes || !telegram.enableVerticalSwipes) return;
    telegram.disableVerticalSwipes();
    return () => telegram.enableVerticalSwipes?.();
  }, []);

  return <Modal title="Выбрать время" theme={theme} close={close} centered>
    <div className="time-wheels">
      <TimeWheel label="Часы" count={24} initial={initial[0]} value={hour} change={setHour} />
      <TimeWheel label="Минуты" count={60} initial={initial[1]} value={minute} change={setMinute} />
    </div>
    <div className="time-picker-actions">
      <button className="secondary-button" type="button" onClick={() => choose(null)}>Без времени</button>
      <PaperButton onClick={() => choose(clockDigits(hour) + ":" + clockDigits(minute))}>Готово</PaperButton>
    </div>
  </Modal>;
}

export function TaskForm({ task, defaultCategory, categories, today, theme, onSave, onDelete, close, busy, example }: {
  task: Task | null; defaultCategory: string; categories: Category[]; today: string; theme: Theme;
  onSave: (draft: TaskDraft) => void; onDelete?: () => void; close: () => void; busy: boolean; example?: string;
}) {
  const [text, setText] = useState(task?.text ?? "");
  const [deadline, setDeadline] = useState<string | null>(task?.deadline ?? null);
  const [clock, setClock] = useState(task?.deadlineTime ?? null);
  const [timeOpen, setTimeOpen] = useState(false);
  const [recurrence, setRecurrence] = useState<Recurrence | null>(task?.recurrence ?? null);
  const [enabled, setEnabled] = useState(Boolean(task?.reminderEnabled && task.deadlineTime));
  const [offset, setOffset] = useState<ReminderOffset>(task?.reminderOffsetMinutes ?? (task ? 0 : 15));
  const [listId, setListId] = useState(task?.listId ?? defaultCategory);
  const [note, setNote] = useState(task?.note ?? "");
  const [noteOpen, setNoteOpen] = useState(Boolean(task?.note));
  const [menu, setMenu] = useState<"repeat" | "reminder" | "category" | null>(null);
  const [notificationHint, setNotificationHint] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<string | null>(null);
  const dateButtonRef = useRef<HTMLButtonElement>(null);
  const timeButtonRef = useRef<HTMLButtonElement>(null);
  const notificationTime = enabled && deadline && clock ? reminderLabel(deadline, clock, offset) : null;
  const draft: TaskDraft = {
    text: text.trim(), deadline, deadlineTime: clock, recurrence, reminderEnabled: enabled && Boolean(deadline && clock),
    reminderOffsetMinutes: offset, listId, note: note.trim() || null,
  };
  const changed = !task || Object.entries(draft).some(([field, value]) => {
    if (field === "reminderOffsetMinutes") return Boolean(value !== (task.reminderOffsetMinutes ?? 0));
    return value !== task[field as keyof Task];
  });
  const toggle = (name: typeof menu) => setMenu(menu === name ? null : name);

  function changeDate(value: string | null) {
    setDeadline(value);
    if (!value) {
      setClock(null);
      setEnabled(false);
      setRecurrence(null);
    }
  }

  function openDateCalendar(button: HTMLButtonElement) {
    dateButtonRef.current = button;
    setCalendarMonth(monthOf(deadline ?? today));
  }

  function closeDateCalendar() {
    setCalendarMonth(null);
    requestAnimationFrame(() => dateButtonRef.current?.focus({ preventScroll: true }));
  }

  function chooseCalendarDate(date: string) {
    changeDate(date);
    closeDateCalendar();
  }

  function closeTimePicker() {
    setTimeOpen(false);
    requestAnimationFrame(() => timeButtonRef.current?.focus({ preventScroll: true }));
  }

  return <><Modal title={task ? "Редактировать дело" : "Добавить дело"} theme={theme} close={close}>
    <form className="task-form" onSubmit={(event) => {
      event.preventDefault();
      if (draft.text && changed && !busy) onSave(draft);
    }}>
      <label className="field-title" htmlFor="task-text">Что нужно сделать?</label>
      <input id="task-text" className="form-line title-input" placeholder="Например, полить цветы" maxLength={200} required
        value={text} onChange={(event) => setText(event.currentTarget.value)} />
      {example && !text && <button className="text-button training-example" type="button" onClick={() => { setText(example); setDeadline(today); }}>Подставить «{example}»</button>}
      <DateField deadline={deadline} today={today} change={changeDate} openCalendar={openDateCalendar} theme={theme} />
      <button ref={timeButtonRef} className="form-line line-button time-field" type="button" aria-haspopup="dialog"
        aria-expanded={timeOpen} onClick={() => setTimeOpen(true)}>
        <Img name="time" theme={theme} />Время<span>{clock ?? "Не указано"}</span>
      </button>
      <ChoiceMenu theme={theme} label="Повтор" options={repeatOptions} value={recurrence} open={menu === "repeat"}
        onToggle={() => toggle("repeat")} disabled={!deadline} choose={(value) => { setRecurrence(value); setMenu(null); }} />
      <button type="button" className="form-line line-button reminder-switch" aria-pressed={enabled} disabled={!deadline || !clock} onClick={() => {
        const telegram = window.Telegram?.WebApp;
        if (!enabled && !example && telegram?.initDataUnsafe?.user?.allows_write_to_pm === false) {
          telegram.requestWriteAccess?.((granted) => setNotificationHint(granted ? "" : "Чтобы получать уведомления лично, разреши боту писать тебе."));
        }
        setEnabled(!enabled);
        if (enabled && menu === "reminder") setMenu(null);
      }}><Img name="bell" theme={theme} />Напомнить <span className="switch-track" /></button>
      {notificationTime && <div className="reminder-settings">
        <ChoiceMenu theme={theme} label="За сколько" options={reminderOptions} value={offset} open={menu === "reminder"}
          onToggle={() => toggle("reminder")} choose={(value) => { setOffset(value); setMenu(null); }} />
        <small>Уведомление {notificationTime.includes(" в ") ? "" : "в "}{notificationTime}</small>
        {notificationHint && <small role="status">{notificationHint}</small>}
      </div>}
      <p className="field-title category-label">Категория</p>
      <ChoiceMenu theme={theme} label="Категория" options={categories.map(({ id, title }) => ({ value: id, label: title, icon: categoryArt(id) }))}
        value={listId} open={menu === "category"} onToggle={() => toggle("category")} choose={(value) => { setListId(value); setMenu(null); }} />
      {noteOpen ? <label className="note-label" htmlFor="task-note">Заметка<textarea id="task-note" maxLength={500}
        value={note} onChange={(event) => setNote(event.currentTarget.value)} /></label>
        : <button className="line-button add-note" type="button" onClick={() => setNoteOpen(true)}><Img name="add-note" theme={theme} />Добавить заметку</button>}
      <div className="form-actions">
        <PaperButton type="submit" disabled={!draft.text || !changed || busy}>{task ? "Сохранить изменения" : "Добавить дело"}</PaperButton>
        {onDelete && <button className="text-button danger-text" type="button" onClick={() => setConfirm(true)}>Удалить дело</button>}
      </div>
    </form>
    {confirm && onDelete && <Confirm title="Удалить дело?" theme={theme} close={() => setConfirm(false)} busy={busy} confirm={onDelete}>
      {task?.text}
    </Confirm>}
  </Modal>
    {calendarMonth && <MonthCalendar month={calendarMonth} selected={deadline} theme={theme}
      minDate={deadline && deadline < today ? deadline : today} maxDate="9999-12-31"
      change={(offset) => setCalendarMonth(monthOf(calendarMonth, offset))}
      choose={chooseCalendarDate} today={() => chooseCalendarDate(today)} close={closeDateCalendar} />}
    {timeOpen && <TimePicker value={clock} theme={theme} close={closeTimePicker} choose={(value) => {
      if (value && !deadline) setDeadline(today);
      if (!value) {
        setEnabled(false);
        if (menu === "reminder") setMenu(null);
      }
      setClock(value);
      closeTimePicker();
    }} />}
  </>;
}

export function TaskDetails({ task, today, theme, edit, move, close }: {
  task: Task; today: string; theme: Theme; edit: () => void; move: () => void; close: () => void;
}) {
  const category = task.listTitle ?? (task.listId === "general" ? "Общий" : "Категория");
  return <Modal title={task.text} theme={theme} close={close}>
    <div className="task-details">
      <div className="line-button"><Img name={categoryArt(task.listId)} theme={theme} />{category}</div>
      <div className="form-line line-button"><Img name="time" theme={theme} />
        {[relativeDate(task.deadline, today), task.deadlineTime].filter(Boolean).join(", ")}
        {!task.completedAt && <button className="text-button details-move" onClick={move}>Перенести</button>}
      </div>
      {task.recurrence && <p className="form-line">{repeatOptions.find((entry) => entry.value === task.recurrence)?.label}</p>}
      {task.note && <p className="form-line task-note-display">{task.note}</p>}
      <button className="text-button details-edit" onClick={edit}>Редактировать</button>
    </div>
  </Modal>;
}

export function MoveTask({ task, today, theme, busy, close, move }: {
  task: Task; today: string; theme: Theme; busy: boolean; close: () => void;
  move: (date: string, time?: string | null) => void;
}) {
  const [custom, setCustom] = useState(false);
  const [date, setDate] = useState(task.deadline && task.deadline >= today ? task.deadline : today);
  const [clock, setClock] = useState(task.deadlineTime ?? "");
  const [invalid, setInvalid] = useState(false);
  return <Modal title="Перенести дело" theme={theme} close={close}>
    <p className="sheet-summary">{task.text} · {[relativeDate(task.deadline, today), task.deadlineTime].filter(Boolean).join(", ")}</p>
    <div className="move-options">
      <button className="form-line line-button" disabled={busy} onClick={() => move(today)}><Img name="calendar" theme={theme} />На сегодня<Img name="next" theme={theme} /></button>
      <button className="form-line line-button" disabled={busy} onClick={() => move(addDays(today, 1))}><Img name="calendar" theme={theme} />На завтра<Img name="next" theme={theme} /></button>
      <button className="form-line line-button" aria-expanded={custom} onClick={() => setCustom(!custom)}><Img name="calendar" theme={theme} />Выбрать дату и время<Img name="next" theme={theme} /></button>
    </div>
    {custom && <form className="move-form" onSubmit={(event) => {
      event.preventDefault();
      const time = normalizeTime(clock);
      if (time === null) setInvalid(true);
      else move(date, time || null);
    }}>
      <label>Дата<input type="date" min={today} value={date} required onChange={(event) => setDate(event.currentTarget.value)} /></label>
      <label>Время<input type="text" inputMode="numeric" aria-invalid={invalid} value={clock} placeholder="Не указано"
        onChange={(event) => { setClock(event.currentTarget.value); setInvalid(false); }} maxLength={5} /></label>
      {invalid && <p className="field-error" role="alert">Введите время от 00:00 до 23:59.</p>}
      <PaperButton type="submit" disabled={busy}>Перенести</PaperButton>
    </form>}
  </Modal>;
}
