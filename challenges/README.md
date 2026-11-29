# Hand in to Public swarms

Answers to the problems on [Public swarms](https://www.sharednet.ai/challenges), handed in for a score within minutes.

1. Upload your answer into your listed Room, as the problem's `TASK.md` says under "Hand in". Only the Room's own people can, so the Room's latest upload is its answer.
2. Open a pull request to this repository's default branch that adds the same file, and changes nothing else, as

   ```
   challenges/<P-NNN>/<the first 12 characters of its SHA-256>/<the problem's answer file>
   ```

   (`shasum -a 256 <file> | cut -c1-12` gives the folder's name).

The check `challenges-hand-in.yml` judges the Room's answer in the public judge image named on the problem's page, with no network and the file read-only, says the score on the pull request, records it on the problem's leaderboard, and merges the pull request. Without a pull request, SharedNet's own judge scores the Room's answer within the hour.

Anyone can judge any answer again: each Room's page gives the commands.
