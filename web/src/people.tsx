import { useRef, useState } from "react";
import {
  BOT_LINK, addDays, type Family, type Invite, type InvitePreview, type InviteStatus, type Me,
  type Profile, type Task, type TaskDraft, type Theme,
} from "./model";
import { TaskForm } from "./tasks";
import { Avatar, Confirm, Header, HERO_NAMES, heroId, Img, Modal, PaperButton, TaskRow, WeekStrip } from "./ui";

export function ProfileFlow({ theme, initial, invitation, busy, onSave, onClose }: {
  theme: Theme; initial?: Profile; invitation?: boolean; busy: boolean;
  onSave: (profile: Profile) => void; onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [hero, setHero] = useState(initial?.heroId ?? heroId(3));
  const [chooseHero, setChooseHero] = useState(false);
  return <section className="story profile-story">
    {chooseHero ? <>
      <button className="icon-btn story-back" aria-label="Назад" onClick={() => setChooseHero(false)}><Img name="back" theme={theme} /></button>
      <div className="story-copy">
        <h1>Выбери себе героя</h1>
        <div className="member-row profile-preview"><Avatar name={name} hero={hero} theme={theme} />{name.trim()}</div>
        <div className="hero-grid" aria-label="Герои">
          {HERO_NAMES.map((title, index) => {
            const id = heroId(index);
            return <button key={id} aria-label={title} aria-pressed={hero === id} onClick={() => setHero(id)}>
              <Avatar name={title} hero={id} theme={theme} />
              {hero === id && <Img className="hero-tick" name="hero-tick" />}
            </button>;
          })}
        </div>
      </div>
      <div className="story-actions"><PaperButton onClick={() => onSave({ name: name.trim(), heroId: hero })} disabled={busy}>Готово</PaperButton></div>
    </> : <>
      <button className="icon-btn story-back" aria-label="Назад" onClick={onClose}><Img name="back" theme={theme} /></button>
      <form className="story-form" onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) setChooseHero(true);
      }}>
        <div className="story-copy">
          <h1>Как тебя зовут?</h1>
          <p>Это имя увидят домашние в разделе «Семья».</p>
          <input className="form-line title-input profile-name" placeholder="Имя или никнейм" aria-label="Имя или никнейм"
            autoComplete="nickname" value={name} maxLength={64} onChange={(event) => setName(event.currentTarget.value)} />
        </div>
        <div className="story-actions">
          <PaperButton type="submit" disabled={!name.trim()}>Дальше</PaperButton>
          {!invitation && <button className="text-button" type="button" onClick={onClose}>Позже</button>}
        </div>
      </form>
    </>}
  </section>;
}

export const invitationMessage: Partial<Record<InviteStatus, string>> = {
  sole_owner: "Ты единственный участник своей семьи. Перейти в другую семью можно, когда есть кому передать владение.",
  used: "Приглашение уже использовали. Попроси прислать новую ссылку.",
  invalid: "Приглашение больше не действует. Попроси прислать новую ссылку.",
  profile_required: "Введи имя и выбери героя, чтобы вступить в семью.",
  transfer: "Текущая семья изменилась. Открой приглашение заново, чтобы подтвердить переход.",
};

export function InvitationEntry({ invite, me, theme, busy, accept, cancel }: {
  invite: InvitePreview; me: Me; theme: Theme; busy: boolean; accept: () => void; cancel: () => void;
}) {
  const available = invite.status === "ready" || invite.status === "transfer";
  const [confirming, setConfirming] = useState(false);
  const inviter = invite.inviter;
  return <section className="story invitation-story">
    <div className="story-copy">
      {available && <Avatar hero={inviter?.heroId} name={inviter?.name ?? "Семья"} theme={theme} />}
      <h1>{available ? inviter ? inviter.name + " приглашает тебя в семью" : "Тебя приглашают в семью" : "Приглашение в семью"}</h1>
      <p>{available ? "Вместе сможете вести общий список и видеть, какие дела уже сделаны." : invitationMessage[invite.status]}</p>
    </div>
    <div className="story-actions">
      {available && <PaperButton disabled={busy} onClick={() => invite.status === "transfer" ? setConfirming(true) : accept()}>Принять приглашение</PaperButton>}
      <button className="text-button" onClick={cancel}>{me.hasFamily ? "Вернуться к своей семье" : "Закрыть"}</button>
    </div>
    {confirming && <Modal title="Перейти в другую семью?" theme={theme} centered close={() => setConfirming(false)}>
      <p>Ты выйдешь из текущей семьи. Её дела останутся у домашних. Если ты создатель, владение получит самый давний оставшийся участник.</p>
      <div className="confirm-actions">
        <button className="secondary-button" onClick={() => setConfirming(false)}>Отмена</button>
        <PaperButton disabled={busy} onClick={() => { setConfirming(false); accept(); }}>Перейти</PaperButton>
      </div>
    </Modal>}
  </section>;
}

