(() => {
    'use strict';
    const ns = 'http://www.w3.org/2000/svg';
    function prepare(summary) {
        if (!summary || summary.algorithm !== 'mean-magnitude-5s-v1' || summary.windowSeconds !== 5 ||
            summary.units !== 'm/s^2' || !Number.isInteger(summary.readingCount) || summary.readingCount < 1 ||
            !Number.isFinite(summary.durationSeconds) || summary.durationSeconds < 0 ||
            !Number.isFinite(summary.meanMagnitude) || summary.meanMagnitude < 0) throw new Error('Unsupported or incomplete cloud summary. Analyse this walk again.');
        const windows = Object.values(summary.windows || {}).sort((a,b) => a.offsetSeconds-b.offsetSeconds);
        let count = 0, previous = -1;
        for (const w of windows) {
            if (!Number.isInteger(w.offsetSeconds) || w.offsetSeconds < 0 || w.offsetSeconds % 5 || w.offsetSeconds <= previous ||
                w.offsetSeconds > summary.durationSeconds || !Number.isInteger(w.readingCount) || w.readingCount < 1 ||
                !Number.isFinite(w.meanMagnitude) || w.meanMagnitude < 0) throw new Error('Invalid chart windows. Analyse this walk again.');
            count += w.readingCount; previous = w.offsetSeconds;
        }
        if (!windows.length || count !== summary.readingCount) throw new Error('Window counts do not match the cloud summary.');
        return {summary, windows};
    }
    function segments(windows) {
        const groups = [];
        for (const w of windows) {
            if (!groups.length || w.offsetSeconds !== groups[groups.length-1].at(-1).offsetSeconds+5) groups.push([]);
            groups.at(-1).push(w);
        }
        return groups;
    }
    function weatherDescription(weather) {
        if (!weather) return 'Weather was not matched by this older analysis. Select Analyse in Firebase again after deploying the updated function.';
        if (weather.status !== 'matched') return 'No matching weather data. No valid Dublin estimate from the preceding 30 minutes is stored for this user. Start the weather collector before a new walk, then analyse that completed session.';
        if (![weather.temperatureC,weather.precipitationMm,weather.windSpeedKmh,weather.ageAtWalkStartSeconds].every(Number.isFinite) ||
            weather.ageAtWalkStartSeconds < 0 || weather.ageAtWalkStartSeconds > 1800 || !Number.isFinite(Date.parse(weather.sourceTimeUtc))) return 'Weather match could not be displayed: analyse this walk again.';
        return `Dublin city centre: ${weather.temperatureC} °C · ${weather.precipitationMm} mm precipitation · ${weather.windSpeedKmh} km/h wind. Estimate valid at ${weather.sourceTimeUtc}; fetched at ${weather.collectedAtUtc}. It represents conditions ${(weather.ageAtWalkStartSeconds/60).toFixed(1)} minutes before this walk started. This is modelled weather context for the session start, not proof of conditions along the whole route.`;
    }
    window.WalkDashboardModel = {prepare, segments, weatherDescription};
    window.mountWalkDashboard = ({listen, readOne, chooseAnalysis}) => {
        const comparison = window.mountWalkComparison?.();
        const $ = id => document.getElementById(id);
        const select = $('dashboard-select'), status = $('dashboard-status');
        let stopListening = () => {}, generation = 0, uid = null, summaries = {}, selected = '', wanted = '';
        const text = (id,value) => { $(id).textContent = value; };
        function clear() {
            text('walk-weather','');
            $('dashboard-results').hidden = true;
            $('movement-chart').replaceChildren(); $('window-rows').replaceChildren();
            for (const id of ['walk-duration','walk-readings','walk-mean','walk-time','walk-summary-id']) text(id,'—');
        }
        function option(value,label) {
            const el = document.createElement('option'); el.value=value; el.textContent=label; select.appendChild(el);
        }
        function svgElement(type,attrs={},content) {
            const el = document.createElementNS(ns,type);
            for (const [name,value] of Object.entries(attrs)) el.setAttribute(name,String(value));
            if (content !== undefined) el.textContent=content;
            $('movement-chart').appendChild(el); return el;
        }
        function render(id, value) {
            clear();
            try {
                const {summary:s,windows} = prepare(value);
                text('walk-duration',s.durationSeconds.toFixed(1)+' s');
                text('walk-readings',s.readingCount.toLocaleString());
                text('walk-mean',s.meanMagnitude.toFixed(3)+' m/s²');
                text('walk-time',Number.isFinite(Date.parse(s.startedAt)) ? new Date(s.startedAt).toISOString() : 'Start time unavailable');
                text('walk-summary-id',id);
                text('walk-weather',weatherDescription(s.weather));
                $('dashboard-results').hidden=false;
                const svg=$('movement-chart'); svg.setAttribute('viewBox','0 0 680 300');
                svgElement('title',{},'Mean acceleration magnitude for each populated five-second window');
                svgElement('desc',{},'Elapsed seconds on the horizontal axis; mean acceleration magnitude in metres per second squared on the vertical axis. Missing windows are left as gaps. Values are also available in the table below.');
                const maxX=Math.max(5,s.durationSeconds),maxY=Math.max(0.1,...windows.map(w=>w.meanMagnitude))*1.1;
                const x=v=>66+v/maxX*590,y=v=>246-v/maxY*205;
                for(let i=0;i<=4;i++) {
                    const value=maxY*i/4;
                    svgElement('line',{x1:66,x2:656,y1:y(value),y2:y(value),stroke:'#dce5dc'});
                    svgElement('text',{x:56,y:y(value)+4,'text-anchor':'end',fill:'#52665f','font-size':12},value.toFixed(2));
                    svgElement('text',{x:x(maxX*i/4),y:267,'text-anchor':'middle',fill:'#52665f','font-size':12},(maxX*i/4).toFixed(0));
                }
                svgElement('text',{x:66,y:22,fill:'#163c34','font-size':13},'Mean acceleration magnitude (m/s²)');
                svgElement('text',{x:360,y:293,'text-anchor':'middle',fill:'#163c34','font-size':13},'Elapsed time at window start (seconds)');
                for (const group of segments(windows)) {
                    svgElement('polyline',{points:group.map(w=>`${x(w.offsetSeconds)},${y(w.meanMagnitude)}`).join(' '),fill:'none',stroke:'#176b55','stroke-width':2.5});
                }
                for(const w of windows) {
                    const dot=svgElement('circle',{cx:x(w.offsetSeconds),cy:y(w.meanMagnitude),r:3,fill:'#176b55'});
                    const title=document.createElementNS(ns,'title'); title.textContent=`${w.offsetSeconds}s: ${w.meanMagnitude.toFixed(3)} m/s², ${w.readingCount} readings`; dot.appendChild(title);
                    const tr=document.createElement('tr');
                    for(const cell of [String(w.offsetSeconds),String(w.readingCount),w.meanMagnitude.toFixed(3)]) {
                        const td=document.createElement('td');td.textContent=cell;tr.appendChild(td);
                    }
                    $('window-rows').appendChild(tr);
                }
                chooseAnalysis(id);
                status.textContent='Showing the saved Firebase analysis. No sensor averages were recalculated in the browser.';
            } catch(error) { clear();status.textContent=error.message; }
        }
        function refreshList() {
            comparison?.update(summaries, Boolean(uid));
            select.replaceChildren();
            option('','Choose an analysed walk');
            const entries=Object.entries(summaries).sort((a,b)=>(Date.parse(b[1]?.startedAt)||0)-(Date.parse(a[1]?.startedAt)||0));
            for(const [id,s] of entries) option(id,`${Number.isFinite(Date.parse(s?.startedAt)) ? new Date(s.startedAt).toISOString() : 'Unknown time'} · ${id}`);
            select.disabled=!entries.length;
            const next= wanted && summaries[wanted] ? wanted : (selected && summaries[selected] ? selected : entries[0]?.[0]);
            if(next) {selected=next;wanted='';select.value=next;render(next,summaries[next]);}
            else { selected='';clear();status.textContent='No saved analyses yet. Enter a fully uploaded walking session ID in the analysis form above, then select Analyse in Firebase.'; }
        }
        async function loadId(id, force = false) {
            if (!uid) return;
            const version=generation; wanted=id;
            if(summaries[id] && !force) {selected=id;wanted='';select.value=id;render(id,summaries[id]);return;}
            status.textContent='Loading saved analysis…';clear();
            try {
                const value=await readOne(uid,id);
                if(version!==generation)return;
                if(!value){status.textContent='No saved analysis for this session. Use Analyse in Firebase first.';return;}
                summaries[id]=value;refreshList();
            } catch(error) {if(version===generation)status.textContent=error.code?.toLowerCase().includes('permission')?'Access denied. Publish the walkAnalyses read rule included in the instructions.':'Could not read the saved analysis. Check sign-in and connection.';}
        }
        select.addEventListener('change',()=>{selected=select.value;if(selected)render(selected,summaries[selected]);else clear();});
        $('dashboard-form').addEventListener('submit',event=>{
            event.preventDefault();const id=$('dashboard-session').value.trim();
            if(!/^[A-Za-z0-9_-]{20}$/.test(id)){status.textContent='Enter the full 20-character session ID, including its initial hyphen.';return;}
            loadId(id);
        });
        function connect(account) {
            generation++;const version=generation;stopListening();stopListening=()=>{};
            uid=account?.uid||null;summaries={};selected='';wanted='';clear();select.replaceChildren();option('','Choose an analysed walk');select.disabled=true;
            comparison?.update({}, Boolean(uid));
            $('dashboard-session').value='';$('dashboard-load').disabled=!uid;
            if(!uid){status.textContent='Sign in to view your saved walking analyses.';return;}
            status.textContent='Loading your saved analyses…';
            stopListening=listen(uid,records=>{if(version!==generation)return;summaries=records||{};refreshList();},()=>{
                if(version!==generation)return;clear();select.disabled=true;
                comparison?.update({}, Boolean(uid));
                status.textContent='Could not read analyses. Check your connection and publish the user-specific walkAnalyses read rule.';
            });
        }
        connect(null);
        return {connect, loadId};
    };
})();
