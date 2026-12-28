#!/bin/zsh
# Small versions of a clip.py video for a phone: zsh phone.sh NAME [crop] -> evidence/clips/NAME_phone.mp4 and .gif. crop: low (crawler, default) or tall
cd "$(dirname "$0")/../evidence/clips"
FF=$(../../train/.venv/bin/python -c "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())")
if [ "$2" = tall ]; then A="crop=520:432:220:0"; B="crop=520:432:220:432"; ST="hstack,scale=640:-2"; else A="crop=560:300:200:100"; B="crop=560:300:150:530"; ST="vstack,scale=400:-2"; fi
V="[0:v]split[a][b];[a]${A}[t];[b]${B}[u];[t][u]${ST}"
$FF -y -loglevel error -i $1.mp4 -filter_complex "$V" -c:v libx264 -profile:v baseline -level 3.0 -pix_fmt yuv420p -crf 27 -movflags +faststart $1_phone.mp4
$FF -y -loglevel error -ss 1 -t 10 -i $1.mp4 -filter_complex "${V},fps=12,split[x][y];[x]palettegen=max_colors=80[p];[y][p]paletteuse=dither=bayer:bayer_scale=4" -loop 0 $1_phone.gif
ls -la $1_phone.*
