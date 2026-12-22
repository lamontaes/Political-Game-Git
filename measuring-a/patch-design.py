# Measurement-only: the design's columns. Run after patch-after.py; never committed.
import sys
root=sys.argv[1]
def sub(s,a,b,n=1):
    assert s.count(a)>=1,a; return s.replace(a,b,n)
p=root+'/src/core2/electorate.ts'; s=open(p).read()
# the outside places read each candidate's known share there
s=sub(s,"    const votes: Record<string, number> = {};\n    let placeCast = 0;\n","    const D = (globalThis as any).__M?.d && !primary ? ((globalThis as any).__M.d as string) : null;\n    const here = D && !place.inTown ? ((globalThis as any).__FIELD(D, field, place.id) as readonly CountedFieldEntry[]) : field;\n    const votes: Record<string, number> = {};\n    let placeCast = 0;\n")
s=sub(s,"    where.inTown = (place.inTown ?? false) || Boolean((globalThis as any).__M?.town);","    where.inTown = (place.inTown ?? false) || Boolean((globalThis as any).__M?.town) || Boolean(D);")
s=sub(s,"          appeal = countedAppeal(lean, field, where, scratch, weights);","          appeal = countedAppeal(lean, here, where, D ? undefined : scratch, weights);")
s=sub(s,"        const parts = shares(appeal);\n        for (const id of Object.keys(parts))\n          votes[id] = (votes[id] ?? 0) + share * parts[id]!;","        const parts = D === 'b' || D === 'e' ? splitByKnown(lean, here, where) : shares(appeal);\n        for (const id of Object.keys(parts))\n          votes[id] = (votes[id] ?? 0) + share * parts[id]!;")
s+='''
export function splitByKnown(lean: number, field: readonly CountedFieldEntry[], where: any): Record<string, number> {
  const out: Record<string, number> = {};
  const rule = countedShareRule(field);
  const walk = (i: number, p: number, seen: any[]): void => {
    if (!(p > 1e-9)) return;
    if (i === field.length) {
      const use = seen.length ? seen : field.map((e) => ({ ...e, recognition: 0, kp: 0, pull: 0 }));
      const parts = rule(countedAppeal(lean, use, where));
      for (const id of Object.keys(parts)) out[id] = (out[id] ?? 0) + p * parts[id]!;
      return;
    }
    const e = field[i] as any;
    const known = e.recognition as number, told = Math.min(known, e.kp ?? known);
    walk(i + 1, p * told, [...seen, { ...e, recognition: 1, kp: 1, ...(e.position !== undefined ? { pull: 1 } : {}) }]);
    walk(i + 1, p * (known - told), [...seen, { ...e, recognition: 1, kp: 0, ...(e.position !== undefined ? { pull: 0 } : {}) }]);
    walk(i + 1, p * (1 - known), e.side !== 0 ? [...seen, { ...e, recognition: 0, kp: 0 }] : seen);
  };
  walk(0, 1, []);
  return out;
}
'''
s=sub(s,"""    ? entry.recognition *
      (weights.countedRecognition +
        groupAgreement(lean, entry.platform, where.profile))""","""    ? entry.recognition * weights.countedRecognition + ((entry as any).kp ?? entry.recognition) *
        groupAgreement(lean, entry.platform, where.profile)""")
open(p,'w').write(s)
p=root+'/src/core2/modules/voting.ts'; s=open(p).read()
s=sub(s,"  const field = countedField(api, counting, filings);\n","  const field0 = countedField(api, counting, filings);\n  const D = (globalThis as any).__M?.d as string | undefined;\n  const field = D ? ((globalThis as any).__FIELD(D, field0, null) as typeof field0) : field0;\n")
s=sub(s,"      () => countedAppeal(lean, field, where),\n      shares,","      () => countedAppeal(lean, field, where),\n      D === 'b' || D === 'e' ? () => splitByKnown(lean, field, where) : shares,")
s=sub(s,"  groupEngagement,\n","  groupEngagement,\n  splitByKnown,\n")
# what happened to the counted who gave their word
s=sub(s,"    countedVoted += t.propensity * voter.weight;","    countedVoted += t.propensity * voter.weight;\n    if ((globalThis as any).__PROBE?.current) (globalThis as any).__PROBE.voter?.({ id: voter.id, weight: voter.weight, propensity: t.propensity, pledges, division, appeal, lean });")
open(p,'w').write(s)
