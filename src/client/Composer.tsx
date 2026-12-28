import { createSignal, createMemo, createEffect, For, Show, untrack, onSettled } from 'solid-js';
import posthog from './posthog';
import type { PreparedFile } from './room';
import { formatSize, inlineKind, pastedImageUrl, pastedName } from '../core/attachment';
import { videosIn, type VideoCard } from '../core/youtube';
import { MAX_TEXT_LENGTH } from '../core/protocol';
import { MarkdownMirror } from './Markdown';
import { quotePrefix } from '../core/markdown';
import { EmojiPicker } from './EmojiPicker';
import { holding } from './update';
import { sameItems } from './same';
import { Picture } from './ChatLog';
import { Icon } from './icons';

/**
 * A file waiting above the composer: `original` while a pasted picture's original may still come (or a YouTube link's
 * card, `youtube`), `preparing` while it is hashed, then `ready` with what the room needs to send it at once, or `unreadable`.
 */
export type Staged = { id: number; file: File; url: string | null; state: 'original' | 'preparing' | 'ready' | 'unreadable'; prepared: PreparedFile | null; youtube?: VideoCard };
/** What a staged file is called where it is named: a YouTube card by its video's title. */
const stagedName = (x: Staged): string => (x.youtube ? x.youtube.title ?? 'YouTube video' : x.file.name);
/** Whether Send can take this file: ready, or never going to be. */
export const settled = (x: Staged): boolean => x.state === 'ready' || x.state === 'unreadable';
const STAGED_STATE: Record<Staged['state'], string> = { original: 'Getting the original…', preparing: 'Preparing…', ready: '', unreadable: "Can't be read, won't be sent" };

/** A blob URL for a staged file's thumbnail, for pictures shown inline (never SVG); the caller revokes it. */
export const thumbnailUrl = (file: File): string | null => (inlineKind(file.type) === 'image' ? URL.createObjectURL(file) : null);

/** "PDF": what a staged file without a thumbnail shows instead, from its name. */
const fileEnding = (name: string): string => /\.([A-Za-z0-9]{1,5})$/.exec(name)?.[1]?.toUpperCase() ?? 'FILE';

/** How long a paste waits for the original of a picture copied in a browser before it stages the clipboard's copy. */
const ORIGINAL_WAIT_MS = 10_000;

/**
 * The picture at `url` as a file, or null: its site does not let other pages read it (CORS), it is not a picture shown
 * inline, it took longer than ORIGINAL_WAIT_MS, or it is not the picture the browser copied (`still`) by its shape and
 * size. A page that loads pictures late may have a 1-pixel placeholder, or a small fallback, as the `src` it puts there.
 */
async function originalPicture(url: string, still: File): Promise<File | null> {
  try {
    const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(ORIGINAL_WAIT_MS) });
    const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
    if (!res.ok || inlineKind(type) !== 'image') return null;
    const last = new URL(res.url || url).pathname.split('/').pop() ?? '';
    let name = last;
    try { name = decodeURIComponent(last); } catch { /* the name as the URL has it */ }
    const original = new File([await res.blob()], name || 'image', { type });
    // The same picture by its shape, and no smaller: not a placeholder, nor a small fallback for a sharp copy.
    const [a, b] = await Promise.all([createImageBitmap(original, { imageOrientation: 'from-image' }), createImageBitmap(still, { imageOrientation: 'from-image' })]);
    const same = Math.abs(a.width / a.height - b.width / b.height) <= 0.02 * (b.width / b.height) && a.width >= b.width - 1;
    a.close();
    b.close();
    return same ? original : null;
  } catch {
    return null;
  }
}

/**
 * The message input. A separate grid item from the log so phones can keep it as the bottom row of the screen.
 * The emoji button opens the picker (issue #3); a pick lands at the caret and the picker stays for the next one.
 */
