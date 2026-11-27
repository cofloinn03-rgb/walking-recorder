const {test} = require('node:test');
const assert = require('node:assert/strict');
const {summarize} = require('./analysis');
const start = Date.parse('2026-11-14T12:00:00Z');
const row = (sequence, offset, atotal) => ({sequence, time: new Date(start+offset).toISOString(), atotal});
function sample() {
    return {metadata:{startedAt:new Date(start).toISOString()}, completion:{status:'complete', endedAt:new Date(start+18000).toISOString(), totalReadings:4},
        batches:{'00000001':{readings:{0:row(2,5000,6),1:row(3,15001,12)}},'00000000':{readings:[row(0,0,0),row(1,4999,2)]}}};
}
test('aggregates arrays and keyed readings across batches, with exact boundaries and no invented gap samples', () => {
    const result = summarize(sample());
    assert.equal(result.durationSeconds,18);
    assert.equal(result.readingCount,4);
    assert.equal(result.meanMagnitude,5);
    assert.deepEqual(result.windows,[{offsetSeconds:0,readingCount:2,meanMagnitude:1},{offsetSeconds:5,readingCount:1,meanMagnitude:6},{offsetSeconds:15,readingCount:1,meanMagnitude:12}]);
});
test('rejects unfinished sessions, count mismatch, duplicate sequence and invalid magnitude', () => {
    const s = sample(); s.completion.status='recording'; assert.throws(()=>summarize(s),/fully uploaded/);
    s.completion.status='complete'; s.completion.totalReadings=5; assert.throws(()=>summarize(s),/count does not match/);
    s.completion.totalReadings=4; s.batches['00000000'].readings[1].sequence=0; assert.throws(()=>summarize(s),/duplicate/);
    s.batches['00000000'].readings[1].sequence=1; s.batches['00000000'].readings[1].atotal=NaN; assert.throws(()=>summarize(s),/invalid/);
});
