#!/usr/bin/env node
// Daily off-server DB backup via pg_dump. Run from cron on the app server;
// syncs to object storage (or any rclone destination you configure).
// Example crontab: 15 3 * * * node /srv/purecollection/scripts/backup.mjs
import { execFileSync } from 'node:child_process';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL missing');
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const file = `/tmp/purecollection-${stamp}.sql.gz`;

execFileSync('pg_dump', [url, '--no-owner', '--format=custom'], { stdio: 'ignore' });
// custom format written directly:
execFileSync('bash', ['-c', `pg_dump "${url}" --no-owner --format=custom | gzip > ${file}`]);
console.log('Backup written:', file);

// Off-server sync target (rclone remote, S3, etc.)
if (process.env.BACKUP_RCLONE_DEST) {
  execFileSync('rclone', ['copy', file, process.env.BACKUP_RCLONE_DEST]);
  console.log('Synced to', process.env.BACKUP_RCLONE_DEST);
  execFileSync('bash', ['-c', `rm -f ${file}`]);
} else {
  console.warn('BACKUP_RCLONE_DEST not set — backup kept locally only. Configure off-server sync!');
}
