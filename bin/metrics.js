// Harness usage metrics: only counts over what is written in the audit log, no estimates.
function tally(records, key) {
  const counts = {};
  for (const record of records) {
    const value = typeof key === 'function' ? key(record) : record[key];
    if (value) counts[value] = (counts[value] || 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
}

function summarize(records) {
  const of = (type) => records.filter((record) => record.type === type);
  const day = (record) => String(record.date).slice(0, 10);
  const blocks = of('block');
  const asks = of('confirm');
  const approved = of('approval').filter((record) => record.action === 'approve');
  const revoked = of('approval').filter((record) => record.action === 'unapprove');
  const changes = of('guardrail');
  const perTicket = tally(approved, 'ticket');
  const reportBlocks = blocks.filter((record) => record.rule === 'report-first');
  return {
    since: records.length ? day(records[0]) : '',
    until: records.length ? day(records[records.length - 1]) : '',
    events: records.length,
    blocks: {
      total: blocks.length,
      byRule: tally(blocks, 'rule'),
      byDay: Object.fromEntries(Object.entries(tally(blocks, day)).sort()),
      byTool: tally(blocks, 'tool'),
      byTicket: tally(blocks, 'ticket'),
      reportFirstByReason: tally(reportBlocks, (record) => String(record.detail).replace(/^report: /, '')),
    },
    confirms: { total: asks.length, byRule: tally(asks, 'rule'), byDay: Object.fromEntries(Object.entries(tally(asks, day)).sort()) },
    approvals: {
      approved: approved.length,
      unapproved: revoked.length,
      reports: Object.keys(perTicket).length,
      reapprovals: Object.values(perTicket).reduce((sum, count) => sum + count - 1, 0),
      byPerson: tally(approved, 'person'),
      // Reports someone tried to use after they changed: taken from the blocks, not from a guess.
      reportsModifiedAfter: Object.keys(tally(reportBlocks.filter((record) => record.detail === 'report: modified'), 'ticket')).length,
    },
    guardrails: { changes: changes.length, byAction: tally(changes, 'action'), byRule: tally(changes, 'rule') },
  };
}

module.exports = { summarize };
