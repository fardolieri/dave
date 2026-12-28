#!/usr/bin/env bash
# crops.sh <take>: the three pictures as chosen, out of the question, and the three real notifications.
cd "$(dirname "$0")"; R=raw$1
x() { node -e 'const m=JSON.parse(require("fs").readFileSync(process.argv[1]))["1-ask"].events.find(e=>e.what.includes(process.argv[2]));console.log(m.x-99, m.y-100)' $R/marks.json $1; }
pic() { set -- $1 $2 $(x $3); ffmpeg -loglevel error -y -i $R/$1 -vf "crop=198:200:$3:$4" p-$2.png; }
pic $(cd $R; ls *-question.png) full pick-full; pic $(cd $R; ls *-pick-sender.png) sender pick-sender; pic $(cd $R; ls *-pick-hidden.png) private pick-hidden
n() { ffmpeg -loglevel error -y -i $R/$1 -vf "crop=664:154:28:${TOP:-396}" v-$2.png; }
n $(cd $R; ls *-one.png) full; n $(cd $R; ls *-6-sender.png | head -1) sender; n $(cd $R; ls *-7-private.png | head -1) private
