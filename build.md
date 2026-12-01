# The build: a WireGuard server on the router I already own

> **What this is:** the walkthrough of standing up a WireGuard VPN server on a TP-Link
> Archer BE550, from feasibility checks to the first handshake, on a network where the
> ISP's gateway sits between my router and the internet.
>
> **Why it matters:** an authenticated way into the home network means never forwarding
> a port to a service again. And WireGuard stays silent to scanners: it answers nothing
> it cannot authenticate, so from outside there is no evidence a VPN exists at all.
>
> Steps are tagged **[MAC]**, **[ROUTER]**, **[GATEWAY]**, and **[PHONE]**. Addresses,
> hostnames, subnets, and the public port are placeholders or representative stand-ins
> per the repo's no-real-IPs rule. The shape of everything is real, the values are not.
>
> **Completed 2026-07-31.**

---

## 1. Recon first, change nothing: [MAC]

One question decides whether this project can exist at all: is the public IP actually
reachable from the internet? Under CGNAT, a router-hosted WireGuard server shows green
and healthy and never receives a single packet. No error, no clue. So I checked before
building anything. Two readings answer it, the WAN IP on the router's own status page and
the egress IP seen from outside:

```bash
curl -4 ifconfig.me
```

| Router WAN page vs curl | What it means |
|---|---|
| They match, a normal public IP | clear, build it |
| WAN page shows `100.64.0.0/10` space | CGNAT, stop, this model cannot work |
| WAN page shows RFC1918, curl shows public | double NAT, keep reading |

I got the third row. Egress was a real public IP, but the router's own WAN page showed a
private address, call it `192.168.100.2`. The ISP's gateway holds the public address and
runs in router mode, and my router is just another DHCP client behind it.

The tell was in the gateway's client list: my router appears at its label MAC plus one.
A router's WAN interface is typically addressed one above the MAC printed on the sticker,
so that entry is the WAN side of my own router, sitting on a private segment.

What double NAT does to an inbound handshake: the packet arrives at the gateway, nothing
tells the gateway to pass it down, and it dies there. The server behind it would look
enabled and healthy forever. **This is the silent failure recon exists to catch.**

## 2. Two ways out

| | Option A: forward one UDP port | Option B: transparent bridge |
|---|---|---|
| Change | one rule on the ISP's gateway | gateway reconfigured as a pass-through bridge |
| Risk | low, reversible in one click | unsupported by my ISP, harder to undo |
| End state | double NAT stays, tunnel unaffected | single NAT, cleaner |

I picked A. **One reversible change today beats an unsupported bridge sitting under a VPN
I have not proven yet.** Bridging is a good project on its own. And for WireGuard
specifically the leftover double NAT costs nothing, because the tunnel needs exactly one
forwarded UDP port.

## 3. Side quest: the ghost on the gateway LAN: [MAC]

The gateway's reservation list held a device I did not recognize, an asset-tag style
hostname reserved at an address on the gateway's segment. Anything there sits upstream of
my router, outside my firewall entirely, so I wanted an answer rather than a shrug.

Pinging it returned `Destination Host Unreachable`, sourced from my router's WAN address.
That is an ARP failure being reported, and it settles the question. **A host that is
present but filtering ICMP still answers ARP.** A hiding host looks like silence. An
absent host looks like an unreachable. This was an unreachable.

Then the physical elimination. The ISP's gateway has no radios at all, so nothing joins
that segment wirelessly. The ghost could only ever have been cabled in, and it is not
cabled in now. Most likely an installer's test device from the original install, though I
hold that as the leading explanation, not a verified identity.

One more thing the episode taught me: a DHCP reservation is an addressing convenience,
not an access control. Deleting one blocks nothing. It only throws away a tracking
handle, because a returning device lands on a known address with a known name instead of
somewhere random in the pool.

## 4. DDNS, and a question I wrote down before touching it: [ROUTER] [PHONE]

WireGuard resolves its endpoint when the tunnel comes up, so a hardcoded IP dies at the
next lease change and takes every peer with it. A hostname fixes that.

Behind double NAT there was a real question with no documentation I could find: does the
DDNS provider record the address my router reports, which is private and useless, or the
address the update arrives from, which is public and correct? I wrote both outcomes down
before registering and let the evidence answer.

