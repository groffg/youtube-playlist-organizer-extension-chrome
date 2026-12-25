// Validates manifest.json and that every file it references exists; syntax-checks scripts.
const fs = require('fs');
const { execFileSync } = require('child_process');
const m = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));
const errs = [];
if (m.manifest_version !== 3) errs.push('manifest_version must be 3');
if (!/^\d+(\.\d+){0,3}$/.test(m.version)) errs.push('bad version ' + m.version);
// The name and description are limited in every language, so check each locale's text.
if (!m.default_locale || !fs.existsSync('_locales/' + m.default_locale + '/messages.json')) errs.push('default_locale missing');
for (const locale of fs.readdirSync('_locales')) {
  const messages = JSON.parse(fs.readFileSync('_locales/' + locale + '/messages.json', 'utf8'));
  for (const [field, limit] of [['name', 75], ['description', 132]]) {
    const key = /^__MSG_(\w+)__$/.exec(m[field] || '');
    const text = key ? messages[key[1]] && messages[key[1]].message : m[field];
    if (!text) errs.push(locale + ': missing ' + field);
    else if (text.length > limit) errs.push(locale + ': ' + field + ' over ' + limit + ' chars (' + text.length + ')');
  }
}
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
if (pkg.version !== m.version) errs.push('package.json version ' + pkg.version + ' != manifest ' + m.version);
const files = [...Object.values(m.icons || {}), ...(m.content_scripts || []).flatMap((c) => [...(c.js || []), ...(c.css || [])])];
for (const f of files) {
  if (!fs.existsSync(f)) errs.push('missing file ' + f);
  else if (f.endsWith('.js')) { try { execFileSync(process.execPath, ['--check', f]); } catch (e) { errs.push('syntax error in ' + f); } }
}
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
console.log('manifest OK, ' + files.length + ' referenced files present, version ' + m.version);
