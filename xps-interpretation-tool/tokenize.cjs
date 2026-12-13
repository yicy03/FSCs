const fs = require('node:fs');
const acorn = require('acorn');
const result = {};
for (const path of process.argv.slice(2)) {
  const source = fs.readFileSync(path, 'utf8');
  const units = [];
  const offsets = [0];
  for (const character of source) {
    const next = offsets.at(-1) + 1;
    if (character.length === 2) offsets.push(next - 1);
    offsets.push(next);
  }
  const add = (start, end, kind) => units.push([offsets[start], offsets[end], kind]);
  const tokens = acorn.tokenizer(source, {ecmaVersion:'latest', onComment(block, text, start, end) {
    add(start + 2, end - (block ? 2 : 0), 'comment');
  }});
  for (const token of tokens) {
    if (token.type.label === 'string') add(token.start + 1, token.end - 1, 'string');
    else if (token.type.label === 'regexp') add(token.start + 1, token.end - token.value.flags.length - 1, 'pattern');
    else if (token.type.label === 'name') add(token.start, token.end, 'name');
  }
  result[path] = units;
}
process.stdout.write(JSON.stringify(result));
