const fs = require('fs');
const path = 'src/melage-editor.tsx';
const s = fs.readFileSync(path, 'utf8');
const counts = {
  openBrace: (s.match(/{/g)||[]).length,
  closeBrace: (s.match(/}/g)||[]).length,
  openParen: (s.match(/\(/g)||[]).length,
  closeParen: (s.match(/\)/g)||[]).length,
  openBracket: (s.match(/\[/g)||[]).length,
  closeBracket: (s.match(/\]/g)||[]).length,
  backtick: (s.match(/`/g)||[]).length
};
console.log('counts', counts);

// print a window around the error lines 180-240
const lines = s.split('\n');
const start = 170;
const end = 250;
for (let i = start; i <= end && i < lines.length; i++) {
  console.log((i+1).toString().padStart(4)+": "+lines[i]);
}
