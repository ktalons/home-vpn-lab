# tools

One tool. It exists because of the gap described at the end of
[lessons.md](../lessons.md): behind double NAT the public IP belongs to the ISP's
gateway, the inner router never sees it change, and so the DDNS record can go stale with
nothing on the router to notice. Every peer would fail at once, and the first symptom
would be a tunnel that worked yesterday.

## ddns-drift.ts

Resolves the hostname through Cloudflare DoH, deliberately not the local resolver since
the point is what the internet sees, and compares the answer against the live egress IP.
Appends every run to a log, raises a desktop notification on divergence, and exits with a
distinct code per outcome so it composes with a scheduler.

```bash
DDNS_HOST=yourname.tplinkdns.com bun tools/ddns-drift.ts
DDNS_HOST=yourname.tplinkdns.com bun tools/ddns-drift.ts --quiet   # for scheduling
```

| Exit | Meaning | Log line looks like |
|---|---|---|
| 0 | in sync | `OK dns=203.0.113.20 actual=203.0.113.20` |
| 1 | drift, the record points somewhere stale | `DRIFT dns=192.0.2.66 actual=203.0.113.20` |
| 2 | no A record, or the check itself failed | `FAIL yourname.tplinkdns.com has no A record` |

I exercised every path before this shipped: each exit code, plus quiet mode on a healthy
check. Exit 2 covers two distinct failures, a missing A record and the check itself
dying, and both got hit, including pointing the tool at a hostname that does not exist.
**A monitor verified only against success may never alarm at all.** Running all the paths
also surfaced an append bug: the first logging implementation rewrote the file on every
run, truncating history.

### Scheduling it

Schedule it every few hours with launchd or cron. The log lands in
`~/.local/state/ddns-drift/` by default, or wherever `DDNS_LOG` points. End the install
by confirming the job actually registered, for example `launchctl list | grep ddns`.
**A failed registration is indistinguishable from a successful one by exit code alone.**

[Back to the documentation index](../docs/README.md)
