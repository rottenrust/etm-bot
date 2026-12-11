import { createRoot } from "react-dom/client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  addDays, api, ApiError, categoriesFor, dateLabel, monthOf, monthRange, relativeDate,
  taskCount, todayMoscow, weekOf, type Family, type Home, type Invite, type InvitePreview,
  type InviteStatus, type Lists, type Me, type Profile, type Task, type TaskDraft, type Theme,
} from "./model";
import {
  CategoryGrid, CategoryTasks, DoneRows, EmptyState, Footer, Header, HomeHeader, Overdue,
  MonthCalendar, TaskRow, WeekStrip, categoryArt, UiError,
} from "./ui";
import { MoveTask, TaskDetails, TaskForm } from "./tasks";
import { FamilyPage, HelpPage, InvitePanel, InvitationEntry, invitationMessage, NoFamily, Onboarding, ProfileFlow } from "./people";
import "./styles.css";

type View = "home" | "lists" | "family" | "help";
type Entry = "loading" | "no-family" | "onboarding" | "invite" | "ready";
type Overlay = "month" | "add" | "details" | "edit" | "move" | "share";
const emptyLists: Lists = { categories: [], missingPresets: [] };
const onboardingKey = "kotik-onboarding-seen";
const themeKey = "kotik-theme";

function useTheme() {
  const preferred = useCallback((): Theme => window.Telegram?.WebApp?.colorScheme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"), []);
  const [systemTheme, setSystemTheme] = useState(preferred);
  const [selectedTheme, setSelectedTheme] = useState<Theme | null>(() => {
    try {
      const saved = localStorage.getItem(themeKey);
      return saved === "light" || saved === "dark" ? saved : null;
    } catch {
      return null;
    }
  });
  const theme = selectedTheme ?? systemTheme;
  useEffect(() => {
    const telegram = window.Telegram?.WebApp;
    const media = matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemTheme(preferred());
    telegram?.onEvent?.("themeChanged", update);
    media.addEventListener("change", update);
    return () => {
      telegram?.offEvent?.("themeChanged", update);
      media.removeEventListener("change", update);
    };
  }, [preferred]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const color = theme === "dark" ? "#13171d" : "#f7efe1";
    try {
      window.Telegram?.WebApp?.setHeaderColor?.(color);
      window.Telegram?.WebApp?.setBackgroundColor?.(color);
    } catch {
      // Older Telegram clients may only accept their own theme colors.
    }
  }, [theme]);

  function toggleTheme() {
    const next = theme === "light" ? "dark" : "light";
    setSelectedTheme(next);
    try {
      localStorage.setItem(themeKey, next);
    } catch {
      // The selected theme still applies for this session.
    }
  }
  return { theme, toggleTheme };
}

