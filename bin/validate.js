// Checks by script what the agents leave as a self-check: identifiers, evidence, traces, RTM and totals.
const fs = require('fs');
const path = require('path');

function tables(text) {
  const result = {};
  let section = null;
  let header = null;
  for (const line of text.split(/\r?\n/)) {
    const title = line.match(/^##\s+(.+)$/);
    if (title) {
      section = title[1].trim();
      header = null;
      result[section] = [];
    } else if (section && /^\s*\|/.test(line)) {
      // The source_refs format carries pipes inside brackets: shield them before splitting the row.
      const shielded = line.replace(/\\\|/g, '\u0001').replace(/\[[^\]\n]*\]/g, (ref) => ref.replace(/\|/g, '\u0001'));
      const cells = shielded.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim().replace(/\u0001/g, '|'));
      if (cells.every((cell) => /^:?-+:?$/.test(cell))) continue;
      if (!header) header = cells.map((cell) => cell.replace(/\s*\(.*\)$/, ''));
      else if (cells.some((cell) => cell && cell !== 'N/A')) result[section].push(Object.fromEntries(header.map((key, i) => [key, cells[i] || ''])));
    }
  }
  return result;
}

const find = (all, start) => all[Object.keys(all).find((name) => name.replace(/^\[SHEET\]\s*/, '').replace(/^\d+\.\s*/, '').startsWith(start))] || [];
const ids = (cell) => (cell || '').split(/[,\s]+/).filter((id) => /^[A-Z]+-\d+$/.test(id));
// An action is an imperative: "Open", "Enter", "Click". Not a subject, an article or a conjugated form.
const NOT_IMPERATIVE = /^(The|A|An|This|That|These|Those|User|Users|System|It|He|She|They|We|I|You|If|When|Then|Given|And|But)$/;
const imperative = (action) => {
  const word = ((action || '').match(/^[A-Z][a-z]+\b/) || [])[0];
  return Boolean(word) && !NOT_IMPERATIVE.test(word) && !/(ing|ed)$/.test(word);
};

function sequential(rows, key, prefix, errors) {
  const seen = [...new Set(rows.map((row) => row[key]).filter(Boolean))];
  seen.forEach((id, index) => {
    const expected = `${prefix}-${String(index + 1).padStart(3, '0')}`;
    if (id !== expected) errors.push(`Identifier out of sequence: ${id} (expected ${expected})`);
  });
  return seen;
}

