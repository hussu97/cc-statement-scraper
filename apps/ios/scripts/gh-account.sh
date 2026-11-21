# shellcheck shell=bash
# Sourced by publish-build.sh: picks the GitHub account that stages the IPA.
#
# gh's active account can be another login on this Mac that cannot write to this
# repository. GitHub answers its release upload with a 404 after the slow
# archive (build 54's first push), so the account is chosen and checked first:
#
#   1. GH_TOKEN from the environment, when the caller set one;
#   2. otherwise the gh login named by `git config ledger.githubUser`, falling
#      back to the owner of the `origin` remote (`gh auth token --user …`).
#
# The token is held in the non-exported LEDGER_GH_TOKEN and handed to gh per call
# by `lgh`: xcodebuild turns environment variables into build settings, which
# build phases and logs can see. Never printed.

gh_repo_slug() {
  git remote get-url origin |
    sed -E 's#^(https://([^@/]+@)?github\.com/|git@github\.com:|ssh://git@github\.com/)##; s#\.git$##'
}

lgh() { GH_TOKEN="$LEDGER_GH_TOKEN" gh "$@"; }

gh_account_init() {
  LEDGER_GH_REPO="$(gh_repo_slug)"
  local user push
  user="$(git config ledger.githubUser || true)"
  user="${user:-${LEDGER_GH_REPO%%/*}}"
  LEDGER_GH_TOKEN="${GH_TOKEN:-}"
  unset GH_TOKEN GITHUB_TOKEN
  if [[ -n "$LEDGER_GH_TOKEN" ]]; then
    user="GH_TOKEN"
  else
    LEDGER_GH_TOKEN="$(gh auth token --user "$user" 2>/dev/null || true)"
    if [[ -z "$LEDGER_GH_TOKEN" ]]; then
      echo "error: gh has no login for '$user', the account that stages releases on $LEDGER_GH_REPO." >&2
      echo "       Run 'gh auth login' as that account, or name another with 'git config ledger.githubUser <login>'." >&2
      return 1
    fi
  fi
  push="$(lgh api "repos/$LEDGER_GH_REPO" --jq .permissions.push 2>/dev/null || true)"
  if [[ "$push" != true ]]; then
    echo "error: the GitHub account from $user cannot push to $LEDGER_GH_REPO, so it cannot stage the release." >&2
    return 1
  fi
  echo "==> GitHub: staging on $LEDGER_GH_REPO as $user"
}
