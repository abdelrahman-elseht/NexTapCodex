# Local D1 and R2 recovery

Recovery artifacts contain a consistent SQLite snapshot, its checked-in migration contract, and every local R2 object referenced by the snapshot. The manifest records D1 table inventories and hashes, R2 key inventories, object hashes, and HTTP/custom metadata. Restore verifies the complete artifact before it creates a target.

## Create a backup

Stop the local Wrangler Worker and any process writing to its D1 or R2 state before starting a backup. Use an existing local Wrangler state directory and a destination path that does not exist. The destination's parent directory must already exist.

```sh
node scripts/local-backup.mjs <new-backup-directory> <local-state-directory>
```

The state directory defaults to `.wrangler/state` when omitted. The artifact destination defaults to `.local-backups`. A failed backup leaves no published artifact at its destination.

## Simple recovery policy

The approved local recovery policy is one backup per day, seven days of successful snapshots, an RPO of 24 hours, and restoration to verified usable service within one business day. The restore target is quarterly lightweight verification using synthetic local data. The existing local backup and restore tests check a healthy restore and reject damaged artifacts. Their runtime is simulated test evidence, not proof of a recovery-time target.

Run the backup command daily with an existing backup directory and local state path:

```sh
node scripts/local-backup.mjs --daily <backup-directory> <local-state-directory>
```

The command creates a timestamped snapshot, then removes older successfully completed timestamped snapshots so that seven remain. It prunes only after the new artifact has been fully built and verified. Failed or unrecognized directories are left untouched. This command supports a daily invocation now. Scheduling that invocation for a hosted environment is a later Phase 3 setup, and this script reads only the checked-in local Wrangler D1 and R2 bindings.

For quarterly verification, restore a selected retained artifact to a fresh isolated local state directory, then validate it through the intended local application workflow. Keep the source backup until validation is complete. Record the artifact and verification outcome without treating local timings as proof of hosted recovery targets.

## Restore into a fresh state

Keep all Wrangler Workers stopped while restoring. Choose a new local-state path that does not exist and whose parent directory already exists. Restore does not overwrite an existing state directory. Start Wrangler against the restored state only after the restore command exits successfully.

```sh
node scripts/local-restore.mjs <backup-directory> <new-local-state-directory>
```

Restore checks the manifest, migration hashes, SQLite integrity and foreign keys, D1 schema and row inventories, referenced R2 inventory, object bytes, and metadata before publishing the new state directory. It initializes Miniflare's D1/R2 persistence in a staging directory, restores and verifies R2 objects, installs the verified SQLite snapshot after Miniflare closes, and renames the complete directory into place. A failed restore removes the staging directory and does not publish the target.

The source backup is read-only during restore. Keep it until the restored state has been validated through the intended local application workflow.
