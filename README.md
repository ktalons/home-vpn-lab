![home-vpn-lab: WireGuard behind double NAT](assets/home-vpn-lab-banner.png)

[![Status][status-badge]][build]
[![Last commit][commit-badge]][commits]
[![WireGuard][wireguard-badge]][wireguard]
[![Placeholders][placeholders-badge]](#whats-real-here)

**A WireGuard server on the router I already own, built to be understood as well as to work.**

I wanted an authenticated way into my home network so I never have to forward a port to a
service again, and I wanted to understand it rather than click until it worked. It runs
on consumer hardware behind an ISP gateway I do not control, which turned out to be where
most of the learning was. The mistakes stayed in the docs on purpose. Completed
**2026-07-31**.

## Status

| Doc | What it covers | Concepts | |
|---|---|---|:---:|
| [build.md][build] | recon to first handshake, double NAT and all | NAT layers, CGNAT, DDNS, WireGuard, DNAT | ✅ |
| [lessons.md][lessons] | how I proved it, and what I got wrong | leak tests, MTU, TTL, ARP, hairpin NAT | ✅ |
| [tools/][tools] | a DDNS drift monitor, the check the router cannot do | DoH, testing failure paths | ✅ |

## Topology

Peers on the internet reach an ISP-owned gateway, which forwards one UDP port to the
Archer BE550 running the WireGuard server behind it. That double NAT is the whole story.

<details>
<summary>The network diagram, as built and verified</summary>

```mermaid
flowchart TB
%% home-vpn-lab: network topology as built, verified 2026-07-31
%% Solid = built and proven. Dashed = considered but not built, or wireless.
%% Placeholder policy: every value here is a stand-in. WAN-IP and DDNS-HOSTNAME
%% mark placeholders, and the RFC1918 subnets, tunnel range, and public port are
%% representative, not the real ones. The shape of the network is real.

    Internet((internet))
    Peer(["WireGuard peers, one per device<br/>tunnel addresses in 10.20.30.0/24<br/>Endpoint = DDNS-HOSTNAME:PUBLIC-PORT"])

    subgraph GWLAN["ISP gateway LAN, 192.168.100.0/24"]
        GW["ISP-owned gateway, modem + router<br/>holds public WAN-IP<br/>DNAT: public UDP port in, 192.168.100.2:51820 out"]
    end

    subgraph HOMELAN["home LAN, 192.168.50.0/24"]
        Router["TP-Link Archer BE550<br/>WAN 192.168.100.2 · LAN gateway 192.168.50.1<br/>WireGuard server 10.20.30.1, listening on 51820"]
        Repeater["consumer WiFi repeater<br/>L2 bridge, proxy ARP, decrements nothing"]
        Device["device behind the repeater<br/>the ttl=63 proof host"]
        Hosts["wired and wireless LAN hosts"]
    end

    Peer ==>|"encrypted UDP"| Internet
    Internet ==>|"public UDP port"| GW
    GW ==>|"UDP 51820"| Router
    Router ==> Hosts
    Router -. "WiFi" .-> Repeater
    Repeater -. "WiFi" .-> Device

    GW -. "Option B: transparent bridge. Considered, not built." .-> Router

    classDef net fill:#0f172a,stroke:#f59e0b,color:#fff
    classDef host fill:#0f172a,stroke:#34d399,color:#fff
    classDef planned fill:#111827,stroke:#6b7280,color:#9ca3af,stroke-dasharray:4 3
    classDef ext fill:#374151,stroke:#9ca3af,color:#fff

    class GW,Router net
    class Repeater,Device,Hosts host
    class Internet,Peer ext
```

Canonical source: [diagrams/network-topology.mmd][topology]

</details>

## What's real here

The topology, the evidence, and the mistakes are real. The values are not: placeholders
like `WAN-IP` and `yourname.tplinkdns.com` mark the obvious ones, sample output uses
documentation addresses (`203.0.113.x`, `198.51.100.x`, `192.0.2.x`), and the RFC1918
subnets, tunnel range, and public port printed throughout are representative stand-ins
rather than my real values. The one exception is 51820, which is WireGuard's default and
says nothing about this network. Nothing in this repo identifies or reaches the network
it describes.

## Documentation

- [build.md][build]: the walkthrough, from feasibility checks to the first handshake
- [lessons.md][lessons]: the proof behind every claim, and what I got wrong
- [docs/README.md][docs]: every page in the repo, in one index

## Contributing and security

This is a finished writeup, but corrections are welcome through an issue. Report anything
security-related privately, as the [account security policy][security] describes, rather
than in a public issue.

## Follow along

<img src="assets/home-vpn-lab-mark-64.png" width="20" align="top" alt=""> Project page: <https://ktalons.github.io/projects/home-vpn-lab/><br>
<img src="assets/home-vpn-lab-mark-64.png" width="20" align="top" alt=""> Blog posts: <https://ktalons.github.io/blog/><br>
<img src="assets/home-vpn-lab-mark-64.png" width="20" align="top" alt=""> Main site: <https://ktalons.github.io/><br>
<img src="assets/home-vpn-lab-mark-64.png" width="20" align="top" alt=""> LinkedIn: <https://www.linkedin.com/in/ta1ons/>

[status-badge]: https://img.shields.io/badge/status-complete-89b4fa
[commit-badge]: https://img.shields.io/github/last-commit/ktalons/home-vpn-lab
[wireguard-badge]: https://img.shields.io/badge/WireGuard-server-88171A
[placeholders-badge]: https://img.shields.io/badge/real_IPs-none-89b4fa
[commits]: https://github.com/ktalons/home-vpn-lab/commits/main
[wireguard]: https://www.wireguard.com/
[build]: build.md
[lessons]: lessons.md
[tools]: tools/README.md
[topology]: diagrams/network-topology.mmd
[docs]: docs/README.md
[security]: https://github.com/ktalons/.github/blob/main/SECURITY.md
