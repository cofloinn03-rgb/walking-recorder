'use strict';

const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {initializeApp} = require('firebase-admin/app');
const {getDatabase, ServerValue} = require('firebase-admin/database');
const {createAnalyseHandler, AnalysisRequestError} = require('./day1-service');

initializeApp({databaseURL: 'https://urban-walk-buddy-default-rtdb.europe-west1.firebasedatabase.app'});

exports.analyseWalk = onCall({region: 'europe-west1', maxInstances: 2, timeoutSeconds: 60}, async request => {
    try {
        return await createAnalyseHandler({db: getDatabase(), timestamp: () => ServerValue.TIMESTAMP})(request);
    } catch (error) {
        if (error instanceof AnalysisRequestError) throw new HttpsError(error.code, error.message);
        throw new HttpsError('internal', 'Analysis could not be saved. Check the function logs and try again.');
    }
});
