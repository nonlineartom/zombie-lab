"""Check both phone and full-size exports, including the complete decoded streams."""
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parent


def boxes(path):
    tags = []
    with path.open('rb') as media:
        size = path.stat().st_size
        while media.tell() < size:
            start = media.tell()
            length = int.from_bytes(media.read(4), 'big')
            tags.append(media.read(4))
            if length == 1:
                length = int.from_bytes(media.read(8), 'big')
            elif length == 0:
                length = size - start
            assert media.tell() <= start + length <= size, (path, start, length)
            media.seek(start + length)
    return tags


def check(path, dimensions):
    tags = boxes(path)
    assert tags.index(b'moov') < tags.index(b'mdat'), path
    info = json.loads(subprocess.check_output([
        'ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', path
    ]))
    v, a = info['streams']
    assert (v['width'], v['height']) == dimensions
    assert (v['codec_name'], v['pix_fmt'], v['avg_frame_rate']) == ('h264', 'yuv420p', '25/1')
    assert int(v['nb_frames']) == 1500 and v['sample_aspect_ratio'] == '1:1'
    assert (a['codec_name'], a['profile'], a['channels'], a['sample_rate']) == ('aac', 'LC', 2, '48000')
    assert float(v['duration']) == float(a['duration']) == float(info['format']['duration']) == 60
    decoded = subprocess.run([
        'ffmpeg', '-hide_banner', '-nostats', '-xerror', '-i', path,
        '-vf', 'blackdetect=d=0.10:pic_th=0.97:pix_th=0.07',
        '-f', 'null', '-'
    ], check=True, text=True, stderr=subprocess.PIPE)
    black = re.findall(r'black_start:([0-9.]+) black_end:([0-9.]+)', decoded.stderr)
    assert [(round(float(a)*25), round(float(b)*25)) for a,b in black] == [(1402,1423),(1483,1499)], black
    print(path.name, dimensions, '60 s, 1500 frames, fast start, full decode passed')
    return subprocess.check_output([
        'ffmpeg', '-v', 'error', '-i', path, '-map', '0:a', '-c:a', 'copy', '-f', 'adts', '-'
    ])


if __name__ == '__main__':
    timeline = json.loads((ROOT / 'timeline.json').read_text())
    shots = json.loads((ROOT / 'cuts.json').read_text())
    assert [t['shot'] for t in timeline if t['shot'] != 'black'] == shots['edit']
    frame = 0
    for t in timeline:
        assert t['at'] == frame / 25 and t['n'] > 0
        frame += t['n']
        if t['shot'] != 'black':
            clip = json.loads((ROOT / 'shots' / (t['shot']+'.take.json')).read_text())
            assert 0 <= t['source'] <= clip['frames'] - t['n'], t
    assert frame == 1500
    folder = ROOT.parent / 'mobile'
    full = check(folder / 'Zombie-Lab-Aftershock.mp4', (1920, 900))
    phone = check(folder / 'Zombie-Lab-Aftershock-Phone.mp4', (1280, 600))
    assert phone == full
    print('Same audio on both exports')