```bash
# from a phone on cellular, WiFi off
dig +short yourname.tplinkdns.com @1.1.1.1
203.0.113.20
```

Source address. The record was correct. The `@1.1.1.1` matters here: it forces an
external resolver, so the answer is what the internet sees rather than my own router's
cached opinion of itself.

## 5. The server, and the page I almost configured instead: [ROUTER]

I started in the wrong section. The router offers a VPN client and a VPN server, and I
began filling in the client. The form itself corrected me: it demanded an
`Endpoint Address`, and **a WireGuard server has no endpoint field, because its peers
arrive from addresses it cannot know in advance.** A VPN client on a router is an egress
privacy product. A VPN server is authenticated ingress. Only one of those was the goal.

The server settings, and why each one holds its value:

| Setting | Value | Why |
|---|---|---|
| Keys | generated on the router | the private key never leaves the device that uses it |
| Tunnel subnet | `10.20.30.0/24`, server at `10.20.30.1` | checked against the LAN for overlap first |
| Listen port | `51820` | the default, kept while the path was unproven |
| Client access | LAN and internet | so a full tunnel profile is possible |
| Keepalive | 25 s | keeps mobile NAT mappings alive |
| Pushed DNS | on | clients resolve through the tunnel |

One account per device, sixteen maximum on this firmware. Two devices sharing one config
do not fail cleanly. They fight over the handshake, and it presents as flaky signal that
you will misdiagnose for a week. Name accounts plainly.

Each device then gets two profiles:

```
# split tunnel, the daily default
AllowedIPs = 192.168.50.0/24, 10.20.30.0/24

# full tunnel, for hostile WiFi
AllowedIPs = 0.0.0.0/0, ::/0
```

AllowedIPs is not a firewall rule, it is a routing table entry. And include `::/0` even
if you think you do not use IPv6. Omitting it is the classic quiet leak: v4 rides the
tunnel while v6 walks out the front door beside it.

## 6. A defect I wrote down before it happened: [PHONE]

Before exporting the first peer config I wrote this down: the router believes its WAN
address is the private `192.168.100.2`, so it will stamp that into the `Endpoint` line of
every exported config, and that address is unroutable from anywhere that matters.

It happened exactly as written. The client showed data sent climbing, no data received,
no handshake ever. **That signature isolates the fault to the path**: the client is
transmitting correctly and nothing is answering. The fix was one field, rewriting
`Endpoint` to the public address, and later to the DDNS hostname.

Then the handshake completed from cellular with WiFi off, and that single event proved
every link at once: cellular egress, the public IP, the gateway's UDP forward, the
router's WAN, the WireGuard handshake, and the return path.

## 7. Moving the outside to a port that blends in: [GATEWAY]

Conference, hotel, and campus networks filter known VPN ports, and WireGuard's default
is on every such list. The standard move is to put the outside of the tunnel on a port
that looks like everyday encrypted traffic. UDP 443 is the classic pick, since it is
indistinguishable from QUIC. My router refuses listen ports below 1024, so the gateway
translates instead. The port below is a stand-in per the placeholder policy, but the
shape is exactly real:

```
peer config     yourname.tplinkdns.com:PUBLIC-PORT
                     | gateway DNAT
router           192.168.100.2:51820
```

**The router UI says 51820 and every client config says the public port, and that
mismatch is the design.** Anyone reconciling the two by editing a client config to 51820
breaks every tunnel. I am writing it here so nobody, including future me, fixes it.

The migration was rollback safe: add the new rule while the old port still works, prove
the new path with a fresh handshake, then delete the old rule. The whole path now
carries exactly one inbound rule, which is the posture this build exists to create.

## Acceptance

- [x] Handshake from cellular with WiFi off
- [x] DDNS hostname resolves to the live public IP from an external resolver
- [x] One peer account per device, each with its own keypair and tunnel address
- [x] Exactly one inbound rule exists across the entire path
- [x] Anti: no configuration change persisted from recon
- [x] Anti: the server private key was never exported or typed anywhere; its only
      off-router copy sits inside the router's own config backup, which stays out of
      every repo
- [x] Anti: no two devices share a peer config

Proof of all of it lives in [lessons.md](lessons.md).

[Back to the documentation index](docs/README.md)