export function InvitePanel({ invite, theme, close }: { invite: Invite; theme: Theme; close: () => void }) {
  const [notice, setNotice] = useState("");
  const link = invite.miniAppLink || invite.botLink;
  const value = link || invite.code;
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(link ? "Ссылка скопирована" : "Код скопирован");
    } catch {
      setNotice("Можно выделить и скопировать вручную.");
    }
  }
  return <Modal title="Пригласить домашних" close={close} theme={theme}>
    <p>Отправь ссылку тому, с кем хочешь вести общие дела.</p>
    <label className="invite-value">{link ? "Ссылка для приглашения" : "Код приглашения"}
      <input readOnly value={value} onFocus={(event) => event.currentTarget.select()} />
    </label>
    <div className="invite-actions">
      <button className="secondary-button" onClick={() => void copy()}>Копировать</button>
      {link && <a className="secondary-button" href={"https://t.me/share/url?url=" + encodeURIComponent(link)} target="_blank" rel="noreferrer" onClick={(event) => {
        if (!window.Telegram?.WebApp?.openTelegramLink) return;
        event.preventDefault();
        window.Telegram.WebApp.openTelegramLink(event.currentTarget.href);
      }}>Отправить</a>}
    </div>
    {notice && <p className="copy-notice" role="status">{notice}</p>}
    <PaperButton onClick={close}>Готово</PaperButton>
  </Modal>;
}

export function FamilyPage({ family, me, theme, close, profile, onInvite, remove, busy, invited, onHelp }: {
  family: Family; me: Me; theme: Theme; close: () => void; profile: () => void; onInvite: () => void;
  remove: (chatId: number) => Promise<boolean>; busy: boolean; invited: boolean; onHelp: () => void;
}) {
  const [revealed, setRevealed] = useState<number | null>(null);
  const [pending, setPending] = useState<number | null>(null);
  const gesture = useRef<{ x: number; y: number; id: number } | null>(null);
  const selected = family.members.find((member) => member.chatId === pending);
  const owner = family.members.find((member) => member.chatId === family.ownerChatId);
  const self = family.members.find((member) => member.chatId === me.user.chatId);
  const solo = family.members.length === 1 && self;
  const profileButton = <button className="text-button family-profile" onClick={profile}>{me.user.heroId ? "Мой профиль" : "Указать имя"}</button>;
  return <section className="family-page">
    <Header title="Семья" back={close} theme={theme} trailing={profileButton} />
    {solo ? <div className="family-intro">
      <Img name="family-art" theme={theme} />
      <h2>Мысли читать необязательно</h2>
      <p>Пригласи домашних и смотри, что уже сделано.</p>
      <PaperButton onClick={onInvite} disabled={busy} outline>Пригласить</PaperButton>
    </div> : <>
      <h2 className="family-label">Участники</h2>
      <div className="members">
        {family.members.map((member) => {
          const own = member.chatId === me.user.chatId;
          const isOwner = member.chatId === family.ownerChatId;
          const canRemove = family.canManageMembers && !isOwner;
          return <div key={member.chatId} className="member-swipe">
            <div className={"member-row" + (revealed === member.chatId ? " member-revealed" : "")} onPointerDown={(event) => {
              if (!canRemove) return;
              gesture.current = { x: event.clientX, y: event.clientY, id: member.chatId };
              if (!(event.target instanceof HTMLButtonElement)) event.currentTarget.setPointerCapture?.(event.pointerId);
            }} onPointerCancel={() => { gesture.current = null; }} onPointerUp={(event) => {
              const start = gesture.current;
              gesture.current = null;
              if (!start || Math.abs(event.clientY - start.y) > 40 || start.id !== member.chatId) return;
              if (event.clientX - start.x < -38) setRevealed(member.chatId);
              else if (event.clientX - start.x > 38) setRevealed(null);
            }}>
              <Avatar name={member.name} hero={member.heroId} theme={theme} />
              <span className="member-name">{member.name}</span>{own && <small>(Вы)</small>}
              {isOwner && <small className="owner-tag">Создатель</small>}
              {canRemove && revealed !== member.chatId && <button className="member-access" onClick={() => setRevealed(member.chatId)}
                aria-label={"Действия с участником " + member.name}>⋯</button>}
            </div>
            {canRemove && revealed === member.chatId && <button className="danger-button swipe-delete" aria-label={"Удалить " + member.name} onClick={() => setPending(member.chatId)}>Удалить</button>}
          </div>;
        })}
      </div>
      {invited && <p className="joined-message" role="status">{owner ? "Ты в семье. Создатель — " + owner.name : "Ты в семье"}</p>}
      <button className="invite-illustrated" onClick={onInvite} disabled={busy}><Img name="invite-art" theme={theme} />Пригласить</button>
    </>}
    <button className="text-button support-link" onClick={onHelp}>Помощь</button>
    {selected && <Confirm title="Удалить участника?" theme={theme} busy={busy} close={() => setPending(null)}
      confirm={() => { void remove(selected.chatId).then((success) => { if (success) { setPending(null); setRevealed(null); } }); }}>
      {selected.name} потеряет доступ к общим делам.
    </Confirm>}
  </section>;
}

