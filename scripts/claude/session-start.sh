#!/usr/bin/env bash
# SessionStart hook (.claude/settings.json): a short briefing that lands in the agent's context, so every session starts
# knowing where master is, how much memory is left, and who else is working here. Never fails the session.
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "${CLAUDE_PROJECT_DIR:-$here/../..}" 2>/dev/null || exit 0

# A new worktree has no node_modules, and one that sat through a dependency change has old ones: the first typecheck then
# died of "tsc: not found" (9 sessions in the week to 2026-11-19). Installed here, beside the questions below: 10 s from
# pnpm's store, 2 s with nothing to do (measured 2026-11-19). The briefing says how it went. A node_modules that is a
# link is another checkout's (as the night shift's worktree had the main checkout's until 2026-11-19): not ours to
# install into.
deps=
if [ -f pnpm-lock.yaml ] && [ ! -L node_modules ] && { [ ! -e node_modules/.modules.yaml ] || [ pnpm-lock.yaml -nt node_modules/.modules.yaml ]; }; then
  deps=$(mktemp)
  # Its own verdict in a file: the `wait` below, for the questions asked of GitHub, takes this one's exit status with it.
  { timeout 40 pnpm install --frozen-lockfile --prefer-offline > /dev/null 2>&1; echo $? > "$deps"; } &
fi

timeout 10 git fetch -q origin master 2>/dev/null
branch=$(git branch --show-current 2>/dev/null)
behind=$(git rev-list --count HEAD..origin/master 2>/dev/null)
dirty=$(git status --porcelain 2>/dev/null | wc -l)
avail=$(free -m 2>/dev/null | awk '/^Mem:/ {print $7}')
# Not the shell that launched a session: T3's wrapper (sh -c ... systemd-run ... claude) carries the same words.
others=$(( $(pgrep -af '[c]laude --output-format' 2>/dev/null | grep -cvE '^[0-9]+ (/usr)?(/bin/)?(ba)?sh ') - 1 ))
heavy=$("$here/heavy.sh")
left=$(awk -F'\t' '$1 == "orphan" { print $2 }' <<< "$heavy" | cut -c1-100)
mine=$(awk -F'\t' '$1 == "mine" { print $2 }' <<< "$heavy" | cut -c1-100)
# Another session's, counted by the directory it works in: "21 in /home/.../t3-b05a174b".
theirs=$(awk -F'\t' '$1 ~ /^session / { sub(/^session [0-9]+ /, "", $1); n[$1]++ } END { for (d in n) printf "%s%d in %s", (c++ ? ", " : ""), n[d], d }' <<< "$heavy")

echo "Session briefing (scripts/claude/session-start.sh):"
echo "- On branch '${branch:-detached}', ${behind:-?} commit(s) behind origin/master, ${dirty} changed file(s)."
[ "${behind:-0}" != 0 ] && [ "$branch" = master ] && echo "  -> run 'git pull --ff-only' before starting work."
echo "- ${avail:-?} MB memory available. What this machine can run: ~/.claude/CLAUDE.md. CI is the receipt."
[ "$others" -gt 0 ] 2>/dev/null && echo "- WARNING: $others other agent session(s) running on this machine. Work on your own branch, fetch before pushing, and do not run heavy commands at the same time."
[ -n "$theirs" ] && echo "- Heavy processes of other agent sessions, still running ($theirs): theirs, leave them be."
[ -n "$left" ] && { echo "- Leftover heavy processes no running agent session owns (kill them, unless they are the owner's or T3's own):"; echo "$left" | sed 's/^/    /'; }
[ -n "$mine" ] && { echo "- Heavy processes this session started, still running:"; echo "$mine" | sed 's/^/    /'; }
# Health of the machinery that runs without anyone watching. Each of these once failed for days unnoticed: the night shift
# (dead 2026-10-13 and 14), soak issues (four for one error, none read), the gate on master, now the deploy of master.
state=${XDG_STATE_HOME:-$HOME/.local/state}/night-shift
if [ -r "$state/last-result" ]; then
  read -r when status reason < "$state/last-result"
  age=$(( ($(date +%s) - $(date -d "$when" +%s 2>/dev/null || echo 0)) / 3600 ))
  if [ "$status" = ok ] && [ "$age" -lt 30 ]; then
    echo "- Night shift ran ${age} h ago: $state/$reason (draft 'Repro:' PRs: gh pr list --draft --search 'head:night-shift/')."
  elif [ "$age" -ge 30 ]; then
    echo "- WARNING: the night shift has not run for ${age} h (last: $status $reason). Check: systemctl --user list-timers; $state/logs/."
  else
    echo "- WARNING: the night shift's last run $status ${age} h ago: $reason. Log: $state/logs/."
  fi
