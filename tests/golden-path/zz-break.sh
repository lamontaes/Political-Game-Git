#!/usr/bin/env bash
# Throwaway: breaks the game one way and plays the old check and the new one beside each other.
set -u
name=$1; M=src/core2/modules
py(){ python3 - "$@" <<'P'
import sys
p,a,b=sys.argv[1:]; s=open(p).read(); assert s.count(a)==1,(s.count(a),a); open(p,'w').write(s.replace(a,b))
P
}
round='votes[id] = Math.round(votes[id]!);'
old=2618223ae9
case $name in
 none) word=r21;;
 votes-zeroed) word=r21; py $M/voting.ts '(named[id] ?? 0) + (counted[id] ?? 0) + (places[id] ?? 0)' '0';;
 votes-gone) word=r21; py $M/voting.ts '    namedVotes: named.votes,
    countedVotes: counted.votes,' '    namedVotes: {},
    countedVotes: {},'; py $M/voting.ts '    placeVotes,
    totals,' '    placeVotes: {},
    totals: Object.fromEntries(input.candidates.map((id) => [id, 0])),';;
 counted-lost) word=r21; py $M/voting.ts '  const { wider } = input;
  if (wider) recordPlaces' '  const { wider } = input;
  Object.keys(counted.votes).forEach((id) => delete (counted.votes as Record<string, number>)[id]);
  if (wider) recordPlaces';;
 places-lost) word=r26; py $M/voting.ts 'Object.entries(wider?.votes ?? {}).map(([id, n]) => [id, Math.round(n)])' 'Object.entries({} as Record<string, number>).map(([id, n]) => [id, Math.round(n)])';;
 places-no-rows) word=r26; old=a8ccb52f9d; py $M/voting.ts 'Object.entries(wider?.votes ?? {}).map(([id, n]) => [id, Math.round(n)])' 'Object.entries({} as Record<string, number>).map(([id, n]) => [id, Math.round(n)])'; py $M/voting.ts '  if (wider) recordPlaces(api, input.id, wider.places);' '';;
 primary-zeroed) word=r1; py $M/voting.ts "$round" 'votes[id] = 0;';;
 primary-emptied) word=r26; py $M/voting.ts "$round" 'delete votes[id];';;
 primary-party-lost) word=r26; py $M/voting.ts "$round" 'votes[id] = filings.find((f) => f.personId === id)?.party === filings.find((f) => f.personId === (api.state as CoreState).playerId)?.party ? 0 : Math.round(votes[id]!);';;
 primary-player-lost) word=r26; py $M/voting.ts '  api.emit({
    id: `primary-result:${contestId}`,' '  delete votes[(api.state as CoreState).playerId!];
  api.emit({
    id: `primary-result:${contestId}`,';;
 general-player-lost) word=r26; py $M/voting.ts '  const { wider } = input;
  if (wider) recordPlaces' '  for (const part of [named.votes, counted.votes, input.wider?.votes ?? {}]) delete (part as Record<string, number>)[(api.state as CoreState).playerId!];
  const { wider } = input;
  if (wider) recordPlaces';;
 filing) word=a; old=main; sed -i '2036s/if (unmet.length)/if (unmet.length || input.personId === api.state.playerId)/' $M/elections.ts;;
 count) word=a; old=main; sed -i '5104s/`result:/`result-lost:/' $M/voting.ts;;
 vote) word=a; old=main; sed -i '6427s/countVote(api, billId, options.anyDay === true)/billOf(api, billId)/' $M/legislature.ts;;
 sign) word=a; old=main; py $M/elections.ts '  if (personId === petition.personId) return false;
' '  if (personId === petition.personId || via) return false;
';;
 outings-refused) word=d; old=2fa78617a8; python3 - <<'P'
p="src/core2/campaign-day.ts"; s=open(p).read(); i=s.index("export function campaignDayChoices("); j=s.index("{\n",i)+2
open(p,"w").write(s[:j]+"  if (api) return [];\n"+s[j:])
P
 ;;
esac
git diff -- src; [ "$name" = none ] || [ -n "$(git diff --name-only -- src)" ] || { echo "BREAK NOT APPLIED"; exit 9; }
[ $old = main ] && old=origin/main
git show $old:tests/golden-path/path-check.ts > tests/golden-path/zz-old.ts
eval $(node --import tsx tests/golden-path/zz-draw.mjs $word)
for w in zz-old path-check; do (timeout 1500 node --import tsx tests/golden-path/$w.ts > /tmp/$w.log 2>&1; echo "RESULT $name $w exit $?" >> /tmp/$w.log)& done; wait
echo "===== OLD ($old)"; cat /tmp/zz-old.log; echo "===== NEW"; cat /tmp/path-check.log