export function Composer(props: {
  connected: boolean; writable: boolean; roomName: string; children?: any;
  /** The friend this writes to privately (ADR 0007), and why they cannot be written to now, if so; null writes to the room. */
  privateTo: { key: string; name: string; blocked: string | null } | null;
  /** Sends the text (maybe empty) with the staged files; false when it was not taken, and stays in the field. */
  onSend: (text: string) => boolean;
  staged: Staged[]; onStage: (file: File, original?: Promise<File | null>) => void; onUnstage: (id: number) => void;
  /** The YouTube videos the text links to now, less those taken off: their cards are staged, any other card is taken off. */
  onVideos: (videos: string[]) => void;
  /**
   * A text of mine being edited here (ADR 0016), as it is now: the field holds it in place of the draft, which waits with
   * its files and comes back after. `onEdited` takes what it is to say, `onEditEnd` leaves it as it is; `onEditLast` puts
   * my last text here, and says whether there is one.
   */
  editing: { line: string; text: string } | null;
  onEdited: (text: string) => void; onEditEnd: () => void; onEditLast: () => boolean;
  /** The look it wears when not the page's: the room it writes to has another (client/theme.ts). */
  look?: string;
  /** Nobody to write to on screen (my own page): the draft and files wait unseen, and only `children` show. */
  bare?: boolean;
}) {
  // A room's draft waits while a conversation is on screen (a look at a friend's profile, say) and comes back after. A
  // draft written in a conversation is its own, and goes when it closes (back to a room, another friend): the next Enter
  // would send it to more people than it was for.
  const privateKey = createMemo(() => props.privateTo?.key);
  const [roomDraft, setRoomDraft] = createSignal('');
  const [privateDraft, setPrivateDraft] = createSignal(() => { privateKey(); return ''; });
  /** What I am writing to be sent, though a text being edited takes the field from it. */
  const unsent = () => (privateKey() ? privateDraft() : roomDraft());
  const [editDraft, setEditDraft] = createSignal(() => props.editing?.text ?? '');
  const draft = () => (props.editing ? editDraft() : unsent());
  const setDraft = (text: string) => (untrack(() => props.editing) ? setEditDraft : privateKey() ? setPrivateDraft : setRoomDraft)(text);
  let input: HTMLTextAreaElement | undefined;
  let mirror: HTMLDivElement | undefined;
  let form: HTMLFormElement | undefined;
  let emojiButton: HTMLButtonElement | undefined;
  let picker: HTMLInputElement | undefined;
  // A picture pasted from the clipboard (a screenshot) is staged as a file; pasted text stays text. A picture copied in a
  // browser comes as a still PNG; the original it points at takes its place when the page can read it, so a GIF moves.
  const onPaste = (e: ClipboardEvent) => {
    const files = [...(e.clipboardData?.files ?? [])].map((f) => (f.name ? f : new File([f], pastedName(f.type), { type: f.type })));
    // Not where no file can go now (a conversation with a friend I cannot write to): the attach button and a drop say no too.
    // Nor into a text being edited: a file is a line of its own.
    if (!files.length || !props.writable || privateHeld() || props.editing) return;
    e.preventDefault();
    const url = files.length === 1 && files[0]!.type.startsWith('image/') ? pastedImageUrl(e.clipboardData?.getData('text/html') ?? '') : null;
    if (!url) for (const f of files) props.onStage(f);
    else props.onStage(files[0]!, originalPicture(url, files[0]!));
  };
  // A file staged from the attach button or a drop: Enter sends it, so the text field takes the focus where there is a
  // keyboard. A phone's would cover the chat, and it has the Send button.
  createEffect(() => props.staged.length, (n, prev) => { if (n > (prev ?? 0) && matchMedia('(pointer: fine)').matches) input?.focus(); });
  // A private conversation coming on screen takes the focus, where there is a keyboard.
  createEffect(() => (props.bare ? undefined : privateKey()), (key, prev) => { if (key && key !== prev && matchMedia('(pointer: fine)').matches) input?.focus(); });
  // A text to edit: the caret goes behind its last word, on a phone with the keyboard out.
  createEffect(() => props.editing, (now) => { if (now && input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); } });
  /** Why Send cannot send right now while writing privately, or null. */
  const privateHeld = () => (props.privateTo?.blocked ? `Can't write to ${props.privateTo.name} now: ${props.privateTo.blocked}` : null);
  // The YouTube cards above the text follow its links, however they came: a paste, a phone keyboard's clipboard (which
  // pastes with no paste event), or typed out, once whole. A link that leaves the text takes its card along; a card taken
  // off stays off while its link stays in the text. Each draft (the room's, a conversation's) has its own taken off.
  // Not those of a text being edited: its cards went, or not, when it was sent.
  const draftVideos = createMemo(() => videosIn(unsent()), { equals: sameItems });
  const takenOff = new Map<string, Set<string>>();
  // The draft on screen's, read as it is: a conversation comes on screen with its draft empty, so the links change with
  // the draft (or stay none), and the effect below need not watch which draft it is.
  const takenOffHere = () => { const k = untrack(privateKey) ?? ''; if (!takenOff.has(k)) takenOff.set(k, new Set()); return takenOff.get(k)!; };
  // After `privateHeld`: an effect reads what it watches as it is made.
  // Only when either changes: a friend's presence changing (`privateTo`) must not ask YouTube again for a card that took
  // itself off.
  const videosOpen = createMemo(() => ({ videos: draftVideos(), open: props.writable && !privateHeld() }), { equals: (a, b) => a.open === b.open && a.videos === b.videos });
  createEffect(videosOpen, ({ videos, open }) => {
    const off = takenOffHere();
    for (const v of off) if (!videos.includes(v)) off.delete(v);
    if (open) props.onVideos(videos.filter((v) => !off.has(v)));
  });
  const unstage = (x: Staged) => { if (x.youtube) takenOffHere().add(x.youtube.id); props.onUnstage(x.id); };
  // The field's and the mirror's (MarkdownMirror shows it, cut to one line).
  const placeholder = createMemo(() => privateHeld() ?? (props.editing ? 'Edit message' : props.privateTo && props.writable ? `Message ${props.privateTo.name}${props.connected ? '' : ', sent once reconnected'}` : props.connected ? `Message ${props.roomName}` : props.writable ? `Message ${props.roomName}, sent once reconnected` : holding() ? 'A new version of dave is loading…' : "Can't send while disconnected"));
  const submit = (e: Event) => {
    e.preventDefault();
    const text = draft().trim();
    if (props.editing) { if (text && props.writable && !privateHeld()) props.onEdited(text); return; }
    // Waits for files still being made ready: the text stays, and Send says why.
    if ((!text && !props.staged.length) || !props.writable || !props.staged.every(settled) || privateHeld()) return;
    if (props.onSend(text)) setDraft('');
  };
  // The field grows with its text up to half the screen (CSS max-height), then scrolls. The mirror (MarkdownMirror) lies
  // over it, its box measured to the field's text box, scrolled with it: whatever look the theme gives the field, its
  // characters fall where the field's are.
  const fit = () => {
    if (!input || !mirror || !form || !input.clientWidth) return; // not on screen: measured as it comes
    const cs = getComputedStyle(input);
    const borders = px(cs.borderTopWidth) + px(cs.borderBottomWidth);
    const outside = cs.boxSizing === 'border-box' ? borders : -px(cs.paddingTop) - px(cs.paddingBottom);
    // One line's height, which the buttons keep at the field's bottom edge however tall it grows.
    const lineHeight = cs.lineHeight === 'normal' ? px(cs.fontSize) * 1.2 : px(cs.lineHeight); // styles.css gives it one
    // Rounded as the browser rounds a measured height (scrollHeight), so the field is as tall empty as with one line in it.
    const oneLine = Math.round(lineHeight + px(cs.paddingTop) + px(cs.paddingBottom)) + borders;
    form.style.setProperty('--one-line', `${oneLine}px`);
    // Empty, it is one line, whatever the placeholder says (the mirror shows it, cut short): Chromium counts a placeholder
    // that wraps (the longer one while connecting, on a phone) in the field's height.
    const scrolled = input.scrollTop;
    if (input.value) {
      // The composer keeps its height meanwhile: one line tall for a moment, it made the chat's log taller, and the browser
      // moved a log at its newest line up by the draft's other lines. Its rows keep theirs (`align-content`, styles.css):
      // stretched to fill it, the field would never get lower again.
      form.style.minHeight = `${form.offsetHeight}px`;
      input.style.height = 'auto';
      input.style.height = `${input.scrollHeight + outside}px`;
      form.style.minHeight = '';
    } else input.style.height = `${oneLine - borders + outside}px`;
    input.style.overflowY = input.value && input.scrollHeight > input.clientHeight + 1 ? 'auto' : 'hidden';
    input.scrollTop = scrolled;
    for (const p of MIRRORED) mirror.style.setProperty(p, cs.getPropertyValue(p));
    mirror.style.setProperty('--mirror-ink', cs.color);
    mirror.style.left = `${input.offsetLeft}px`;
    mirror.style.top = `${input.offsetTop}px`;
    // Not over the field's scrollbar, so its text wraps at the same width.
    mirror.style.width = `${input.clientWidth + px(cs.borderLeftWidth) + px(cs.borderRightWidth)}px`;
    mirror.style.height = `${input.offsetHeight}px`;
    mirror.scrollTop = input.scrollTop;
  };
  /**
   * Keeps the caret in view after an edit of the composer's own (a line break, Ctrl+B): Chromium does not scroll to a
   * caret on an empty line, as after a line break typed at the end of a field at its tallest, until the next character.
   * Where the caret is comes from the mirror, whose text is the field's, laid out alike (and a zero-width space after it
   * for the last line). Typing and pasting are the browser's to show.
   */
  let revealNext = false;
  const reveal = () => {
    if (!input || !mirror || document.activeElement !== input || input.style.overflowY !== 'auto') return;
    let left = input.selectionDirection === 'backward' ? input.selectionStart : input.selectionEnd;
    const walk = document.createTreeWalker(mirror, NodeFilter.SHOW_TEXT);
    let node: Text | null = null;
    // Strictly inside a node: the place just after a line break is the next line's start, not the end of the break's line.
    while (walk.nextNode()) {
      const text = walk.currentNode as Text;
      if (left < text.length) { node = text; break; }
      left -= text.length;
    }
    if (!node) return; // the mirror not yet the field's text
    const range = document.createRange();
    range.setStart(node, left);
    const caret = range.getBoundingClientRect();
    if (!caret.height) return;
    // The caret's whole line, not its glyph's box: the line's height around the glyph's middle.
    const cs = getComputedStyle(input);
    const line = px(cs.lineHeight) || caret.height;
    const middle = caret.top + caret.height / 2 - mirror.getBoundingClientRect().top - px(cs.borderTopWidth) + mirror.scrollTop;
    const top = middle - line / 2, bottom = middle + line / 2;
    const view = input.clientHeight - px(cs.paddingBottom);
    if (bottom > input.scrollTop + view) input.scrollTop = bottom - view;
    else if (top < input.scrollTop + px(cs.paddingTop)) input.scrollTop = top - px(cs.paddingTop);
    mirror.scrollTop = input.scrollTop;
  };
  createEffect(draft, () => { fit(); if (revealNext) { revealNext = false; reveal(); } });
  onSettled(() => {
    if (!input) return;
    // A new width (a phone turned, the sidebar), another look (the page's, or the composer's own while its room's differs),
    // dark mode, a font loaded, or the mouse gone or back (a touch screen's larger letters): measured again, colour included.
    // A frame later: the field's new height inside the observer's own callback would be a resize loop.
    let frame = 0;
    const observer = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); });
    observer.observe(input);
    const themes = new MutationObserver(() => fit());
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'], subtree: true });
    const dark = matchMedia('(prefers-color-scheme: dark)');
    dark.addEventListener('change', fit);
    const touch = matchMedia('(pointer: coarse)');
    touch.addEventListener('change', fit);
    document.fonts.addEventListener('loadingdone', fit);
    // A look that eases its text colour in (as ds-ma did) is read again once it has arrived.
    const eased = (e: TransitionEvent) => { if (e.propertyName === 'color') fit(); };
    input.addEventListener('transitionend', eased);
    return () => {
      observer.disconnect(); cancelAnimationFrame(frame); themes.disconnect(); dark.removeEventListener('change', fit); touch.removeEventListener('change', fit);
      document.fonts.removeEventListener('loadingdone', fit); input?.removeEventListener('transitionend', eased);
    };
  });
  /**
   * Puts `text` in place of the field's characters from `from` to `to`, as typing would: the browser's undo takes it back.
   * False, and nothing changed, when the text would not fit: the field's limit would cut it short (a closing marker).
   */
  const type = (text: string, from: number, to: number): boolean => {
    if (!input || input.value.length - (to - from) + text.length > MAX_TEXT_LENGTH) return false;
    input.focus();
    input.setSelectionRange(from, to);
    revealNext = true;
    if (!document.execCommand('insertText', false, text)) { input.setRangeText(text, from, to, 'end'); setDraft(input.value); }
    // Chromium leaves the caret before a line break the text now ends with, when what it took out came after the break.
    input.setSelectionRange(from + text.length, from + text.length);
    return true;
  };
  /** Ctrl+B and Ctrl+I: the selection between two markers, or the markers taken off again. */
  const wrap = (marker: string) => {
    if (!input) return;
    const { selectionStart: at, selectionEnd: to, value } = input;
    const n = marker.length;
    if (value.slice(at - n, at) === marker && value.slice(to, to + n) === marker && (n === 2 || (value[at - n - 1] !== '*' && value[to + n] !== '*'))) {
      if (type(value.slice(at, to), at - n, to + n)) input.setSelectionRange(at - n, to - n);
    } else if (type(marker + value.slice(at, to) + marker, at, to)) {
      input.setSelectionRange(at + n, to + n);
    }
  };
  /** A line break, which goes on with the quote the line is in; on a quote's empty line, the quote ends instead. */
  const lineBreak = () => {
    if (!input) return;
    const { selectionStart: at, selectionEnd: to, value } = input;
    const start = value.lastIndexOf('\n', at - 1) + 1;
    const quote = quotePrefix(value.slice(start, at));
    if (quote && at === to && value.slice(start, value.indexOf('\n', at) < 0 ? value.length : value.indexOf('\n', at)) === quote) type('', start, at);
    else type(`\n${quote}`, at, to);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    // The Enter that ends a word in an input method is the method's. Safari says so only by the key code, 229.
    if (e.isComposing || e.keyCode === 229) return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape' && props.editing) { e.preventDefault(); props.onEditEnd(); return; }
    // Up in an empty field: my last text, as messengers do.
    if (e.key === 'ArrowUp' && !mod && !e.altKey && !e.shiftKey && !props.editing && !draft() && !props.staged.length) { if (props.onEditLast()) e.preventDefault(); return; }
    if (e.key === 'Enter' && !mod && !e.altKey) {
      e.preventDefault();
      // A phone's keyboard has no Shift+Enter: Enter breaks the line there, and Send sends.
      if (e.shiftKey || matchMedia('(pointer: coarse)').matches) lineBreak();
      else form?.requestSubmit();
      return;
    }
    if (e.key === 'Enter' && mod) { e.preventDefault(); form?.requestSubmit(); return; }
    if (mod && !e.altKey && !e.shiftKey && (e.key === 'b' || e.key === 'i')) { e.preventDefault(); wrap(e.key === 'b' ? '**' : '*'); }
  };
  const insert = (emoji: string) => {
    const at = input?.selectionStart ?? draft().length;
    const to = input?.selectionEnd ?? at;
    const next = draft().slice(0, at) + emoji + draft().slice(to);
    if (next.length > MAX_TEXT_LENGTH) return;
    setDraft(next);
    posthog.capture('emoji_picked', { via: 'composer' });
    // Typing continues right after the emoji; the picker stays open (a popover does not take focus back).
    queueMicrotask(() => { input?.focus(); input?.setSelectionRange(at + emoji.length, at + emoji.length); });
  };
  // Private, out of PostHog, recordings too (`ph-no-capture`): its placeholder and Send's title name the friend.
  return (
    <form ref={form} class={['chat-input', { 'private ph-no-capture': !!props.privateTo, bare: !!props.bare }]} data-theme={props.look} onSubmit={submit}>
      <Show when={props.editing}>
        <div class="editing"><Icon name="pencil" /> Editing <button type="button" class="unstage" onClick={() => { props.onEditEnd(); input?.focus(); }} title="Never mind" aria-label="Stop editing"><Icon name="close" /></button></div>
      </Show>
      <Show when={props.staged.length && !props.editing}>
        <ul class="staged" aria-label="To send">
          {/* Keyed by id: a file made ready is a new entry for the same file, and keeps its row and thumbnail; one replaced by
              its original (a pasted picture's GIF) gets a thumbnail of its own */}
          <For each={props.staged} keyed={(x) => x.id}>{(x) => (
            <li class={[x().state, { pending: !settled(x()) }]}>
              <span class="thumb"><Show when={x().url} keyed fallback={fileEnding(x().file.name)}>{(u) => <Picture src={u} type={x().file.type} alt="" />}</Show></span>
              <Show when={x().youtube} keyed fallback={
                <span class="meta"><span class="name" title={x().file.name}>{x().file.name}</span><span class="size">{STAGED_STATE[x().state] || formatSize(x().file.size)}</span></span>
              }>{(video) => (
                <span class="meta"><span class="name" title={stagedName(x())}>{stagedName(x())}</span><span class="size">{x().state === 'original' ? 'Getting the video…' : STAGED_STATE[x().state] || (video.channel ?? 'YouTube')}</span></span>
              )}</Show>
              <button type="button" class="unstage" onClick={() => unstage(x())} title={`Don't send ${stagedName(x())}`} aria-label={`Remove ${stagedName(x())}`}><Icon name="close" /></button>
            </li>
          )}</For>
        </ul>
      </Show>
      {/* The text field with its two buttons over its edges, as messengers do; the field itself keeps the theme's look */}
      <div class="chat-field">
        <button type="button" class="emoji-open" ref={emojiButton} popovertarget="composer-emoji" disabled={!props.writable} title="Emoji" aria-label="Emoji"><Icon name="smile" /></button>
        <EmojiPicker id="composer-emoji" anchor={() => emojiButton} onPick={insert} />
        <textarea ref={input} rows={1} value={draft()} onInput={(e) => setDraft(e.currentTarget.value)} onPaste={onPaste} onKeyDown={onKeyDown}
               onScroll={() => { if (mirror && input) mirror.scrollTop = input.scrollTop; }} disabled={!props.writable} maxlength={MAX_TEXT_LENGTH} enterkeyhint={matchMedia('(pointer: coarse)').matches ? 'enter' : 'send'}
               placeholder={placeholder()} />
        <div class="chat-mirror" ref={mirror} aria-hidden="true"><MarkdownMirror text={draft()} placeholder={placeholder()} /></div>
        {/* Looks like the emoji button, in every theme: the themes style that one by its class */}
        <button type="button" class="emoji-open attach-open" disabled={!props.writable || !!privateHeld() || !!props.editing} onClick={() => picker?.click()} title={props.privateTo ? `Send ${props.privateTo.name} a picture, a video or a file` : 'Send a picture, a video or a file'} aria-label="Attach a file"><Icon name="clip" /></button>
        {/* Wrapped, so the field's own children are its text field and the buttons over it */}
        <span hidden><input ref={picker} type="file" multiple data-testid="attach" onChange={(e) => { const files = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; for (const f of files) props.onStage(f); }} /></span>
      </div>
      {/* A press on it leaves me in the text field, and a phone's keyboard out for the next message */}
      <button onMouseDown={(e) => e.preventDefault()} disabled={!props.writable || !!privateHeld() || (props.editing ? !draft().trim() : (!draft().trim() && !props.staged.length) || !props.staged.every(settled))}
              title={privateHeld() ?? (props.editing || props.staged.every(settled) ? undefined : 'Waiting for the files to be ready')}>{props.editing ? 'Save' : 'Send'}</button>
      {props.children}
    </form>
  );
}

/** A computed length in pixels ("8px"), 0 for none ("normal", ""). */
const px = (v: string) => parseFloat(v) || 0;
/** What the composer's mirror copies from the text field: everything that places a character. */
const MIRRORED = ['box-sizing', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'font-variant', 'font-feature-settings', 'font-variation-settings', 'font-kerning', 'font-optical-sizing',
  'letter-spacing', 'word-spacing', 'line-height', 'text-transform', 'text-indent', 'text-align', 'tab-size', 'direction', 'color',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'];
