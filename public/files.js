export const fileLimit = 6_000_000;
export const rowLimit = 30_000;

function issue(message) { throw new Error(message); }

export function csv(source, name, required = [], limit = rowLimit) {
  if (typeof source !== 'string' || source.length > fileLimit) issue(name + ' exceeds the file limit.');
  const input = source.replace(/^\uFEFF/, '');
  const records = [];
  let row = [], cell = '', quoted = false, closed = false;
  function field() {
    if (cell.length > 512 || row.length >= 100) issue(name + ' has an oversized field or row.');
    row.push(cell);
    cell = '';
    closed = false;
  }
  function line() {
    field();
    if (row.length > 1 || row[0] !== '') {
      if (records.length >= limit + 1) issue(name + ' exceeds ' + limit + ' data rows.');
      records.push(row);
    }
    row = [];
  }
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (input[i + 1] === '"') { cell += '"'; i++; }
      else { closed = true; quoted = false; }
    } else if (ch === ',') field();
    else if (ch === '\r' || ch === '\n') {
      line();
      if (ch === '\r' && input[i + 1] === '\n') i++;
    } else if (closed) issue(name + ' has characters after a quoted field.');
    else if (ch === '"') {
      if (cell) issue(name + ' has a quote inside an unquoted field.');
      quoted = true;
    } else cell += ch;
    if (cell.length > 512) issue(name + ' has an oversized field.');
  }
  if (quoted) issue(name + ' has an unclosed quote.');
  if (row.length || cell || closed) line();
  const headers = records.shift()?.map(value => value.trim()) ?? [];
  if (new Set(headers).size !== headers.length || headers.some(value => !/^[a-z][a-z0-9_]*$/.test(value))) {
    issue(name + ' has invalid or repeated column names.');
  }
  for (const field of required) if (!headers.includes(field)) issue(name + ' requires the ' + field + ' column.');
  return records.map((record, index) => {
    if (record.length !== headers.length) issue(name + ' record ' + (index + 2) + ' has the wrong field count.');
    return Object.fromEntries(headers.map((field, column) => [field, record[column].trim()]));
  });
}

export function need(test, message) { if (!test) issue(message); }

export function key(value, label) {
  need(typeof value === 'string' && value.length > 0 && value.length <= 100 && !/[\x00-\x1f\x7f]/.test(value), 'Invalid ' + label + '.');
  return value;
}

export function unsigned(value, maximum, label) {
  const number = Number(value);
  need(/^\d+$/.test(value ?? '') && Number.isSafeInteger(number) && number <= maximum, 'Invalid ' + label + '.');
  return number;
}

export function coordinates(lat, lon, label) {
  const latitude = Number(lat), longitude = Number(lon);
  const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
  need(decimal.test(lat ?? '') && decimal.test(lon ?? '') && Math.abs(latitude) <= 85 && Math.abs(longitude) <= 180,
    'Invalid ' + label + ' coordinates.');
  return { lat: latitude, lon: longitude };
}
