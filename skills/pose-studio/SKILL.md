---
name: pose-studio
description: Drive Pose Studio (local 3D human posing, anime/oil/watercolor/sketch rendering, live 3D scenes, wardrobe, hair, comic expressions, and studio poster export) from terminal-capable AI Agents. Use this skill whenever the user asks an AI Agent to create, adjust, pose, style, photograph, or render a 3D human character, Breaking freeze, action pose, expression, outfit, or scene in Pose Studio, or wants share codes / PNG outputs / multi-angle visual checks via CLI.
---

# Pose Studio Agent Skill

Use `tools/pose-cli.mjs` inside `e:\AII-3D\3D-Pose-Studio` (or repo root) to compose 3D human poses, outfits, hair, comic expressions, art styles, 3D scenes, and camera framing declaratively—then visually inspect a 2×2 multi-angle check sheet and iterate in ~200–400ms via the warm daemon before delivering final high-res posters and clickable web links.

**Do NOT simulate mouse drags on canvas via Playwright** to move joints unless explicitly testing browser UI. Always use the declarative `apply` / `patch` CLI workflow.

---

## Core Workflow (4 Steps)

### 1. Discover Bases, Recipes & Live Schema
Run once when starting a session or checking exact enum IDs:

```bash
node tools/pose-cli.mjs recipes
node tools/pose-cli.mjs schema --section summary
```

- Start from the closest built-in recipe (`--recipe <id>`) or static base (`bboy-stand`, `base-sit`, `base-tpose`, `base-apose`, `base-star`, `bboy-airchair-a`, `bboy-sanjiaocheng`, `bboy-airchair-b`, `bboy-handstand`, `bboy-onehand`).
- Read [references/joint-axes.md](references/joint-axes.md) before authoring custom joint rotations (especially left/right sign mirroring and `XYZ` Euler behavior when arms are lowered).
- Read [references/catalog.md](references/catalog.md) for all 9 art styles, 5 scenes, garments, hair, faces, and hand presets.

### 2. Apply Initial Declarative Spec + Generate 2×2 Inspect Sheet
On Windows PowerShell or bash, write complex JSON specs to a temporary/scratch file (avoids shell quote escaping issues), or pass `--recipe <id>` with a small `--json` override:

```bash
node tools/pose-cli.mjs apply pose-spec.json --out out/preview.png --inspect out/inspect.png --photo
```

Key Spec Fields (`apply` resets to base first; `patch` modifies incrementally without resetting):
- `base`: Static base ID (`"bboy-stand"`, `"base-sit"`, etc.) — or `code` (`"PS1...."`) to start from an existing share code.
- `pose`: `{ "<jointId>": [rx, ry, rz] }` or partial `{ "<jointId>": { "x": ..., "y": ... } }` in **local Euler `XYZ` degrees**.
- `poseDelta`: `{ "<jointId>": [dx, dy, dz] }` relative degree tweaks (great with `patch`).
- `ik`: `{ "leftHand": [x,y,z], "rightHand": [x,y,z], "leftFoot": [x,y,z], "rightFoot": [x,y,z], "torsoDelta": -1..1 }`.
  - On a page loaded with `?body=next3`, the browser Agent also accepts `ik.scapula03`. This absolute value ranges from `-1` (squeeze and lower) through `0` (neutral) to `1` (spread and push up). For a straight-arm scapular push-up, use it on its own. The CLI starts with the default r3 model, where this field has no effect.
- `pelvisOffset` / `pelvisOffsetDelta`: `[dx, dy, dz]` meters relative to rest pelvis.
- `hands`: `{ "left": "open|relaxed|support|fist", "right": "..." }`.
- `ground`: `true` snaps lowest sampled body point cleanly to `y = 0`.
- `rom`: `{ "on": true, "profile": "guard|strict|athlete" }` (keep `on: true` so joints stay anatomically natural).
- `look`:
  - `art`: `"cel" | "shinkai" | "indie" | "pen" | "sketch" | "watercolor" | "oil" | "oil-classic" | "gouache"`
  - `scene`: `"none" | "dancehall" | "rooftop" | "court" | "stage"`
  - `wardrobe`: `{ "top": "tee|tank|sweatshirt|box-tee|none", "bottom": "joggers|shorts|wide-pants|barrel-pants|none", "footwear": "low-sneakers|none" }`
  - `hair`: `{ "style": "spiky|mid|beanie|none", "color": "black|brown|silver|navy|wine", "cap": "red|charcoal|navy|khaki" }`
  - `face`: preset ID string (`"classic" | "smile" | "laugh" | "cool" | "effort" | "wink" | "surprise" | "blank" | "pout" | "furious" | "sob" | "cry"`) OR `{ "eye", "mouth", "brow" }`.
