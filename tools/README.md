# Maintenance tools

- `presentation/build.py <output>`: builds the presentation page from `catalog.json`. The published copy is in `docs/presentation/`.
  `--posters` regenerates the video posters.
- `demos/`: terminal demo recordings, with the QA Harness branding (The Virginia).
  - `rec.sh output.cast COLS ROWS -- command`: records a session in asciinema v2 format.
  - `cast2mp4.py input.cast output.mp4 --title "..."`: turns it into a 1280x720 MP4 with the branded title bar.
    `--still SEC file.png` also saves a frame as an image.
  - `map_video.py output.mp4 --poster output.jpg`: animated orchestration map, read from `catalog.json`.
  - `scripts/`: one script per demo. They run from the root of a demo instance created with
    `node bin/qa.js demo <dir>` (fictional project Acme Shop, ticket DEMO-101).

  Needs `ffmpeg`. The Python dependencies (Pillow, pyte, fontTools) are taken from `demos/pylibs/` and the fonts
  (Manrope, Cascadia Mono) from `demos/fonts/`; both folders are ignored by git:

  ```bash
  pip install --target tools/demos/pylibs pillow pyte fonttools
  ```

  Example, with the harness cloned in ~/qa-harness:

  ```bash
  node bin/qa.js demo /tmp/qa-demo && cd /tmp/qa-demo
  ~/qa-harness/tools/demos/rec.sh /tmp/03.cast 120 30 -- bash ~/qa-harness/tools/demos/scripts/03-guardrails.sh
  python3 ~/qa-harness/tools/demos/cast2mp4.py /tmp/03.cast ~/qa-harness/docs/presentation/demos/03-guardrails.mp4 --title "Guardrails"
  ```
