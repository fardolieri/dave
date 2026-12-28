import { createSignal, Switch, Match, createMemo, createEffect, For, Show, untrack, onCleanup, onSettled, flush } from 'solid-js';
import type { Attachment, ChatLine } from './room';
import { formatSize, inlineKind, type FileMeta } from '../core/attachment';
import { ROLL_WAIT_MS, rollsWaiting, sameRolls } from '../core/roll';
import type { PullError } from './links';
import type { PartyHandle } from './party';
import { windowFocused } from './focus';
import type { Identity } from '../core/protocol';
import { RELAY_SAVE_FROM } from '../core/relayusage';
import { relaySaving } from './relay';
import { Markdown } from './Markdown';
import { FOLD_OLDER_MS, OLDER_STEP, foldedCount } from '../core/chatlog';
import type { Label } from './Sidebar';
import { QueueButtons } from './ShareTile';
import { sameItems } from './same';
import { Icon } from './icons';
import { EmojiPicker } from './EmojiPicker';
import { reactionBar, type Chip } from '../core/reaction';
import { recentReactions, rememberReaction } from './reactions';

/** Clock time on a 24-hour clock; older than a day also says which day. */
const when = (at: number): string => new Date(at).toLocaleString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...(Date.now() - at > 20 * 3600 * 1000 ? { day: '2-digit', month: 'short' } : {}) });

/** "edited 14:32", after `before`; nothing for a text that was not. */
const edited = (at: number | undefined, before = ''): string => (at === undefined ? '' : `${before}edited ${when(at)}`);

/**
 * The log with the new-messages pill. `jumpToken` changes when I send, which brings me back to the newest line.
 * Texts from more than 18 h before the room came on screen (`openedAt`) wait behind a button above the log, until
 * clicked or until the room comes on screen again (ticket 38). Not those unread until then, however old (`readFrom`,
 * when the oldest of them was written): the badge that counted them leads to them, the newest 200 at most.
 */
