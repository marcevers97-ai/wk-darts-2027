const $=s=>document.querySelector(s), main=$('#main'), nav=$('#nav');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rounds=['Eerste ronde','Tweede ronde','Derde ronde','Achtste finales','Kwartfinales','Halve finales','Finale'];
let resultDays={}, playerQuery='', payment={},db,user,profile,t,players=[],matches=[],stats={},scores=[],entries=[],bonuses=[],picks={},bonus={},page='Home',dirty=false;
const name=id=>players.find(p=>p.id===Number(id))?.name||'Nog onbekend';
const check=r=>{if(r.error)throw Error(r.error.message);return r.data};
async function allEntries(){let out=[];for(let i=0;;i+=500){const batch=check(await db.from('predictions').select('*').order('id').range(i,i+499));out.push(...batch);if(batch.length<500)return {data:out};}}
function err(e){alert(e.message||e)}
async function loadBase(){if(!user){const v=check(await db.rpc('pool_public_snapshot'));if(!v)throw Error('Toernooi niet gevonden');({t,players,matches,stats,scores,entries,payment}=v);profile=null;bonuses=v.bonuses||[]
    ;picks={};bonus={};return;}profile=check(await db.from('profiles').select('*').eq('id',user.id).single());t=check(await db.from('tournaments').select('*').eq('year',2027).single());[players,matches,stats,scores,entries,bonuses]=await Promise.all([db.from('players').select('*').eq('tournament_id',t.id),db.from('matches').select('*').eq('tournament_id',t.id).order('round_number').order('match_number'),db.from('tournament_stats').select('*').eq('tournament_id',t.id).single(),db.from('leaderboard').select('*').eq('tournament_id',t.id).order('position'),allEntries(),db.from('bonus_predictions').select('*').eq('tournament_id',t.id)].map(async p=>check(await p)));payment=check(await db.rpc('pool_payment_overview'));if(t.deadline&&Date.parse(t.deadline)<=Date.now()){const pub=check(await db.rpc('pool_public_snapshot'));entries=[...entries.filter(x=>x.user_id===user.id),...pub.entries.filter(x=>x.user_id!==user.id)];}if(!dirty){picks=Object.fromEntries(entries.filter(x=>x.user_id===user.id).map(x=>[x.match_id,x.predicted_winner_id]));bonus=bonuses.find(x=>x.user_id===user.id)||{};} }
