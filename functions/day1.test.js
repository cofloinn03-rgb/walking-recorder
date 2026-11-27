'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {matchWeather} = require('./analysis');
const {createAnalyseHandler} = require('./day1-service');
const start = '2026-11-27T12:00:00.000Z';
const seconds = Date.parse(start)/1000;
const id = '-1234567890123456789';
function weather(age, temperatureC = 10) {
    return {[seconds-age]: {provider:'Open-Meteo', locationId:'dublin-city-centre',
            dataType:'current weather model estimate', requestedLatitude:53.3498, requestedLongitude:-6.2603,
            sourceTimeUtc:new Date((seconds-age)*1000).toISOString(), collectedAtUtc:start,
            temperatureC, precipitationMm:0, windSpeedKmh:0}};
}
function session(magnitude) {
    return {metadata:{startedAt:start}, completion:{status:'complete', endedAt:start,totalReadings:1},
        batches:{'00000000':{readings:[{sequence:0,time:start,atotal:magnitude}]}}};
}
function database(data) {
    const writes = {}, reads = [], ranges = [];
    return {writes, reads, ranges, ref(path) {
            let lower, upper;
            const ref = {orderByKey(){return ref;}, startAt(v){lower=v;return ref;}, endAt(v){upper=v;return ref;},
                async get(){reads.push(path); let value=data[path];
                    if(lower !== undefined){ranges.push([lower,upper]);value=Object.fromEntries(Object.entries(value||{}).filter(([k])=>k>=lower&&k<=upper));}
                    return {exists:()=>value!=null,val:()=>value??null};},
                async set(value){writes[path]=value;}};
            return ref;
        }};
}
test('latest preceding estimate selected; valid zero values retained',()=>{
    const result=matchWeather(start,{...weather(900),...weather(0,0),...weather(-900,20)});
    assert.equal(result.temperatureC,0);assert.equal(result.precipitationMm,0);assert.equal(result.ageAtWalkStartSeconds,0);
});
test('30 minute boundary inclusive; older and future estimates excluded',()=>{
    assert.equal(matchWeather(start,weather(1800)).status,'matched');
    for(const age of [1801,86400,-1]) assert.equal(matchWeather(start,weather(age)).status,'not-found');
});
test('missing data and invalid start do not create weather',()=>{
    assert.equal(matchWeather(start,null).status,'not-found');
    assert.equal(matchWeather('invalid',weather(0)).status,'not-found');
});
test('invalid measurements, location and timestamp keys rejected',()=>{
    for(const changes of [{temperatureC:null},{precipitationMm:-1},{windSpeedKmh:Infinity},
        {requestedLatitude:0},{locationId:'elsewhere'},{sourceTimeUtc:'invalid'}]) {
        const records=weather(0);Object.assign(records[seconds],changes);
        assert.equal(matchWeather(start,records).status,'not-found');
    }
    assert.equal(matchWeather(start,{'wrong-key':Object.values(weather(0))[0]}).status,'not-found');
});
test('unauthenticated and malformed requests rejected before reading database',async()=>{
    const db=database({});const run=createAnalyseHandler({db,timestamp:()=>123});
    await assert.rejects(run({data:{sessionId:id}}),{code:'unauthenticated'});
    await assert.rejects(run({auth:{uid:'A'},data:{sessionId:'../B'}}),{code:'invalid-argument'});
    assert.deepEqual(db.reads,[]);
});
test('concurrent users read and write only their own data; client UID ignored',async()=>{
    const db=database({[`users/A/walkingSessions/${id}`]:session(1),[`users/B/walkingSessions/${id}`]:session(2),
        'users/A/openData/openMeteo/dublin-city-centre':weather(900,11),
        'users/B/openData/openMeteo/dublin-city-centre':weather(900,22)});
    const run=createAnalyseHandler({db,timestamp:()=>123});
    await Promise.all(['A','B'].map(uid=>run({auth:{uid},data:{sessionId:id,uid:uid==='A'?'B':'A'}})));
    assert.equal(db.writes[`walkAnalyses/A/${id}`].meanMagnitude,1);
    assert.equal(db.writes[`walkAnalyses/B/${id}`].meanMagnitude,2);
    assert.equal(db.writes[`walkAnalyses/A/${id}`].weather.temperatureC,11);
    assert.equal(db.writes[`walkAnalyses/B/${id}`].weather.temperatureC,22);
    assert.equal(Object.keys(db.writes).length,2);
    assert.deepEqual(db.ranges,[[String(seconds-1800),String(seconds)],[String(seconds-1800),String(seconds)]]);
});
test('another account session cannot be selected',async()=>{
    const db=database({[`users/A/walkingSessions/${id}`]:session(1)});
    await assert.rejects(createAnalyseHandler({db,timestamp:()=>123})({auth:{uid:'B'},data:{sessionId:id}}),{code:'not-found'});
    assert.equal(Object.keys(db.writes).length,0);
});
test('missing weather still saves honest summary; repeat analysis replaces same path',async()=>{
    const db=database({[`users/A/walkingSessions/${id}`]:session(1)});
    const run=createAnalyseHandler({db,timestamp:()=>123});
    for(let i=0;i<2;i++) await run({auth:{uid:'A'},data:{sessionId:id}});
    assert.equal(db.writes[`walkAnalyses/A/${id}`].weather.status,'not-found');
    assert.equal(Object.keys(db.writes).length,1);
});
test('incomplete sessions rejected without writes',async()=>{
    const raw=session(1);raw.completion.status='pending';
    const db=database({[`users/A/walkingSessions/${id}`]:raw});
    await assert.rejects(createAnalyseHandler({db,timestamp:()=>123})({auth:{uid:'A'},data:{sessionId:id}}),{code:'failed-precondition'});
    assert.equal(Object.keys(db.writes).length,0);
});