export function ChatLog(props: {
  lines: ChatLine[]; openedAt: number; readFrom: number | null; jumpToken: number; label: (id: Identity) => Label;
  /** My key: a `/yt` or `/gif` of mine ends with a line of my app's when it sent nothing (`rollsWaiting`). Room's clock now. */
  me: string; now: () => number;
  /** Above the log: a private conversation's head (ADR 0007), which is all `private` then. */
  head?: any; private?: boolean; hidden?: boolean;
  /** What an empty log shows. */
  empty?: () => any;
  /** Whom a file's bytes come from, by its writer (a private file of mine, after a reload: the friend who pulled it), or
   * `null` for a file of mine in a room: then only this browser had it, and maybe a friend who pulled it. */
  holder?: (from: Identity) => string | null;
  attachment: (hash: string) => Attachment | undefined; onPull: (hash: string) => void; onCancel: (hash: string) => void;
  /** The look it wears when not the page's: its room has another (client/theme.ts). */
  look?: string;
  /** The watch party of this room's call (client/party.ts), while I am in the call: a YouTube card starts it, or is queued in it. */
  party?: PartyHandle;
  /**
   * The reactions under a line (ADR 0015), by the line's id, and mine put there or taken back with one of its bar's emoji
   * or a chip. Without them, the log shows none and has no bar.
   */
  reactions?: (line: string) => Chip[];
  onReact?: (line: string, emoji: string) => void;
  /** Changes a text of mine, or deletes a line of mine (ADR 0016), from its bar. `editing`: the one in the composer now. */
  onEdit?: (line: string) => void;
  onDelete?: (line: string) => void;
  editing?: string | null;
}) {
  let log: HTMLDivElement | undefined;
  let viewer: HTMLDialogElement | undefined;
  const [viewing, setViewing] = createSignal<Viewed | null>(null);
  const view = (v: Viewed) => { setViewing(v); if (viewer && !viewer.open) viewer.showModal(); };
  // The arrow keys step from the picture in the viewer to the one before or after it in the log, among those whose bytes
  // are here. Found by its line: a picture of mine viewed while not sent yet (`pending:<id>`) is the line that came back
  // for it (`<key>:<id>`), not by its bytes, which an earlier copy of the same file shares.
  const step = (by: -1 | 1) => {
    const now = viewing();
    if (!now) return;
    const shown = lines().flatMap((l) => {
      if (l.kind !== 'file' || l.file.youtube || inlineKind(l.file.type) !== 'image') return [];
      const a = props.attachment(l.file.hash);
      return a?.status === 'ready' ? [{ id: l.id, url: a.url, name: l.file.name, type: l.file.type }] : [];
    });
    const sent = now.id.startsWith('pending:') ? `:${now.id.slice('pending:'.length)}` : null;
    const at = shown.findIndex((p) => p.id === now.id || (sent !== null && p.id.endsWith(sent)));
    const next = at < 0 ? undefined : shown[at + by];
    if (next) setViewing(next);
  };
  // Deleted by its writer meanwhile, the picture goes from the viewer as from the log. One of mine still on its way is not
  // gone: it comes back as another line.
  createEffect(() => { const v = viewing(); return !!v && !v.id.startsWith('pending:') && !props.lines.some((l) => l.id === v.id); }, (gone) => { if (gone) viewer?.close(); });
  const onViewerKey = (e: KeyboardEvent) => {
    const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!by || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    step(by);
  };
  const hidden = createMemo(() => !!props.hidden);
  // The tooltip (the time, or that it is not sent yet) is on the text or the attachment, not on the whole row.
  const file = (m: Extract<ChatLine, { kind: 'file' }>, title: string | undefined) => (
    <FileView file={m.file} title={title} attachment={props.attachment(m.file.hash)} holder={props.holder ? props.holder(m.from) : props.label(m.from).shown}
              onPull={() => props.onPull(m.file.hash)} onCancel={() => props.onCancel(m.file.hash)} onView={(url, name, type) => view({ id: m.id, url, name, type })}
              hidden={hidden()} party={m.file.youtube ? props.party : undefined} />
  );
  // Reactions (ADR 0015). A line's bar shows while a pointer is over it, or, on a touch screen, from a tap anywhere on the
  // line but its links, pictures and buttons until a tap elsewhere (owner, 2026-12-10). A chip held on a touch screen says
  // who put it there, as its tooltip does under a pointer.
  const [acting, setActing] = createSignal<string | null>(null);
  const [whoOf, setWhoOf] = createSignal<{ line: string; emoji: string } | null>(null);
  /** The kind of pointer that last went down in the log: a mouse has hover for the bar. */
  let pointer = 'mouse';
  const pickerId = `react-picker-${++pickers}`;
  let pickerFor: { line: string; anchor: HTMLElement } | null = null;
  const chipsOf = (line: string): Chip[] => props.reactions?.(line) ?? [];
  const mineOn = (line: string, emoji: string): boolean => chipsOf(line).some((c) => c.emoji === emoji && c.mine);
  /** A tap on an emoji for a line: mine there, or taken back if it was; from the picker, only ever put there. */
  const react = (line: string, emoji: string, only?: 'add') => {
    const had = mineOn(line, emoji);
    if (!had) rememberReaction(emoji);
    if (!had || only !== 'add') props.onReact?.(line, emoji);
    setActing(null);
  };
  /** A pointer that hovers is the device's own: its bar has one place on every line (styles.css), and nothing to measure. */
  const hovers = matchMedia('(hover: hover)');
  /**
   * Where a line's bar comes up on a touch screen: just past the words of the line and of the line above, whose foot it
   * reaches over (their names and times, texts, files and chips), so on a wide window it is not a screen away from a short
   * line and covers no words. The bar's row keeps it inside the line (styles.css, `.msg-acts-row`).
   */
  const placeBar = (row: Element | null) => {
    if (hovers.matches || !(row instanceof HTMLElement) || !row.classList.contains('msg')) return;
    const left = row.getBoundingClientRect().left + row.clientLeft;
    const above = row.previousElementSibling;
    const end = Math.max(wordsEnd(row, left), above?.classList.contains('msg') ? wordsEnd(above, left) : 0);
    const at = `${Math.ceil(end) + BAR_GAP}px`;
    if (row.style.getPropertyValue('--acts-at') !== at) row.style.setProperty('--acts-at', at);
  };
  // While a line's picker is open the line is acting, its whole bar up, and under a pointer no other line's bar comes up
  // (owner, 2026-12-13: the bar went away as the pointer went into the picker, and other lines' came up on the way). It
  // acts before the picker shows, on the page at once: else its bar went with the others', and the picker, placed over its
  // button, came up in the window's corner (review). Shut, the line is as it was before: on a touch screen, still acting,
  // unless the pick ended that.
  let before: string | null = null;
  const pickerOpening = () => {
    if (!pickerFor) return;
    before = acting();
    setActing(pickerFor.line);
    flush();
  };
  const pickerClosed = () => { if (pickerFor && acting() === pickerFor.line) setActing(before); };
  const tapLine = (e: MouseEvent, line: string) => {
    if (pointer === 'mouse' || !props.onReact) return;
    // Its own controls do what they do, and a big picture over the page is no line (a tap beside it shrinks it); a text
    // being selected is no tap.
    if ((e.target as Element).closest('a, button, input, textarea, select, summary, label, img, video, audio, iframe, canvas, [role="button"], [popover]')) return;
    if (getSelection()?.toString()) return;
    e.stopPropagation();
    stopAsking();
    placeBar((e.target as Element).closest('.msg'));
    setWhoOf(null);
    setActing((was) => (was === line ? null : line));
  };
  /** Who put an emoji under a line, in the order they did: "You, Anna". */
  const names = (who: Identity[]): string => who.map((w, i) => (w.publicKey === props.me ? (i ? 'you' : 'You') : props.label(w).shown)).join(', ');
  // A chip held down on a touch screen shows its names; the click that ends the hold changes nothing.
  let holding: ReturnType<typeof setTimeout> | undefined;
  let held = false;
  const holdChip = (e: PointerEvent, line: string, emoji: string) => {
    held = false;
    clearTimeout(holding);
    if (e.pointerType === 'mouse') return;
    holding = setTimeout(() => { held = true; setWhoOf({ line, emoji }); }, HOLD_MS);
  };
  const letGo = () => clearTimeout(holding);
  onCleanup(letGo);
  const Reactions = (p: { line: string }) => (
    <Show when={chipsOf(p.line).length > 0}>
      <div class="msg-reacts">
        <For each={chipsOf(p.line)} keyed={(c) => c.emoji}>
          {(c) => (
            <button type="button" class={['react-chip', { mine: c().mine }]} aria-pressed={c().mine ? 'true' : 'false'} title={names(c().who)} aria-label={`${c().emoji} ${c().who.length}: ${names(c().who)}`}
                    onPointerDown={(e) => holdChip(e, p.line, c().emoji)} onPointerUp={letGo} onPointerCancel={letGo} onPointerLeave={letGo} onContextMenu={(e) => e.preventDefault()}
                    onClick={(e) => { e.stopPropagation(); if (held) { held = false; return; } setWhoOf(null); react(p.line, c().emoji); }}>
              <span class="react-emoji">{c().emoji}</span><span class="react-count">{c().who.length}</span>
            </button>
          )}
        </For>
        <Show when={whoOf()?.line === p.line && chipsOf(p.line).find((c) => c.emoji === whoOf()?.emoji)}>
          {(c) => <div class="react-who" role="status">{c().emoji} {names(c().who)}</div>}
        </Show>
      </div>
    </Show>
  );
  // Deleting a line of mine takes two taps on its bin: the first asks, in the bar, and the second, within ASK_MS and with
  // the pointer still there, deletes. The bin stays where it is, so nothing else is ever under the second tap; the end of
  // a double click (DOUBLE_MS) is not one.
  const [asking, setAsking] = createSignal<string | null>(null);
  let askEnds: ReturnType<typeof setTimeout> | undefined;
  let askedAt = 0;
  const stopAsking = () => { clearTimeout(askEnds); setAsking(null); };
  onCleanup(() => clearTimeout(askEnds));
  const tapBin = (e: MouseEvent, line: string) => {
    if (asking() !== line) {
      clearTimeout(askEnds);
      askedAt = e.timeStamp;
      setAsking(line);
      askEnds = setTimeout(() => setAsking(null), ASK_MS);
      return;
    }
    if (e.timeStamp - askedAt < DOUBLE_MS) return;
    stopAsking();
    setActing(null);
    props.onDelete?.(line);
  };
  /**
   * A line's bar: the quick emoji and my recent ones, and the picker for any other. The picker's button comes first: under
   * a pointer it is all the bar shows until the pointer is on it, and the emoji open out after it (styles.css); a touch
   * screen shows it last. On a line of mine a pencil, for a text, and a bin take the places of my recent ones, so the bar
   * is no longer.
   */
  const Bar = (p: { of: Extract<ChatLine, { from: Identity }> }) => {
    const mine = () => !!props.onDelete && p.of.from.publicKey === props.me;
    const asks = () => asking() === p.of.id;
    return (
      <Show when={props.onReact}>
        <div class="msg-acts-row">
          <div class={['msg-acts', { asking: asks() }]} onClick={(e) => e.stopPropagation()} onPointerLeave={(e) => { if (e.pointerType === 'mouse' && asks()) stopAsking(); }}>
            <button type="button" class="react-more" popovertarget={pickerId} title="Another emoji" aria-label="React with another emoji" onClick={(e) => { pickerFor = { line: p.of.id, anchor: e.currentTarget }; }}><Icon name="smile" /></button>
            <For each={reactionBar(mine() ? [] : recentReactions())}>
              {(emoji) => <button type="button" class={{ mine: mineOn(p.of.id, emoji) }} aria-pressed={mineOn(p.of.id, emoji) ? 'true' : 'false'} aria-label={`React with ${emoji}`} onClick={() => react(p.of.id, emoji)}>{emoji}</button>}
            </For>
            <Show when={mine()}>
              <Show when={p.of.kind === 'text' && props.onEdit}>
                <button type="button" class="act" title="Edit" aria-label="Edit" onClick={() => { setActing(null); props.onEdit?.(p.of.id); }}><Icon name="pencil" /></button>
              </Show>
              <button type="button" class="act bin" title={asks() ? undefined : 'Delete'} aria-label={asks() ? 'Delete for everyone' : 'Delete'} onClick={(e) => tapBin(e, p.of.id)}><Icon name="bin" /></button>
              <Show when={asks()}><span class="ask" role="status">Delete for everyone?</span></Show>
            </Show>
          </div>
        </div>
      </Show>
    );
  };
  // How many older lines the reader unfolded, and in which opening of the room: OLDER_STEP more each time, so four weeks
  // of a busy room do not all come on screen at once.
  const [unfolded, setUnfolded] = createSignal<{ openedAt: number; lines: number } | null>(null);
  const shownOlder = () => (unfolded()?.openedAt === props.openedAt ? unfolded()!.lines : 0);
  const folded = createMemo(() => Math.max(0, foldedCount(props.lines, props.openedAt - FOLD_OLDER_MS, props.readFrom) - shownOlder()));
  const lines = createMemo(() => props.lines.slice(folded()), { equals: sameItems });
  // `/yt` and `/gif` texts whose video or GIF is on the way say so under them, in every friend's log (core/roll.ts), on
  // the Room's clock, which the lines are on. Read again as lines come, and when the next one stops waiting for a card that
  // never came: by then it is at least as late as the wait, whatever this clock says. The wait is never longer than a
  // roll's, which a clock far off could make it, and goes on from there.
  const [atLeast, setAtLeast] = createSignal(0);
  const rolls = createMemo(() => rollsWaiting(props.lines, props.me, Math.max(atLeast(), props.now())), { equals: sameRolls });
  createEffect(() => ({ next: rolls().next, floor: atLeast() }), ({ next, floor }) => {
    if (next === null) return;
    const now = Math.max(floor, untrack(props.now));
    const wait = Math.min(Math.max(0, next - now), ROLL_WAIT_MS) + 50;
    const later = setTimeout(() => setAtLeast(now + wait), wait);
    return () => clearTimeout(later);
  });
  const rolling = (id: string) => (
    <Show when={rolls().ids.has(id)}><div class="msg-roll" role="status"><span class="dice" aria-hidden="true">🎲</span> rolling…</div></Show>
  );
  // Lines in reading order, so selecting text works as it reads. The browser measures scroll positions from the
  // top edge, which is the edge that moves when the share strip comes or goes, so the log keeps its own place by the
  // bottom edge and goes back to it whenever it or anything in it changes size (ResizeObserver), and with every change
  // of the lines: a reader at the newest line stays there, a reader who scrolled up keeps the lines they were reading
  // in place. Browser scroll anchoring is off (CSS); it snapped a scrolled-up reader to the bottom.
  let top = 0; // the scroll position at the last measurement, from the top edge
  let gap = 0; // distance from the bottom edge at the last measurement; 0 is "at the newest line"
  let size = ''; // client and scroll height at that measurement
  let seen: Array<{ row: Element; y: number }> = []; // up in the older lines: those in view then, and where
  let away = false; // off the screen since
  const sizeKey = () => `${log?.clientHeight}x${log?.scrollHeight}`;
  const atBottom = () => gap < 8;
  const [unseen, setUnseen] = createSignal(false);
  /**
   * Where a line begins, from the log's bottom edge: as laid out, in the pixels it scrolls by, not as drawn, which is
   * smaller while a phone's menu is open. Both count from the same box, as the log has no `position` of its own.
   */
  const yOf = (row: Element) => (row as HTMLElement).offsetTop - log!.offsetTop - log!.offsetHeight - log!.scrollTop;
  /** The lines that begin in view, from the top one on; last, for when none is left of them, the one cut off above. */
  const inView = () => {
    const rows = log!.children;
    const edge = -log!.offsetHeight;
    let from = 0;
    for (let to = rows.length; from < to;) { const mid = (from + to) >> 1; if (yOf(rows[mid]!) < edge) from = mid + 1; else to = mid; }
    const found: typeof seen = [];
    const add = (row: Element | undefined, y: number) => { if (row?.matches('.msg')) found.push({ row, y }); };
    for (let i = from; i < rows.length; i++) { const y = yOf(rows[i]!); if (y >= 0) break; add(rows[i], y); }
    if (from > 0) add(rows[from - 1], yOf(rows[from - 1]!));
    return found;
  };
  // Hidden (display: none), the log has no size to measure or go back by: what it had stays for when it shows again.
  const measure = () => {
    if (!log?.clientHeight) return;
    gap = log.scrollHeight - log.clientHeight - log.scrollTop;
    size = sizeKey();
    top = log.scrollTop;
    away = false;
    seen = atBottom() ? [] : inView();
    if (atBottom()) setUnseen(false);
  };
  const keep = () => {
    if (!log) return;
    if (!log.clientHeight) { away = true; return; }
    const end = log.scrollHeight - log.clientHeight;
    // Scrolled since the last measurement: the reader's own move, which stays. Not the browser's: a log too short now for
    // the place it was at is put at its end, and one that was off the screen may start again from its top.
    const clamped = end < top - 1 && log.scrollTop >= end - 1;
    if (!away && !clamped && Math.abs(log.scrollTop - top) >= 1) { measure(); return; }
    const kept = atBottom() ? undefined : seen.find(({ row }) => row.parentNode === log);
    const to = kept ? log.scrollTop + yOf(kept.row) - kept.y : end - gap;
    // Left alone where it is right already: a scroll under way goes on.
    if (Math.abs(log.scrollTop - to) >= 0.5) log.scrollTop = to;
    measure();
  };
  const onScroll = () => { if (size === sizeKey()) measure(); else keep(); };
  const jump = () => {
    gap = 0;
    if (!log?.clientHeight) return;
    log.scrollTop = log.scrollHeight - log.clientHeight;
    measure();
  };
  // Told of every line too, not only of the log's own box: a card's title that takes one more line, chips that come or
  // go under a text, one edited to be longer, a `/yt` that stopped rolling with no line coming.
  const observer = new ResizeObserver(keep);
  const watched = new Set<Element>();
  const watch = () => {
    for (const row of watched) if (row.parentNode !== log) { observer.unobserve(row); watched.delete(row); }
    for (const row of log?.children ?? []) if (!watched.has(row)) { observer.observe(row, { box: 'border-box' }); watched.add(row); }
  };
  onSettled(() => {
    if (!log) return;
    observer.observe(log);
    watch();
    return () => observer.disconnect();
  });
  // `older`: the button above the lines comes and goes without them, when all the folded ones are deleted.
  createEffect(() => ({ n: lines().length, last: lines().at(-1)?.id, older: folded() > 0 }), (now, prev) => {
    if (!log) return;
    watch();
    // Hidden behind a private conversation, it measures nothing: the reader's place is kept for when it shows again.
    if (untrack(() => props.hidden)) return;
    keep();
    // A line arrived while the reader was up in the older lines: it waits below.
    if (prev !== undefined && now.n > prev.n && now.last !== prev.last && !atBottom()) setUnseen(true);
  });
  createEffect(() => props.jumpToken, (t, prev) => { if (prev !== undefined && t !== prev) jump(); });
  // Hidden behind a private conversation and shown again: back where the reader was, counted from the top, which lines
  // arriving meanwhile do not move; the pill says when some came. One at the newest line stays at the newest line.
  // Taken from the last measurement: by the time this runs the log is hidden already, and reads 0. Forgotten when the
  // log shows another room meanwhile (`openedAt`), which starts at its newest line.
  let hiddenAt: { top: number; bottom: boolean; n: number } | null = null;
  createEffect(() => props.openedAt, (_now, prev) => { if (prev !== undefined) hiddenAt = null; });
  createEffect(hidden, (hidden, was) => {
    if (!log || was === undefined || hidden === was) return;
    if (hidden) {
      hiddenAt = { top, bottom: atBottom(), n: untrack(lines).length };
      // Out of sight, a video or a sound playing in the room would go on with nothing on screen to stop it.
      for (const m of log.querySelectorAll('video, audio')) (m as HTMLMediaElement).pause();
      return;
    }
    const at = hiddenAt;
    hiddenAt = null;
    if (!at || at.bottom) { jump(); return; }
    log.scrollTop = at.top;
    measure();
    if (untrack(lines).length > at.n) setUnseen(true);
  });
  return (
    // A private conversation is kept out of PostHog's autocapture too (`ph-no-capture`): a click on a link would carry it.
    <div class={['chat', { 'private ph-no-capture': !!props.private }]} hidden={props.hidden} data-theme={props.look}>
      {props.head}
      <div class="chat-log" ref={log} onScroll={onScroll} onPointerDown={(e) => { pointer = e.pointerType; }} onClick={() => { setActing(null); setWhoOf(null); stopAsking(); }}
           onPointerOver={(e) => placeBar((e.target as Element).closest('.msg'))} onFocusIn={(e) => placeBar((e.target as Element).closest('.msg'))}>
        <Show when={props.empty && props.lines.length === 0}><div class="chat-empty">{props.empty!()}</div></Show>
        <Show when={folded() > 0}>
          <button class="chat-older" onClick={() => setUnfolded({ openedAt: props.openedAt, lines: shownOlder() + OLDER_STEP })} title="Messages from more than 18 hours before you opened this room">
            Show older messages
          </button>
        </Show>
        {/* Keyed by id: a text of mine still on its way is made anew with every line that arrives, and keeps its row */}
        <For each={lines()} keyed={(l) => l.id}>
          {(l, i) => (
            <Switch>
              <Match when={ofKind(l(), 'system')}>{(s) => <div class="msg msg-sys"><span class="msg-text">{s().text}</span><span class="msg-at">{when(s().at)}</span></div>}</Match>
              <Match when={ofKind(l(), 'text')}>
                {(m) => (
                  <Show when={!continues(lines(), i())} fallback={
                    <div class={['msg msg-cont', { 'msg-pending': !!m().pending, acting: acting() === m().id, editing: props.editing === m().id }]} onClick={(e) => { if (!m().pending) tapLine(e, m().id); }}>
                      <div class={['msg-text', { edited: !!m().edited }]} title={m().pending ? 'Not sent yet' : `${when(m().at)}${edited(m().edited, ', ')}`}><Markdown text={m().text} /></div>{rolling(m().id)}
                      <Show when={!m().pending}><Reactions line={m().id} /><Bar of={m()} /></Show>
                    </div>
                  }>
                    <div class={['msg', { 'msg-pending': !!m().pending, acting: acting() === m().id, editing: props.editing === m().id }]} onClick={(e) => { if (!m().pending) tapLine(e, m().id); }}>
                      <span class="msg-from" title={props.label(m().from).title}>{props.label(m().from).shown}</span>
                      <span class="msg-at">{when(m().at)}</span>
                      <div class={['msg-text', { edited: !!m().edited }]} title={m().pending ? 'Not sent yet' : edited(m().edited) || undefined}><Markdown text={m().text} /></div>
                      {rolling(m().id)}
                      <Show when={!m().pending}><Reactions line={m().id} /><Bar of={m()} /></Show>
                    </div>
                  </Show>
                )}
              </Match>
              <Match when={ofKind(l(), 'file')}>
                {(m) => (
                  <Show when={!continues(lines(), i())} fallback={
                    <div class={['msg msg-cont', { 'msg-pending': !!m().pending, acting: acting() === m().id, editing: props.editing === m().id }]} onClick={(e) => { if (!m().pending) tapLine(e, m().id); }}>
                      {file(m(), m().pending ? 'Not sent yet' : when(m().at))}
                      <Show when={!m().pending}><Reactions line={m().id} /><Bar of={m()} /></Show>
                    </div>
                  }>
                    <div class={['msg', { 'msg-pending': !!m().pending, acting: acting() === m().id, editing: props.editing === m().id }]} onClick={(e) => { if (!m().pending) tapLine(e, m().id); }}>
                      <span class="msg-from" title={props.label(m().from).title}>{props.label(m().from).shown}</span>
                      <span class="msg-at">{when(m().at)}</span>
                      {file(m(), m().pending ? 'Not sent yet' : undefined)}
                      <Show when={!m().pending}><Reactions line={m().id} /><Bar of={m()} /></Show>
                    </div>
                  </Show>
                )}
              </Match>
            </Switch>
          )}
        </For>
      </div>
      <Show when={unseen()}><button class="chat-new" onClick={jump} title="Scroll to the newest message">new messages <Icon name="arrow-down" /></button></Show>
      <Show when={props.onReact}>
        <EmojiPicker id={pickerId} anchor={() => pickerFor?.anchor} closeOnPick onOpening={pickerOpening} onClosed={pickerClosed} onPick={(emoji) => { if (pickerFor) react(pickerFor.line, emoji, 'add'); }} />
      </Show>
      <dialog class="viewer" ref={viewer} onClick={() => viewer?.close()} onClose={() => setViewing(null)} onKeyDown={onViewerKey}>
        <Show when={viewing()} keyed>{(v) => <Picture src={v.url} type={v.type} alt={v.name} />}</Show>
      </dialog>
    </div>
  );
}

