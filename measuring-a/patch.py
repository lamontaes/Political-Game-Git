# Measurement-only edits to the count; never committed.
import sys
root=sys.argv[1]
p=root+'/src/core2/electorate.ts'; s=open(p).read()
def sub(s,a,b,n=1):
    assert s.count(a)>=1,(a,s.count(a)); return s.replace(a,b,n)
# town line: outside places read the town's recognition, scandal and endorsements
s=sub(s,"    where.inTown = place.inTown ?? false;\n","    where.inTown = (place.inTown ?? false) || Boolean((globalThis as any).__M?.town);\n")
s=sub(s,"        where.incumbentLean = voter.incumbentLean;\n        // The place's voters hold","        where.incumbentLean = voter.incumbentLean;\n        if ((globalThis as any).__M?.town) (where as any).endorsed = countedEndorsed(lean, field, undefined);\n        // The place's voters hold")
# whole record to the first: divide by appeal instead
s=sub(s,"  if (partyLabelled(field)) {\n    // stopgapId","  if (partyLabelled(field) && !(globalThis as any).__M?.whole) {\n    // stopgapId")
# each record's people spread over its own stretch of the order, each point to its first place
s=sub(s,"        const parts = shares(appeal);\n        for (const id of Object.keys(parts))\n          votes[id] = (votes[id] ?? 0) + share * parts[id]!;","""        if ((globalThis as any).__M?.stretch && !place.inTown && !primary) {
          const N = 21;
          for (let q = 0; q < N; q += 1) {
            const off = ((2 * q + 1) / N - 1) * halfStretch;
            const l = Math.max(-1, Math.min(1, 2 * (right - voter.rank - off)));
            const e = where.endorsed;
            if ((globalThis as any).__M?.town) (where as any).endorsed = countedEndorsed(l, field, undefined);
            const first = countedChoice(countedAppeal(l, field, where, {}, weights));
            (where as any).endorsed = e;
            if (first) votes[first] = (votes[first] ?? 0) + share / N;
          }
          continue;
        }
        const parts = shares(appeal);
        for (const id of Object.keys(parts))
          votes[id] = (votes[id] ?? 0) + share * parts[id]!;""")
open(p,'w').write(s)
p=root+'/src/core2/modules/voting.ts'; s=open(p).read()
s=sub(s,"  const key = `${api.state.date}|${contest.id}|${field.map((f) => f.id).join(\",\")}`;\n  const hit = byKey.get(key);\n  if (hit) return hit;\n  const named = townAdults(api);","  const key = `${JSON.stringify((globalThis as any).__M ?? {})}${api.state.date}|${contest.id}|${field.map((f) => f.id).join(\",\")}`;\n  const hit = byKey.get(key);\n  if (hit) return hit;\n  const named = townAdults(api);")
s=sub(s,"      side: partySide(facts.party) * partyStrength(api.state, facts.party),\n","      side: partySide(facts.party) * partyStrength(api.state, facts.party),\n      ...((globalThis as any).__M?.side && partySide(facts.party) === 0 && api.state.people.get(f.personId) ? { position: voterLean(api, api.state.people.get(f.personId)!) } : {}),\n")
s=sub(s,"export function holdElection(api: CoreAPI, contestId: string): ResultRow {\n","""export function holdElection(api: CoreAPI, contestId: string): ResultRow {
  const G = globalThis as any;
  if (G.__PROBE && G.__PROBE.contestId === contestId && !G.__PROBE.busy) {
    G.__PROBE.busy = true;
    for (const M of G.__PROBE.settings) {
      G.__M = M;
      G.__PROBE.current = M;
      try { holdElection(api, contestId); } catch (e) { if (e !== G.__PROBE) throw e; }
    }
    G.__M = undefined;
    G.__PROBE.current = null;
    G.__PROBE.done?.();
  }
""")
s=sub(s,"  const takesOffice = termStartsOn(api, contest);\n  const result = keepCount(api, {\n    id: contestId,","""  if ((globalThis as any).__PROBE?.current) {
    (globalThis as any).__PROBE.out({ M: (globalThis as any).__PROBE.current, named: namedVotes, namedVoted: voted, namedN: named.length, counted: countedVotes, countedEligible, wider, field, filings });
    throw (globalThis as any).__PROBE;
  }
  const takesOffice = termStartsOn(api, contest);
  const result = keepCount(api, {
    id: contestId,""")
s=sub(s,"  const key = `${api.state.date}|${date}|${extraCost}`;\n  const hit = byKey.get(key);","  const key = `${(globalThis as any).__M?.sample ? 'all|' : ''}${api.state.date}|${date}|${extraCost}`;\n  const hit = byKey.get(key);")
s=sub(s,"  }[] = counted.length\n    ? counted\n","  }[] = counted.length\n    ? ((globalThis as any).__M?.sample ? [...counted, ...townAdults(api).filter((p) => !barredFromVoting(api, p.id))] : counted)\n")
s=sub(s,"current, named: namedVotes,","current, sample: electorateSample(api, contest.electionDate, cycleCost).length, named: namedVotes,")
open(p,'w').write(s)
