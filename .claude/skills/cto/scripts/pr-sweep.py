#!/usr/bin/env python3
"""Sweep EVERY open PR at each check-in, not only the ones a post names.

Owner, Dec 3, 2026, about 7:30 p.m. ET: "not only do you need to check the communication thread, but you
need to check all the PRs that were open, because I think you are, again, missing stuff and you miss it
every single check-in. That's why things go quiet."

What the two comment feeds (issues/comments, pulls/comments) can't show, and this does:
  1. asks written in a PR's BODY (a body or its edit is never a comment), and review summaries;
  2. every non-draft PR with its checks and merge state, and whether queue.md names it;
  3. what moved since the last sweep: new PRs, pushes, comments, reviews, ready flips;
  4. role branches pushed in the last 36 hours that have no PR at all (Screens' s4/s5/s6, Dec 3);
  5. the open count against the 150 cap.
An ask keeps printing, at any age, until a later CTO post names its PR, or the ledger gives it a
disposition (`pr-sweep.py --dispose N "why"`). Never filter the output by time; Read the whole file.

It needs `gh`, signed in. Without it, do the same four reads with your GitHub tools
(references/deputy-checkin.md, step 5). It writes nothing in the checkout: its output, its
since-mark and its optional ledger go to $PR_SWEEP_DIR (default: <temp>/pr-sweep).

Usage:
  python3 -I .claude/skills/cto/scripts/pr-sweep.py            # sweep; prints where the output is
  python3 -I .claude/skills/cto/scripts/pr-sweep.py --dispose 11145 "why"   # optional ledger
  python3 -I .claude/skills/cto/scripts/pr-sweep.py --selftest # the ask pattern against real bodies
A CTO line on #10703 or the PR that names the PR answers its asks, so the ledger is optional.
"""
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone

R_OWNER, R_NAME = "lamontaes", "Political-Game-Git"
import tempfile

HERE = os.environ.get("PR_SWEEP_DIR") or os.path.join(tempfile.gettempdir(), "pr-sweep")
os.makedirs(HERE, exist_ok=True)
OUT = os.path.join(HERE, "pr-sweep-out.txt")
SINCE_FILE = os.path.join(HERE, ".pr-sweep-since")
LEDGER = os.path.join(HERE, "pr-sweep-ledger.json")
THREADS = [10703, 10377]  # the crew thread and the crew line (Dec 3); update when either moves
CAP = 150
ROLE_PREFIXES = ("elections/", "reader/", "screens/", "speed/", "congress/", "story-", "skills/")

ASK = re.compile(
    r"\bCTO\?|for the CTO|waiting on (you|the CTO)|CTO line (needed|for this)|CTO's call|CTO (folds|to fold|to name|to rule)"
    r"|needs? (a |your )?(CTO )?(line|pick|word|ruling)|DECISION NEEDED|tell me (which|if|whether)|which (do you|should)"
    r"|please (say|post|rule|pick|confirm)|needs? [^.]{0,20}from you|say which|still waiting on your|your (line|pick|word|call|ruling|yes)\b",
    re.I,
)
CTO_POST = re.compile(r"^\s*\**\s*CTO\s*:", re.I)  # every session posts as the same login; only the prefix says who spoke


def asks_in(text):
    """Return the sentences that ask the CTO something; skip 'Needs a CTO line: none.'"""
    found = []
    for m in ASK.finditer(text or ""):
        after = text[m.end(): m.end() + 14]
        if re.match(r"[\s:*]*(none|not)\b", after, re.I):
            continue
        s = text.rfind("\n", 0, m.start()) + 1
        e = text.find("\n", m.end())
        line = text[s: e if e != -1 else len(text)].strip()
        # Dec 3: writer PRs quote game lines ("tell me whether my experience matches..."); in a PR an ask
        # to the CTO names the CTO (or the owner's decision) on the same line
        if not re.search(r"\bCTO\b|DECISION NEEDED", line):
            continue
        if line not in found:
            found.append(line)
    return found


def gql(query, **vars_):
    args = ["gh", "api", "graphql", "--paginate", "-f", f"query={query}"]
    for k, v in vars_.items():
        args += ["-F", f"{k}={v}"]
    out = subprocess.run(args, capture_output=True, text=True, check=True).stdout
    # --paginate prints one JSON document per page
    docs, dec, i = [], json.JSONDecoder(), 0
    while i < len(out):
        while i < len(out) and out[i].isspace():
            i += 1
        if i >= len(out):
            break
        d, i = dec.raw_decode(out, i)
        docs.append(d)
    return docs


