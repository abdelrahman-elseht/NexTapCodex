# Gates: clean Cloudflare rebuild handoff

OWNS: AGENTS.md, AGENT_MEMORY.md, README.md, GATES.md, docs/**, infra/cloudflare/**

Scope: Provide a docs-only worktree and an implementation handoff that starts the complete rebuild directly, covers staging and isolated production preparation, and records deferred customer-data migration and cutover.

- [x] G1: The checked-out files are documentation and do not include a runtime, application, dependency manifest, or build artifact.
  CHECK: node -e "const fs=require('node:fs');const cp=require('node:child_process');const tracked=cp.execFileSync('git',['ls-files','-co','--exclude-standard'],{encoding:'utf8'}).split(/\r?\n/).filter(p=>p&&fs.existsSync(p));const unexpected=tracked.filter(p=>!p.endsWith('.md'));if(unexpected.length)throw Error('non-document files: '+unexpected.join(', '));for(const p of ['docs/AI_HANDOFF_PROMPT.md','docs/REBUILD_EXECUTION_PLAN.md','docs/README.md'])if(!fs.existsSync(p))throw Error('missing '+p);console.log('documentation-only handoff verified')"
  EXPECT: documentation-only handoff verified
  EVIDENCE: automatic-evidence=v1; definition-sha256=7c420c76a00842f2529325bad7c7fa0cea2664d401fb7375719e5aaafcd3fec2; exit=0; EXPECT=matched; output-sha256=bc8c09aebda930edc9f118ec51eec26a50c7a07a7029684e6b0e90de317c5ca8; output-bytes=36; shell=/bin/sh; cwd=/mnt/f/projects/NextapCloudflareRebuild; path=6af2d6164e03/52 entries

- [x] G2: The prompt instructs the implementation agent to follow Figma exactly and complete the same release through staging into isolated production using synthetic data.
  CHECK: node -e "const fs=require('node:fs');const p=fs.readFileSync('docs/AI_HANDOFF_PROMPT.md','utf8');for(const s of ['https://www.figma.com/design/0HPnzC9PmtnTyIUxDrybOB/NexTap','implement the designs faithfully','provision development, staging, and isolated production resources','Deploy that exact accepted release','Do not access Supabase or migrate customer data'])if(!p.includes(s))throw Error('handoff missing: '+s);console.log('implementation boundary verified')"
  EXPECT: implementation boundary verified
  EVIDENCE: automatic-evidence=v1; definition-sha256=c86118cff6579cfe2e4e02f8e0840c17eb954a420bf6c341b053e459a14b0231; exit=0; EXPECT=matched; output-sha256=ba05d112b2ab20cbc0aec2de0c7ad61d462ebd6582d6f9e35e8def5316fb0f9b; output-bytes=33; shell=/bin/sh; cwd=/mnt/f/projects/NextapCloudflareRebuild; path=6af2d6164e03/52 entries

- [x] G3: Internal documentation destinations resolve and target contracts are indexed.
  EVIDENCE: The retained-scope docs-index checker passed. A separate link and heading scan checked all 52 Markdown files and 301 local links.

- [x] G4: The original migration worktree remains unchanged by clean-worktree preparation.
  EVIDENCE: All write commands targeted this worktree. The original worktree was only inspected with git status, git show, cmp, and read-only file copies from its source paths.
