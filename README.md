# TOGETHER

Shared 3D spaces — cinema, New Year, couples, games, memories, party rooms — built with
React Three Fiber, plus a small realtime server for private two-person watch rooms.

## Run it

```bash
npm install
npm run dev          # 3D site + realtime server, open http://localhost:5179
```

`npm run dev` also prints a **Network** address (e.g. `http://192.168.1.6:5179`). Phones and
laptops on the same Wi-Fi can open that address. Invite links made in the Cinema use it
automatically, so the person you invite can open the link on their own device.

If another device cannot connect, allow port 5179 through this computer's firewall.

### Production (one port)

```bash
npm start            # builds, then serves the site + API + WebSocket on :8787
```

### Over the internet

**Quick public link (no account):** run the production server and a Cloudflare quick tunnel.
The link lasts only while this computer and both commands keep running. Everything is
served from this machine's upload bandwidth, so heavy 3D assets and films load slowly on a
slow home connection.

```bash
npm run build && PORT=8790 TRUST_PROXY=1 node server/index.ts
```

```bash
cloudflared tunnel --no-autoupdate --url http://localhost:8790
```

**Permanent hosting (Docker):** the `Dockerfile` builds the site and runs one Node process
(site + API + WebSocket) on port 8080. The runtime image only needs the `ws` package.
- **Render:** push this folder to a Git repo, then in Render choose New → Blueprint and
  `render.yaml` is picked up. It uses the free plan, which sleeps after 15 idle minutes
  (live rooms end, uploaded videos are lost); see the file for the paid, always-on setup.
- **Any VPS:** `docker build -t together .` and then
  `docker run -p 80:8080 -v together-data:/app/server-data together`, behind HTTPS
  (e.g. Caddy).

Set `TRUST_PROXY=1` whenever the server sits behind a proxy or tunnel, so rate limits see
real client IPs. Videos are uploaded in 32 MB chunks, which keeps them under Cloudflare's
100 MB request limit.

## Watch together (Cinema)

1. Open Cinema → **Watch together**. A private room is created and you get an invite link.
2. Send the link. It works **once**, expires in **24 h**, and the room holds **two people max**.
3. Either person loads a video. It uploads to the server and streams to both devices.
4. Play, pause and seeking are shared. The server stamps each change with its clock, and
   clients correct drift by nudging the playback rate, so nobody sees a jump. If one device
   stalls while loading, both pause and resume together.
5. **Chat** (bottom button) is shared through the room, with reactions.

Rooms live in memory: restarting the server ends them. Uploaded videos are stored in
`server-data/uploads/` and removed with the room after 24 h idle.

## Tests

```bash
npm run test:server  # 20 end-to-end checks: invites, 2-person limit, auth, chat, sync, chunked upload, streaming
```

## Assets

See [ASSET_MANIFEST.md](ASSET_MANIFEST.md). Raw sources are in `assets-src/` (not served).
