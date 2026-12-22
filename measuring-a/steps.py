import json,glob,os
S='/tmp/claude-0/s/589037598295/scratchpad/measure/steps/'
for f in sorted(glob.glob(S+'*.json')):
    j=json.load(open(f)); me=j['me']; print('##',j['place'],os.path.basename(f)[:-5])
    for o in sorted(j['out'],key=lambda o:-o['n']):
        out=sum(p['cast'] for p in o['places']); mo=sum(p['votes'].get(me,0) for p in o['places'])
        print('  ',{3:'old rule',2:'+everyone in town',1:'+as their record opened',0:'+work week (final)'}[o['n']].ljust(26),'outside',out,'mine %.1f%%'%(100*mo/max(1,out)),'sample',o['sample'],'named voted',o['namedVoted'],'/',o['namedN'],'counted %.0f/%s'%(sum(o['counted'].values()),o['countedEligible']))
