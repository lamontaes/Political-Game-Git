import json,glob,os
S='/tmp/claude-0/s/589037598295/scratchpad/measure/design/'
for f in sorted(glob.glob(S+'*.json')):
    j=json.load(open(f)); me=j['me']; k=j['reach']
    print('##',j['place'],os.path.basename(f)[:-5],'doors',j['campaign']['doors'],'signAsks',j.get('doorSignAsks'),'households',j['doorRows'],'pledge rows',{(('ME' if c==me else j['names'].get(c,c)[:14])):n for c,n in j['pledgesAll'].items()},'word',{a:round(b,1) for a,b in j['word'].items()})
    if k:
        print('  reach: adults',k['adults'],'race',k['raceVoters'],'home %.2f signal %.2f'%(k['homeShare'],k['signalShare']))
        for c,w in k['who'].items(): print('   ', 'ME' if c==me else j['names'].get(c,c)[:22],{a:(round(b,4) if isinstance(b,float) else b) for a,b in w.items()})
    for o in j['out']:
        out=sum(p['cast'] for p in o['places']); mo=sum(p['votes'].get(me,0) for p in o['places']); tn=sum(o['named'].values())+sum(o['counted'].values()); tm=o['named'].get(me,0)+o['counted'].get(me,0)
        print('   n',o['n'],'outside %d of %d = %.2f%%'%(mo,out,100*mo/max(1,out)),' town %.1f of %.0f = %.1f%%'%(tm,tn,100*tm/max(1,tn)),'(counted part %.1f of %.0f)'%(o['counted'].get(me,0),sum(o['counted'].values())),'sample',o['sample'])