PRS = """query($endCursor:String){repository(owner:"%s",name:"%s"){pullRequests(states:OPEN,first:40,after:$endCursor){
 totalCount pageInfo{hasNextPage endCursor}
 nodes{number title isDraft createdAt updatedAt lastEditedAt body headRefName mergeable mergeStateStatus
  commits(last:1){nodes{commit{committedDate statusCheckRollup{state contexts(first:100){nodes{
   ... on CheckRun{name conclusion status} ... on StatusContext{context state}}}}}}}
  comments(last:60){nodes{createdAt body}}
  reviews(last:20){nodes{submittedAt state body}}
  timelineItems(last:3,itemTypes:[READY_FOR_REVIEW_EVENT]){nodes{... on ReadyForReviewEvent{createdAt}}}
 }}}}""" % (R_OWNER, R_NAME)

# One query per role prefix, paginated. Dec 3: ordering refs by TAG_COMMIT_DATE does not sort branches by
# push date, so the first 100 missed screens/s4, s5, s6 and elections/e6, the exact case this section is for.
BRANCHES = """query($q:String!,$endCursor:String){repository(owner:"%s",name:"%s"){refs(refPrefix:"refs/heads/",query:$q,first:100,
 after:$endCursor){pageInfo{hasNextPage endCursor} nodes{name target{... on Commit{committedDate}}}}}}""" % (R_OWNER, R_NAME)


def thread_cto_posts():
    posts = []
    for n in THREADS:
        # since #10377 opened (Nov 24): an ask on an older PR may have been answered on the crew line before #10703 existed
        out = subprocess.run(["gh", "api", "--paginate", f"repos/{R_OWNER}/{R_NAME}/issues/{n}/comments?since=2026-11-24T00:00:00Z&per_page=100",
                              "--jq", ".[] | {created_at, body}"], capture_output=True, text=True).stdout
        for line in out.splitlines():
            try:
                c = json.loads(line)
            except Exception:
                continue
            if CTO_POST.match(c["body"] or ""):
                posts.append((c["created_at"], c["body"]))
    return posts


def selftest():
    def body(n):
        return subprocess.run(["gh", "pr", "view", str(n), "--repo", f"{R_OWNER}/{R_NAME}", "--json", "body", "--jq", ".body"],
                              capture_output=True, text=True).stdout
    ok = True
    for n, want in [(10888, False), (11138, False), (10890, True), (11145, True), (11146, True), (11094, True)]:
        got = bool(asks_in(body(n)))
        print(f"#{n}: flags={got} want={want} {'ok' if got == want else 'WRONG'}")
        ok &= got == want
    sys.exit(0 if ok else 1)


