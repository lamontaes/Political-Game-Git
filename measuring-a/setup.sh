cd /tmp/claude-0/s/589037598295/scratchpad/main && git checkout -q -f --detach claude/district-count-whole-town
python3 ../measure/patch-after.py $PWD && python3 ../measure/patch-design.py $PWD && python3 - <<'P'
p='src/core2/modules/voting.ts'; s=open(p).read()
s+='''
export const __named = (api: CoreAPI) => townAdults(api);
export const __countedAdults = (api: CoreAPI) => countedAdultsToday(api);
export const __raceAdults = (api: CoreAPI, c: ContestRow) => basePlaces(api, c).places.reduce((n, p) => n + p.eligible, 0);
export const __homePlace = (api: CoreAPI, c: ContestRow) => basePlaces(api, c).home;
'''
a='if (row && (row.endsAt === undefined || row.endsAt > state.date))'
assert a in s
s=s.replace(a,'if (row && ((globalThis as any).process.env.OLDJOBS || row.endsAt === undefined || row.endsAt > state.date))')
open(p,'w').write(s)
p='src/core2/modules/campaigns.ts'; s=open(p).read()
a="  const fill = countedToFill(\n    api,\n    campaign,\n    opened.map"
assert a in s
s=s.replace(a,"  { const G = globalThis as any; const o = (G.__OPENS ??= {}); const r = (o[campaign.filingId] ??= { opens: 0, knocks: 0, own: 0, hours: 0, asked: 0 }); r.opens += opened.length; r.knocks += doors; r.hours += hours; if (canvasserId === campaign.candidateId) r.own += opened.length; if (!petitionAsksAtDoors(api, walk.filingId)) r.asked += opened.length; }\n"+a,1)
s=s.replace("  const cause: CauseRow = {\n    id: `cause:${voterId}:${campaign.candidateId}:","  { const G = globalThis as any; const o = ((G.__ACTS ??= {})[campaign.filingId] ??= {}); o[act] = (o[act] ?? 0) + 1; }\n  const cause: CauseRow = {\n    id: `cause:${voterId}:${campaign.candidateId}:",1)
assert "__ACTS" in s
open(p,'w').write(s)
p='src/core2/modules/press.ts'; s=open(p).read(); s=s.replace("function signalPeople(","export function signalPeople(",1); open(p,'w').write(s)
P