/** Logs made so far, each one's reaction picker named by it. */
let pickers = 0;
/** How long a finger holds a chip down before it says who put it there. */
const HOLD_MS = 450;
/** How long a line's bin asks before the next tap on it asks again. */
const ASK_MS = 4000;
/**
 * A second tap on it this soon is the end of a double tap by mistake. Not the browser's own count (`detail`), which takes
 * two taps up to half a second apart for one: whoever knows the question answers it faster.
 */
const DOUBLE_MS = 250;
/** Between the end of a line's words and its reaction bar, in CSS pixels. */
const BAR_GAP = 8;
/**
 * How far right a line's words reach, in CSS pixels from `left`: its name and time, text, file and chips, by what they
 * take on screen, not by the boxes they sit in (the chips' row and a die's are as wide as the line). Its bar is not counted.
 */
function wordsEnd(row: Element, left: number): number {
  const range = document.createRange();
  let end = 0;
  for (const el of row.children) {
    // A picture gone big over the page is as wide as the window, its place in the line held by another as it was.
    if (el.classList.contains('msg-acts-row') || el.matches(':popover-open')) continue;
    let box = el.getBoundingClientRect();
    if (el.matches('.msg-reacts, .msg-roll')) { range.selectNodeContents(el); box = range.getBoundingClientRect(); }
    end = Math.max(end, box.right - left);
  }
  return end;
}