def main():
    if subprocess.run(["gh", "auth", "status"], capture_output=True).returncode != 0:
        print("gh is missing or not signed in: do step 5's four reads with your GitHub tools instead.")
        sys.exit(2)
    if "--selftest" in sys.argv:
        selftest()
    ledger = json.load(open(LEDGER)) if os.path.exists(LEDGER) else {}
    if "--dispose" in sys.argv:
        i = sys.argv.index("--dispose")
        n, why = sys.argv[i + 1], " ".join(sys.argv[i + 2:])
        ledger[n] = {"why": why, "at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
        json.dump(ledger, open(LEDGER, "w"), indent=1)
        print(f"#{n} disposed: {why}")
        return

    now = datetime.now(timezone.utc)
    since = open(SINCE_FILE).read().strip() if os.path.exists(SINCE_FILE) else (now - timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    pages = gql(PRS)
    total = pages[0]["data"]["repository"]["pullRequests"]["totalCount"]
    # a PR opened or closed mid-read shifts the pages; key by number so none counts twice
    prs = list({n["number"]: n for p in pages for n in p["data"]["repository"]["pullRequests"]["nodes"]}.values())
    queue = subprocess.run(["gh", "api", f"repos/{R_OWNER}/{R_NAME}/contents/docs/coordination/wave-dec1/queue.md?ref=main",
                            "-H", "Accept: application/vnd.github.raw"], capture_output=True, text=True).stdout
    named = set(re.findall(r"#(\d{4,5})\b", queue))
    cto = thread_cto_posts()

    def answered(n, at, own=()):
        if str(n) in ledger and ledger[str(n)]["at"] > at:
            return "ledger: " + ledger[str(n)]["why"]
        for t, b in cto:
            if t > at and re.search(r"#%d\b" % n, b):
                return f"CTO post {t}"
        # the PR is the item's thread (repo cto skill): a later CTO comment on the PR itself answers it
        for cm in own:
            if cm["createdAt"] > at and CTO_POST.match(cm["body"] or ""):
                return f"CTO comment on the PR {cm['createdAt']}"
        return ""

    asks, ready, moved = [], [], []
    for p in prs:
        n = p["number"]
        c = (p["commits"]["nodes"] or [{}])[0].get("commit", {})
        roll = c.get("statusCheckRollup") or {}
        ctx = (roll.get("contexts") or {}).get("nodes") or []
        red = [x.get("name") or x.get("context") for x in ctx if (x.get("conclusion") or x.get("state")) in ("FAILURE", "ERROR", "TIMED_OUT")]
        pend = [x.get("name") or x.get("context") for x in ctx if x.get("status") in ("QUEUED", "IN_PROGRESS", "PENDING") or x.get("state") == "PENDING"]
        checks = "red: " + ", ".join(red) if red else ("pending: " + ", ".join(pend) if pend else ("green" if ctx else "no checks"))
        head = f"#{n} {'draft' if p['isDraft'] else 'READY'} {p['mergeStateStatus']} [{checks}] {p['headRefName']} | {p['title'][:90]}"
        # 1. asks, any age, until answered
        body_at = max(p["createdAt"], p.get("lastEditedAt") or "")
        for line in asks_in(p["body"]):
            if not answered(n, body_at, p["comments"]["nodes"]):
                asks.append(f"{head}\n    BODY ({body_at}): {line[:400]}")
        for cm in p["comments"]["nodes"]:
            if CTO_POST.match(cm["body"] or ""):
                continue
            for line in asks_in(cm["body"]):
                if not answered(n, cm["createdAt"], p["comments"]["nodes"]):
                    asks.append(f"{head}\n    COMMENT ({cm['createdAt']}): {line[:400]}")
        for rv in p["reviews"]["nodes"]:
            for line in asks_in(rv["body"]):
                if not answered(n, rv["submittedAt"], p["comments"]["nodes"]):
                    asks.append(f"{head}\n    REVIEW ({rv['submittedAt']}): {line[:400]}")
        # 2. every non-draft PR
        if not p["isDraft"]:
            ready.append(f"{head}  queue={'yes' if str(n) in named else 'NO'}")
        # 3. what moved since the last sweep
        ev = []
        if p["createdAt"] > since:
            ev.append("opened")
        if c.get("committedDate", "") > since:
            ev.append("pushed " + c["committedDate"])
        if (p.get("lastEditedAt") or "") > since:
            ev.append("body edited")
        ev += [f"comment {x['createdAt']}" for x in p["comments"]["nodes"] if x["createdAt"] > since]
        ev += [f"review {x['submittedAt']} {x['state']}" for x in p["reviews"]["nodes"] if (x["submittedAt"] or "") > since]
        ev += [f"marked ready {x['createdAt']}" for x in p["timelineItems"]["nodes"] if x and x.get("createdAt", "") > since]
        if ev:
            moved.append(f"{head}\n    " + "; ".join(ev))

    # 4. role branches pushed lately with no PR (open, merged or closed)
    heads = set(json.loads(subprocess.run(["gh", "pr", "list", "--repo", f"{R_OWNER}/{R_NAME}", "--state", "all", "--limit", "600",
                                           "--json", "headRefName", "--jq", "[.[].headRefName]"], capture_output=True, text=True).stdout or "[]"))
    cutoff = (now - timedelta(hours=36)).strftime("%Y-%m-%dT%H:%M:%SZ")
    nopr = []
    refs = [b for pre in ROLE_PREFIXES for pg in gql(BRANCHES, q=pre) for b in pg["data"]["repository"]["refs"]["nodes"]]
    for b in {r["name"]: r for r in refs}.values():
        d = (b.get("target") or {}).get("committedDate", "")
        if d > cutoff and b["name"].startswith(ROLE_PREFIXES) and b["name"] not in heads:
            nopr.append(f"{b['name']} pushed {d}, no PR")

    lines = [f"PR sweep {now:%Y-%m-%dT%H:%M:%SZ} (since {since}). Swept {len(prs)} of {total} open PRs. Cap {CAP}: {'OVER' if total > CAP else 'under'}.",
             "", f"== 1. UNANSWERED ASKS, any age ({len(asks)}). Answer each in a CTO line naming the PR (on #10703 or the PR). ==", *asks,
             "", f"== 2. NON-DRAFT PRS ({len(ready)}): merge if green and proven; red or blocked goes to its session; queue=NO needs an owner. ==", *ready,
             "", f"== 3. MOVED SINCE {since} ({len(moved)}) ==", *moved,
             "", f"== 4. ROLE BRANCHES PUSHED IN 36 H WITH NO PR ({len(nopr)}) ==", *nopr]
    if len(prs) < total:
        lines.insert(1, f"!! SWEPT {len(prs)} OF {total}: the sweep is incomplete; do not trust it.")
    open(OUT, "w").write("\n".join(lines) + "\n")
    open(SINCE_FILE, "w").write(now.strftime("%Y-%m-%dT%H:%M:%SZ"))
    print(f"swept {len(prs)} of {total} open PRs; asks {len(asks)}, non-draft {len(ready)}, moved {len(moved)}, branches with no PR {len(nopr)}. Read {OUT} whole.")


main()
