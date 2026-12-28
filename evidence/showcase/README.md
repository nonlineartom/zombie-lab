# Zombie Lab · Aftershock

[Phone MP4](../mobile/Zombie-Lab-Aftershock-Phone.mp4) · [Full resolution](../mobile/Zombie-Lab-Aftershock.mp4) · [Play the experiments](../../docs/PHASE_2_EXPERIMENTS.md)

The film intercuts 29 shots from separate lab runs. The cameras follow the simulated characters. Each take records its initial conditions, source time, frame count and lens parameters in `shots/*.take.json`. Some close-ups play at half speed. The 1,000 and 6,000 crowds use 23 articulated bodies close to the player and cheaper agents beyond them.

| Film time in seconds | Scene |
| --- | --- |
| 0–8 | Faces and gaze in the yard |
| 8–15.48 | Stampede, Fever packs and the player's escape |
| 15.48–22 | Stepping over a crawler and climbing a pile of resting bodies |
| 22–30.12 | The teenager sprints into the pack. The same run continues from above. A separate encounter shows the player's defence. |
| 30.12–38.60 | Hands taking weight on a block, followed by the 2.05 m ankle reach using two resting bodies |
| 38.60–48 | The 2.90 m wall with powered crowds of 47 and 23. The teenager catches himself on another zombie. These trials stop short of the player. |
| 48–56.08 | Fever and Wild draw, ending above the 6,000 crowd |
| 56.92–60 | Last lunge and cut to black |

## Recreate the edit

Run from the project root. The stereo mix uses the original local score and two sound effects recordings. FFmpeg and ffprobe must be on PATH. Both exports use the original takes and the same 48 kHz mix.

```sh
train/.venv/bin/python evidence/showcase/mix.py
python3 evidence/showcase/edit.py
python3 evidence/showcase/edit.py --phone
python3 evidence/showcase/verify.py
```

The cut list in [edit.py](edit.py) gives source frame numbers and exclusive end frames at 25 fps. [timeline.json](timeline.json) records each shot's start time in the film. The master is 1920 × 900 and the phone version is 1280 × 600. Both use H.264 High, 4:2:0 video, AAC stereo and fast start. Both include the same two deliberate cuts to black near the end.

## Reshoot

To regenerate a take, run `cd web` and then `node scripts/showcase.mjs --serial splitHigh`. Omit the shot name to render every take in the `edit` list in [cuts.json](cuts.json). This runs a local Vite server and a headless browser. Use `--proof` for a small preview in a separate folder. Rebuild both edits after changing a full-size take. The camera and grading code lives in [cinema.ts](../../web/src/cinema.ts) and only runs during development captures.
