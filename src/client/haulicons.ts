// The same brass and enamel as the boats. All the marks fit a 24 by 24 square.
// The flame of a run of catches, outer and inner. The harbour draws it on a friend's name tag too (haulview.ts).
export const FLAME = ['M12 1c1 5 7 7 7 13a7 7 0 0 1-14 0c0-3 1.5-5 3-6.5.5 2 1.5 3 2.5 3C10.5 7 10 4 12 1z', 'M12 12c.5 2 3 3 3 5.5a3 3 0 0 1-6 0c0-2 2-3 3-5.5z'] as const;
const shapes = {
  horn: '<path fill="#ff8060" d="M8 11a3.5 3.5 0 1 0 0 4Z"/><path fill="#ffbf35" d="M8 11q5 0 8-6v15q-3-5-8-5z"/><path d="M19 9l2-2m-2 6h3m-3 4 2 2"/>',
  heart: '<path d="M12 21 3 12C-2 5 7 0 12 7c5-7 14-2 9 5Z"/>',
  calf: '<path fill="#56efed" d="M2 7q4 0 5 4C13 2 22 6 22 13c0 8-14 8-16 0q-4 0-5-3l3 1z"/><path d="M11 14q0 4 4 5M15 5l-1-3m4 3 2-2"/><circle fill="#072539" stroke="none" cx="18" cy="12" r="1.5"/>',
  manta: '<path fill="#72ffe9" d="M1 4q6 0 11 4 5-4 11-4L17 14l-5 3-5-3z"/><path d="M12 17v5M10 8V5m4 3V5"/>',
  pearl: '<path fill="#ffce65" d="M12 1 21 12 12 23 3 12z"/><path d="m8 12 4-5"/>',
  yard: '<circle cx="12" cy="5" r="3" fill="#ffbf35"/><path d="M12 8v13M7 10h10M2 14q2 6 10 7 8-1 10-7M2 18v-4l4 1m12 0 4-1v4"/>',
  book: '<path fill="#ffc34e" d="M4 5q0-2 2-2h13v15H6q-2 0-2 2z"/><path fill="#fff5ce" d="M19 18H6a2 2 0 0 0 0 4h13"/><path stroke="#79441f" d="M8 4v13"/><path stroke="#147488" fill="#56f4e3" d="M12 3h4v8l-2-2-2 2z"/>',
  crew: '<circle cx="17.5" cy="8" r="3" fill="#ffbd37"/><path fill="#ffbd37" d="M14 13q8-2 8 6h-5"/><circle cx="8.5" cy="7" r="4" fill="#63dfce"/><path fill="#63dfce" d="M1 20q0-7 7.5-7T16 20z"/>',
  map: '<path fill="#5edbc9" d="M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3z"/><path d="M9 3v15m6 3V6"/><path fill="#ffbd36" stroke="#80411a" d="M12 5l4.8 7-4.8 4-4.8-4z"/>',
  coin: '<circle fill="#ffb11b" stroke="#fff1a7" cx="12" cy="12" r="10"/><circle fill="#ffda50" stroke="#d97d18" cx="12" cy="12" r="7"/><path fill="#b4651e" stroke="none" d="M12 6.5 16 12l-4 5.5L8 12z"/>',
  hook: '<circle cx="16" cy="4" r="2.5"/><path d="M16 7v7a6.5 6.5 0 0 1-13 0v-4l4 4"/>',
  fish: '<path fill="currentColor" stroke="none" d="M7 12Q15-1 23 12 15 25 7 12L1 18Q3 12 1 6z"/><circle cx="17" cy="11" r="1.45" stroke="none" fill="#173c49"/>',
  wreck: '<path fill="#ffb34e" d="M2 10h20v10H2zM2 10Q2 4 6 4h12q4 0 4 6z"/><path d="M6 4v16M18 4v16"/><rect fill="#fff4be" x="10" y="9" width="4" height="5" rx="1"/>',
  boost: '<path fill="#fff3ad" stroke="none" d="M2 9l10-7 10 7v5l-10-7-10 7zM2 17l10-7 10 7v5l-10-7-10 7z"/>',
  flame: `<path fill="#ff7a1a" stroke="none" d="${FLAME[0]}"/><path fill="#ffd34d" stroke="none" d="${FLAME[1]}"/>`,
  sun: '<path stroke="#ffd257" d="M12 1.5v3M3.5 5l2 2M20.5 5l-2 2M1 13h3M20 13h3"/><path fill="#ffc531" stroke="#fff0b0" d="M5.5 15a6.5 6.5 0 0 1 13 0z"/><path stroke="#6ff0e4" d="M2 18.5q2.5-2 5 0t5 0 5 0 5 0M5 22q2-1.5 3.5 0t3.5 0 3.5 0 3.5 0"/>',
  shell: '<path fill="#ffb3a3" stroke="#fff1e6" d="M12 3C6 3 2 8 2 13q4 2 7 7h6q3-5 7-7c0-5-4-10-10-10z"/><path stroke="#c4604f" stroke-width="1.5" d="M12 5v14M7.5 6.5 10 19M16.5 6.5 14 19M4.5 11l5 8M19.5 11l-5 8"/>',
  charm: '<path stroke="#ffe7a0" d="M12 1v5"/><path fill="#c77dff" stroke="#f5e1ff" d="M12 6l6 6-6 11-6-11z"/><path stroke="#f5e1ff" stroke-width="1.2" d="M6 12h12M12 6l-2.5 6L12 23l2.5-11z"/>',
  crown: '<path fill="#ffd23e" stroke="#fff3b0" d="M3 19 1.5 7l5.5 4.5L12 4l5 7.5L22.5 7 21 19z"/><path stroke="#c9761b" d="M5 15.5h14"/>',
  goggles: '<path stroke="#ff7a2e" stroke-width="2.6" d="M14 17.5h3q4 0 4-4V3"/><rect fill="#8fe9ff" stroke="#24324a" stroke-width="2.2" x="1.5" y="7" width="16" height="9.5" rx="4.5"/><circle fill="#173c49" stroke="none" cx="7" cy="12" r="1.9"/><circle fill="#173c49" stroke="none" cx="12.6" cy="12" r="1.9"/>',
  eyes: '<ellipse fill="#fff" stroke="#24324a" stroke-width="1.8" cx="7" cy="12" rx="4.7" ry="7"/><ellipse fill="#fff" stroke="#24324a" stroke-width="1.8" cx="17" cy="12" rx="4.7" ry="7"/><circle fill="#24324a" stroke="none" cx="5.2" cy="13" r="2.4"/><circle fill="#24324a" stroke="none" cx="15.2" cy="13" r="2.4"/>',
  gear: '<path fill="#5edbc9" d="M9.24 4.69L9.36 4.16A1.62 1.62 0 0 1 10.94 2.9H13.06A1.62 1.62 0 0 1 14.64 4.16L14.76 4.69A1.72 1.72 0 0 0 16.95 5.95L17.47 5.79A1.62 1.62 0 0 1 19.35 6.53L20.41 8.37A1.62 1.62 0 0 1 20.11 10.37L19.71 10.74A1.72 1.72 0 0 0 19.71 13.26L20.11 13.63A1.62 1.62 0 0 1 20.41 15.63L19.35 17.47A1.62 1.62 0 0 1 17.47 18.21L16.95 18.05A1.72 1.72 0 0 0 14.76 19.31L14.64 19.84A1.62 1.62 0 0 1 13.06 21.1H10.94A1.62 1.62 0 0 1 9.36 19.84L9.24 19.31A1.72 1.72 0 0 0 7.05 18.05L6.53 18.21A1.62 1.62 0 0 1 4.65 17.47L3.59 15.63A1.62 1.62 0 0 1 3.89 13.63L4.29 13.26A1.72 1.72 0 0 0 4.29 10.74L3.89 10.37A1.62 1.62 0 0 1 3.59 8.37L4.65 6.53A1.62 1.62 0 0 1 6.53 5.79L7.05 5.95A1.72 1.72 0 0 0 9.24 4.69ZM12 14.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2Z"/>',
  star: '<path fill="#ffda55" d="m12 1 3.1 7 7.5.8-5.6 5.3 1.5 7.5-6.5-3.8-6.5 3.8L7 14.1 1.4 8.8 9 8z"/>',
};
export function icon(shape: keyof typeof shapes) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'haul-icon');
  svg.innerHTML = shapes[shape];
  return svg;
}
