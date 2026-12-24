// The app's icons: one set, drawn as the two lines of the phone's menu button are. Each is one path on a 24 px grid,
// stroked 2 px wide with round ends and corners in the colour of the text around it, and filled with nothing (the
// triangle of "play" alone is filled: styles.css, `.icon`). A dot is a line too short to see, which its round ends make
// a dot. Sized by the button or the line it is in (styles.css). Never a letter of a font: a ⚙ or a 📎 looks different
// on every device, and like nothing else on the page.
//
// What stays a letter: the emoji picker's tabs (emoji, as what they lead to), the games' names, and the tab's title.

const PATHS = {
  /** The phone's menu: two lines, the second shorter. The one the rest are drawn after. */
  menu: 'M4.5 9h15M4.5 15.5h9',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  /** A new room, at the head of the phone's menu: the menu's two lines, and one more. */
  'new-room': 'M4.5 7h15M4.5 13.5h6.5M17 11.5v7M13.5 15h7',
  /** Settings: a wheel of eight teeth around its hub. */
  gear: 'M10.27 5.32L10.45 2.73A9.4 9.4 0 0 1 13.55 2.73L13.73 5.32A6.9 6.9 0 0 1 15.5 6.05L17.46 4.35A9.4 9.4 0 0 1 19.65 6.54L17.95 8.5A6.9 6.9 0 0 1 18.68 10.27L21.27 10.45A9.4 9.4 0 0 1 21.27 13.55L18.68 13.73A6.9 6.9 0 0 1 17.95 15.5L19.65 17.46A9.4 9.4 0 0 1 17.46 19.65L15.5 17.95A6.9 6.9 0 0 1 13.73 18.68L13.55 21.27A9.4 9.4 0 0 1 10.45 21.27L10.27 18.68A6.9 6.9 0 0 1 8.5 17.95L6.54 19.65A9.4 9.4 0 0 1 4.35 17.46L6.05 15.5A6.9 6.9 0 0 1 5.32 13.73L2.73 13.55A9.4 9.4 0 0 1 2.73 10.45L5.32 10.27A6.9 6.9 0 0 1 6.05 8.5L4.35 6.54A9.4 9.4 0 0 1 6.54 4.35L8.5 6.05A6.9 6.9 0 0 1 10.27 5.32ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  /** The call's settings, beside Mute and Share screen: a microphone and a screen, each with the menu's two lines beside it. */
  'mic-settings': 'M8.5 3.5a2.75 2.75 0 0 0-2.75 2.75v4.5a2.75 2.75 0 0 0 5.5 0v-4.5A2.75 2.75 0 0 0 8.5 3.5ZM3 11.5a5.5 5.5 0 0 0 8 4.4M8.5 17v3.5M15 15.5h6M15 20h3.5',
  'screen-settings': 'M10.5 17.5H5A1.5 1.5 0 0 1 3.5 16V6A1.5 1.5 0 0 1 5 4.5h14A1.5 1.5 0 0 1 20.5 6v5M15 15.5h6M15 20h3.5',
  /** The emoji picker's: a face that smiles. */
  smile: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8.4 14.2a4.6 4.6 0 0 0 7.2 0M9 9.75h.01M15 9.75h.01',
  /** A file to send: a paper clip. */
  clip: 'M20 11.5l-7.9 7.9a5 5 0 0 1-7.1-7.1l8.2-8.2a3.3 3.3 0 0 1 4.7 4.7l-8.1 8.1a1.7 1.7 0 0 1-2.4-2.4l7.4-7.4',
  /** Sound that plays: a speaker and its waves; silenced, the speaker and a cross. */
  speaker: 'M4 9.5h3.2L12 5.5v13l-4.8-4H4ZM15.6 9.2a4 4 0 0 1 0 5.6M18.4 6.6a7.6 7.6 0 0 1 0 10.8',
  'speaker-off': 'M4 9.5h3.2L12 5.5v13l-4.8-4H4ZM16 9.5l5 5M21 9.5l-5 5',
  /** Opens what is under it; turned over (styles.css) while that is open. */
  'chevron-down': 'M6.5 9.5l5.5 5.5 5.5-5.5',
  'arrow-down': 'M12 5v14M6.5 13.5L12 19l5.5-5.5',
  'arrow-up': 'M12 19V5M6.5 10.5L12 5l5.5 5.5',
  'arrow-left': 'M19 12H5M10.5 6.5L5 12l5.5 5.5',
  play: 'M8.5 6v12l9.5-6Z',
  /** The whole screen: its four corners; and back out of it: the corners turned inwards. */
  fullscreen: 'M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15',
  'fullscreen-exit': 'M9 4.5V9H4.5M19.5 9H15V4.5M15 19.5V15h4.5M4.5 15H9v4.5',
  /** A picture or a video big over the page: two arrows apart. */
  expand: 'M14 4h6v6M20 4l-6.5 6.5M10 20H4v-6M4 20l6.5-6.5',
  check: 'M5 12.5l4.5 4.5L19 7',
  download: 'M12 4.5V15M7 10.5l5 5 5-5M5 19.5h14',
  /** A file that does not show in the chat: a sheet, a corner folded. */
  file: 'M13.5 3.5h-6A1.5 1.5 0 0 0 6 5v14a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19V8ZM13.5 3.5V8H18',
  /** Mine to change: a pencil. */
  pencil: 'M4.5 19.5l.9-3.9L16.6 4.4a1.6 1.6 0 0 1 2.3 0l.7.7a1.6 1.6 0 0 1 0 2.3L8.4 18.6ZM14.5 6.5l3 3',
} as const;

export type IconName = keyof typeof PATHS;

/** One of the app's icons. For the eye only: what its button does is the button's to say (`title`, `aria-label`, its words). */
export function Icon(props: { name: IconName; class?: string }) {
  return <svg class={['icon', `icon-${props.name}`, props.class]} viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[props.name]} /></svg>;
}
