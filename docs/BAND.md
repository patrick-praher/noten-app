# Band mode (#35)

One tablet leads, the others follow its piece and page; a phone can turn the leader's pages.

## Sessions (REST, tag `Band` in `api/openapi.yaml`)

- `POST /api/v1/band/sessions` → `{code, …}`: the caller leads. A user has one session at a time.
- `GET /api/v1/band/sessions/{code}`: exists? how many are connected?
- `DELETE /api/v1/band/sessions/{code}`: the leader ends it; everybody gets `ended`.

Codes have 6 characters without look-alikes (`A–Z` without I, L, O and `2–9`), case is ignored.
Sessions live in the server's memory and end with a restart.

## Live (WebSocket)

`wss://<host>/api/v1/band/sessions/{code}/live?role=leader|follower|remote`, with the same login
as the app. Only the creator may connect as `leader` (several tablets of the same account may).
Messages are JSON text frames of at most 4 KB; the server passes on only these fields:

| from | message | to |
|---|---|---|
| leader | `{"type":"state","pieceId":"<uuid>","title":"…","kind":"SHEET\|CHORD_SHEET","page":0,"scroll":0.0}` | followers, remotes; kept and sent to everybody who joins later |
| remote, follower | `{"type":"turn","direction":"next\|prev"}` | leaders |
| server | `{"type":"members","leaderOnline":true,"followers":2,"remotes":1}` | everybody, on every join/leave |
| server | `{"type":"ended"}` | everybody; also for an unknown code |

`page` counts from 0; `scroll` (0–1) is the position in a chord sheet.

A follower opens the same piece: by id when it is in their library (same account), otherwise
the piece with the same title in their own library.

## Reverse proxies

WebSockets need the `Upgrade`/`Connection` headers passed on. The bundled nginx does this; for
Synology DSM's reverse proxy add the *WebSocket* custom headers to the Notenbank rule.
