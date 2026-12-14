import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { lstatSync, readFileSync, readdirSync, mkdirSync } from 'node:fs';
export const digest = bytes => createHash('sha256').update(bytes).digest('hex');

export function directory(path, create=false) {
  if (create && !lstatSync(path, {throwIfNoEntry:false})) mkdirSync(path);
  if (!lstatSync(path).isDirectory()) throw Error('Expected a real directory: ' + path);
  return path;
}

export function regular(path) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.nlink !== 1) throw Error('Expected an unlinked regular file: ' + path);
  return path;
}

export function manifest(files) {
  files.sort((a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  return Buffer.from(JSON.stringify({format:1,files}, null, 2) + '\n');
}

export function checkId(id) {
  if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) throw Error('Invalid release ID');
}

// Only the externally supplied ID is trusted. Reconstruct from disk so even
// extra files and links fail verification without following manifest paths.
export function verifyRelease(root, id) {
  checkId(id);
  directory(root);
  const bytes = readFileSync(regular(join(root,'manifest.json')));
  if (digest(bytes) !== id) throw Error('Manifest digest mismatch');
  const files = [];
  function visit(prefix) {
    const entries = readdirSync(join(root,prefix), {withFileTypes:true});
    if (!entries.length) throw Error('Unexpected empty directory: ' + prefix);
    for (const entry of entries) {
      const path = prefix + entry.name;
      if (path === 'manifest.json') continue;
      if (!/^[\w-][\w.-]*$/.test(entry.name)) throw Error('Unexpected name: ' + path);
      if (entry.isDirectory()) visit(path + '/');
      else {
        const data = readFileSync(regular(join(root,path)));
        files.push({path,size:data.length,sha256:digest(data)});
      }
    }
  }
  visit('');
  if (!files.length || !manifest(files).equals(bytes)) throw Error('Release file list or contents mismatch');
  return JSON.parse(bytes);
}
