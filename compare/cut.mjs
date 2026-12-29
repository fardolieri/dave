// Before and after, side by side: node cut.mjs <before.mp4> <tap> <t0> <chat> <msg> <after.mp4> <tap> <t0> <chat> <msg> <out.mp4>
// tap: the finger; t0: dave's first picture; chat: Bob's conversation shows; msg: his messages do. Seconds of each recording.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const a = process.argv.slice(2), out = a.pop();
const side = (i) => ({ file: a[i], tap: +a[i + 1], t0: +a[i + 2], chat: +a[i + 3], msg: +a[i + 4] });
const S = [side(0), side(5)], W = 500, H = Math.round(W * 1600 / 720 / 2) * 2, X = [28, 552], Y = 470, SLOW = 6;
const font = readFileSync('../figtree.woff2').toString('base64');
const n = (x) => x.toFixed(2).replace(/^(\d)\./, '$1.');
const gap = S.map((s) => s.msg - s.chat), all = S.map((s) => s.msg - s.t0);
const css = `@font-face{font-family:F;src:url(data:font/woff2;base64,${font});font-weight:300 900}*{margin:0;box-sizing:border-box}body{width:1080px;height:1920px;font-family:F;color:#eef3f6;position:relative;background:#0b0f12}
.hole{position:absolute;top:${Y}px;width:${W}px;height:${H}px;border-radius:44px;outline:6px solid #2b343b}
h1{position:absolute;top:96px;width:100%;text-align:center;font-size:76px;font-weight:800;letter-spacing:-1.5px}p.sub{position:absolute;top:196px;width:100%;text-align:center;font-size:40px;color:#9fb0ba;font-weight:500}
.lab{position:absolute;top:${Y - 92}px;width:${W}px;text-align:center;font-size:50px;font-weight:700}.lab.b{color:#f5b642}.lab.a{color:#4ade80}`;
const frame = (h, p, extra = '') => `<style>${css}</style><h1>${h}</h1><p class="sub">${p}</p><div class="lab b" style="left:${X[0]}px">Before</div><div class="lab a" style="left:${X[1]}px">Now</div>${X.map((x) => `<div class="hole" style="left:${x}px"></div>`).join('')}${extra}`;
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
const png = async (name, html) => {
  await page.setContent(html); await page.evaluate(() => document.fonts.ready);
  // The phones' windows are cut out of the picture.
  const data = await page.screenshot({ type: 'png' });
  await page.setContent(`<style>*{margin:0}body{background:transparent}</style><canvas width=1080 height=1920></canvas>`);
  await page.evaluate(async ({ b64, X, Y, W, H }) => { const i = new Image(); i.src = `data:image/png;base64,${b64}`; await i.decode(); const c = document.querySelector('canvas').getContext('2d'); c.drawImage(i, 0, 0); c.globalCompositeOperation = 'destination-out'; for (const x of X) { c.beginPath(); c.roundRect(x, Y, W, H, 44); c.fill(); } }, { b64: data.toString('base64'), X, Y, W, H });
  await page.screenshot({ path: name, omitBackground: true });
};
await png('f1.png', frame('Tap the notification', 'Chrome then takes 5 s to start here: cut out'));
await png('f2.png', frame('Dave opens', 'Clock starts with its first picture'));
await png('f3.png', frame(`Again, ${SLOW}× slower`, 'Until the messages are there'));
const row = (l, x, y) => `<tr><td>${l}</td><td class=b>${n(x)} s</td><td class=a>${y < .005 ? '0 s' : `${n(y)} s`}</td></tr>`;
await page.setContent(`<style>${css}table{position:absolute;top:620px;left:70px;width:940px;font-size:52px;border-spacing:0 44px;font-weight:600}td{vertical-align:middle}td:nth-child(n+2){text-align:right;font-weight:800;font-size:62px;white-space:nowrap;padding-left:30px}td.b{color:#f5b642}td.a{color:#4ade80}th{font-size:44px;text-align:right;font-weight:700}p.end{position:absolute;bottom:150px;width:100%;text-align:center;font-size:36px;color:#9fb0ba;line-height:1.4;padding:0 80px}</style><h1 style="top:360px">In these two takes</h1><table><tr><th></th><th style="color:#f5b642">Before</th><th style="color:#4ade80">Now</th></tr>${row('Chat open but empty', gap[0], gap[1])}${row('Dave on screen until the messages', all[0], all[1])}</table><p class="end">${process.env.NOTE ?? ''}</p>`);
await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: 'f4.png' }); await page.setContent(`<body style="margin:0;background:transparent"><div style="position:absolute;inset:4px;border-radius:50%;background:#fff9;border:4px solid #fff"></div>`); await page.setViewportSize({ width: 64, height: 64 }); await page.screenshot({ path: 'dot.png', omitBackground: true });
await browser.close();
const FPS = 30, end = Math.max(...all) + .7;
// Three parts, each both phones from their own moment: the tap (its long wait cut), the opening as it was, the opening slowed.
const part = (k, len, slow, i) => { const s = S[i]; const from = k === 'tap' ? s.tap - .9 : s.t0 - (k === 'slow' ? .1 : .15); return `[${i}:v]fps=60,trim=${from}:${from + len / slow + .1},setpts=(PTS-STARTPTS)*${slow},fps=${FPS},scale=${W}:${H},tpad=stop_mode=clone:stop_duration=3,trim=0:${len},setpts=PTS-STARTPTS`; };
const clock = (i, off, slow) => { const T = all[i], t = `min(max((t-${off})/${slow},0),${T.toFixed(4)})`; const at = `x=${X[i] + W / 2}-text_w/2:y=${Y + H + 34}:fontsize=74:fontfile=../figtree.woff2`; const text = `text='%{eif\\:floor(${t.replace(/,/g, '\\,')})\\:d}.%{eif\\:floor(mod(${t.replace(/,/g, '\\,')}*100\\,100))\\:d\\:2} s'`; return `drawtext=${text}:${at}:fontcolor=white:enable='lt(t,${off + T * slow})',drawtext=${text}:${at}:fontcolor=0x4ade80:enable='gte(t,${off + T * slow})'`; };
const scene = (k, len, slow, fr, name) => {
  let g = `color=0x0b0f12:s=1080x1920:r=${FPS}:d=${len}[bg];${part(k, len, slow, 0)}[l];${part(k, len, slow, 1)}[r];[bg][l]overlay=${X[0]}:${Y}[x];[x][r]overlay=${X[1]}:${Y}[y];`;
  const inputs = [S[0].file, S[1].file, fr];
  if (k === 'tap') { inputs.push('dot.png'); const f = W / 720; g += `[y][3:v]overlay=${X[0]}+${DOT[0][0] * f}-32:${Y}+${DOT[0][1] * f}-32:enable='between(t,.75,1.1)'[y1];[y1][3:v]overlay=${X[1]}+${DOT[1][0] * f}-32:${Y}+${DOT[1][1] * f}-32:enable='between(t,.75,1.1)'[y2];[y2][2:v]overlay=0:0[v]`; }
  else { const off = (k === 'slow' ? .1 : .15) * slow; g += `[y][2:v]overlay=0:0,${clock(0, off, slow)},${clock(1, off, slow)}[v]`; }
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...inputs.flatMap((f) => (f.endsWith('.png') ? ['-loop', '1', '-t', String(len), '-i', f] : ['-i', f])), '-filter_complex', g, '-map', '[v]', '-t', String(len), '-r', String(FPS), '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', name], { stdio: 'inherit' });
};
const DOT = JSON.parse(process.env.DOT);
scene('tap', 1.6, 1, 'f1.png', 's1.mp4');
scene('open', end + 1.2, 1, 'f2.png', 's2.mp4');
scene('slow', (end + .1) * SLOW, SLOW, 'f3.png', 's3.mp4');
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-loop', '1', '-t', '4.5', '-i', 'f4.png', '-r', String(FPS), '-vf', 'fade=in:0:9', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', 's4.mp4'], { stdio: 'inherit' });
execFileSync('bash', ['-c', `printf "file 's%s.mp4'\\n" 1 2 3 4 > l.txt; ffmpeg -loglevel error -y -f concat -safe 0 -i l.txt -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -movflags +faststart '${out}'`], { stdio: 'inherit' });
