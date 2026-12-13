$ErrorActionPreference = 'Stop'
$d=$PSScriptRoot
ffmpeg -y -loglevel error -i "$d/film.mp4" -i "$d/foley.wav" -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 256k -movflags +faststart "$d/Slipstream.mp4"
if ($LASTEXITCODE) { throw 'Mux failed' }
ffprobe -v error -show_entries stream=codec_name,width,height,avg_frame_rate,nb_frames,duration,channels,sample_rate -of json "$d/Slipstream.mp4" > "$d/probe.json"
if ($LASTEXITCODE) { throw 'Probe failed' }
ffmpeg -y -loglevel error -i "$d/Slipstream.mp4" -vf "select='eq(n,3)+eq(n,15)+eq(n,22)+eq(n,46)+eq(n,77)+eq(n,99)+eq(n,130)+eq(n,137)+eq(n,165)+eq(n,194)+eq(n,233)+eq(n,248)+eq(n,277)+eq(n,310)+eq(n,326)+eq(n,338)+eq(n,358)+eq(n,375)+eq(n,402)+eq(n,448)',scale=480:270,tile=4x5" -frames:v 1 -q:v 2 "$d/final-board.jpg"
if ($LASTEXITCODE) { throw 'Board failed' }
