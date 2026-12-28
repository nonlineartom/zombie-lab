import json,sys
wf,seen=sys.argv[1],set(sys.argv[2:])
for l in open(f'/Users/tom/.claude/projects/-Users-tom-CLAUDE-zombies/51f547d5-49ef-42d1-bf30-25655eec2077/subagents/workflows/{wf}/journal.jsonl'):
    j=json.loads(l); r=j.get('result')
    if j.get('type')=='result' and j.get('agentId') not in seen:
        print('=====',j.get('agentId'))
        for k,v in (r.items() if isinstance(r,dict) else [('text',r)]):
            print('##',k)
            for x in (v if isinstance(v,list) else [v]): print(' -',x if isinstance(x,str) else json.dumps(x,ensure_ascii=False))
