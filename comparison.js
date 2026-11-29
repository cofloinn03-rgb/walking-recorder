(() => {
    'use strict';
    window.mountWalkComparison = () => {
        const $ = id => document.getElementById(id);
        const a = $('compare-a'), b = $('compare-b'), status = $('compare-status');
        let records = {};
        function clear() {
            $('compare-results').hidden = true;
            $('compare-rows').replaceChildren();
            $('compare-difference').textContent = '';
        }
        function render() {
            clear();
            if (!a.value || !b.value) {status.textContent = 'Choose two analysed walks.';return;}
            if (a.value === b.value) {status.textContent = 'Choose two different walks.';return;}
            try {
                const left = window.WalkDashboardModel.prepare(records[a.value]).summary;
                const right = window.WalkDashboardModel.prepare(records[b.value]).summary;
                const time = value => Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : 'Unavailable';
                const rows = [
                    ['Session ID', a.value, b.value],
                    ['Start time (UTC)', time(left.startedAt), time(right.startedAt)],
                    ['Duration (seconds)', left.durationSeconds.toFixed(1), right.durationSeconds.toFixed(1)],
                    ['Valid readings', left.readingCount.toLocaleString(), right.readingCount.toLocaleString()],
                    ['Mean magnitude (m/s²)', left.meanMagnitude.toFixed(3), right.meanMagnitude.toFixed(3)],
                    ['Weather context', window.WalkDashboardModel.weatherDescription(left.weather), window.WalkDashboardModel.weatherDescription(right.weather)]
                ];
                for (const row of rows) {
                    const tr = document.createElement('tr');
                    row.forEach((value,index) => {
                        const cell = document.createElement(index === 0 ? 'th' : 'td');
                        if (index === 0) cell.setAttribute('scope','row');
                        cell.textContent = value;tr.appendChild(cell);
                    });
                    $('compare-rows').appendChild(tr);
                }
                const difference = right.meanMagnitude - left.meanMagnitude;
                $('compare-difference').textContent = `Mean magnitude difference (B − A): ${difference > 0 ? '+' : ''}${difference.toFixed(3)} m/s². Calculated from the unrounded saved cloud means.`;
                $('compare-results').hidden = false;
                status.textContent = 'Comparing two saved analyses from your account.';
            } catch (error) {clear();status.textContent = 'Comparison unavailable: ' + error.message;}
        }
        function update(values, signedIn) {
            records = signedIn ? (values || {}) : {};
            clear();
            const previous = [a.value,b.value];
            const entries = Object.entries(records).sort((x,y) => (Date.parse(y[1]?.startedAt)||0)-(Date.parse(x[1]?.startedAt)||0));
            [a,b].forEach((select,index) => {
                select.replaceChildren();
                const placeholder = document.createElement('option');placeholder.value='';placeholder.textContent='Choose walk '+(index ? 'B' : 'A');select.appendChild(placeholder);
                for (const [id,summary] of entries) {
                    const option = document.createElement('option');option.value=id;
                    option.textContent = `${summary?.startedAt || 'Unknown time'} · ${id}`;
                    select.appendChild(option);
                }
                select.disabled = entries.length < 2;
                select.value = Object.hasOwn(records,previous[index]) ? previous[index] : '';
            });
            if (!signedIn) status.textContent = 'Sign in to compare your walks.';
            else if (entries.length < 2) status.textContent = 'Analyse at least two different walks under this account to compare them.';
            else render();
        }
        a.addEventListener('change',render);b.addEventListener('change',render);
        update({},false);
        return {update};
    };
})();
