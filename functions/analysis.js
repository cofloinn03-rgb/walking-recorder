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

const WEATHER_MAX_AGE_SECONDS = 30 * 60;

function matchWeather(startedAt, records) {
    const start = Date.parse(startedAt);
    const policy = {method: 'latest-valid-at-or-before-session-start', maxAgeSeconds: WEATHER_MAX_AGE_SECONDS,
        requestedLocationId: 'dublin-city-centre'};
    let best = null;
    for (const [key, record] of Object.entries(records || {})) {
        if (!record || record.provider !== 'Open-Meteo' || record.locationId !== 'dublin-city-centre' ||
            record.dataType !== 'current weather model estimate' ||
            ![record.temperatureC, record.precipitationMm, record.windSpeedKmh].every(Number.isFinite) ||
            record.precipitationMm < 0 || record.windSpeedKmh < 0 ||
            record.requestedLatitude !== 53.3498 || record.requestedLongitude !== -6.2603) continue;
        const source = Date.parse(record.sourceTimeUtc);
        const collected = Date.parse(record.collectedAtUtc);
        const age = (start - source) / 1000;
        if (!Number.isFinite(start) || !Number.isFinite(source) || !Number.isFinite(collected) || !/^\d+$/.test(key) ||
            Number(key) * 1000 !== source || age < 0 || age > WEATHER_MAX_AGE_SECONDS) continue;
        if (!best || source > best.source) best = {key, record, source, age};
    }
    if (!best) return {status: 'not-found', ...policy,
        reason: 'No valid Dublin weather estimate from the preceding 30 minutes is stored for this user.'};
    const r = best.record;
    return {status: 'matched', ...policy, sourceRecordId: best.key, provider: r.provider,
        sourceTimeUtc: r.sourceTimeUtc, collectedAtUtc: r.collectedAtUtc, ageAtWalkStartSeconds: best.age,
        temperatureC: r.temperatureC, precipitationMm: r.precipitationMm, windSpeedKmh: r.windSpeedKmh,
        dataType: r.dataType, licence: 'CC BY 4.0',
        requestedLatitude: r.requestedLatitude, requestedLongitude: r.requestedLongitude};
}

module.exports = {summarize, matchWeather, WEATHER_MAX_AGE_SECONDS};
