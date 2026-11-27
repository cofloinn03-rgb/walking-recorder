'use strict';

const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {initializeApp} = require('firebase-admin/app');
const {getDatabase, ServerValue} = require('firebase-admin/database');
const {summarize} = require('./analysis');

initializeApp({databaseURL: 'https://urban-walk-buddy-default-rtdb.europe-west1.firebasedatabase.app'});

exports.analyseWalk = onCall({region: 'europe-west1', maxInstances: 2, timeoutSeconds: 60}, async request => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in before analysing a walk.');
    const {uid} = request.auth;
    const id = request.data?.sessionId;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{20}$/.test(id)) {
        throw new HttpsError('invalid-argument', 'Enter the full walking session ID.');
    }
    const db = getDatabase();
    const snapshot = await db.ref(`users/${uid}/walkingSessions/${id}`).get();
    if (!snapshot.exists()) throw new HttpsError('not-found', 'This walk was not found under your account.');
    let summary;
    try { summary = summarize(snapshot.val()); }
    catch (error) { throw new HttpsError('failed-precondition', error.message); }
    const path = `walkAnalyses/${uid}/${id}`;
    await db.ref(path).set({...summary, sessionId: id, analysedAt: ServerValue.TIMESTAMP});
    return {path, readingCount: summary.readingCount, durationSeconds: summary.durationSeconds,
        windowCount: summary.windows.length, meanMagnitude: summary.meanMagnitude};
});
