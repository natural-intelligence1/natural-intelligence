# WP3 §13 — multi-connection concurrency verification

`matrix.mjs` runs the eight mandatory A–H scenarios from the WP3 brief against
a real PostgreSQL server with two genuinely independent connections, plus four
supplementary scenarios.

It exists because every other database test here runs on PGlite, a single
in-process backend that cannot hold two transactions open at once and therefore
cannot produce a genuine interleaving.

## The local server

Portable binaries, **no administrator rights, no Windows service, no registry
entries**. Production runs PostgreSQL 17.6, so the 17 series is used.

Source: the official Windows binaries ZIP from EnterpriseDB, which
postgresql.org links to for Windows.

```
postgresql-17.6-1-windows-x64-binaries.zip
sha256  d378882abd001a186735acd6f6ba716bca6ccd192e800412d4fd15ed25376b3e
size    329,891,687 bytes
```

### Setup

```
<extracted>\bin\initdb.exe  -D C:\pg-ni\data -U postgres --auth=trust -E UTF8
<extracted>\bin\pg_ctl.exe  -D C:\pg-ni\data -o "-p 55432 -c listen_addresses=127.0.0.1" -l C:\pg-ni\data\server.log start
<extracted>\bin\createdb.exe -h 127.0.0.1 -p 55432 -U postgres ni_concurrency
```

`listen_addresses=127.0.0.1` binds the server to loopback only — it is not
reachable from the network. Port 55432 avoids colliding with any default
install. `--auth=trust` is acceptable **only** because of that loopback
binding and because the database holds nothing but synthetic fixtures.

### Run

```
PGHOST=127.0.0.1 PGPORT=55432 PGUSER=postgres PGDATABASE=ni_concurrency \
  node src/cockpit/concurrency/matrix.mjs
```

Set `NI_APPLY_0073=1` to build the schema with migration 0073 applied. Running
both ways is how the correction was proven: 4/8 mandatory scenarios pass
without it, 8/8 with it.

### Cleanup

```
<extracted>\bin\dropdb.exe -h 127.0.0.1 -p 55432 -U postgres ni_concurrency
<extracted>\bin\pg_ctl.exe -D C:\pg-ni\data -m fast stop
```

Then delete `C:\pg-ni` entirely. Nothing else on the machine is touched: no
service was registered, no registry key written, no PATH entry made permanent.

## Safety

The harness **cannot** reach Production:

- it refuses any `PGHOST` that is not `localhost`, `127.0.0.1` or `::1`;
- it refuses the `postgres` and `template1` maintenance databases;
- it drops and rebuilds its own schema on every run, so it is only ever
  pointed at something disposable;
- all fixtures are synthetic. No real client data is used, and no Production
  signature is generated.

## What it proves, and what it does not

It proves that an authority-withdrawing transaction and a signing transaction
**serialise**, by observing whether the signer actually blocks on the
withdrawal's lock and what verdict it then reaches. A scenario in which the
signer does not block has failed: there was no serialisation point.

It does not prove anything about the application layer above the database, and
it does not exercise `trg_testing_mode_audit`, which migration 0069 installs
and the test scaffold stands in for. That trigger is verified directly against
Production instead.
