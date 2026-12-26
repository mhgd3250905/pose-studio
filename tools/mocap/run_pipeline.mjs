#!/usr/bin/env node
/**
 * Universal One-Command RGB MoCap -> Pose Studio Next 03 / Next 04 Pipeline.
 *
 * Automatically detects the input bundle format:
 *   1. MotionLab World+Camera bundle (`motion.json` + optional `camera.json`, `mhr127-camera.json`,
 *      `full52.json`, `keypoints70.json`, `sam-full.npz`, `tracking.json`, `contacts.json`):
 *      Supports `--versions a,b,c` (default: `c`; or `a,b,c` to generate all 3 comparison versions
 *      plus a synchronized Fixed-vs-Dynamic-vs-Optimized comparison MP4!).
 *   2. Legacy SAM 3D Body MHR127 bundle (`native/mhr127.json` + optional `native/sam-full.npz`,
 *      `native/keypoints70.json`): runs direct MHR127 -> Next 03 Pass 1 -> Pass 2 -> Render.
 *
 * Usage:
 *   node tools/mocap/run_pipeline.mjs <mocap-data-dir> --out-dir <deliverables-dir>
 *     [--versions a,b,c] [--camera dynamic|fixed] [--ray-align 0.85] [--auto-grab] [--sequence-only] [--qa-only] [--hires]
 */

import fs from 'node:fs';
import { checkMocapOutput, mocapRig } from './server-api.mjs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
let dataDir = null, outDir = null, qaOnly = false, seqOnly = false, hiRes = false, autoGrab = false;
let versions = null, rayAlign = '1.0', lookJson = null, charId = null, cameraMode = 'dynamic';

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out-dir') outDir = args[++i];
  else if (args[i] === '--versions') versions = args[++i].toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  else if (args[i] === '--ray-align') rayAlign = args[++i];
  else if (args[i] === '--camera' || args[i] === '--camera-mode') cameraMode = args[++i];
  else if (args[i] === '--look-json') lookJson = args[++i];
  else if (args[i] === '--char' || args[i] === '--character') charId = args[++i];
  else if (args[i] === '--auto-grab') autoGrab = true;
  else if (args[i] === '--sequence-only') seqOnly = true;
  else if (args[i] === '--qa-only') qaOnly = true;
  else if (args[i] === '--hires') hiRes = true;
  else if (!dataDir) dataDir = args[i];
}
const rawLook = lookJson ? JSON.parse(fs.readFileSync(path.resolve(lookJson), 'utf8')) : null;
const look = rawLook?.look ?? rawLook;
charId ||= look?.character;
const charTag = mocapRig(charId) || 'next03';
const charArgs = charTag === 'felt04' ? ['--char', 'felt04'] : [];
if (!dataDir || !outDir || !['dynamic', 'fixed'].includes(cameraMode)) {
  console.error('Usage: node tools/mocap/run_pipeline.mjs <mocap-data-dir> --out-dir <deliverables-dir> [--versions a,b,c] [--camera dynamic|fixed] [--ray-align 0.85] [--auto-grab] [--sequence-only] [--qa-only] [--hires]');
  process.exit(1);
}

dataDir = path.resolve(dataDir);
outDir = path.resolve(outDir);
checkMocapOutput(dataDir, outDir, charTag);
const workDir = path.join(outDir, 'work');
fs.mkdirSync(workDir, { recursive: true });

// Python reads a flat look object. Resolve --char before retargeting, not just at render time.
if (look || charId) {
  const resolvedLook = { ...look, ...(charId ? { character: charTag } : {}) };
  lookJson = path.join(workDir, 'pipeline-look.json');
  fs.writeFileSync(lookJson, JSON.stringify(resolvedLook, null, 2), 'utf8');
}