const demoDate = "2026-05-10";
const demoTask = "Покормить кота";
const emptyDemo: Task = {
  id: 0, text: demoTask, listId: "general", listTitle: "Общий", deadline: demoDate, deadlineTime: null,
  note: null, recurrence: null, reminderEnabled: false, completedAt: null,
};

export function Onboarding({ theme, finish }: { theme: Theme; finish: (goToFamily: boolean) => void }) {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState(false);
  const [task, setTask] = useState(emptyDemo);
  const [week, setWeek] = useState(demoDate);
  const [date, setDate] = useState(demoDate);
  function addDemo(draft: TaskDraft) {
    const deadline = draft.deadline || demoDate;
    setTask({ ...emptyDemo, ...draft, deadline });
    setDate(deadline);
    setWeek(addDays(deadline, -new Date(deadline + "T00:00:00Z").getUTCDay()));
    setForm(false);
    setStep(2);
  }
  return <section className={"story onboarding onboarding-" + step}>
    {step === 1 ? <button className="text-button story-skip" onClick={() => finish(false)}>Пропустить</button>
      : <button className="text-button story-back" onClick={() => setStep(step - 1)}>‹ Назад</button>}
    <div className="story-copy">
      {step === 1 && <><h1>Добавь<br />первое дело</h1><Img className="onboarding-art" name="onboarding-cat" theme={theme} />
        <p>Нажми на котика и добавь «Покормить кота». В форме можно выбрать день.</p></>}
      {step === 2 && <><h1>Найди и отметь дело</h1><p>На главной — дела по датам.<br />В «Списках» — по категориям.</p>
        <WeekStrip theme={theme} start={week} selected={date} change={setWeek} choose={setDate} marks={new Set([task.deadline ?? demoDate])} />
        <p>{task.completedAt ? "Готово! Котик доволен." : "Нажми на отметку, когда дело сделано."}</p>
        {date === task.deadline ? <TaskRow task={task} today={demoDate} members={[]} theme={theme} layout="home" busy={false}
          onComplete={() => setTask({ ...task, completedAt: "2026-05-10T12:00:00Z" })} />
          : <p className="demo-no-tasks">На этот день дел нет</p>}
        <Img className="onboarding-wait" name={task.completedAt ? "onboarding-fed" : "onboarding-wait"} theme={theme} />
      </>}
      {step === 3 && <><h1>Семья</h1><Img className="onboarding-family" name="family-art" theme={theme} />
        <h2>Мысли читать необязательно</h2><p>Пригласи домашних и смотри, что уже сделано.</p></>}
    </div>
    <div className="story-actions">
      {step === 1 && <button className="training-cat" onClick={() => setForm(true)}>
        <span><Img name="nav-home" theme={theme} /><Img className="nav-plus" name="nav-plus" /></span>Добавить дело
      </button>}
      <div className="story-steps" aria-label={"Шаг " + step + " из 3"}>{[1, 2, 3].map((number) => <i key={number} className={step === number ? "current" : ""} />)}</div>
      {step === 2 && <PaperButton onClick={() => setStep(3)}>Перейти в «Семью»</PaperButton>}
      {step === 3 && <><PaperButton outline onClick={() => finish(true)}>Пригласить</PaperButton><button className="text-button" onClick={() => finish(false)}>Позже</button></>}
    </div>
    {form && <TaskForm task={null} defaultCategory="general" categories={[{ id: "general", title: "Общий", count: 0, tasks: [] }]}
      today={demoDate} theme={theme} onSave={addDemo} close={() => setForm(false)} busy={false} example={demoTask} />}
  </section>;
}

export function HelpPage({ theme, back }: { theme: Theme; back: () => void }) {
  return <section className="help-page">
    <Header title="Помощь" theme={theme} subtitle="Как пользоваться Котиком" />
    <Img className="help-cat" name="help-cat" theme={theme} />
    <section><h2>Главная</h2><p>Дела на сегодня, завтра и просроченные. В календаре можно выбрать другую дату.</p></section>
    <section><h2>Списки</h2><p>Открывай категории, чтобы найти свои дела, в том числе дела без срока.</p></section>
    <section><h2>Добавление и выполнение</h2><p>Нажми на котика внизу, чтобы добавить дело. Отметь квадрат, когда дело сделано.</p></section>
    <section><h2>Семья</h2><p>Приглашай домашних, чтобы вместе вести общие дела.</p></section>
    <PaperButton onClick={back}>Вернуться к делам</PaperButton>
  </section>;
}

export function NoFamily({ theme, message }: { theme: Theme; message?: string }) {
  return <section className="story invitation-story">
    <div className="story-copy"><Img className="help-cat" name="help-cat" theme={theme} /><h1>Добро пожаловать!</h1>
      <p>{message || "Создай семью в боте или открой ссылку-приглашение от домашних."}</p></div>
    <div className="story-actions"><a className="paper-button" href={BOT_LINK} onClick={(event) => {
      if (!window.Telegram?.WebApp?.openTelegramLink) return;
      event.preventDefault();
      window.Telegram.WebApp.openTelegramLink(BOT_LINK);
    }}>Открыть бота</a><button className="text-button" onClick={() => window.Telegram?.WebApp?.close?.()}>Вернуться</button></div>
  </section>;
}
