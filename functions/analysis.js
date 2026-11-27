'use strict';

const WINDOW_MS = 5000;
const MAX_READINGS = 200000;

function summarize(session) {
    const completion = session?.completion;
    if (completion?.status !== 'complete') throw new Error('Choose a fully uploaded session.');
    const start = Date.parse(session.metadata?.startedAt);
    const end = Date.parse(completion.endedAt);
    const expected = completion.totalReadings;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) throw new Error('Invalid session times.');
    if (!Number.isInteger(expected) || expected < 1 || expected > MAX_READINGS) throw new Error('Use a completed session with 1–200,000 readings.');

    const seen = new Set();
    const windows = new Map();
    let meanMagnitude = 0;
    for (const batch of Object.values(session.batches ?? {})) {
        for (const reading of Object.values(batch?.readings ?? {})) {
            const {sequence, time, atotal} = reading ?? {};
            const ms = Date.parse(time);
            if (!Number.isInteger(sequence) || sequence < 0 || sequence >= expected || seen.has(sequence) ||
                !Number.isFinite(ms) || ms < start || ms > end || !Number.isFinite(atotal) || atotal < 0) {
                throw new Error('The session contains an invalid, out-of-range or duplicate reading.');
            }
            seen.add(sequence);
            meanMagnitude += (atotal - meanMagnitude) / seen.size;
            const offsetSeconds = Math.floor((ms - start) / WINDOW_MS) * 5;
            const w = windows.get(offsetSeconds) ?? {offsetSeconds, readingCount: 0, meanMagnitude: 0};
            w.readingCount++;
            w.meanMagnitude += (atotal - w.meanMagnitude) / w.readingCount;
            windows.set(offsetSeconds, w);
        }
    }
    if (seen.size !== expected) throw new Error('The reading count does not match the completion record.');
    return {algorithm: 'mean-magnitude-5s-v1', units: 'm/s^2', startedAt: new Date(start).toISOString(),
        endedAt: new Date(end).toISOString(), durationSeconds: (end-start)/1000, readingCount: seen.size,
        windowSeconds: 5, meanMagnitude, windows: [...windows.values()].sort((a,b) => a.offsetSeconds-b.offsetSeconds)};
}

module.exports = {summarize};
