# strip.sh <mp4> <from> <to> <out.jpg>: 20 pictures a second with their time, side by side
ffmpeg -loglevel error -y -ss 0 -i "$1" -vf "fps=20,scale=230:-1,drawtext=text='%{pts\:flt}':x=6:y=60:fontsize=28:fontcolor=yellow:box=1:boxcolor=black,select='between(t,$2,$3)',tile=10x3" -frames:v 1 -q:v 3 "$4"
