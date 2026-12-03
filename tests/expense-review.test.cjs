const assert = require('node:assert/strict');
const { it } = require('node:test');
const vm = require('node:vm');
const { loadAppsScript, getMockRoster, getMockExpense, plain } = require('./helpers/apps-script.cjs');

function tracker(advanced = false) {
  const state = loadAppsScript({ roster: getMockRoster(2), expenses: [
    getMockExpense({ date: new Date('2026-11-14T20:00:00Z'), amount: 100, description: 'Hotel' }),
    getMockExpense({ date: '2026-11-16', amount: 40, payer: 'Bob', split: 'Bob', description: 'Taxi' }),
    getMockExpense({ amount: 20, payer: 'Bob', split: 'Alice', description: 'Undated' }),
    getMockExpense({ date: '2026-11-15', amount: '', description: 'Draft' })
  ] });
  state.setup.getRange('B2').setValue('Review trip');
  if (advanced) {
    assert.equal(state.app.upgradeMobileWorkbook(), true);
    state.sheet.getRange('G2:G5').setValues([['Lodging'], ['Transport'], ['Food'], ['Food']]);
  }
  return state;
}

function review(state, filters = {}) {
  return state.app.buildExpenseReview_(state.app.buildLedger_(),
    state.sheet.getRange(2, 1, 500, state.app.workbookV3_() ? 7 : 6).getValues(),
    { status: 'All', ...filters }, state.spreadsheet.getSpreadsheetTimeZone());
}

it('filters inclusive calendar dates in trip timezone and preserves exact accounting', () => {
  const state = tracker();
  const result = review(state, { from: '2026-11-15', to: '2026-11-15' });
  assert.equal(result.totalMinor, 10000);
  assert.equal(result.count, 1);
  assert.equal(result.excluded, 1);
  assert.equal(result.undated, 1);
  assert.deepEqual(plain(result.dayRows), [['2026-11-15', 100]]);
  assert.deepEqual(plain(result.people.map(p => [p.name, p.paidMinor, p.spentMinor])), [['Alice', 10000, 5000], ['Bob', 0, 5000]]);
  assert.equal(result.people.reduce((sum, p) => sum + p.paidMinor - p.spentMinor, 0), 0);
  assert.equal(review(state).totalMinor, 16000);
  assert.equal(review(state, { to: '2026-11-15' }).count, 1);
  assert.throws(() => review(state, { from: '2026-02-30' }), /valid calendar date/);
  assert.throws(() => review(state, { from: '2026-11-16', to: '2026-11-15' }), /Start date/);
});

it('shows only participant-relevant bills while bill filters leave analytics unchanged', () => {
  const state = tracker(true);
  assert.deepEqual(plain(review(state, { person: 'Alice' }).rows.map(row => row[2])), ['Hotel', 'Undated']);
  const result = review(state, { person: 'Alice', category: 'Food', payer: 'Bob', search: 'DATED' });
  assert.deepEqual(plain(result.rows.map(row => row[2])), ['Undated']);
  assert.equal(result.rows[0][8], 20);
  assert.equal(result.totalMinor, 16000);
  assert.equal(review(state, { status: 'Needs attention' }).rows[0][2], 'Draft');
  assert.equal(review(state, { status: 'Valid' }).rows.length, 3);
  assert.throws(() => review(state, { person: 'Removed person' }), /current participant/);
});

for (const advanced of [false, true]) {
  it(`renders and refreshes native review without altering inputs (${advanced ? 'upgraded' : 'classic'})`, () => {
    const state = tracker(advanced);
    const before = plain(state.sheet.getRange('A1:Y501').getValues());
    state.app.openExpenseReview();
    const sheet = state.spreadsheet.getSheetByName('Review');
    assert.match(sheet.cell(10, 2), /^Updated/);
    assert.equal(sheet.getCharts().length, 2);
    sheet.getRange('B2:B3').setValues([['2026-11-15'], ['2026-11-15']]);
    const event = { range: sheet.getRange('B2:B3'), authMode: 'FULL' };
    if (advanced) state.app.onAuthorizedEdit(event); else state.app.onEdit(event);
    assert.equal(sheet.cell(18, 2), 100);
    assert.deepEqual(plain(state.sheet.getRange('A1:Y501').getValues()), before);
    sheet.getRange('B2').setValue('bad date');
    if (advanced) state.app.onAuthorizedEdit(event); else state.app.onEdit(event);
    assert.match(sheet.cell(10, 2), /Review unavailable/);
    assert.equal(sheet.cell(18, 2), '');
    assert.equal(sheet.getCharts().length, 0);
    assert.equal(sheet.cell(9, 2), false);
  });
}

it('refuses to overwrite an unrelated Review sheet', () => {
  const state = tracker();
  const sheet = state.spreadsheet.insertSheet('Review');
  sheet.getRange('A1').setValue('Private notes');
  assert.throws(() => state.app.openExpenseReview(), /Rename/);
  assert.equal(sheet.cell(1, 1), 'Private notes');
});

