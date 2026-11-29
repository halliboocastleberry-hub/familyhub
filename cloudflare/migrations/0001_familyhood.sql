CREATE TABLE users(id TEXT PRIMARY KEY, email TEXT UNIQUE, name TEXT NOT NULL, password TEXT, demo INTEGER NOT NULL DEFAULT 0);
CREATE TABLE sessions(token TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE INDEX sessions_expiry ON sessions(expires);
CREATE TABLE circles(id TEXT PRIMARY KEY, name TEXT NOT NULL, owner TEXT NOT NULL REFERENCES users(id), joint INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 0);
CREATE TABLE members(circle TEXT NOT NULL REFERENCES circles(id), user TEXT NOT NULL REFERENCES users(id), PRIMARY KEY(circle,user));
CREATE INDEX members_by_user ON members(user,circle);
CREATE TABLE invites(token TEXT PRIMARY KEY, circle TEXT REFERENCES circles(id), email TEXT, expires INTEGER NOT NULL);
CREATE INDEX invites_expiry ON invites(expires);
CREATE TABLE items(id TEXT PRIMARY KEY, circle TEXT NOT NULL REFERENCES circles(id), user TEXT NOT NULL REFERENCES users(id), kind TEXT NOT NULL, data TEXT NOT NULL, created INTEGER NOT NULL);
CREATE INDEX items_by_circle ON items(circle,created DESC);
CREATE TABLE assets(id TEXT PRIMARY KEY, item TEXT UNIQUE NOT NULL REFERENCES items(id), mime TEXT NOT NULL, object_key TEXT UNIQUE NOT NULL, bytes INTEGER NOT NULL);
CREATE TABLE push(user TEXT NOT NULL REFERENCES users(id), endpoint TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE INDEX push_by_user ON push(user);
CREATE TABLE auth_limits(scope TEXT NOT NULL, minute INTEGER NOT NULL, attempts INTEGER NOT NULL, PRIMARY KEY(scope,minute));
CREATE INDEX auth_limits_expiry ON auth_limits(minute);
CREATE TABLE config(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE write_guard(ok INTEGER CHECK(ok = 1));
CREATE TABLE notification_jobs(
 id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id), circle TEXT NOT NULL REFERENCES circles(id),
 item TEXT REFERENCES items(id), title TEXT NOT NULL, url TEXT NOT NULL, due_at INTEGER NOT NULL,
 lease_until INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX notification_jobs_due ON notification_jobs(due_at);
CREATE TABLE notification_receipts(job TEXT NOT NULL, endpoint TEXT NOT NULL, PRIMARY KEY(job,endpoint));
CREATE TABLE reminder_runs(item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE, day TEXT NOT NULL, PRIMARY KEY(item,day));
CREATE TABLE missy_usage(day TEXT NOT NULL, feature TEXT NOT NULL, provider TEXT NOT NULL, calls INTEGER NOT NULL, PRIMARY KEY(day,feature,provider));
CREATE TABLE external_identities(issuer TEXT NOT NULL, subject TEXT NOT NULL, user TEXT NOT NULL REFERENCES users(id), PRIMARY KEY(issuer,subject), UNIQUE(issuer,user));