/** The picture in a log's viewer: its line, and what shows it. */
type Viewed = { id: string; url: string; name: string; type: string };

/** The longest side of a picture or a video in the chat, in CSS pixels; a portrait one is as tall, and narrower. */
const MEDIA_SIDE = 320;
/** Big pictures opened so far, each one's history entry numbered by it (FileView). */
let bigEntries = 0;
/** The number of the big picture whose history entry this is, 0 for another entry. */
const bigEntry = (state: unknown): number => (state && typeof state === 'object' && 'bigPicture' in state && typeof state.bigPicture === 'number' ? state.bigPicture : 0);
/** Why a pull failed, by whom it came from: `null` for a file of mine (report of 2026-10-17: "Alice doesn't have it any
 * more", said to Alice of her own file, read as if it had not gone out). */
const PULL_FAILED: Record<PullError, (holder: string | null, file: FileMeta) => string> = {
  unreachable: (h) => `Couldn't reach ${h ?? 'a friend who has it'}${relaySaving() ? `: files keep off the relay for the rest of the month (${RELAY_SAVE_FROM * 100}% of its free terabyte used), so only a direct connection would do` : ''}`,
  lost: () => 'The connection dropped',
  'not there': (h, f) => h !== null ? `${h} doesn't have it any more`
    : f.piece ? 'Not kept here: files over 16 MB stay only while the tab that sent them is open, and no friend online has it'
    : 'No longer in this browser, and no friend online has it',
  damaged: () => 'It arrived damaged',
  busy: (h) => `${h ?? 'A friend who has it'} is sending to others`,
  'no room': () => "This browser can't keep files this large",
};

