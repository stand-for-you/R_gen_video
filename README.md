# R_gen_video

Public GitHub Actions runner repository for **Scroll Kaos**.

- **Zero story code stored here:** This public repository contains only this README and `.github/workflows/compile.yml`.
- **Private source & releases:** All story code lives in [`stand-for-you/video_gen`](https://github.com/stand-for-you/video_gen) (private). When you trigger **Scroll Kaos Cloud Compiler**, runners check out your chosen branch from `stand-for-you/video_gen` in memory using `secrets.RELEASE_REPO_TOKEN`, render 20 parallel jobs per video, and upload the finished release back to `stand-for-you/video_gen`.

## Run from GitHub Actions UI

1. Open **Actions → Scroll Kaos Cloud Compiler → Run workflow**.
2. Set **`source_branch`** to any branch in `stand-for-you/video_gen` (e.g. `main`, `eyeless-jack`, `backrooms`).
3. Optionally set **`file_prefix`** (leave empty to use `story/upload.json`) and **`target`** (`all`, `long`, `reel`, `thumbs`).
4. Click **Run workflow** — finished assets appear under `https://github.com/stand-for-you/video_gen/releases`.
