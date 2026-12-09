#!/bin/sh
# Vercel Ignored Build Step:
#   exit 1 -> proceed with build
#   exit 0 -> skip build
#
# Preview deployments stay enabled for pull requests and non-production branches.
# Production deployments on main run only for semantic-release commits.
if [ "$VERCEL_ENV" != "production" ]; then
  exit 1
fi

case "$VERCEL_GIT_COMMIT_MESSAGE" in
  "chore(release):"*)
    exit 1
    ;;
  *)
    echo "Skipping Vercel production build for non-release commit on ${VERCEL_GIT_COMMIT_REF:-main}"
    exit 0
    ;;
esac