async function load(){await loadBase();const r=await db.from('pool_result_days').select('match_id,played_on').eq('tournament_id',t.id);resultDays=r.error?null:Object.fromEntries(r.data.map(x=>[x.match_id,x.played_on]));}
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const closed=()=>t.deadline&&Date.parse(t.deadline)<=Date.now();
function predictionSets(){const valid=new Map(matches.map(m=>[String(m.id),m]));const groups=new Map();for(const e of entries){const m=valid.get(String(e.match_id));if(!m)continue;const u=String(e.user_id);if(!groups.has(u))groups.set(u,new Map());groups.get(u).set(String(m.id),`${m.round_number}:${e.predicted_winner_id}`);}return new Map([...groups].filter(([u,g])=>g.size===127).map(([u,g])=>[u,new Set(g.values())]));}
function dayScore(u){if(!closed()||!resultDays)return '–';const set=predictionSets().get(String(u));if(!set)return '+0';const keys=new Set(matches.filter(m=>m.completed&&resultDays[m.id]===today()).map(m=>`${m.round_number}:${m.winner_id}`));return '+'+[...keys].filter(k=>set.has(k)).length;}
function pct(id,r,sets){if(!id||!closed()||!sets.size)return '';const n=[...sets.values()].filter(g=>g.has(`${r}:${id}`)).length;return `<span class="pct" style="--pct:${Math.round(n/sets.size*100)}%" title="${n} van ${sets.size} volledige voorspellingen">${Math.round(n/sets.size*100)}%</span>`;}
function playerSearch(){return `<div class="panel searchpanel"><label for="playersearch">Zoek een darter</label><input id="playersearch" type="search" placeholder="Typ een naam…" value="${esc(playerQuery)}"><div id="playerresults"></div></div><div id="actualbracket">${bracket(null,false)}</div>`;}
function bindSearch(){const input=$('#playersearch');function update(){playerQuery=input.value;const q=playerQuery.trim().toLowerCase();const found=q?players.filter(p=>p.name.toLowerCase().includes(q)):[];$('#playerresults').innerHTML=found.map(p=>{const ms=matches.filter(m=>[m.player1_id,m.player2_id].some(id=>String(id)===String(p.id)));return `<div class="playerpath"><strong>${esc(p.name)}</strong>${ms.map(m=>`<div>${rounds[m.round_number-1]} · ${esc(name(String(m.player1_id)===String(p.id)?m.player2_id:m.player1_id))} · ${m.completed?(String(m.winner_id)===String(p.id)?'Gewonnen':'Verloren'):'Nog te spelen'}</div>`).join('')||'<div>Nog geen wedstrijd bekend</div>'}</div>`}).join('')||(q?'<p>Geen speler gevonden.</p>':'');const ids=new Set(found.map(p=>String(p.id)));$('#actualbracket').querySelectorAll('.match').forEach(el=>{el.classList.toggle('highlight',!!q&&[...el.querySelectorAll('[data-player]')].some(b=>ids.has(b.dataset.player)));});}input.oninput=update;update();}
const open=()=>t.status==='open'&&t.deadline&&Date.parse(t.deadline)>Date.now();
function login(){main.innerHTML='<div class="panel"><h2>Inloggen</h2><p>Welkom bij de vriendenpoule.</p><form id="login"><label>E-mailadres <input type="email" required id="email"></label><label>Wachtwoord <input type="password" required id="pw"></label><button>Inloggen</button></form><button id="register">Account aanmaken</button></div>';$('#register').onclick=register;$('#login').onsubmit=async e=>{e.preventDefault();try{check(await db.auth.signInWithPassword({email:$('#email').value,password:$('#pw').value}));await start()}catch(e){err(e)}};}
function register(){main.innerHTML=`<div class="panel"><h2>Account aanmaken</h2><form id="signup"><label>Naam <input id="regname" required maxlength="80"></label><label>E-mailadres <input id="regemail" type="email" required></label><label>Wachtwoord <input id="regpw" type="password" minlength="8" required></label><label>Herhaal wachtwoord <input id="regpw2" type="password" minlength="8" required></label><button>Account aanmaken</button></form><button id="backlogin">Terug naar inloggen</button></div>`;$('#backlogin').onclick=login;$('#signup').onsubmit=async e=>{e.preventDefault();const btn=e.target.querySelector('button');btn.disabled=true;try{const password=$('#regpw').value;if(password!==$('#regpw2').value)throw Error('Wachtwoorden komen niet overeen');const display_name=$('#regname').value.trim();if(!display_name)throw Error('Vul je naam in');const r=await db.auth.signUp({email:$('#regemail').value.trim(),password,options:{data:{display_name},emailRedirectTo:location.origin+location.pathname}});if(r.error)throw Error(r.error.message.includes('Database error')?'Registratie mislukt. Vraag de beheerder om hulp.':r.error.message);if(r.data.session){await start()}else{alert('Controleer je e-mail voor de bevestigingslink. Als je al een account hebt, log dan in.');login()}}catch(e){err(e)}finally{btn.disabled=false}};}
async function start(){const session=check(await db.auth.getSession());user=session.session?.user||null;await load();if(!user){$('#identity').innerHTML='<button id="signin">Inloggen / registreren</button>';$('#signin').onclick=login;render();return;}if(!profile)throw Error('Profiel niet gevonden');$('#identity').innerHTML=esc(profile.display_name)+' · <button id="logout">Uitloggen</button>';$('#logout').onclick=async()=>{await db.auth.signOut();location.reload()};render();}
function render(){const pages=['Home','Mijn bracket','WK-bracket','Ranglijst','Spelregels',...(profile?.is_admin?['Beheer']:[])];nav.innerHTML=pages.map(p=>`<button class="${page===p?'active':''}" data-page="${p}">${({Home:"⌂","Mijn bracket":"✓","WK-bracket":"⌘",Ranglijst:"▥",Spelregels:"ⓘ",Beheer:"⚙"})[p]||""} ${p}</button>`).join('')+'<button id="refresh">↻ Vernieuwen</button>';nav.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{page=b.dataset.page;render()});$('#refresh').onclick=async()=>{try{await load();render()}catch(e){err(e)}};main.innerHTML=`<h2>${page}</h2>`;if(page==='Home'){main.innerHTML+=paymentPanel();main.innerHTML+=`<div class="tiles"><div class="panel stat-progress"><span class="stat-icon" aria-hidden="true">◉</span>Wedstrijden afgerond<div class="big">${matches.filter(m=>m.completed).length}/127</div><progress max="127" value="${matches.filter(m=>m.completed).length}" aria-label="Voortgang WK"></progress></div><div class="panel mobile-hide-180"><span class="stat-icon" aria-hidden="true">↗</span>180'ers<div class="big">${stats.total_180s}</div></div><div class="panel"><span class="stat-icon" aria-hidden="true">✦</span>9-darters<div class="big">${stats.total_nine_darters}</div></div></div><p>Inschrijving: ${open()?'geopend':'gesloten'} · Deadline: ${t.deadline?esc(new Date(t.deadline).toLocaleString('nl-NL')):'nog niet ingesteld'}</p>`+ranking();}if(page==='Ranglijst')main.innerHTML+=ranking();if(!user&&['Mijn bracket','Bonusvragen','Beheer'].includes(page)){login();return;}if(page==='Mijn bracket'){main.innerHTML+=bracket(picks,true);savePanel();bindPicks();}if(page==='WK-bracket'){main.innerHTML+=playerSearch();bindSearch();}if(page==='Bonusvragen'){main.innerHTML+='<p>Exact aantal 9-darters: 5 punten. 180’ers: kleinste afwijking bij gelijke punten.</p>';savePanel();}if(page==='Vrienden'&&(!t.deadline||Date.parse(t.deadline)>Date.now())){main.innerHTML+='<p>Voorspellingen worden zichtbaar na de deadline.</p>';return;}if(page==='Vrienden'){main.innerHTML+=scores.map(s=>`<button data-friend="${esc(s.user_id)}">${esc(s.display_name)}</button>`).join(' ')+'<div id="friend"></div>';main.querySelectorAll('[data-friend]').forEach(b=>b.onclick=()=>{$('#friend').innerHTML=bracket(Object.fromEntries(entries.filter(x=>x.user_id===b.dataset.friend).map(x=>[x.match_id,x.predicted_winner_id])),false)});}if(page==='Spelregels')main.innerHTML+='<div class="panel">Elke correct voorspelde winnaar per ronde: 1 punt (127 maximaal). Exact aantal 9-darters: 5 punten. Bij gelijke eindscore wint de kleinste absolute afwijking van het aantal 180’ers. Bij gelijke afwijking blijft de plaats gedeeld. Voorspellingen sluiten bij de deadline. Bonus en schifting tellen pas na afloop.</div>';if(page==='Beheer'&&profile?.is_admin){admin();paymentAdmin();}main.querySelectorAll('[data-view-friend]').forEach(b=>b.onclick=()=>{if(!closed())return;const u=b.dataset.viewFriend;let el=$('#ranking-friend');if(!el){el=document.createElement('section');el.id='ranking-friend';el.className='panel';main.append(el);}el.innerHTML='<h3>Voorspelling van '+esc(scores.find(x=>String(x.user_id)===u)?.display_name)+'</h3>'+bracket(Object.fromEntries(entries.filter(x=>String(x.user_id)===u).map(x=>[x.match_id,x.predicted_winner_id])),false);el.scrollIntoView({block:'start'});});}
function paymentPanel(){return `<div class="panel prize"><small>ACTUELE PRIJZENPOT</small><div class="big">${(payment.paid*5).toLocaleString('nl-NL',{style:'currency',currency:'EUR'})}</div><p>De winnaar krijgt de volledige prijzenpot.</p><div class="tiles"><div>Geregistreerd: ${payment.registered}</div><div>Betaald: ${payment.paid}</div><div>Inleg: € 5,00</div></div>${!user?'<p>Log in om je deelname en betaalstatus te bekijken.</p>':profile?.is_admin?'':`<p>Jouw status: <strong>${payment.mine_paid?'Betaald':payment.mine_approved?'Goedgekeurd – nog niet betaald':'In afwachting van goedkeuring'}</strong></p>${payment.mine_approved&&!payment.mine_paid&&payment.url?`<a class="paylink" href="${esc(payment.url)}" target="_blank" rel="noopener noreferrer">Betaal € 5,00 via Rabobank</a><p class="muted">De beheerder bevestigt je betaling handmatig.</p>`:''}`}</div>`;}
function paymentAdmin() {
    const panel = document.createElement('div');
    panel.className = 'panel';

    panel.innerHTML = `
        <h3>Deelnemers & betalingen</h3>
        <p>Ontvangen: € ${payment.paid * 5} · Goedgekeurd: ${payment.approved}</p>

        <form id="paysettings">
            <label>Rabobank-betaallink
                <input type="url" id="payurl" required value="${esc(payment.url)}">
            </label>
            <button>Link opslaan</button>
        </form>

        <div class="scroll">
            <table>
                <thead>
                    <tr>
                        <th>Naam</th>
                        <th>Goedgekeurd</th>
                        <th>Betaald</th>
                        <th>Acties</th>
                    </tr>
                </thead>
                <tbody>
                    ${payment.members.map(m => `
                        <tr data-member="${esc(m.id)}">
                            <td>${esc(m.name)}</td>
                            <td>
                                <input aria-label="Goedgekeurd"
                                    type="checkbox" class="approve"
                                    ${m.approved ? 'checked' : ''}>
                            </td>
                            <td>
                                <input aria-label="Betaald"
                                    type="checkbox" class="paid"
                                    ${m.paid ? 'checked' : ''}>
                            </td>
                            <td>
                                <button class="savepay">Opslaan</button>
                                <button class="deletepay"
                                    style="background:#b91c1c;color:white;margin:4px">
                                    Verwijderen
                                </button>
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>`;

    main.insertBefore(panel, main.children[1] || null);

    const run = async f => {
        try {
            check(await f());
            await load();
            render();
        } catch(e) {
            err(e);
        }
    };

    $('#paysettings').onsubmit = e => {
        e.preventDefault();
        run(() => db.rpc('pool_set_payment_url', {
            new_url: $('#payurl').value
        }));
    };

    panel.querySelectorAll('[data-member]').forEach(r => {
        const a = r.querySelector('.approve');
        const p = r.querySelector('.paid');

        a.onchange = () => {
            if (!a.checked) p.checked = false;
        };

        p.onchange = () => {
            if (p.checked) a.checked = true;
        };

        r.querySelector('.savepay').onclick = () =>
            run(() => db.rpc('pool_set_payment', {
                member_id: r.dataset.member,
                approved_value: a.checked,
                paid_value: p.checked
            }));

        r.querySelector('.deletepay').onclick = () => {
            const member = payment.members.find(
                m => String(m.id) === r.dataset.member
            );

            if (!member) return;

            const confirmed = confirm(
                'Weet je zeker dat je ' + member.name +
                ' definitief wilt verwijderen?\n\n' +
                'Alle voorspellingen, bonusvragen en ' +
                'betalingsregistraties worden verwijderd.' +
                (member.paid
                    ? '\n\nLET OP: Deze deelnemer heeft betaald!'
                    : '')
            );

            if (!confirmed) return;

            run(() => db.rpc('pool_delete_member', {
                member_id: r.dataset.member
            }));
        };
    });
}function podium(){if(!closed()||!scores.length)return '';const top=scores.slice(0,3);return '<section class="podium-section"><h3>Top van de ranglijst</h3><div class="podium">'+top.map((s,i)=>`<article class="podium-place place-${i+1}"><span class="medal" aria-hidden="true">${['🏆','🥈','🥉'][i]}</span><small>PLAATS ${esc(s.position)}</small><strong>${esc(s.display_name)}</strong><b>${esc(s.total_points)}</b><span>punten</span></article>`).join('')+'</div></section>';}
function ranking(){
    const nine = stats.total_nine_darters ?? 0;
    const one80 = stats.total_180s ?? 0;

    const predictions = new Map(
        bonuses.map(b => [String(b.user_id), b])
    );

    return podium() +
    '<div class="scroll"><table><thead><tr>' +
    '<th>#</th><th>Naam</th><th>Bracket</th>' +
    '<th>9-darters</th><th>180-ers</th>' +
    '<th>Vandaag</th><th>Totaal</th><th>Afwijking 180</th>' +
    '</tr></thead><tbody>' +

    scores.map(s => {
        const prediction = predictions.get(String(s.user_id));
        const predictedNine = prediction?.predicted_nine_darters;
        const predicted180 = prediction?.predicted_180s;

        return `<tr>
            <td>${s.position}</td>
            <td>${closed()
                ? `<button class="friend-link" data-view-friend="${esc(s.user_id)}">${esc(s.display_name)}</button>`
                : esc(s.display_name)}
            </td>
            <td>${s.bracket_points}</td>
            <td title="Werkelijk gegooid / voorspeld">
                ${nine}/${predictedNine ?? '–'}
            </td>
            <td title="Werkelijk gegooid / voorspeld">
                ${one80}/${predicted180 ?? '–'}
            </td>
            <td class="daypoints">${dayScore(s.user_id)}</td>
            <td class="totalpoints">${s.total_points}</td>
            <td>${s.deviation_180s ?? '–'}</td>
        </tr>`;
    }).join('') +

    '</tbody></table></div>';
}function candidates(m,p){if(!p||m.round_number===1)return [m.player1_id,m.player2_id];return [1,2].map(slot=>p[matches.find(x=>x.next_match_id===m.id&&x.next_slot===slot)?.id]);}
function bracket(p,edit){const sets=!p?predictionSets():new Map();if(!matches.length)return '<p>De loting is nog niet ingevoerd.</p>';return '<div class="bracket">'+rounds.map((r,i)=>`<section class="round"><h3>${r}</h3>`+matches.filter(m=>m.round_number===i+1).map(m=>{const selected=p?p[m.id]:m.winner_id;return `<div class="match"><small>Wedstrijd ${m.match_number}${!p&&m.completed?' · Afgerond':''}</small>`+candidates(m,p).map(id=>{const correct=matches.some(x=>x.round_number===m.round_number&&x.completed&&x.winner_id===id);const eliminated=matches.some(x=>x.round_number<=m.round_number&&x.completed&&[x.player1_id,x.player2_id].includes(id)&&x.winner_id!==id);return `<button ${edit&&open()&&id?'':'disabled'} data-match="${m.id}" data-player="${id||''}" class="${id&&id===selected?(correct?'correct':eliminated?'wrong':'selected'):''}">${esc(name(id))}${!p?pct(id,m.round_number,sets):''}</button>`}).join('')+'</div>'}).join('')+'</section>').join('')+'</div>'}
function bindPicks(){main.querySelectorAll('[data-match]').forEach(b=>b.onclick=()=>{dirty=true;picks[b.dataset.match]=Number(b.dataset.player);for(const m of matches){if(picks[m.id]&&!candidates(m,picks).includes(picks[m.id]))delete picks[m.id]}render()})}
function savePanel(){main.innerHTML+=`<div class="panel sticky"><form id="entry"><label>180'ers <input id="n180" type="number" min="0" max="2147483647" required value="${bonus.predicted_180s??''}" ${open()?'':'disabled'}></label><label>9-darters <input id="n9" type="number" min="0" max="2147483647" required value="${bonus.predicted_nine_darters??''}" ${open()?'':'disabled'}></label><p>${matches.filter(m=>picks[m.id]).length}/127 voorspeld</p><button ${open()?'':'disabled'}>Volledige voorspelling opslaan</button></form></div>`;for(const [id,k] of [['n180','predicted_180s'],['n9','predicted_nine_darters']])$('#'+id).oninput=e=>{dirty=true;bonus[k]=e.target.value};$('#entry').onsubmit=async e=>{e.preventDefault();try{check(await db.rpc('save_entry',{tid:t.id,picks,n180:Number($('#n180').value),n9:Number($('#n9').value)}));dirty=false;await load();render();alert('Voorspelling opgeslagen')}catch(e){err(e)}};}

const scheduleDays=["Cullen|Hopp|Littler|de Graaf", "Williams|Menzies|Rydz|Nijman|Kuivenhoven|Zonneveld|Wade|Clemens", "White|Scutt|Gilding|Dobey|Razma|Wenig|Gian van Veen|Anderson", "Huybrechts|Cross|Ross Smith|Michael Smith", "Hood|Gurney|Soutar|Searle|Reyes|Hurrell|Clayton|Heta", "Bialecki|Owen|Doets|Rock|Sedlacek|van Barneveld|Humphries|Springer", "Suljovic|Edhouse|van Duijvenbode|Bunting|Brooks|Wattimena|Price|Evans", "Dolan|Joyce|Wright|Schindler|Mansell|Barry|van Gerwen|O’Connor", "Veenstra|Chisnall|Ratajski|Noppert|De Decker|Pietreczko|Aspinall|Woodhouse"];
const normAdmin=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
let adminDate=today(),adminQuery='',adminPending=false;
function planned(m){if(m.round_number!==1)return null;const ns=[name(m.player1_id),name(m.player2_id)].map(normAdmin);for(let d=0;d<scheduleDays.length;d++){const i=scheduleDays[d].split('|').findIndex(n=>ns.some(x=>x.endsWith(normAdmin(n))));if(i>=0)return {date:'2026-12-'+(11+d),order:i,session:(d===0||d===3||i>=4)?'Avond':'Middag'};}return null;}
function resultPanel(action){const panel=$('#results-panel');panel.innerHTML=`<h3>Uitslagen invoeren</h3><div class="adminfilters"><label>Wedstrijdprogramma <select id="admin-date"><option value="all">Alle wedstrijden</option>${scheduleDays.map((_,i)=>`<option value="2026-12-${11+i}">${11+i} december</option>`).join('')}<option value="unknown">Datum nog onbekend</option></select></label><label>Zoek speler (alle dagen) <input type="search" id="admin-search" placeholder="Bijv. Littler" value="${esc(adminQuery)}"></label><label><input type="checkbox" id="admin-pending" ${adminPending?'checked':''}> Alleen openstaande wedstrijden</label></div><div id="admin-list"></div>`;
const date=$('#admin-date');if(![...date.options].some(o=>o.value===adminDate))adminDate='all';date.value=adminDate;
function draw(){const q=normAdmin(adminQuery);const list=matches.filter(m=>m.player1_id&&m.player2_id).filter(m=>!adminPending||!m.completed).filter(m=>q?[m.player1_id,m.player2_id].some(id=>normAdmin(name(id)).includes(q)):adminDate==='all'||(adminDate==='unknown'?!planned(m)&&!resultDays?.[m.id]:(planned(m)?.date||resultDays?.[m.id])===adminDate)).sort((a,b)=>(planned(a)?.date||resultDays?.[a.id]||'9999').localeCompare(planned(b)?.date||resultDays?.[b.id]||'9999')||(planned(a)?.order??a.match_number)-(planned(b)?.order??b.match_number));
$('#admin-list').innerHTML=`<p>${list.length} wedstrijden · ${list.filter(m=>m.completed).length} afgerond</p>`+list.map(m=>`<div class="match adminmatch"><small>${esc(planned(m)?.date||resultDays?.[m.id]||'Datum onbekend')} · ${esc(planned(m)?.session||rounds[m.round_number-1])} · ${m.completed?'Afgerond':'Open'}</small><strong>${esc(name(m.player1_id))} – ${esc(name(m.player2_id))}</strong><label>Winnaar <select id="win${m.id}"><option value="">Geen winnaar</option>${[m.player1_id,m.player2_id].map(id=>`<option value="${id}" ${String(m.winner_id)===String(id)?'selected':''}>${esc(name(id))}</option>`).join('')}</select></label><label>Speeldatum <input type="date" id="day${m.id}" value="${esc(resultDays?.[m.id]||planned(m)?.date||today())}"></label><button data-result="${m.id}">Opslaan</button></div>`).join('');
$('#admin-list').querySelectorAll('[data-result]').forEach(b=>b.onclick=()=>action(async()=>{const id=Number(b.dataset.result),v=$('#win'+id).value,day=$('#day'+id).value;if(v&&!day)throw Error('Kies een speeldatum');check(await db.from('matches').update({winner_id:v?Number(v):null,completed:!!v,...(resultDays!==null?{played_on:v?day:null}:{})}).eq('id',id))}));}
date.onchange=()=>{adminDate=date.value;adminQuery='';$('#admin-search').value='';draw()};$('#admin-search').oninput=e=>{adminQuery=e.target.value;draw()};$('#admin-pending').onchange=e=>{adminPending=e.target.checked;draw()};draw();}

function admin(){main.innerHTML+=`<div class="panel"><h3>Loting</h3><p>128 namen, één per regel, in officiële bracketvolgorde: regels 1 en 2 spelen tegen elkaar, enzovoort.</p><textarea id="draw" ${matches.length?'disabled':''}></textarea><button id="import" ${matches.length?'disabled':''}>Importeren</button></div><div class="panel"><h3>Toernooi</h3><form id="settings"><label>Deadline (lokale tijd) <input id="deadline" type="datetime-local" required></label><label>Status <select id="status">${['draft','open','active','finished'].map(s=>`<option ${t.status===s?'selected':''}>${s}</option>`).join('')}</select></label><button>Opslaan</button></form></div><div class="panel"><h3>Statistieken</h3><form id="stats"><label>180'ers <input id="actual180" type="number" min="0" required value="${stats.total_180s}"></label><label>9-darters <input id="actual9" type="number" min="0" required value="${stats.total_nine_darters}"></label><button>Opslaan</button></form></div><div class="panel" id="results-panel"></div>`;if(t.deadline){const d=new Date(t.deadline);$('#deadline').value=new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}const action=async f=>{try{await f();await load();render();alert('Opgeslagen')}catch(e){err(e)}};$('#import').onclick=()=>action(async()=>check(await db.rpc('import_draw',{tid:t.id,names:$('#draw').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)})));$('#settings').onsubmit=e=>{e.preventDefault();action(async()=>{if($('#status').value==='finished'&&matches.filter(m=>m.completed).length!==127)throw Error('Nog niet alle wedstrijden afgerond');if($('#status').value==='open'&&matches.length!==127)throw Error('Importeer eerst de loting');check(await db.from('tournaments').update({deadline:new Date($('#deadline').value).toISOString(),status:$('#status').value}).eq('id',t.id))})};$('#stats').onsubmit=e=>{e.preventDefault();action(async()=>check(await db.from('tournament_stats').update({total_180s:Number($('#actual180').value),total_nine_darters:Number($('#actual9').value),updated_at:new Date().toISOString()}).eq('tournament_id',t.id)))};resultPanel(action);main.prepend($('#results-panel'));}
(async()=>{try{if(CONFIG.url.includes('JOUW-')){main.innerHTML='<p>Configureer eerst config.js met je Supabase URL en publieke sleutel.</p>';return}db=supabase.createClient(CONFIG.url,CONFIG.key);await start();}catch(e){main.textContent=e.message}})();
