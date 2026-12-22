import json,collections,sys
d=json.load(open(sys.argv[1])); me=d['me']
c=[r for t,r in d['counted'] if r][0][0]; fld=[f['id'] for f in c['field']]
bal={b['voterId']:b for b in d['ballots']}; ix={v:i for i,v in enumerate(c['voterIds'])}
chs=lambda b: b.get('choices') or ([b['choice']] if b['choice'] else [])
seat={p:cc.split(':')[-2] for cc,f in d['filings'] for p,_ in f}
race={cc for cc,_ in d['filings']}
R=d['result']; T=R['totals']; tot=sum(T.values())
print('votes',tot,'ballots',R['electorate'],'per ballot',round(tot/R['electorate'],2),'counted scale',round(R['countedEligible']/sum(c['weight']),3))
n=range(len(ix)); print('counted: pledged',sum(1 for k in n if c['pledges'][k]),'turnout',round(sum(c['voted'][k] for k in n if c['pledges'][k])),'of all',round(sum(c['voted'])))
for i in fld:
    j=fld.index(i); y=[p[0] for p in d['everyPledge'] if p[2]==i and p[1] in race]; g=collections.Counter()
    cv=0
    for v in y:
        if v in bal: b=bal[v]; g['n:'+('home' if not b['voted'] else 'for' if i in chs(b) else 'other')]+=1
        elif v in ix:
            k=ix[v]; ok=c['split'][k][j]>=.999; g['c:'+('for' if ok else 'not')]+=1; cv+=c['voted'][k]*c['split'][k][j]
        else: g['gone']+=1
    print('ME' if i==me else i[-8:],'seat',seat[i],'yes',len(y),dict(g),'counted votes from yes',round(cv,1),'| total',T[i],f'{100*T[i]/tot:.1f}% of votes, {100*T[i]/R["electorate"]:.0f}% of voters')
print('won',[(r['contestId'].split(':')[-2],'ME' if r['winnerId']==me else r['winnerId'][-8:]) for r in d['races'] if r])
