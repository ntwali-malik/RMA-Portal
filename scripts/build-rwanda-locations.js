const fs=require('fs');
const path=require('path');
const transcript='C:/Users/fabri/.cursor/projects/d-Maliki-My-Projects-rma-frontend/agent-transcripts/497cf18b-0d5c-46eb-8af9-90d31f6c816a/497cf18b-0d5c-46eb-8af9-90d31f6c816a.jsonl';
const out='D:/Maliki/My Projects/rma-frontend/public/rwanda-locations.json';
const t=fs.readFileSync(transcript,'utf8');
const start=t.indexOf('{\\n  \\"East\\":');
const end=t.indexOf('</user_query>', start);
let raw=t.slice(start, end).trim();
function unescapeJsonInText(s) {
  return s.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
}
let jsonText=unescapeJsonInText(raw);
while (jsonText.length && !jsonText.endsWith('}')) jsonText=jsonText.slice(0,-1);
const obj=JSON.parse(jsonText);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(obj, null, 2), 'utf8');
const stat=fs.statSync(out);
const parsed=JSON.parse(fs.readFileSync(out,'utf8'));
console.log(JSON.stringify({
  success: true,
  path: out,
  sizeKB: Math.round(stat.size/1024*100)/100,
  provinces: Object.keys(parsed)
}, null, 2));
