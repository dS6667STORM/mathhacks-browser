# Third-party components

Halo Engine's own code (`server.js`, `proxy/`, `public/`, `vault/`, `test/`, `bench/`)
is released into the public domain (see `LICENSE`).

The files in `data/` were NOT written by the Halo Engine author and are NOT covered by
that dedication. Each keeps its own license:

| Component | Where | License |
| --- | --- | --- |
| Privacy Badger (EFF) | `data/extensions/pkehgijcmpdhfbdbbnkijodmdjhbjlgp/` | GPL-3.0-or-later (see the `LICENSE` file inside) |
| uBlock Origin (Raymond Hill) | `data/extensions/cjpalhdlnbpafiamejdnhcphjbkeiagm/` | GPL-3.0 (see the license files inside) |
| EasyList, EasyPrivacy | `data/filters/` | https://easylist.to/pages/licence.html |
| uBlock filters | `data/filters/ublock*.txt` | https://github.com/uBlockOrigin/uAssets/blob/master/LICENSE |
| AdGuard Tracking Protection | `data/filters/adguard-tracking.txt` | https://github.com/AdguardTeam/AdguardFilters/blob/master/LICENSE |
| NoCoin list | `data/filters/nocoin.txt` | MIT |
| Peter Lowe's list, Fanboy lists | `data/filters/` | see each list's own terms |

If you redistribute Halo Engine as a public-domain project and want it to stay
unencumbered, ship it without `data/` and let the engine download the extensions and lists
on first run. Anything you do ship from `data/` must keep its license and notices.
