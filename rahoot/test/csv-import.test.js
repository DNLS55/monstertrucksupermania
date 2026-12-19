'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

test('CSV import reads commas, semicolons, quotes and headers', async () => {
  const { parseCsv } = await import('../public/js/csv-import.js');
  const qs = parseCsv('Question,A1,A2,A3,A4,Correct,Time\n"What is 7 × 8, exactly?",54,56,58,64,2,30\nIs the sky blue?,True,False,,,1,,truefalse\nFavourite?,Red,Blue,,,,,poll\n');
  assert.equal(qs.length, 3);
  assert.equal(qs[0].text, 'What is 7 × 8, exactly?');
  assert.deepEqual(qs[0].answers.map((a) => a.correct), [false, true, false, false]);
  assert.equal(qs[0].time, 30);
  assert.equal(qs[1].type, 'truefalse');
  assert.equal(qs[1].answers.length, 2);
  assert.equal(qs[2].type, 'poll');
  assert.equal(qs[2].answers.length, 2);

  const semi = parseCsv('Capital of Thailand?;Bangkok;Chiang Mai;Phuket;;1;20\r\n');
  assert.equal(semi[0].answers[0].text, 'Bangkok');
  assert.equal(semi[0].answers.length, 3);
  assert.ok(semi[0].answers[0].correct);

  const multi = parseCsv('Even numbers?,1,2,3,4,2;4\n');
  assert.deepEqual(multi[0].answers.map((a) => a.correct), [false, true, false, true]);
});