it('blocks previews until confirmed and uses the same rounded whole-trip statement as email', () => {
  const state = tracker();
  assert.throws(() => state.app.reviewReport_(1), /Confirm/);
  state.app.confirmAllExpenses();
  const report = state.app.reviewReport_(1);
  assert.match(report.html, /Hotel/);
  assert.match(report.html, /Undated/);
  assert.doesNotMatch(report.html, /Taxi/);
  const ledger = state.app.buildWholeUnitLedger_(state.app.buildLedger_());
  assert.equal(report.html, state.app.buildParticipantReportHtml_({ ledger,
    settlements: state.app.calculateOptimalSettlements_(ledger), person: ledger.roster[0],
    tripName: 'Review trip', currency: state.app.getCurrencySymbol_(),
    generatedOn: state.app.Utilities.formatDate(new Date(), state.spreadsheet.getSpreadsheetTimeZone(), 'dd-MMM-yyyy') }));
  assert.throws(() => state.app.getReviewReportPdf(1, 'stale'), /Report changed/);
  assert.throws(() => state.app.reviewReport_(99), /current participant/);
  state.sheet.getRange('C2').setValue(101);
  assert.notEqual(state.app.reviewReport_(1).token, report.token);
});

it('downloads a PDF without email and escapes statement data inside a sandboxed preview', () => {
  const state = tracker();
  state.setup.getRange('B2').setValue('Trip </iframe><script>alert(1)</script>');
  state.app.confirmAllExpenses();
  let converted = '';
  let dialog;
  state.app.HtmlService = { createHtmlOutput(html) {
    const output = { setWidth() { return output; }, setHeight() { return output; },
      getAs(type) { assert.equal(type, 'application/pdf'); converted = html; return { getBytes: () => [37, 80, 68, 70] }; } };
    return output;
  } };
  state.app.Utilities.base64Encode = bytes => Buffer.from(bytes).toString('base64');
  state.ui.showModalDialog = output => { dialog = output; };
  const report = state.app.reviewReport_(1);
  const pdf = state.app.getReviewReportPdf(1, report.token);
  assert.equal(converted, report.html);
  assert.equal(pdf.base64, 'JVBERg==');
  assert.match(pdf.filename, /Expense Report.pdf$/);
  state.app.openExpenseReview();
  state.spreadsheet.getSheetByName('Review').getRange('B4').setValue('Alice');
  let preview;
  const create = state.app.HtmlService.createHtmlOutput;
  state.app.HtmlService.createHtmlOutput = html => { preview = html; return create(html); };
  state.app.showSelectedReportPreview();
  assert.ok(dialog);
  assert.match(preview, /sandbox="" srcdoc="/);
  assert.doesNotMatch(preview, /Trip <\/iframe><script>/);
  assert.match(preview, /getReviewReportPdf/);
  const button = { dataset: { person: '1', token: report.token },
    addEventListener(event, handler) { this[event] = handler; } };
  const status = { appendChild(link) { this.link = link; } };
  let success;
  let failure;
  let clicked = false;
  let blob;
  const runner = { withSuccessHandler(handler) { success = handler; return runner; },
    withFailureHandler(handler) { failure = handler; return runner; },
    getReviewReportPdf(person, token) { assert.equal(person, '1'); assert.equal(token, report.token); } };
  vm.runInNewContext(preview.match(/<script>([\s\S]*?)<\/script>/)[1], {
    Blob, Uint8Array, atob,
    document: { getElementById: id => id === 'download' ? button : status,
      createElement: () => ({ click() { clicked = true; } }) },
    window: { addEventListener() {} },
    URL: { createObjectURL(value) { blob = value; return 'blob:test'; }, revokeObjectURL() {} },
    google: { script: { run: runner } }
  });
  button.click();
  assert.equal(button.disabled, true);
  failure({ message: 'Report changed' });
  assert.equal(status.textContent, 'Report changed');
  assert.equal(button.disabled, false);
  button.click();
  success(pdf);
  assert.equal(blob.type, 'application/pdf');
  assert.equal(status.link.download, pdf.filename);
  assert.equal(clicked, true);
  assert.equal(button.disabled, false);
});

it('keeps upgraded duplicate gates on report preview and handles 15 people / 500 expenses', () => {
  const state = loadAppsScript({ roster: getMockRoster(15), expenses: Array.from({ length: 500 }, (_, i) =>
    getMockExpense({ date: '2026-11-15', description: `Bill ${i}`, amount: 15 })) });
  state.setup.getRange('B2').setValue('Capacity trip');
  assert.equal(state.app.upgradeMobileWorkbook(), true);
  state.app.openExpenseReview();
  assert.match(state.spreadsheet.getSheetByName('Review').cell(10, 2), /^Updated/);
  assert.equal(review(state).rows.length, 500);
  assert.equal(review(state).people.length, 15);
  state.sheet.getRange('B3').setValue('Bill 0');
  state.app.confirmAllExpenses();
  assert.throws(() => state.app.reviewReport_(1), /Confirm/);
  state.setup.getRange('B6').setValue(true);
  assert.throws(() => state.app.reviewReport_(1), /duplicates/);
});
