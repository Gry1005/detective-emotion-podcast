// 生成暗号摘要：node tools/pass-hash.js 调查编号 暗号
// 把结果填进 data/surveys.json 里对应的调查。算法与 js/survey.js 的 hashPass 一致。
const { createHash } = require('crypto');

const [id, pass] = process.argv.slice(2);
if (!id || !pass) {
  console.error('用法：node tools/pass-hash.js 调查编号 暗号');
  process.exit(1);
}
const plain = pass.replace(/[\p{P}\p{S}\s]/gu, '').toLowerCase();
console.log(`"passHash": "${createHash('sha256').update(`${id}:${plain}`).digest('hex')}",`);
console.log(`"passLength": ${[...plain].length},`);