/**
 * An attachment in the chat (ADR 0006): a picture or a video inline once its bytes are here, its preview until then,
 * with what is happening over it; anything else a card with its name, size and a button. A picture opens full size; a
 * video and a YouTube card go big over the page on a button.
 */
function FileView(props: { file: FileMeta; title: string | undefined; attachment: Attachment | undefined; holder: string | null; onPull: () => void; onCancel: () => void; onView: (url: string, name: string, type: string) => void; hidden: boolean; party?: PartyHandle }) {
  const kind = () => inlineKind(props.file.type);
  const a = () => props.attachment ?? { status: 'idle' as const };
  // A YouTube card's player, once its play button was pressed. It goes with its log out of sight, as a video there stops.
  const [playing, setPlaying] = createSignal<boolean>(() => { props.hidden; return false; });
  /** A picture taller than wide: a Short's thumbnail, whose card is upright as its player is. */
  const upright = () => (props.file.height ?? 0) > (props.file.width ?? 0);
  /**
   * Big picture: a video or a YouTube player over the page, as big as the window lets it be at its own shape, the page
   * dimmed around it. Back takes it back to the chat, as do Esc (an auto popover's light dismiss; not once a click put
   * the keys in YouTube's player) and a click on the page around it; no button, to keep it lean. Not the browser's
   * fullscreen, which YouTube's player has its own of: one over the other left two to get out of. The figure goes over
   * the page where it is, not moved, so a video in it plays on; a box of its size keeps its place in the chat meanwhile.
   * Over the page, the figure is the dimmed page too: a popover's backdrop lets a click through to what is under it.
   */
  const [big, setBig] = createSignal(false);
  let figure: HTMLElement | undefined;
  /** Its entry in the browser's history while big (bigEntry), so Back closes it and does not leave the app: 0 for none. */
  let entry = 0;
  const onBack = () => { entry = 0; shrink(); };
  const enlarge = () => {
    if (!figure?.isConnected || figure.matches(':popover-open')) return;
    figure.showPopover();
    setBig(true);
    entry = ++bigEntries;
    // Over another's entry when that one is still on top: it closed as this opened, and leaves one Back, not two.
    if (bigEntry(history.state)) history.replaceState({ bigPicture: entry }, '');
    else history.pushState({ bigPicture: entry }, '');
    window.addEventListener('popstate', onBack);
  };
  const shrink = () => { if (figure?.matches(':popover-open')) figure.hidePopover(); };
  /** Closed by anything but Back: its entry is taken off again, so the next Back does what it would have done. */
  const forgetEntry = () => {
    window.removeEventListener('popstate', onBack);
    if (entry && bigEntry(history.state) === entry) history.back();
    entry = 0;
  };
  /** A click on the dimmed page around it, which is the figure's own (not on what it shows). */
  const onBeside = (e: MouseEvent) => { if (e.target === e.currentTarget) shrink(); };
  const onToggle = (e: Event) => {
    const open = (e as ToggleEvent).newState === 'open';
    setBig(open);
    if (!open) forgetEntry();
  };
  onCleanup(forgetEntry);
  /** Its shape, width over height, which big picture keeps. */
  const ratio = () => {
    const { width: w, height: h } = props.file;
    return props.file.youtube ? (upright() ? 9 / 16 : 16 / 9) : w && h ? w / h : 4 / 3;
  };
  // Its box in the chat, or over the page its shape, for the style sheet to fit to the window.
  const place = () => (big() ? { '--ratio': String(ratio()) } : box());
  const url = () => { const now = a(); return now.status === 'ready' ? now.url : null; };
  // One tooltip over all of a picture or a video, whatever shows in its box (the preview, the picture, its still).
  const tip = () => (props.title ? `${props.file.name}, ${props.title}` : props.file.name);
  // The box keeps the picture's shape, so the log does not jump when the bytes replace the preview.
  const box = () => {
    const { width: w, height: h } = props.file;
    return w && h ? { 'aspect-ratio': `${w} / ${h}`, width: `${Math.round(Math.min(MEDIA_SIDE, (MEDIA_SIDE * w) / h))}px` } : {};
  };
  /** The button that makes it big, in the chat. */
  const enlarger = (cls: string) => (
    <button type="button" class={cls} onClick={(e) => { e.stopPropagation(); enlarge(); }} title="Big picture" aria-label="Big picture">
      <Icon name="expand" />
    </button>
  );
  const state = () => {
    const now = a();
    switch (now.status) {
      case 'pulling': return (
        <span class="att-state" aria-live="polite">
          {/* A bar of its own: a native progress this thin is drawn as a bare track in Chromium, its fill not seen */}
          <span class="att-bar" role="progressbar" aria-label={`Loading ${props.file.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor((100 * now.received) / Math.max(1, props.file.size))}>
            <span style={{ width: `${(100 * now.received) / Math.max(1, props.file.size)}%` }} />
          </span>
          {Math.floor((100 * now.received) / Math.max(1, props.file.size))}% of {formatSize(props.file.size)}
          <button type="button" class="att-cancel" onClick={(e) => { e.stopPropagation(); props.onCancel(); }} title="Stop loading it" aria-label="Cancel"><Icon name="close" /></button>
        </span>
      );
      case 'waiting': return <span class="att-state">Waiting for {props.holder ?? 'a friend who has it'} to come online</span>;
      case 'failed': return <span class="att-state">{PULL_FAILED[now.reason](props.holder, props.file)}.{now.retryAt ? ' Trying again soon.' : ''} <button type="button" onClick={(e) => { e.stopPropagation(); props.onPull(); }}>Try again</button></span>;
      case 'idle': return (
        <button type="button" class="att-get" title="Load it" onClick={(e) => { e.stopPropagation(); props.onPull(); }}>
          <Icon name="download" /> {now.partial ? `Resume, ${Math.floor((100 * now.partial) / Math.max(1, props.file.size))}% of ${formatSize(props.file.size)}` : formatSize(props.file.size)}
        </button>
      );
      default: return null;
    }
  };
  return (
    <Switch fallback={
      <div class="att att-card" data-status={a().status} title={props.title}>
        <span class="att-icon" aria-hidden="true"><Icon name="file" /></span>
        <span class="att-name" title={props.file.name}>{props.file.name}</span>
        <span class="att-size">{formatSize(props.file.size)}</span>
        <Show when={url()} fallback={state()}>{(u) => <a class="att-save" href={u()} download={props.file.name}>Save</a>}</Show>
      </div>
    }>
      <Match when={kind() === 'image' && props.file.youtube}>{(video) => (
        // A YouTube link's card (core/youtube.ts): the thumbnail, all of it a play button, which puts the video's player in
        // its place. Only then does this browser ask YouTube for anything. A Short's card is upright, as its player is.
        <div class={['att att-video', { tall: upright() }]} title={big() ? undefined : props.title}>
          <figure class="att-media" data-status={a().status} popover="auto" ref={figure} onToggle={onToggle} onClick={onBeside} style={big() ? place() : undefined}>
            <Show when={playing()} fallback={
              <>
                <Show when={url()} fallback={<Show when={props.file.preview}>{(p) => <img class="att-preview" src={p()} alt="" />}</Show>}>
                  {(u) => <img src={u()} alt={video().title ?? props.file.name} />}
                </Show>
                <button type="button" class="play" onClick={() => setPlaying(true)} aria-label={`Play ${video().title ?? 'the video'}`}><span aria-hidden="true"><Icon name="play" /></span></button>
                <Show when={!url()}><figcaption>{state()}</figcaption></Show>
              </>
            }>
              <iframe src={`https://www.youtube-nocookie.com/embed/${video().id}?autoplay=1`} title={video().title ?? 'YouTube video'}
                      allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" />
            </Show>
          </figure>
          <Show when={big()}><div class="att-media att-hold" aria-hidden="true" /></Show>
          <Show when={video().title || video().channel || url() || playing() || props.party}>
            <div class="att-video-about">
              {/* The title opens the video on YouTube, in a tab of its own: the thumbnail plays it here. */}
              <span class="about"><Show when={video().title}>{(t) => <a class="title" href={`https://www.youtube.com/watch?v=${video().id}`} target="_blank" rel="noopener noreferrer">{t()}</a>}</Show><span class="channel">{video().channel}</span></span>
              <Show when={props.party}>{(party) => (
                <Show when={party().joined()} fallback={
                  <button type="button" class="att-together" onClick={() => party().start(props.file)} title="Watch it together with everyone in the call">Watch together</button>
                }>
                  {/* Played in the card meanwhile, the card's own player stops: the party's plays it */}
                  <QueueButtons party={party()} file={props.file} onPlayNow={() => setPlaying(false)} />
                </Show>
              )}</Show>
              {/* Not in a watch party: nobody watches a card big meanwhile, and it would crowd its buttons (owner, 2026-11-17) */}
              <Show when={(url() || playing()) && !props.party?.joined()}>{enlarger('att-big')}</Show>
            </div>
          </Show>
        </div>
      )}</Match>
      <Match when={kind() === 'image'}>
        <figure class="att att-media" data-status={a().status} style={box()} title={tip()}>
          <Show when={url()} fallback={<Show when={props.file.preview}>{(p) => <img class="att-preview" src={p()} alt="" />}</Show>}>
            {(u) => <Picture src={u()} type={props.file.type} alt={props.file.name} onClick={() => props.onView(u(), props.file.name, props.file.type)} />}
          </Show>
          <Show when={!url()}><figcaption>{state()}</figcaption></Show>
        </figure>
      </Match>
      <Match when={kind() === 'video'}>
        <figure class="att att-media" data-status={a().status} style={place()} title={big() ? undefined : tip()} popover="auto" ref={figure} onToggle={onToggle} onClick={onBeside}>
          <Show when={url()} fallback={<Show when={props.file.preview}>{(p) => <img class="att-preview" src={p()} alt="" />}</Show>}>
            {(u) => <video src={u()} controls playsinline preload="metadata" />}
          </Show>
          <Show when={!url()} fallback={<Show when={!big()}>{enlarger('att-big over')}</Show>}><figcaption>{state()}</figcaption></Show>
        </figure>
        <Show when={big()}><div class="att att-media att-hold" style={box()} aria-hidden="true" /></Show>
      </Match>
    </Switch>
  );
}

/** Picture types that can move: a GIF, or a WebP, which friends' stickers often are. An APNG or an AVIF could, rarely. */
const MAY_MOVE = new Set(['image/gif', 'image/webp']);

/**
 * A picture in the chat or the viewer. One that can move is held still while this window is not focused, so a room left
 * open on a second screen does not flicker at the edge of the eye. An <img> has no pause: a still of it, drawn on a
 * canvas as the focus goes (the frame showing then in Chromium, the first frame in Firefox), covers it until the focus
 * comes back, and the picture goes on underneath. Only a picture on screen gets one, so a long log of GIFs costs a few.
 */
export function Picture(props: { src: string; type: string; alt: string; onClick?: () => void }) {
  const moves = untrack(() => MAY_MOVE.has(props.type.toLowerCase())); // a picture keeps its type
  const [loaded, setLoaded] = createSignal(false);
  const [onScreen, setOnScreen] = createSignal(false);
  let img: HTMLImageElement | undefined;
  onSettled(() => {
    if (!moves || !img) return;
    const seen = new IntersectionObserver((entries) => { for (const e of entries) setOnScreen(e.isIntersecting); });
    seen.observe(img);
    return () => seen.disconnect();
  });
  const still = () => moves && loaded() && onScreen() && !windowFocused();
  // Drawn no larger than the picture shows, in device pixels: a big GIF is not copied whole.
  const draw = (canvas: HTMLCanvasElement) => {
    if (!img?.naturalWidth || !img.naturalHeight) return;
    const shown = img.getBoundingClientRect();
    const scale = Math.min(1, (Math.max(shown.width, shown.height) * devicePixelRatio) / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
  };
  return (
    <>
      {/* Kept in place under its still, see-through, so it still takes the click and lets the hover reach its box */}
      <img ref={img} src={props.src} alt={props.alt} onClick={props.onClick} onLoad={() => setLoaded(true)} style={{ opacity: still() ? 0 : undefined }} />
      <Show when={still()}><canvas class="still" ref={draw} aria-hidden="true" /></Show>
    </>
  );
}


/** How long after a line the same writer's next one still joins it under one name. */
const GROUP_MS = 5 * 60 * 1000;
/** The line, if it is of this kind: what a <Match> narrows to. */
const ofKind = <K extends ChatLine['kind']>(l: ChatLine, kind: K): Extract<ChatLine, { kind: K }> | false => (l.kind === kind ? (l as Extract<ChatLine, { kind: K }>) : false);
/** Whether line i follows straight on from the same writer's previous text, so it goes under that name without its own. */
const continues = (lines: ChatLine[], i: number): boolean => {
  const l = lines[i], prev = lines[i - 1];
  return l?.kind !== 'system' && !!l && prev?.kind !== undefined && prev.kind !== 'system' && prev.from.publicKey === l.from.publicKey && l.at - prev.at < GROUP_MS;
};
