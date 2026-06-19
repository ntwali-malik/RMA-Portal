const fs=require('fs');
const p='C:/Users/fabri/.cursor/projects/d-Maliki-My-Projects-rma-frontend/agent-transcripts/497cf18b-0d5c-46eb-8af9-90d31f6c816a/497cf18b-0d5c-46eb-8af9-90d31f6c816a.jsonl';
const t=fs.readFileSync(p,'utf8');
const start = t.indexOf('{\\n  \\"East\\":');
// brute force brace matching on unescaped string
function unescapeJsonInText(s) {
  // The content is inside jsonl as escaped: \n and \"
  return s.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
}
// Extract until </user_query> or "}]\n}" pattern after json
const endMarkers = ['</user_query>', '\\n</user_query>'];
let end = -1;
for (const m of endMarkers) {
  const i = t.indexOf(m, start);
  if (i !== -1) { end = i; break; }
}
console.log('end marker at', end);
const raw = t.slice(start, end).trim();
// remove trailing backslash-n if any
let jsonText = unescapeJsonInText(raw);
// trim trailing junk
while (jsonText.length && !jsonText.endsWith('}')) jsonText = jsonText.slice(0,-1);
try {
  const obj = JSON.parse(jsonText);
  console.log('provinces', Object.keys(obj));
  console.log('json length', jsonText.length);
} catch (e) {
  console.error('parse error', e.message);
  console.log('tail', JSON.stringify(jsonText.slice(-200)));
}
