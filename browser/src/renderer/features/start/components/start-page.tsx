/**
 * The Oya start page (index.html's #start-page): drawn by the shell where a
 * new tab's page would be. Beside an ink "See it live" panel it has the task
 * box and a short list of examples a person can watch run. The task box's
 * text is the view's own; Enter or the send button hands it to the agent,
 * Shift+Enter is a new line, and an example runs as if typed. Each arrival replays the page's entrance and puts
 * the address bar in charge of keyboard focus. An incognito window has no
 * task box, since no agent works there: it says what the window keeps instead.
 */
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { incognito, useViewModel } from '../../../hooks/index.ts';
import { Button, IconButton, Orb } from '../../../ui/index.ts';
import './start-page.css';
import { examplesIn, type StartViewModel } from '../view-models/start-view-model.ts';
import { ARRIVING, CHIPS, EXAMPLES, INCOGNITO_TEXT, POSTER, SUBMIT_KEY, TEXT } from '../model/constants.ts';

/** What the start page is given. */
export interface StartPageProps {
  /** The start page's ViewModel. */
  vm: StartViewModel;
}

/** Replays the arrival without stealing focus from the address bar. */
function useArrival(arrivals: number) {
  const page = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!arrivals || !page.current) return;
    page.current.classList.remove(ARRIVING);
    void page.current.offsetWidth; // a reflow forgets the finished animation
    page.current.classList.add(ARRIVING);
  }, [arrivals]);
  return page;
}

/** Enter starts the task; Shift+Enter is a new line, and so is Enter mid-composition. */
const submits = (event: KeyboardEvent): boolean =>
  event.key === SUBMIT_KEY && !event.shiftKey && !event.nativeEvent.isComposing;

/** The ink panel: the mark the launch animation lands on, the headline, and one line on what to do. */
function StartHero() {
  return (
    <header className="start-hero">
      <span className="start-ring" aria-hidden="true" />
      <Orb size="sm" id="start-orb" />
      <h1 id="start-title">{TEXT.title}</h1>
      <p>{TEXT.sub}</p>
    </header>
  );
}

/** The task box, which owns what is typed until the agent takes it. */
function StartAsk({ vm }: StartPageProps) {
  const [task, setTask] = useState('');
  const send = () => vm.ask(task) && setTask('');
  return (
    <form className="start-ask" id="start-ask" onSubmit={(event) => (event.preventDefault(), send())}>
      <textarea
        id="start-input"
        rows={1}
        aria-label={TEXT.input}
        placeholder={TEXT.placeholder}
        spellCheck={false}
        value={task}
        onChange={(event) => setTask(event.target.value)}
        onKeyDown={(event) => submits(event) && (event.preventDefault(), send())}
      />
      <IconButton className="start-go" id="start-go" type="submit" aria-label={TEXT.go} data-icon="send" icon="send" />
    </form>
  );
}

/** One of the examples, as the list holds them. */
type Example = (typeof EXAMPLES)[number];

/** What an example's button does: a web example is asked as if typed, and a portal example is started by the server. */
const live = (vm: StartViewModel, example: Example) =>
  'task' in example
    ? { 'data-task': example.task, onClick: () => void vm.example(example.task) }
    : { 'data-showcase': example.showcase, onClick: () => void vm.showcase(example.showcase) };

/** The chips over the examples: one choice, as radios, so the arrow keys move it and it is one Tab stop. */
function StartChips({ vm }: StartPageProps) {
  const { category } = useViewModel(vm);
  return (
    <div className="start-chips" id="start-chips" role="radiogroup" aria-label={TEXT.filter}>
      {CHIPS.map(({ id, label }) => (
        <label key={id}>
          <input type="radio" name="start-filter" value={id} checked={category === id} onChange={() => vm.choose(id)} />
          {label}
        </label>
      ))}
    </div>
  );
}

/** The examples to watch under the chosen chip: each row's button starts its example at once. */
function StartExamples({ vm }: StartPageProps) {
  const { category } = useViewModel(vm);
  return (
    <ul className="start-rows" id="start-examples" aria-label={TEXT.examples}>
      {examplesIn(category).map((example, index) => (
        <li className="start-row" key={example.name}>
          <img src={example.poster} alt="" width={POSTER.width} height={POSTER.height} />
          <span className="start-row-text">
            <strong>{example.name}</strong>
            {example.detail}
          </span>
          <Button
            type="button"
            variant={index ? 'secondary' : 'solid'}
            aria-label={`${TEXT.live}: ${example.name}`}
            {...live(vm, example)}
          >
            {TEXT.live}
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** The start page: the task box, or in an incognito window what it keeps. */
export function StartPage({ vm }: StartPageProps) {
  return incognito() ? <IncognitoStartPage vm={vm} /> : <TaskStartPage vm={vm} />;
}

/** An incognito window's start page: what is and is not kept, and that it is not another identity. */
function IncognitoStartPage({ vm }: StartPageProps) {
  const { home, arrivals } = useViewModel(vm);
  const page = useArrival(arrivals);
  return (
    <main className="start-page" id="start-page" aria-labelledby="start-title" hidden={!home} ref={page}>
      <div className="start-center">
        <h1 className="start-title" id="start-title">
          {INCOGNITO_TEXT.title}
        </h1>
        <p className="start-sub">{INCOGNITO_TEXT.kept}</p>
        <p className="start-sub">{INCOGNITO_TEXT.identity}</p>
      </div>
    </main>
  );
}

/** Why a click did nothing or an example stopped, above the examples; when the person has something to do (sign in, add a key) it is a lime callout with the way on, so it cannot be missed. */
function StartNotice({ vm }: StartPageProps) {
  const { busy, notice, need } = useViewModel(vm);
  return (
    <div className="start-notice" data-need={need || undefined}>
      <p className="start-busy" role="status">
        {notice || (busy ? TEXT.busy : '')}
      </p>
      <Button type="button" variant="solid" compact hidden={need !== 'key'} onClick={() => vm.addKey()}>
        {TEXT.addKey}
      </Button>
      <Button
        type="button"
        variant="solid"
        compact
        id="start-signin"
        hidden={need !== 'signIn'}
        onClick={() => vm.signIn()}
      >
        {TEXT.signIn}
      </Button>
    </div>
  );
}

/** The start page for a person with an agent: the panel, the task box, the examples, and why a click did nothing. */
function TaskStartPage({ vm }: StartPageProps) {
  const { home, arrivals } = useViewModel(vm);
  const page = useArrival(arrivals);
  return (
    <main className="start-page start-live" id="start-page" aria-labelledby="start-title" hidden={!home} ref={page}>
      <div className="start-split">
        <StartHero />
        <div className="start-column">
          <StartAsk vm={vm} />
          <StartChips vm={vm} />
          <StartNotice vm={vm} />
          <StartExamples vm={vm} />
        </div>
      </div>
    </main>
  );
}
