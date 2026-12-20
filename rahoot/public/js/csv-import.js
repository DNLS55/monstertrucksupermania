// Turns a spreadsheet saved as CSV into Rahoot questions.
// Columns: question, answer 1, answer 2, answer 3, answer 4, correct, time, type, points (header row optional).

export function splitCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const count = (ch) => (firstLine.match(new RegExp(`\\${ch}`, 'g')) || []).length;
  // Excel in many countries saves with semicolons or tabs instead of commas.
  const delim = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];

  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delim) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export function parseCsv(text) {
  const rows = splitCsv(text);
  if (rows.length && /^\s*question/i.test(rows[0][0] || '')) rows.shift();
  if (!rows.length) throw new Error('The CSV file has no questions in it.');
  return rows.map((r, i) => {
    const [question = '', a1 = '', a2 = '', a3 = '', a4 = '', correct = '', time = '', type = '', points = ''] = r.map((c) => c.trim());
    let t = type.toLowerCase().replace(/[^a-z]/g, '');
    if (t === 'tf' || t === 'trueorfalse') t = 'truefalse';
    if (!['quiz', 'truefalse', 'poll'].includes(t)) t = 'quiz';
    const nums = new Set(
      correct
        .split(/[;|,\s/]+/)
        .map((n) => parseInt(n, 10))
        .filter((n) => n >= 1 && n <= 4)
    );
    let texts = [a1, a2, a3, a4];
    if (t === 'truefalse') texts = [a1 || 'True', a2 || 'False'];
    const answers = texts.map((text, j) => ({ text, correct: nums.has(j + 1) }));
    while (answers.length > 2 && !answers[answers.length - 1].text) answers.pop();
    const p = points.toLowerCase();
    if (!question) throw new Error(`Row ${i + 1} has no question text.`);
    return {
      type: t,
      text: question,
      time: parseInt(time, 10) || 20,
      points: ['standard', 'double', 'none'].includes(p) ? p : 'standard',
      answers
    };
  });
}