function checkAnalysis(text) {
  const errors = [];
  const all = tables(text);
  const kinds = { RF: 'Functional Requirements', NFR: 'Non-Functional Requirements', AC: 'Acceptance Criteria', BR: 'Business Rules', ENT: 'Entities', FLW: 'Flows', SCN: 'Test Scenarios', RSK: 'Risks', DEP: 'Dependencies', GAP: 'Gaps' };
  const found = {};
  for (const [prefix, title] of Object.entries(kinds)) {
    const rows = find(all, title);
    found[prefix] = sequential(rows, 'id', prefix, errors);
    if (!['GAP', 'RSK', 'DEP'].includes(prefix)) {
      for (const row of rows) if (!/\[.+\|.*excerpt=/.test(row.source_refs || '')) errors.push(`${row.id} has no evidence (source_refs)`);
    }
    for (const row of rows) for (const id of ids(row.related_rf_ids)) if (!found.RF.includes(id)) errors.push(`${row.id} references ${id}, which does not exist`);
  }
  const status = (find(all, 'Metadata').find((row) => row.Field === 'final_status') || {}).Value || '';
  if (!/^(ANALYZED|BLOCKED_BY_GAPS)$/.test(status)) errors.push(`invalid final_status: "${status}"`);
  const rf = find(all, 'Functional Requirements');
  const scenarios = find(all, 'Test Scenarios');
  const blockers = find(all, 'Gaps').filter((row) => row.severity === 'BLOCKER');
  for (const row of rf.filter((item) => item.priority === 'MUST')) {
    const covered = scenarios.some((scn) => ids(scn.related_rf_ids).includes(row.id));
    const blocked = blockers.some((gap) => ids(gap.impacted_requirement_ids).includes(row.id));
    if (!covered && !blocked) errors.push(`${row.id} is MUST and has no scenario nor a BLOCKER GAP that explains it`);
    if (!covered && blocked && status !== 'BLOCKED_BY_GAPS') errors.push(`${row.id} is blocked by a GAP: final_status should be BLOCKED_BY_GAPS`);
  }
  return { errors, found, summary: `${found.RF.length} RF, ${found.SCN.length} scenarios, ${found.GAP.length} gaps (${blockers.length} blocking), status ${status}` };
}

function checkSuite(text, analysis) {
  const errors = [];
  const all = tables(text);
  const steps = find(all, 'Test Cases');
  const cases = sequential(steps, 'tc_id', 'TC', errors);
  for (const tc of cases) {
    const rows = steps.filter((row) => row.tc_id === tc);
    rows.forEach((row, index) => {
      if (Number(row.step_no) !== index + 1) errors.push(`${tc}: step ${row.step_no} out of sequence`);
      if (!row.expected) errors.push(`${tc} step ${row.step_no}: the expected result is missing`);
      if (!imperative(row.action)) errors.push(`${tc} step ${row.step_no}: the action must start with an imperative verb (Open, Enter, Click...)`);
    });
    const traces = rows.flatMap((row) => [...ids(row.trace_rf_ids), ...ids(row.trace_br_ids), ...ids(row.trace_scn_ids)]);
    if (!traces.length) errors.push(`${tc} does not trace to any RF, BR or SCN`);
    if (analysis) for (const id of traces) if (!(analysis.found[id.split('-')[0]] || []).includes(id)) errors.push(`${tc} traces to ${id}, which is not in the analysis`);
  }
  const rtm = find(all, 'RTM');
  for (const row of rtm) {
    for (const id of ids(row.covered_by_tc_ids)) if (!cases.includes(id)) errors.push(`RTM ${row.rf_id}: ${id} does not exist in the test cases sheet`);
    if (!/^(COVERED|PARTIAL|NOT_COVERED)$/.test(row.coverage_status)) errors.push(`RTM ${row.rf_id}: invalid coverage_status`);
    if (row.coverage_status !== 'NOT_COVERED' && !ids(row.covered_by_tc_ids).length) errors.push(`RTM ${row.rf_id}: listed as covered and has no test cases`);
  }
  if (analysis) {
    const listed = rtm.map((row) => row.rf_id);
    for (const id of analysis.found.RF) if (!listed.includes(id)) errors.push(`RTM: ${id} is missing`);
    for (const id of listed) if (!analysis.found.RF.includes(id)) errors.push(`RTM: ${id} is not in the analysis`);
  }
  const metric = Object.fromEntries(find(all, 'Coverage Summary').map((row) => [row.metric, row.value]));
  const count = (status) => rtm.filter((row) => row.coverage_status === status).length;
  const expected = { rf_total: rtm.length, rf_covered: count('COVERED'), rf_partial: count('PARTIAL'), rf_not_covered: count('NOT_COVERED'), total_tc: cases.length };
  for (const [key, value] of Object.entries(expected)) if (Number(metric[key]) !== value) errors.push(`Coverage Summary: ${key} says ${metric[key] || 'empty'} and the RTM gives ${value}`);
  return { errors, summary: `${cases.length} test cases, ${expected.rf_covered} RF covered, ${expected.rf_partial} partial, ${expected.rf_not_covered} not covered` };
}

function validate(file) {
  const text = fs.readFileSync(file, 'utf8');
  if (text.includes('QA_ANALYSIS_MD_v1')) return { kind: 'analysis', ...checkAnalysis(text) };
  if (!text.includes('QA_TESTSUITE_SHEETS_MD_v1')) return { kind: 'unknown', errors: ['The file has neither the analysis nor the suite markers'], summary: '' };
  const sibling = file.replace(/-cases\.md$/, '-analysis.md');
  const analysis = sibling !== file && fs.existsSync(sibling) ? checkAnalysis(fs.readFileSync(sibling, 'utf8')) : null;
  const result = checkSuite(text, analysis);
  if (!analysis) result.errors.push(`${path.basename(sibling)} was not found: the RTM cannot be checked against the analysis`);
  return { kind: 'suite', ...result };
}

module.exports = { validate };
