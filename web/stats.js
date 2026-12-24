'use strict';
let statsData=null;
const statsMoney=v=>v==null?'—':new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD',maximumFractionDigits:0}).format(v);
const statsPct=v=>v==null?'—':(v>0?'+':'')+v.toFixed(1)+'%';
const statsTone=v=>v>0?'stats-up':v<0?'stats-down':'';
const statsDate=v=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(v+'T12:00:00Z'));
function renderHandle(h){
 const el=document.getElementById('handle-body');
 if(h.error){el.innerHTML=freshnessBadge('unavailable')+' '+esc(h.error);return;}
 const preview=h.currentYear===2026;
 const current=h.fullCurrent||h.current;
 const years=[[h.currentYear,current,h.fullThrough||h.through]];
 if(h.archive){
   years.push([h.archive.currentYear,h.archive.fullCurrent||h.archive.current,h.archive.fullThrough||h.archive.through]);
   years.push([h.archive.previousYear,h.archive.fullPrevious||h.archive.previous,h.archive.previousFullThrough||h.archive.priorThrough]);
 }else{
   years.push([h.previousYear,h.fullPrevious||h.previous,h.previousFullThrough||h.priorThrough]);
 }
 const prior=years[1][1];
 const dailyChange=prior.average?100*(current.average/prior.average-1):null;
 el.innerHTML=`<h3>Season totals and average daily handle</h3>
 <div class="handle-metrics">
 ${preview?`<div class="season-preview">
   <span><b class="preview-tag">Preview</b> 2027 season</span>
   <strong aria-label="Handle pending">—</strong>
   <small>Average per race day · —<br>Race days · — &nbsp; Races · —</small>
 </div>`:''}
 ${years.map(([year,row,date])=>`<div>
   <span>${year} · through ${esc(statsDate(date))}</span>
   <strong>${statsMoney(row.handle)}</strong>
   <small>${statsMoney(row.average)} per race day<br>${row.days} race days · ${row.races?.toLocaleString('en-CA')} races</small>
 </div>`).join('')}
 </div>
 ${years.length===2?`<p class="stats-note">Average daily handle change · ${h.currentYear} vs. ${h.previousYear}
 <strong class="${statsTone(dailyChange)}">${statsPct(dailyChange)}</strong> across all recorded race days.</p>`:''}
 ${preview?`<section class="season-banner" aria-label="2027 handle preview">
   <h3>2027 vs. 2026 · matched race days</h3>
   <p class="stats-note">After the first verified 2027 card, the comparison will start with opening day in each season. Each new race day adds one day to both sides.</p>
   <div class="preview-fields"><span>Handle change <b>—</b></span><span>Daily average change <b>—</b></span><span>Weekday averages <b>—</b></span></div>
 </section>`:''}
 <h3>${h.currentYear} vs. ${h.previousYear} · ${h.fullSeasons?"full seasons":"matched race days"}</h3>
 ${comparison(h,preview)}
 ${h.archive?`<details class="stats-note"><summary style="cursor:pointer;font-weight:600">View ${h.archive.currentYear} vs. ${h.archive.previousYear} · ${h.archive.fullSeasons?"full seasons":"matched race days"}</summary>${comparison(h.archive)}</details>`:''}`;
 const archive=el.querySelector?.('details');
 if(archive){
   archive.open=archiveOpen;
   archive.addEventListener('toggle',()=>{archiveOpen=archive.open;});
 }
}
let archiveOpen=false;
function comparison(h,preview=false){
 const pendingRow=preview?`<div class="handle-bar upcoming">
   <span>2027</span><span class="pending-track" aria-hidden="true"></span>
   <span>— <small>Preview</small></span>
 </div>`:'';
 const maximum=Math.max(...h.weekdays.flatMap(d=>[d.previous.average||0,d.current.average||0]));
 const period=row=>h.fullSeasons?'full season':`first ${row.days} race days`;
 const scope=h.fullSeasons?'All completed race days in each season':`First ${h.current.days} completed race days in each season`;
 const perRace=row=>row.races?statsMoney(row.handle/row.races):'—';
 return `${freshnessBadge('cached','Through '+statsDate(h.through))}<p class="stats-note">${scope} · ${h.currentYear} through ${esc(statsDate(h.through))} vs. ${h.previousYear} through ${esc(statsDate(h.priorThrough))}. All amounts in CAD.</p><div class="handle-metrics"><div><span>${h.previousYear} · ${period(h.previous)}</span><strong>${statsMoney(h.previous.handle)}</strong><small>${h.previous.days} racing days · ${h.previous.races.toLocaleString('en-CA')} races<br>${statsMoney(h.previous.average)} per day<br>${perRace(h.previous)} per race</small></div><div><span>${h.currentYear} · ${period(h.current)}</span><strong>${statsMoney(h.current.handle)}</strong><small>${h.current.days} racing days · ${h.current.races.toLocaleString('en-CA')} races<br>${statsMoney(h.current.average)} per day<br>${perRace(h.current)} per race</small></div><div><span>Year-over-year total</span><strong class="${statsTone(h.change)}">${statsPct(h.change)}</strong><div class="handle-dollar-change ${statsTone(h.change)}">${h.current.handle-h.previous.handle>0?'+':''}${statsMoney(h.current.handle-h.previous.handle)}</div><small>${h.currentYear} minus ${h.previousYear} · ${h.fullSeasons?'Full seasons':'Matched race days'}</small></div></div><h3>Average daily handle by weekday</h3><p class="stats-note">Each bar shows the average for that weekday and the number of race days.${preview?' The 2027 preview is excluded from the calculations.':''}</p><div class="handle-legend"><span>● ${h.previousYear} · ${h.previous.days} days</span><span>● ${h.currentYear} · ${h.current.days} days</span>${preview?'<span class="upcoming">○ 2027 · Preview</span>':''}</div>${h.weekdays.map(d=>`<div class="weekday-stat"><div class="weekday-title"><strong>${d.day}</strong><span class="${statsTone(d.averageChange)}">${statsPct(d.averageChange)} avg/day</span></div><div class="handle-bar prior"><span>${h.previousYear}</span><meter min="0" max="${maximum||1}" value="${d.previous.average||0}" aria-label="${d.day} ${h.previousYear} average daily handle"></meter><span>${statsMoney(d.previous.average)} <small>(${d.previous.days} days)</small></span></div><div class="handle-bar current"><span>${h.currentYear}</span><meter min="0" max="${maximum||1}" value="${d.current.average||0}" aria-label="${d.day} ${h.currentYear} average daily handle"></meter><span>${statsMoney(d.current.average)} <small>(${d.current.days} days)</small></span></div>${pendingRow}</div>`).join('')}<p class="stats-note">Totals and weekday averages include make-up days. Cancelled cards are excluded. Incomplete handle data is not treated as zero. Different meet opening dates and schedules affect total handle.</p><div class="stats-links">${h.documents.map(d=>`<a href="/stats-document?report=${d.key}" target="_blank" rel="noopener noreferrer">${esc(d.label)} ↗</a>`).join('')}</div><p class="stats-note">Source: ${esc(h.source)}${h.updatedAt?' · Dataset saved '+esc(formatted(h.updatedAt)):''}</p>`;
}
function renderStandings(kind){
 const data=statsData[kind],el=document.getElementById(kind+'-body');
 if(data.error){el.innerHTML=freshnessBadge('unavailable')+' '+esc(data.error);return;}
 const query=document.getElementById(kind+'-search').value.trim().toLowerCase();
 const field=document.getElementById(kind+'-sort').value;
 const rows=data.rows.filter(r=>r.name.toLowerCase().includes(query)).slice().sort((a,b)=>(b[field]??-1)-(a[field]??-1)||b.wins-a.wins||a.name.localeCompare(b.name));
 const verified=data.coverageVerified===true&&data.sourceCoverageThrough;
 const freshness=data.refreshError?'older':verified?'cached':reportFreshness(data.snapshot?data.savedAt:data.coverageThrough);
 document.getElementById(kind+'-meta').innerHTML=`${Number(data.year||data.sourceCoverageThrough?.slice(0,4))===2026?'<span class="preview-tag">2027 preview · awaiting standings</span>':''}${freshnessBadge(freshness,verified?'Through '+statsDate(data.sourceCoverageThrough):data.snapshot&&freshness==='current'?'Latest snapshot':null)}<strong>${esc(data.dateRange)}</strong><span>${data.rows.length} source entries · ${data.snapshot?'Retrieved '+esc(formatted(data.savedAt)):'Saved report'}</span>${data.document?`<a href="${data.document}" target="_blank" rel="noopener noreferrer">${esc(data.documentLabel||'Original PDF')} ↗</a>`:''}<a href="${safeURL(data.sourceURL)}" target="_blank" rel="noopener noreferrer">Equibase source ↗</a>${data.refreshError?`<span class="stale">${esc(data.refreshError)}</span>`:''}`;
 const note=document.getElementById(kind+'-coverage-note');if(note)note.textContent=data.dailySnapshot?'Verified through '+statsDate(data.sourceCoverageThrough)+'. '+data.refreshSchedule+'. Win % = wins / starts. In the money % = wins, seconds and thirds / starts.':data.snapshot?'Last saved Equibase retrieval; exact race-day coverage is unverified. '+(data.refreshSchedule||'')+'. Win % = wins / starts. In the money % = wins, seconds and thirds / starts. Sorted by wins initially.':'Saved report coverage is shown above. Win % = wins / starts. In the money % = wins, seconds and thirds / starts. Sorted by wins initially.';
 const limit=document.getElementById(kind+'-limit').value;
 const display=limit==='all'?rows:rows.slice(0,Number(limit));
 document.getElementById(kind+'-count').textContent=`Showing ${display.length} of ${rows.length} matching source entries`;

 el.innerHTML=display.map((r,i)=>`<article class="standing-row"><div class="standing-name"><span>${String(i+1).padStart(2,'0')}</span><strong>${esc(r.name)}</strong></div><div class="standing-values"><div><span>Starts</span><strong>${r.starts}</strong></div><div><span>Wins</span><strong>${r.wins}</strong></div><div><span>Second</span><strong>${r.second}</strong></div><div><span>Third</span><strong>${r.third}</strong></div><div><span>Win %</span><strong>${r.winPct==null?'—':r.winPct.toFixed(1)+'%'}</strong></div><div><span>In the money %</span><strong>${r.itmPct==null?'—':r.itmPct.toFixed(1)+'%'}</strong></div><div><span>Total earnings</span><strong>${statsMoney(r.earnings)}</strong></div></div></article>`).join('')||'<p class="stats-note">No matching names.</p>';
}
function renderOwners(data){
 const el=document.getElementById('owners-body');
 if(data.error){el.innerHTML=freshnessBadge('unavailable')+' '+esc(data.error);return;}
 const maximum=Math.max(...data.rows.map(r=>r.owners));
 const verified=data.coverageVerified===true&&data.sourceCoverageThrough;
 const cutoff=verified?statsDate(data.sourceCoverageThrough):'coverage unverified';
 const count=v=>v==null?'—':v.toLocaleString('en-CA');
 const full=verified&&data.partialYear===2026&&data.sourceCoverageThrough==='2026-12-13';
 // The official race inventory includes starts that were declared no contest.
 const noContest=full&&data.actualCompletedRaceCount===1158&&data.officialWinningAwardCount===1157&&data.winningDeadHeatExtra===0;
 const reference=noContest?' The 1,158 charted races include one no-contest (Nov 20, race 3). The other 1,157 races had official results.':data.actualCompletedThrough&&data.actualCompletedRaceCount!=null?` Official charts cover ${count(data.actualCompletedRaceCount)} races through ${statsDate(data.actualCompletedThrough)}.`:'';
 el.innerHTML=`<div class="standings-meta">${freshnessBadge(verified?'cached':'older',verified?'Through '+cutoff:'Coverage unverified')}<strong>${data.dailySnapshot?'Website snapshot':'Report generated'} · ${esc(statsDate(data.generated))}</strong>${data.document?`<a href="${data.document}" target="_blank" rel="noopener noreferrer">${esc(data.documentLabel||'Scheduled owners PDF')} ↗</a>`:''}</div><p class="stats-note">Distinct owner names in Equibase’s Woodbine standings, including partnerships and stables. ${data.partialYear} ${full?'covers the full season':verified?'covers racing through '+esc(cutoff):'has an unverified cutoff'}. Owner win totals are not assumed to equal races run.${data.sourceFetchedAt?' Source retrieved '+esc(formatted(data.sourceFetchedAt))+'.':''}${esc(reference)}</p>${data.refreshError?`<p class="stats-note stale">${esc(data.refreshError)}</p>`:''}<p class="stats-note">${esc(data.refreshSchedule||'')}</p>${(data.warnings||[]).map(w=>`<p class="stats-note stale">${esc(w)}</p>`).join('')}<div class="owner-years">
 ${data.partialYear===2026?`<article class="owner-year season-preview">
 <div class="owner-heading"><h3>2027</h3><strong>— <small>owners</small></strong><span class="preview-tag">Preview</span></div>
 <p class="stats-note">Awaiting the first verified 2027 owner standings.</p>
 <div class="owner-counts">${['Races run','Winners (1+)','2+ wins','5+ wins','10+ wins'].map(label=>`<div><span>${label}</span><strong>—</strong></div>`).join('')}</div>
 </article>`:''}
 ${[...data.rows].sort((a,b)=>b.year-a.year).map(r=>`<article class="owner-year ${r.year===data.partialYear&&!full?'owner-partial':''}"><div class="owner-heading"><h3>${r.year}</h3><strong>${count(r.owners)} <small>owners</small></strong>${r.year===data.partialYear&&!full?`<span class="owner-period">Partial · ${verified?'through '+esc(cutoff):'cutoff unverified'}</span>`:'<span class="owner-period">Full season</span>'}</div><meter min="0" max="${maximum}" value="${r.owners}" aria-label="${r.year}: ${r.owners} owners${r.year===data.partialYear&&!full?', partial season':''}"></meter><div class="owner-counts">${[(noContest&&r.year===2026?['Official results',r.races-1]:[r.raceCountVerified?'Races run':'Owner wins',r.raceCountVerified?r.races:(r.ownerWinCount??r.races)]),['Winners (1+)',r.winners],['2+ wins',r.twoPlus],['5+ wins',r.fivePlus],['10+ wins',r.tenPlus]].map(([label,value])=>`<div><span>${label}</span><strong>${count(value)}</strong></div>`).join('')}</div></article>`).join('')}</div><p class="stats-note">Source: ${esc(data.source)}. Win tiers count owners with at least that many wins.</p>`;
}
async function loadStats(){try{statsData=await getJSON('/api/woodbine-stats');renderHandle(statsData.handle);renderOwners(statsData.owners);renderStandings('jockey');renderStandings('trainer');document.getElementById('stats-status').textContent='Latest validated data loaded. Standings and owners are checked after completed race days; source coverage and refresh problems are shown in each section.';}catch{document.querySelectorAll('.stats-panel').forEach(markCached);document.getElementById('stats-status').textContent='Could not refresh saved statistics. Retrying automatically.';}}
for(const kind of ['jockey','trainer']){document.getElementById(kind+'-search').addEventListener('input',()=>statsData&&renderStandings(kind));document.getElementById(kind+'-sort').addEventListener('change',()=>statsData&&renderStandings(kind));document.getElementById(kind+'-limit').addEventListener('change',()=>statsData&&renderStandings(kind));}
document.getElementById('stats-refresh').addEventListener('click',loadStats);
loadStats();setInterval(loadStats,60000);