fi
token=$(timeout 3 gh auth token 2>/dev/null)
if [ -n "$token" ]; then
  # At once and short: the hook has 60 s.
  gh_api() { curl -s -m 5 --connect-timeout 3 -H "Authorization: Bearer $token" "https://api.github.com/repos/fardolieri/dave/$1"; }
  head=$(git rev-parse origin/master 2>/dev/null)
  tmp=$(mktemp -d)
  gh_api "issues?labels=soak&state=open&per_page=50" > "$tmp/soak" & gh_api "pulls?state=open&per_page=50" > "$tmp/pulls" &
  gh_api "issues?labels=quota&state=open&per_page=5" > "$tmp/quota" &
  gh_api "actions/workflows/deploy.yml/runs?branch=master&event=push&per_page=1" > "$tmp/deploy" &
  gh_api "actions/workflows/rollback.yml/runs?status=success&per_page=1" > "$tmp/rollback" & gh_api "contents/top.txt?ref=flake-ledger" > "$tmp/flakes" & wait
  soak=$(jq -r 'if type == "array" then [.[] | "#\(.number) \(.title[0:90])"] | join("\n") else empty end' "$tmp/soak" 2>/dev/null)
  [ -n "$soak" ] && { echo "- Open soak issues (the nightly chaos soak found these; triage before new work):"; echo "$soak" | sed 's/^/    /'; }
  # Much of a daily limit of Cloudflare's free plan used (quota-watch.yml): past it no room lets anyone in (ticket 84). The
  # previews' share alone, as the issue's title says, locks no friend out, and a new gate goes against a local build
  # (gate-mode.mjs); their use nearing the account's limit is an issue of its own, and a warning.
  quota=$(jq -r 'if type == "array" then [.[] | select(.title | contains("(the previews,") | not) | "#\(.number) \(.title[0:90])"] | join("\n") else empty end' "$tmp/quota" 2>/dev/null)
  previews=$(jq -r 'if type == "array" then [.[] | select(.title | contains("(the previews,")) | "#\(.number)"] | join(", ") else empty end' "$tmp/quota" 2>/dev/null)
  [ -n "$previews" ] && echo "- The previews used much of their share of the free plan's day ($previews): no need to act. A new gate may run against a local build, rung 3 (local); start one that failed with 4007 again."
  [ -n "$quota" ] && { echo "- WARNING: the free plan's day is running out (find what uses it before new work):"; echo "$quota" | sed 's/^/    /'; }
  repro=$(jq -r 'if type == "array" then [.[] | select(.head.ref | startswith("night-shift/")) | "#\(.number) \(.title[0:90])"] | join("\n") else empty end' "$tmp/pulls" 2>/dev/null)
  [ -n "$repro" ] && { echo "- Night shift reproductions waiting:"; echo "$repro" | sed 's/^/    /'; }
  deploy=$(jq -r '.workflow_runs[0]? // empty | if .status == "completed" then .conclusion else .status end' "$tmp/deploy" 2>/dev/null)
  deployed=$(jq -r '.workflow_runs[0]?.head_sha // empty' "$tmp/deploy" 2>/dev/null)
  # A commit that changes nothing the site is built from deploys nothing (deploy.yml on master, its `!` paths): master's
  # head is as good as deployed when every file changed since the last deploy is one of those. A glob's `**` is a shell `*`.
  shipped=()
  if [ -n "$deployed" ] && [ "$deployed" != "$head" ]; then
    mapfile -t unshipped < <(git show origin/master:.github/workflows/deploy.yml 2>/dev/null | sed -n "s/^ *- '!\(.*\)'$/\1/p")
    # A rename as its two paths, as GitHub's filter sees it; names as they are, not quoted.
    changed=$(git -c core.quotePath=false diff --no-renames --name-only "$deployed" "$head" 2>/dev/null) || shipped=('?')
    while IFS= read -r f; do
      [ -z "$f" ] && continue # an empty commit
      out=
      for g in "${unshipped[@]}"; do [[ $f == ${g//\*\*/*} ]] && { out=1; break; }; done
      [ -z "$out" ] && shipped+=("$f")
    done <<< "$changed"
  fi
  deployed_at=$(jq -r '.workflow_runs[0]?.updated_at // empty' "$tmp/deploy" 2>/dev/null)
  rolled_back_at=$(jq -r '.workflow_runs[0]?.updated_at // empty' "$tmp/rollback" 2>/dev/null)
  # ISO timestamps compare as strings. A rollback after the deploy means the site runs an older version than master.
  [ "$deploy" = success ] && [ -n "$rolled_back_at" ] && [[ "$rolled_back_at" > "$deployed_at" ]] && deploy=rolled-back
  flakes=$(jq -r '.content // empty' "$tmp/flakes" 2>/dev/null | base64 -d 2>/dev/null)
  [ -n "$flakes" ] && { echo "- Flakes seen most this week (the flake ledger: README.md on branch flake-ledger):"; echo "$flakes" | sed 's/^/    /'; }
  rm -rf "$tmp"
  # A head that changes what the site is built from and has no run of its own yet is on its way; otherwise the last run says.
  if [ "${shipped[0]}" = '?' ]; then
    echo "- Deploy of master's head ${head:0:7}: unknown, this clone cannot compare it with the last deploy, of ${deployed:0:7}: ${deploy:-unknown}."
  elif [ ${#shipped[@]} -gt 0 ]; then
    echo "- Deploy of master's head ${head:0:7}: not started yet (it changes ${shipped[0]}); the last deploy, of ${deployed:0:7}: ${deploy:-unknown}."
  else
    [ "$deployed" = "$head" ] && live="master's head ${head:0:7}" || live="master's head ${head:0:7} (nothing the site is built from changed since ${deployed:0:7}, the last deploy)"
    case "$deploy" in
      success) echo "- $live is on the live site (deploy.yml)." ;;
      rolled-back) echo "- WARNING: the live site was rolled back (rollback.yml) after $live deployed: it runs an older version until a fix lands." ;;
      failure|cancelled|timed_out) echo "- WARNING: the deploy of $live ended $deploy: the live site runs an older commit. Read the run before new work." ;;
      *) echo "- Deploy of $live: ${deploy:-unknown}." ;;
    esac
  fi
fi
if [ -n "$deps" ]; then
  wait
  # Not what pnpm said: its last line is as often a hint for another case as the reason.
  if [ "$(cat "$deps")" = 0 ]; then echo "- Dependencies installed: node_modules was missing, or older than pnpm-lock.yaml."
  else echo "- WARNING: dependencies are missing or old, and 'pnpm install --frozen-lockfile' failed (exit $(cat "$deps"); 124: not done in 40 s). Run it to see why, before a typecheck or a test."
  fi
  rm -f "$deps"
fi
# Texts a friend's app refused (ADR 0005): a server that tampers, or an app that seals wrong. Urgent either way, so it is
# asked of PostHog here and not left to a dashboard nobody opens. The live site, the last 7 days, test browsers left out.
key=$(cat "$HOME/.config/posthog/key" 2>/dev/null)
if [ -n "$key" ]; then
  q="SELECT toString(properties.reason), count() FROM events WHERE event = 'text_rejected' AND timestamp > now() - INTERVAL 7 DAY AND (properties.is_test_account IS NULL OR properties.is_test_account != true) AND coalesce(properties.build_target, 'live') = 'live' GROUP BY toString(properties.reason)"
  rejected=$(curl -s -m 8 --connect-timeout 3 -H "Authorization: Bearer $key" -H 'Content-Type: application/json' \
    -d "$(jq -n --arg q "$q" '{query: {kind: "HogQLQuery", query: $q}}')" https://eu.posthog.com/api/projects/267836/query/ \
    | jq -r 'if (.results | type) != "array" then "?" elif (.results | length) == 0 then "none" else [.results[] | "\(.[1]) \(.[0])"] | join(", ") end' 2>/dev/null)
  rejected=${rejected:-?} # no answer at all (a timeout) is not "none"
  if [ "$rejected" = none ]; then :
  elif [ "$rejected" = "?" ]; then echo "- Could not ask PostHog for refused texts (text_rejected)."
  else echo "- WARNING: friends' apps refused texts in the last 7 days ($rejected): a server that tampers, or a client that seals wrong (ADR 0005). Look at the text_rejected events in PostHog before new work."
  fi
fi
exit 0
