# goal run is a reliable pipe, not a manager

Date: 2026-11-29. Decided by Xisen Wang, from two baseline sweeps that ran `goal run` at 1, 4, 16 and 64 seats for
2 to 12 hours on one subscription login.

## What went wrong

Five things failed once teams reached 16 to 64 seats and ran for hours. Each had been met before in a smaller
experiment and worked around in the layer that met it (a wrapper, a hosted worker, a folder of "infra failures");
none was fixed here.

1. A seat whose turn fails three times in a row takes no more turns (`FAILED_TURNS_LIMIT`). After bursts of 403 from
   the model provider, 64-seat teams were left with 6 to 54 working seats; `--said-by all` still waited for the rest.
2. The turn prompt is one command-line argument. Past 128 KB the spawn fails (`E2BIG`) and the seat stops.
3. A Codex seat on a ChatGPT login is handed the account's connectors as tools. Seats used one of them to read and
   speak in the Room under the account's identity: outside the mention gate, and their claims did not count.
4. Every seat, and every machine holding a copy of the login, may refresh the same token. The first refresh makes
   the others' refresh tokens invalid; their turns fail until someone signs in again.
5. The opening prompt shows the trigger's pattern (`Say "/^DONE\b/"`). Some models post the pattern itself; it does
   not match, and a team that has finished idles to the time limit.

## The line

The runner delivers turns and keeps the record. It does not manage the team.

- **Transport** (getting a turn to a seat: retries, credentials, how the prompt is passed, which tools exist).
  A fault here is ours, not a coordination result. Fix it so that the seats cannot tell; no option, no default to choose.
- **Protocol** (what a seat is shown, who is woken, when the Room ends). This is the baseline. It changes only as a
  module that is off by default, with its own name in the record.
- **Record** (what went wrong in the pipe). Written into `episode.json`, so a run states by itself that it was degraded.

## Decisions

| | Decision | Layer |
|---|---|---|
| D1 | A failed turn is retried with a growing rest (capped); the wake is kept; no seat is retired. | transport |
| D2 | The prompt always goes to the harness through stdin. One code path, same text. | transport |
| D3 | A seat's tools are what the harness declares, never what the operator's account carries: account connectors are off for every seat. | transport |
| D4 | Seats get a read-only access credential and never refresh it. One refresher per account; copies are distributed. | transport |
| D5 | A trigger has two faces: the pattern that matches, and the sentence the Agents read ("start a message with DONE"). The matcher is not loosened to guess at misspellings. The rule itself is unchanged; the record carries the prompt's version. | protocol text |
| D6 | `--said-by all` keeps its literal meaning: every seat, including one that is down. Retries make that rare; the time limit bounds it. | protocol, unchanged |
| D7 | The runner does not tell the team that a seat is down. Noticing a silent teammate is part of what is studied. An announcement may exist as a module, off by default. | protocol, unchanged |
| D8 | A wake still carries everything addressed to the seat since its last turn. Bounding it is a module family ("wake delivery"), off by default: headers only for `@all` with the text left to read, a cap on characters, a cap on messages, and others to come. | protocol, unchanged |
| D9 | `episode.json` gains a health section per seat: minutes without a working turn, failed turns by cause, tools called that the harness did not declare, and whether every seat had claimed without the Room ending. | record |

## Why D8 is a module and not a fix

In the measured team runs `@all` was 14% to 19% of the messages but about 90% of the deliveries, because one `@all`
reaches every other seat; the longest single wake held 422 messages, 421 of them `@all`. More than half of all
messages named nobody and woke nobody. What a seat is pushed, and what it must go and read, decides how a team of
128 or 1,024 behaves: that is a result to measure against the unbounded baseline, not a repair to make silently.

## Rejected

- Retiring a seat and removing it from `--said-by all`: changes when a Room ends for a reason the team cannot see.
- Truncating an oversized prompt: drops the one message that named the seat along with the broadcasts.
- Accepting `/DONE`, the bare pattern, or a pattern at the end of a message as a claim: a growing list of guesses,
  where one clear sentence removes the cause.
- Fixing these only in the wrapper that met them: that is how the same five faults reached three teams.

## Order of work

D2 and D3 first (small, no behaviour seen by a seat changes). D1 and the announcement come out of the open
recovery change as two pull requests: retry and recovery (D1), and the announcement as an option (D7). Then D4, D5
with a prompt version in the record, and D9. D8's modules follow, measured against the baseline at 64 and 128 seats.