function App() {
  const { theme, toggleTheme } = useTheme();
  const [entry, setEntry] = useState<Entry>("loading");
  const [view, setView] = useState<View>("home");
  const [helpBack, setHelpBack] = useState<View>("home");
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [profile, setProfile] = useState<"settings" | "invite" | null>(null);
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [invitation, setInvitation] = useState<Invite | null>(null);
  const [joined, setJoined] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [home, setHome] = useState<Home | null>(null);
  const [lists, setLists] = useState<Lists | null>(null);
  const [family, setFamily] = useState<Family | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [date, setDate] = useState<string | null>(null);
  const [week, setWeek] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [markedDates, setMarkedDates] = useState<string[]>([]);
  const [marksRevision, setMarksRevision] = useState(0);
  const [task, setTask] = useState<Task | null>(null);
  const [feedback, setFeedback] = useState("");
  const [accessMessage, setAccessMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const pendingHome = useRef<AbortController | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const today = home?.today ?? todayMoscow();
  const weekStart = week ?? weekOf(date ?? today);
  const categories = categoriesFor(lists ?? emptyLists);
  const category = categories.find((item) => item.id === categoryId);
  const report = useCallback((error: unknown) => {
    setFeedback(error instanceof Error ? error.message : "Не удалось выполнить запрос");
    clearTimeout(feedbackTimer.current);
    feedbackTimer.current = setTimeout(() => setFeedback(""), 6000);
  }, []);

  useEffect(() => {
    window.Telegram?.WebApp?.ready?.();
    window.Telegram?.WebApp?.expand?.();
    const controller = new AbortController();
    async function start() {
      try {
        const identity = await api<Me>("/api/me", "GET", undefined, controller.signal);
        setMe(identity);
        if (identity.hasInvite) {
          const invite = await api<InvitePreview>("/api/family/invite/preview", "GET", undefined, controller.signal);
          if (invite.status !== "already_member") {
            setPreview(invite);
            setEntry("invite");
            return;
          }
          setView("family");
          setEntry("ready");
          return;
        }
        setEntry(identity.hasFamily ? localStorage.getItem(onboardingKey) ? "ready" : "onboarding" : "no-family");
      } catch (reason) {
        if (controller.signal.aborted) return;
        if (!(reason instanceof ApiError && reason.status === 401)) report(reason);
        setEntry("no-family");
      }
    }
    void start();
    return () => {
      controller.abort();
      clearTimeout(feedbackTimer.current);
    };
  }, [report]);

  const loadHome = useCallback(async (selected: string | null) => {
    pendingHome.current?.abort();
    const request = new AbortController();
    pendingHome.current = request;
    try {
      const result = await api<Home>(selected ? "/api/home?mode=calendar&date=" + encodeURIComponent(selected) : "/api/home?mode=nearest", "GET", undefined, request.signal);
      if (!request.signal.aborted) setHome(result);
    } catch (reason) {
      if (!request.signal.aborted) throw reason;
    }
  }, []);

  const closeOverlay = useCallback(() => {
    setOverlay(null);
    setTask(null);
  }, []);

  const resetFamilyData = useCallback(() => {
    pendingHome.current?.abort();
    setHome(null);
    setFamily(null);
    setLists(null);
    setCategoryId("");
    setWeek(null);
    setDate(null);
    setMarkedDates([]);
    closeOverlay();
  }, [closeOverlay]);

  const handleRefreshError = useCallback(async (reason: unknown) => {
    if (reason instanceof ApiError && reason.status === 401) {
      resetFamilyData();
      setProfile(null);
      setAccessMessage(reason.message);
      setEntry("no-family");
      return;
    }
    if (reason instanceof ApiError && reason.status === 403) {
      try {
        const refreshed = await api<Me>("/api/me");
        if (!refreshed.hasFamily) {
          resetFamilyData();
          setMe(refreshed);
          setProfile(null);
          setAccessMessage("Доступ к этой семье закрыт. Вступить в семью можно по новому приглашению.");
          setEntry("no-family");
          return;
        }
        if (refreshed.familyId !== me?.familyId) {
          resetFamilyData();
          setMe(refreshed);
          setView("home");
          return;
        }
      } catch (error) {
        report(error);
        return;
      }
    }
    report(reason);
  }, [me?.familyId, report, resetFamilyData]);

  useEffect(() => {
    if (entry !== "ready") return;
    void loadHome(date).catch(handleRefreshError);
    return () => pendingHome.current?.abort();
  }, [entry, date, loadHome, handleRefreshError]);

  useEffect(() => {
    if (entry !== "ready") return;
    const controller = new AbortController();
    let running = false;
    async function refresh(initial = false) {
      if (running || controller.signal.aborted || busyRef.current) return;
      running = true;
      try {
        const [latestLists, latestFamily] = await Promise.all([
          api<Lists>("/api/lists", "GET", undefined, controller.signal),
          api<Family>("/api/family", "GET", undefined, controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setLists(latestLists);
        setFamily(latestFamily);
        if (!initial) {
          await loadHome(date);
          setMarksRevision((value) => value + 1);
        }
      } catch (reason) {
        if (!controller.signal.aborted) await handleRefreshError(reason);
      } finally {
        running = false;
      }
    }
    function onFocus() {
      if (document.visibilityState === "visible") void refresh();
    }
    void refresh(true);
    const ticker = window.setInterval(onFocus, 5000);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      controller.abort();
      window.clearInterval(ticker);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [entry, date, loadHome, handleRefreshError]);

  useEffect(() => {
    if (entry !== "ready" || view !== "home") return;
    const controller = new AbortController();
    const range = overlay === "month" && month ? monthRange(month) : { from: weekStart, to: addDays(weekStart, 6) };
    void api<{ dates?: string[] }>("/api/calendar?from=" + range.from + "&to=" + range.to, "GET", undefined, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setMarkedDates(result.dates ?? []); })
      .catch((reason) => { if (!controller.signal.aborted) void handleRefreshError(reason); });
    return () => controller.abort();
  }, [entry, view, weekStart, overlay, month, marksRevision, handleRefreshError]);

  useEffect(() => {
    if (!task || !lists) return;
    const latest = lists.categories.flatMap((item) => item.tasks).find((item) => item.id === task.id);
    if (!latest) closeOverlay();
    else if (overlay === "details" || overlay === "move") setTask(latest);
  }, [lists, task?.id, overlay, closeOverlay]);

  async function run(action: () => Promise<void>): Promise<boolean> {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setFeedback("");
    try {
      await action();
      return true;
    } catch (reason) {
      await handleRefreshError(reason);
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function refreshAfterWrite() {
    try {
      const [nextLists] = await Promise.all([api<Lists>("/api/lists"), loadHome(date)]);
      setLists(nextLists);
      setMarksRevision((value) => value + 1);
    } catch (reason) {
      await handleRefreshError(reason);
    }
  }

  function go(to: View, resetCategory = true) {
    closeOverlay();
    setView(to);
    if (resetCategory) setCategoryId("");
    if (to !== "family") setJoined(false);
    window.scrollTo(0, 0);
  }

  function pickDate(value: string) {
    setDate(value === today ? null : value);
    setWeek(weekOf(value));
    setOverlay(null);
  }

  function finishOnboarding(goToFamily: boolean) {
    localStorage.setItem(onboardingKey, "1");
    setEntry("ready");
    if (goToFamily) {
      go("family");
      void makeInvite();
    }
  }

  async function makeInvite() {
    await run(async () => {
      const result = await api<Invite>("/api/family/invite", "POST", {});
      setInvitation(result);
      setOverlay("share");
    });
  }

  async function acceptInvite(values?: Profile) {
    if (!me || !preview) return;
    if (!values && !me.user.heroId) {
      setProfile("invite");
      return;
    }
    await run(async () => {
      const result = await api<{ status: InviteStatus; me: Me | null }>("/api/family/invite/accept", "POST", {
        profile: values,
        transferFrom: preview.status === "transfer" ? me.familyId : undefined,
      });
      if (!result.me) {
        if (result.status === "transfer") throw new Error(invitationMessage.transfer);
        setPreview({ status: result.status, inviter: null });
        setProfile(null);
        return;
      }
      resetFamilyData();
      setMe(result.me);
      setEntry("ready");
      setProfile(null);
      setView("family");
      setJoined(result.status === "success");
      localStorage.setItem(onboardingKey, "1");
    });
  }

  const members = family?.members ?? [];
  const rowActions = {
    today, theme, members, busy,
    onTask: (item: Task) => { setTask(item); setOverlay("details"); },
    onComplete: (item: Task) => void run(async () => {
      await api("/api/tasks/" + item.id + "/complete", "POST", {});
      await refreshAfterWrite();
    }),
  };
  const displayTasks = date && home?.selectedDate !== date ? [] : home?.sections ?? [];
  const overdue = displayTasks.find((section) => section.id === "overdue");
  const feed = date ? displayTasks.filter((section) => section.date === date) : displayTasks.filter((section) => section.id !== "overdue");
  const noTasks = home && !(home.hasAnyTasks ?? home.sections.some((section) => section.tasks.length));
  const dayTasks = home?.sections.find((section) => section.date === today)?.tasks ?? [];
  const todayDone = !date && dayTasks.length > 0 && dayTasks.every((item) => item.completedAt);
  const marks = new Set([...markedDates, ...(home?.calendar ?? []).filter((item) => item.hasTasks).map((item) => item.date)]);
  const help = () => { setHelpBack(view); go("help", false); };
  const openAdd = () => setOverlay("add");
  const mainPage = entry === "ready" && !profile;

  return <UiError.Provider value={feedback}>
    <main className={"app-shell" + (mainPage && view !== "help" ? " with-nav" : "")} data-view={mainPage ? view : entry} aria-busy={busy}>
      {entry === "loading" && <div className="loading" role="status">Загружаем дела…</div>}
      {entry === "no-family" && <NoFamily theme={theme} message={accessMessage} />}
      {entry === "onboarding" && <Onboarding theme={theme} finish={finishOnboarding} />}
      {entry === "invite" && preview && me && !profile && <InvitationEntry invite={preview} me={me} theme={theme} busy={busy}
        accept={() => void acceptInvite()} cancel={() => {
          if (me.hasFamily) { setEntry("ready"); go("family"); }
          else setEntry("no-family");
        }} />}
      {profile && me && <ProfileFlow key={profile} theme={theme} initial={me.user.heroId ? me.user : undefined} invitation={profile === "invite"}
        busy={busy} onClose={() => setProfile(null)} onSave={(values) => {
          if (profile === "invite") void acceptInvite(values);
          else void run(async () => {
            const updated = await api<Me>("/api/me", "PATCH", values);
            setMe(updated);
            setProfile(null);
            setFamily(await api<Family>("/api/family"));
          });
        }} />}
      {mainPage && view === "home" && <>
        <HomeHeader theme={theme} toggleTheme={toggleTheme} openCalendar={() => { setMonth(monthOf(date ?? today)); setOverlay("month"); }} />
        <WeekStrip start={weekStart} selected={date ?? today} theme={theme} marks={marks} change={setWeek} choose={pickDate} />
        {date ? <div className="home-date">
          <h2>{dateLabel(date, true)}</h2>
          {home?.selectedDate !== date ? <p role="status">Загружаем дела…</p> : (feed[0]?.tasks.length ?? 0) > 0
            ? <>
              {feed[0].tasks.filter((item) => !item.completedAt).map((item) => <TaskRow key={item.id} task={item} layout="home" {...rowActions} />)}
              <DoneRows tasks={feed[0].tasks.filter((item) => item.completedAt)} label="Выполнено" layout="home" {...rowActions} />
            </>
            : <EmptyState image="empty-date" theme={theme} title="На этот день дел нет" caption="Можно оставить день свободным." />}
        </div> : noTasks ? <EmptyState image="empty-home" theme={theme} title="Дел пока нет" caption="Самое время добавить первое." arrow /> : <>
          <Overdue tasks={overdue?.tasks.filter((item) => !item.completedAt) ?? []} {...rowActions} />
          <div className="home-feed">
            {feed.filter((section) => section.tasks.length).map((section) => {
              const active = section.tasks.filter((item) => !item.completedAt);
              return <section className="home-section" key={section.id}>
                <h2>{section.date ? relativeDate(section.date, today) : "Без срока"}</h2>
                {section.date === today && todayDone && <EmptyState image="empty-done" theme={theme} title="На сегодня всё!" caption="Котик доволен." />}
                {active.map((item) => <TaskRow key={item.id} task={item} layout="home" {...rowActions} />)}
                <DoneRows tasks={section.tasks.filter((item) => item.completedAt)} label="Выполнено" layout="home" {...rowActions} />
              </section>;
            })}
            <DoneRows tasks={overdue?.tasks.filter((item) => item.completedAt) ?? []} label="Выполнено ранее" layout="home" {...rowActions} />
          </div>
        </>}
        <button className="text-button support-link" onClick={help}>Помощь</button>
      </>}
      {mainPage && view === "lists" && <section className="lists-page">
        {category ? <>
          <Header title={category.title} subtitle={taskCount(category.count, true)} icon={categoryArt(category.id)} back={() => setCategoryId("")} theme={theme} />
          <CategoryTasks category={category} {...rowActions} />
        </> : <>
          <Header title="Списки" theme={theme} back={() => go("home")} />
          <CategoryGrid categories={categories} theme={theme} onChoose={(id) => { setCategoryId(id); window.scrollTo(0, 0); }} />
          {lists?.missingPresets.some((item) => item.id === "dacha" || item.id === "vacation") && <details className="other-lists">
            <summary>Добавить категорию</summary>
            {lists.missingPresets.filter((item) => item.id === "dacha" || item.id === "vacation").map(({ id, title }) => <button key={id}
              className="secondary-button" disabled={busy} onClick={() => void run(async () => {
                await api("/api/lists", "POST", { presetId: id });
                setLists(await api<Lists>("/api/lists"));
              })}>{title}</button>)}
          </details>}
        </>}
      </section>}
      {mainPage && view === "family" && me && family && <FamilyPage family={family} me={me} theme={theme} close={() => go("home")}
        profile={() => setProfile("settings")} onInvite={() => void makeInvite()} onHelp={help} busy={busy} invited={joined}
        remove={(chatId) => run(async () => setFamily(await api<Family>("/api/family/members/" + chatId, "DELETE")))} />}
      {mainPage && view === "help" && <HelpPage theme={theme} back={() => go(helpBack, false)} />}
      {mainPage && view !== "help" && <Footer page={view} theme={theme} done={todayDone} empty={Boolean(noTasks && !date)}
        onLists={() => go("lists")} onAdd={openAdd} onFamily={() => go("family")} />}
      {mainPage && overlay === "month" && month && <MonthCalendar month={month} selected={date ?? today} theme={theme} marks={marks}
        change={(offset) => setMonth(monthOf(month, offset))} choose={pickDate} today={() => pickDate(today)} close={closeOverlay} />}
      {mainPage && overlay === "details" && task && <TaskDetails task={task} today={today} theme={theme} close={closeOverlay}
        edit={() => setOverlay("edit")} move={() => setOverlay("move")} />}
      {mainPage && overlay === "move" && task && <MoveTask task={task} today={today} theme={theme} busy={busy}
        close={() => setOverlay("details")} move={(deadline, deadlineTime) => void run(async () => {
          await api("/api/tasks/" + task.id + "/deadline", "PATCH", { deadline, deadlineTime });
          closeOverlay();
          await refreshAfterWrite();
        })} />}
      {mainPage && (overlay === "add" || (overlay === "edit" && task)) && <TaskForm
        key={task?.id ?? "new"} task={overlay === "edit" ? task : null} categories={categories} theme={theme} today={today} busy={busy}
        defaultCategory={view === "lists" && categoryId ? categoryId : "general"}
        close={() => overlay === "edit" ? setOverlay("details") : closeOverlay()}
        onSave={(values: TaskDraft) => void run(async () => {
          if (values.listId !== "general") {
            const available = lists ?? await api<Lists>("/api/lists");
            if (!available.categories.some((item) => item.id === values.listId)) await api("/api/lists", "POST", { presetId: values.listId });
          }
          if (task && overlay === "edit") await api("/api/tasks/" + task.id, "PATCH", values);
          else await api("/api/tasks", "POST", values);
          closeOverlay();
          await refreshAfterWrite();
        })}
        onDelete={task && overlay === "edit" ? () => void run(async () => {
          await api("/api/tasks/" + task.id, "DELETE");
          closeOverlay();
          await refreshAfterWrite();
        }) : undefined} />}
      {mainPage && overlay === "share" && invitation && <InvitePanel invite={invitation} theme={theme} close={closeOverlay} />}
      {feedback && !overlay && <p className="toast" role="alert">{feedback}</p>}
    </main>
  </UiError.Provider>;
}

createRoot(document.getElementById("root")!).render(<App />);