function runStep(label, cmd, cmdArgs) {
  console.error(`\n=== [${label}] ${cmd} ${cmdArgs.join(' ')} ===`);
  const r = spawnSync(cmd, cmdArgs, { stdio: 'inherit', windowsHide: true });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${label} exited with code ${r.status}`);
}

const isMotionLab = fs.existsSync(path.join(dataDir, 'motion.json'));
const isLegacyMhr = !isMotionLab && fs.existsSync(path.join(dataDir, 'native', 'mhr127.json'));
if (!isMotionLab && !isLegacyMhr) {
  console.error(`Unrecognized MoCap bundle in ${dataDir}: expected motion.json or native/mhr127.json`);
  process.exit(1);
}

if (isLegacyMhr) {
  const pass1Seq = path.join(workDir, 'pass1-sequence.json');
  const pass1Rep = path.join(workDir, 'pass1-report.json');
  const finalSeq = path.join(outDir, 'next03-sequence.json');
  const pass2Rep = path.join(workDir, 'pass2-report.json');

  runStep('Pass 1: MHR127 Retargeting', 'python', [
    path.join(HERE, 'retarget_mhr127.py'), dataDir, '--out', pass1Seq, '--report', pass1Rep,
    ...(lookJson ? ['--look-json', lookJson] : []),
  ]);
  runStep('Pass 2: Pose Studio Mesh & ROM Refinement', 'node', [
    path.join(HERE, 'refine_in_studio.mjs'), pass1Seq, '--out', finalSeq, '--report', pass2Rep,
  ]);
  if (!seqOnly) {
    const inputMp4 = path.join(dataDir, 'reference', 'input.mp4');
    runStep('Pass 3: Render Multi-View & Comparison Deliverables', 'node', [
      path.join(HERE, 'render_mocap_deliverables.mjs'), finalSeq, '--out-dir', outDir,
      '--report', pass1Rep,
      ...(fs.existsSync(inputMp4) ? ['--input-mp4', inputMp4] : []),
      ...(qaOnly ? ['--qa-only'] : []),
      ...(hiRes ? ['--hires'] : []),
      ...charArgs,
    ]);
  }
  console.error(`\n[DONE] All outputs saved to ${outDir}`);
  process.exit(0);
}

// MotionLab World+Camera Bundle (supports Versions A / B / C!)
const inputMp4 = [path.join(dataDir, 'input.mp4'), path.join(dataDir, 'reference', 'input.mp4')].find(p => fs.existsSync(p)) || null;
const camJson = path.join(dataDir, 'camera.json');
const hasCam = fs.existsSync(camJson);
const runVers = versions || (hasCam ? ['c'] : ['a']);

const renderedMp4s = {};

if (runVers.includes('a')) {
  const seqA = path.join(outDir, 'version-a-fixed.json');
  const repA = path.join(workDir, 'version-a-report.json');
  runStep('Version A: Baseline Fixed-Camera World Sequence', 'python', [
    path.join(HERE, 'retarget_motionlab.py'), dataDir,
    '--out', seqA, '--report', repA, '--mode', 'baseline', '--camera', 'fixed',
    ...(lookJson ? ['--look-json', lookJson] : []),
  ]);
  if (!seqOnly) {
    runStep('Version A: Render Fixed Front & Side', 'node', [
      path.join(HERE, 'render_mocap_deliverables.mjs'), seqA, '--out-dir', outDir,
      '--camera-mode', 'fixed', '--prefix', 'version-a', '--label', 'Version A · Fixed World Cam',
      '--report', repA,
      ...(inputMp4 ? ['--input-mp4', inputMp4] : []),
      ...(qaOnly ? ['--qa-only'] : []),
      ...(hiRes ? ['--hires'] : []),
      ...charArgs,
    ]);
    renderedMp4s.aFront = path.join(outDir, `version-a-${charTag}-front.mp4`);
  }
}

if (runVers.includes('b') && hasCam) {
  const seqB = path.join(outDir, 'version-b-dynamic.json');
  const repB = path.join(workDir, 'version-b-report.json');
  runStep('Version B: Baseline Dynamic-Camera Playback Sequence', 'python', [
    path.join(HERE, 'retarget_motionlab.py'), dataDir,
    '--out', seqB, '--report', repB, '--mode', 'baseline', '--camera', 'dynamic',
    ...(lookJson ? ['--look-json', lookJson] : []),
  ]);
  if (!seqOnly) {
    runStep('Version B: Render Dynamic Camera Playback', 'node', [
      path.join(HERE, 'render_mocap_deliverables.mjs'), seqB, '--out-dir', outDir,
      '--camera-mode', 'track', '--camera-json', camJson, '--no-side',
      '--prefix', 'version-b', '--label', 'Version B · Original Cam Playback',
      '--report', repB,
      ...(inputMp4 ? ['--input-mp4', inputMp4] : []),
      ...(qaOnly ? ['--qa-only'] : []),
      ...(hiRes ? ['--hires'] : []),
      ...charArgs,
    ]);
    renderedMp4s.bDyn = path.join(outDir, `version-b-${charTag}-dynamic.mp4`);
  }
}

if (runVers.includes('c')) {
  const p1SeqC = path.join(workDir, 'version-c-pass1.json');
  const p1RepC = path.join(workDir, 'version-c-pass1-report.json');
  const seqC = path.join(outDir, 'version-c-optimized.json');
  const p2RepC = path.join(workDir, 'version-c-pass2-report.json');
  // Even a stationary source camera provides calibrated framing when following the original.
  const followSource = hasCam && cameraMode !== 'fixed';
  const camModeC = followSource ? 'dynamic' : 'fixed';
  runStep('Version C Pass 1: Optimized Retargeting', 'python', [
    path.join(HERE, 'retarget_motionlab.py'), dataDir,
    '--out', p1SeqC, '--report', p1RepC, '--mode', 'optimized', '--camera', camModeC,
    '--ray-align', String(rayAlign),
    ...(autoGrab ? ['--auto-grab'] : []),
    ...(lookJson ? ['--look-json', lookJson] : []),
  ]);
  runStep('Version C Pass 2: Pose Studio Mesh, IK & QP Refinement', 'node', [
    path.join(HERE, 'refine_in_studio.mjs'), p1SeqC, '--out', seqC, '--report', p2RepC,
  ]);
  if (!seqOnly) {
    runStep(`Version C Pass 3: Render Optimized ${camModeC} Camera`, 'node', [
      path.join(HERE, 'render_mocap_deliverables.mjs'), seqC, '--out-dir', outDir,
      '--camera-mode', followSource ? 'track' : 'fixed',
      ...(followSource ? ['--camera-json', camJson, '--no-side'] : []),
      '--prefix', 'version-c', '--label', followSource ? 'Version C · Original Cam' : 'Version C · Optimized Fixed World',
      '--report', p1RepC,
      ...(inputMp4 ? ['--input-mp4', inputMp4] : []),
      ...(qaOnly ? ['--qa-only'] : []),
      ...(hiRes ? ['--hires'] : []),
      ...charArgs,
    ]);
    if (followSource) renderedMp4s.cDyn = path.join(outDir, `version-c-${charTag}-dynamic.mp4`);
    // Also render a Fixed-Camera world view of Version C for crisp Fixed-vs-Dynamic comparison!
    if (followSource && !qaOnly) {
      runStep('Version C Pass 3B: Render Optimized Fixed World Front & Side', 'node', [
        path.join(HERE, 'render_mocap_deliverables.mjs'), seqC, '--out-dir', outDir,
        '--camera-mode', 'fixed', '--prefix', 'version-c-fixed', '--label', 'Version C · Optimized Fixed World',
        '--report', p1RepC,
        ...(hiRes ? ['--hires'] : []),
        ...charArgs,
      ]);
      renderedMp4s.cFixed = path.join(outDir, `version-c-fixed-${charTag}-front.mp4`);
    }
  }
}

// Assemble Master Multi-Version Comparison Videos when full MP4s exist
if (!seqOnly && !qaOnly && inputMp4 && renderedMp4s.bDyn && renderedMp4s.cDyn && fs.existsSync(renderedMp4s.bDyn) && fs.existsSync(renderedMp4s.cDyn)) {
  const h = 960;
  // 1. Fixed vs Dynamic Camera Comparison: [Original | Fixed World (A) | Dynamic Raw (B) | Dynamic Optimized (C)]
  if (renderedMp4s.aFront && fs.existsSync(renderedMp4s.aFront)) {
    const cmpAll = path.join(outDir, 'comparison-input-A-B-C.mp4');
    runStep('Assemble 4-Panel Comparison [Original | A Fixed | B Dynamic | C Optimized]', 'ffmpeg', [
      '-y', '-i', inputMp4, '-i', renderedMp4s.aFront, '-i', renderedMp4s.bDyn, '-i', renderedMp4s.cDyn,
      '-filter_complex', [
        `[0:v]scale=-2:${h}:flags=lanczos,drawbox=x=0:y=0:w=iw:h=40:color=black@0.65:t=fill,drawtext=text='Original | f=%{n}':x=14:y=11:fontsize=18:fontcolor=white[v0]`,
        `[1:v]scale=-2:${h}:flags=lanczos,drawbox=x=0:y=0:w=iw:h=40:color=black@0.65:t=fill,drawtext=text='A: Fixed World (Raw)':x=14:y=11:fontsize=18:fontcolor=white[v1]`,
        `[2:v]scale=-2:${h}:flags=lanczos,drawbox=x=0:y=0:w=iw:h=40:color=black@0.65:t=fill,drawtext=text='B: Dynamic Cam (Raw)':x=14:y=11:fontsize=18:fontcolor=white[v2]`,
        `[3:v]scale=-2:${h}:flags=lanczos,drawbox=x=0:y=0:w=iw:h=40:color=black@0.65:t=fill,drawtext=text='C: Dynamic Cam (Optimized)':x=14:y=11:fontsize=18:fontcolor=white[v3]`,
        '[v0][v1][v2][v3]hstack=inputs=4[out]',
      ].join(';'),
      '-map', '[out]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium', '-movflags', '+faststart',
      cmpAll,
    ]);
  }
  // 2. Fixed vs Dynamic Camera Comparison on Optimized Version C: [Original | C Fixed World | C Dynamic Cam]
  if (renderedMp4s.cFixed && fs.existsSync(renderedMp4s.cFixed)) {
    const cmpFD = path.join(outDir, 'comparison-fixed-vs-dynamic.mp4');
    runStep('Assemble Fixed-vs-Dynamic Comparison [Original | C Fixed | C Dynamic]', 'ffmpeg', [
      '-y', '-i', inputMp4, '-i', renderedMp4s.cFixed, '-i', renderedMp4s.cDyn,
      '-filter_complex', [
        `[0:v]scale=-2:${h}:flags=lanczos,drawbox=x=0:y=0:w=iw:h=40:color=black@0.65:t=fill,drawtext=text='Original | f=%{n}':x=14:y=11:fontsize=18:fontcolor=white[v0]`,
        `[1:v]scale=-2:${h}:flags=lanczos,drawbox=x=0:y=0:w=iw:h=40:color=black@0.65:t=fill,drawtext=text='Fixed World Camera (Optimized)':x=14:y=11:fontsize=18:fontcolor=white[v1]`,
        `[2:v]scale=-2:${h}:flags=lanczos,drawbox=x=0:y=0:w=iw:h=40:color=black@0.65:t=fill,drawtext=text='Dynamic VGGT Camera (Optimized)':x=14:y=11:fontsize=18:fontcolor=white[v2]`,
        '[v0][v1][v2]hstack=inputs=3[out]',
      ].join(';'),
      '-map', '[out]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'medium', '-movflags', '+faststart',
      cmpFD,
    ]);
  }
}

console.error(`\n[DONE] All MotionLab deliverables saved to ${outDir}`);
