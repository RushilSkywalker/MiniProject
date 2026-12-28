#!/bin/sh
# Manage only the private macOS installation created for Phase 4.
set -eu
umask 077
cd "$(dirname "$0")/.."
home="$PWD/.local-neo4j/neo4j-community-5.26.29"
export JAVA_HOME="$PWD/.local-neo4j/amazon-corretto-21.jdk/Contents/Home"
export PATH="$JAVA_HOME/bin:$PATH"
if [ ! -x "$home/bin/neo4j" ] || [ ! -x "$JAVA_HOME/bin/java" ]; then
  echo "Local Neo4j or Java missing. See docs/PHASE_4_AURA.md for setup." >&2
  exit 1
fi
export NEO4J_CONF="$home/conf"
case "${1:-}" in
  console)
    if ! grep -qxF 'server.databases.read_only=neo4j' "$NEO4J_CONF/neo4j.conf" ||
       ! grep -q '^server.bolt.listen_address=127\.0\.0\.1:' "$NEO4J_CONF/neo4j.conf"; then
      echo "Check read-only mode and the local Bolt address before starting." >&2
      exit 1
    fi ;;
  stop|status) ;;
  *) echo "Usage: sh scripts/local_neo4j.sh console|status|stop" >&2; exit 2 ;;
esac
exec "$home/bin/neo4j" "$1"
