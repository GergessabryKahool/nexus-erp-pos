export interface CsvLimits {
  maxRecords?: number;
  maxColumns?: number;
  maxFieldLength?: number;
}

export function parseCsvRecords(input: string, limits: CsvLimits = {}): string[][] {
  const maxRecords=limits.maxRecords??501;
  const maxColumns=limits.maxColumns??64;
  const maxFieldLength=limits.maxFieldLength??16_384;
  for(const limit of [maxRecords,maxColumns,maxFieldLength])if(!Number.isSafeInteger(limit)||limit<1)throw new Error('Invalid CSV limit configuration.');
  const text = input.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;
  const appendField=()=>{
    if(record.length>=maxColumns)throw new Error('VALIDATION:CSV exceeds the allowed column count.');
    record.push(field.trim());
  };
  const appendRecord=()=>{
    if(!record.some(value=>value!==''))return;
    if(records.length>=maxRecords)throw new Error('VALIDATION:CSV exceeds the allowed row count.');
    records.push(record);
  };

  for (let index = 0; index < text.length; index += 1) {
    if(field.length>maxFieldLength)throw new Error('VALIDATION:CSV field exceeds the allowed length.');
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
        closedQuote = true;
      } else {
        field += character;
      }
      continue;
    }

    if (closedQuote && character !== ',' && character !== '\r' && character !== '\n' && !/\s/.test(character)) {
      throw new Error('VALIDATION:Unexpected text after a quoted CSV field.');
    }
    if (character === '"' && field.length === 0 && !closedQuote) {
      quoted = true;
    } else if (character === ',') {
      appendField();
      field = '';
      closedQuote = false;
    } else if (character === '\r' || character === '\n') {
      appendField();
      appendRecord();
      record = [];
      field = '';
      closedQuote = false;
      if (character === '\r' && text[index + 1] === '\n') index += 1;
    } else if (!closedQuote) {
      field += character;
    }
  }
  if (quoted) throw new Error('VALIDATION:CSV contains an unclosed quoted field.');
  if(field.length>maxFieldLength)throw new Error('VALIDATION:CSV field exceeds the allowed length.');
  if (field !== '' || record.length > 0 || closedQuote) {
    appendField();
    appendRecord();
  }
  return records;
}
