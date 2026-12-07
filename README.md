# R_gen_video

Public GitHub Actions runner repository for **Scroll Kaos**.

- **Zero story code stored on `main`:** `main` contains only this README and two independent parallel workflows:
  - **`.github/workflows/compile-long.yml` (`Scroll Kaos Long Video`)**: renders, assembles, quality-checks, and uploads **only** the long-form YouTube video (`*_YouTube_1920x1080.mp4`).
  - **`.github/workflows/compile-other.yml` (`Scroll Kaos Other Deliverables`)**: renders, generates, quality-checks, and uploads all other outputs (Reels/short-form videos, English/Hindi `.srt` subtitles, captions, thumbnails, upload `.md`, and QA/parts metadata).
- **Simultaneous branch-push trigger & shared Release:** Pushing a new branch to `stand-for-you/R_gen_video` triggers both workflows simultaneously in parallel, and both upload their disjoint deliverables to the same release tag in [`stand-for-you/video_gen`](https://github.com/stand-for-you/video_gen) (`RELEASE_REPO` + `secrets.RELEASE_REPO_TOKEN`) without creating duplicate releases or overwriting each other's assets.

## Run from GitHub Actions UI (`workflow_dispatch`)

1. Open **Actions → Scroll Kaos Long Video** and/or **Actions → Scroll Kaos Other Deliverables → Run workflow**.
2. Set **`source_branch`** to any branch in `stand-for-you/video_gen` (or set `source_repo` to `stand-for-you/R_gen_video` for a branch pushed here).
3. Optionally set **`file_prefix`** (leave empty to use `story/upload.json`).
4. Click **Run workflow** — finished assets appear under `https://github.com/stand-for-you/video_gen/releases`.
