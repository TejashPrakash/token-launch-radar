# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/TejashPrakash/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/TejashPrakash/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token launch radar: all 758 protocols in the sealed snapshot accounted for — 416 live-token peers set aside, 144 tokenless excluded, 198 pre-token protocols ranked by probability-weighted implied value. The value model fits a Huber size curve on live comps at run time, shrinks a per-category peer factor by comp count, then applies damped 7-day growth, time-without-token maturity, and mild launch odds. Every row carries an honest bear/bull range from the curve's held-out error, plus an 8-step farm plan with cost and time. The dashboard recomputes every implied value in the browser.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=tejashprakash&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
