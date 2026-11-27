'use strict';

const {summarize, matchWeather, WEATHER_MAX_AGE_SECONDS} = require('./analysis');

class AnalysisRequestError extends Error {
    constructor(code, message) { super(message); this.code = code; }
}

function createAnalyseHandler({db, timestamp}) {
    return async request => {
        if (!request.auth) throw new AnalysisRequestError('unauthenticated', 'Sign in before analysing a walk.');
        // Use ONLY the UID verified by Firebase, never a user ID from request.data.
        const {uid} = request.auth;
        const id = request.data?.sessionId;
        if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{20}$/.test(id)) {
            throw new AnalysisRequestError('invalid-argument', 'Enter the full walking session ID.');
        }
        const raw = await db.ref(`users/${uid}/walkingSessions/${id}`).get();
        if (!raw.exists()) throw new AnalysisRequestError('not-found', 'This walk was not found under your account.');
        let summary;
        try { summary = summarize(raw.val()); }
        catch (error) { throw new AnalysisRequestError('failed-precondition', error.message); }
        const seconds = Math.floor(Date.parse(summary.startedAt) / 1000);
        const weatherSnapshot = await db.ref(`users/${uid}/openData/openMeteo/dublin-city-centre`)
            .orderByKey().startAt(String(seconds-WEATHER_MAX_AGE_SECONDS)).endAt(String(seconds)).get();
        summary.weather = matchWeather(summary.startedAt, weatherSnapshot.val());
        const path = `walkAnalyses/${uid}/${id}`;
        await db.ref(path).set({...summary, sessionId: id, analysedAt: timestamp()});
        return {path, readingCount: summary.readingCount, durationSeconds: summary.durationSeconds,
            windowCount: summary.windows.length, meanMagnitude: summary.meanMagnitude, weatherStatus: summary.weather.status};
    };
}

module.exports = {createAnalyseHandler, AnalysisRequestError};
