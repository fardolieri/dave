// GLOAM's two strings. Each line is a breath of the bow and a few notes picked across it. Pitches in half steps
// above the low D. Two ways to answer each line, sometimes leaving the answer out altogether.
type Line = [at: number, bass: number, lead: number, turn: number, reply: number, other: number];
const dawn: Line[] = [
  [0, 0, 7, 16, 14, 19], [10, 5, 9, 18, 19, 21], [23, 9, 16, 21, 23, 19],
  [34, 7, 14, 11, 16, 9], [48, 0, 7, 16, 19, 14],
];
const day: Line[] = [
  [0, 7, 14, 9, 16, 19], [13, 2, 17, 12, 14, 9], [22, 5, 12, 21, 19, 16],
  [35, 0, 14, 7, 9, 17], [47, 7, 9, 14, 7, 12],
];
const sunset: Line[] = [
  [0, 5, 16, 12, 9, 7], [11, 0, 14, 16, 9, 7], [21, -3, 12, 7, 4, 11],
  [35, -5, 9, 14, 11, 7], [47, 0, 16, 12, 9, 14],
];
const night: Line[] = [
  [0, 7, 26, 19, 21, 14], [16, 3, 22, 15, 17, 10], [31, 10, 17, 24, 22, 15], [47, 0, 19, 14, 12, 24],
];

export type StringNote = { at: number; hz: number; seconds: number; gain: number; bow: boolean };

export function passage(hour: number, roll = Math.random): StringNote[] {
  const lines = hour < .18 || hour >= .83 ? night : hour < .35 ? dawn : hour < .66 ? day : sunset;
  const root = 146.83 * 2 ** ((Math.floor(roll() * 3) - 1) * 2 / 12);
  const notes: StringNote[] = [];
  function note(at: number, tone: number, seconds: number, strength: number, bow = false) {
    const gain = strength * (.78 + .22 * roll()) * (lines === night ? .62 : 1);
    notes.push({ at, hz: root * 2 ** (tone / 12), seconds, gain, bow });
  }
  for (const [start, bass, lead, turn, reply, other] of lines) {
    const at = start + roll(), pick = at + .5 + roll() * 1.6;
    note(at, bass, 6 + roll() * 3, .64, true);
    note(pick, lead, 3.8, 1);
    note(pick + .65 + roll() * 1.4, turn, 4.5, .78);
    if (roll() < .76) note(at + 5.2 + roll(), roll() < .5 ? reply : other, 3.7, .66);
    if (lines !== night && roll() < .55) note(at + 2.4, bass + 7, 5.6, .32, true);
  }
  return notes.sort((a, b) => a.at - b.at);
}