- `camera`: `{ "view": "front|back|left|right|top|q34|video", "orbit": [dAzimuthDeg, dElevDeg], "pan": [dx, dy], "zoom": factor, "ortho": false }`.

### 3. Inspect Both Numbers & 2×2 Multi-Angle Image
Always inspect BOTH the JSON output AND the 2×2 `inspect.png` image before finalizing:
1. **Check JSON telemetry**:
   - `rom.overCount === 0` (no broken elbows/knees or hyper-twisted joints).
   - `analysis.floating === false` (grounded poses touch the floor cleanly, `minY_cm ≈ 0`).
   - `analysis.insideSupport` (grounded poses look balanced unless intentionally mid-leap/dynamic).
2. **Inspect `out/inspect.png` visually** (`read_file`):
   - View 1 checks actual rendered framing, lighting, face expression, and art style.
   - Views 2–4 (`front`, `right`, `back`) expose depth errors that look fine from one angle (e.g. hand clipping torso, arm swinging backward instead of forward, stiff symmetrical spine, feet floating or crossing).

### 4. Fast Warm Patch + Final Hires Poster & Web Handoff
Adjust via `patch` (typically `< 400ms` once daemon is warm):

```bash
node tools/pose-cli.mjs patch patch.json --inspect out/inspect2.png --out out/final.png --photo --hires --ratio 3:4 --title "日落天台"
```

Deliver to the user:
- Final PNG path (`--out`),
- Summary of pose/style/diagnosis,
- Interactive handoff link (`webUrl`, e.g., `http://localhost:8000/#p=PS1....`) printed in CLI output so the user can open and tweak it directly in the browser UI.

When finished with a batch of tasks, optionally clean up the background Chromium daemon:
```bash
node tools/pose-cli.mjs stop
```

---

## Authoring Tips for Natural Poses
- **Break symmetry**: Add subtle contrapposto—rotate `spineLower`/`spineUpper` `4°–12°`, counter-turn `head` `-8°–15°`, shift weight slightly with asymmetric knees/arms.
- **Avoid T-pose stiffness**: From `base-tpose`, lower arms first (`leftUpperArm` `z: -72`, `rightUpperArm` `z: 72`) or start from `bboy-stand`.
- **Keep elbows & knees natural**: Both knees flex with `+X` (`leftShin`/`rightShin` `[30..135, 0, 0]`). Left elbow flexes with `-Y`; right elbow flexes with `+Y`.
- **Camera framing**: `camera.view: "q34"` gives dynamic 3/4 depth; adjust `camera.pan: [0, 0.08]` + `zoom: 1.25` for upper-body/portrait shots, and use `--keep-cam` when rendering `--photo` so your exact framing is preserved.

---

## Multi-Keyframe Animation Workflow (`animate`)

For flips, kicks, Breaking transitions, or action demonstrations:
1. Author a sequence JSON (`fps`, `duration`, `stageOrigin: [0,0,0]`, fixed world `camera.state`, global `look`, and `keyframes` with `t`, `label`, `pelvisOffset`, `pose`, `hands`, `ground`, `ease`, optional `arcY`).
   - Keep root `pelvis` angle steps `< 150°` between consecutive keyframes (e.g., `12 → 28 → 82 → 168 → 252 → 332 → 380 → 360`) so shortest-arc SLERP spins cleanly across 360°.
   - Mark takeoff & landing keyframes `"ground": true` so `minY = 0` automatically; omit `ground` on airborne keyframes and set `pelvisOffset: [x, y, z]`.
2. Render a labeled multi-phase **breakdown strip** first (`--strip`) to inspect all phases + per-keyframe `romOverCount` in one image:
   ```bash
   node tools/pose-cli.mjs animate seq.json --strip out/strip.png --ratio 16:9
   ```
3. Once every keyframe looks clean and ROM-valid, generate smooth interpolated **MP4 / GIF + breakdown strip** (requires `ffmpeg` on PATH):
   ```bash
   node tools/pose-cli.mjs animate seq.json --strip out/strip.png --gif out/demo.gif --mp4 out/demo.mp4 --ratio 16:9
   ```
   Reference example: [references/webster-flip.json](references/webster-flip.json).
