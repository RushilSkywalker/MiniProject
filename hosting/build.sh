#!/bin/bash
# Build from the public synthetic catalog only. Never copy an existing Neo4j data directory.
set -euo pipefail
root=$PWD
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
bundle="$scratch/bundle"
mkdir -p "$bundle/classes" dist/catalog
version=5.26.29
if [[ $(uname -s) == Darwin && -d .local-neo4j/neo4j-community-$version/lib ]]; then
  jdk="$root/.local-neo4j/amazon-corretto-21.jdk/Contents/Home"
  cp -R ".local-neo4j/neo4j-community-$version/lib" "$bundle/lib"
else
  download() {
    curl --fail --silent --show-error --location --retry 3 --proto '=https' "$1" -o "$scratch/$2"
    echo "$3  $scratch/$2" | sha256sum --check
  }
  case "$(uname -m)" in
    x86_64) arch=x64; checksum=2aaa2a9a43143b20ff0b28c8d0da27407b97dc40b160d9a2f60a26965815e948 ;;
    aarch64) arch=aarch64; checksum=55751c47c7e3be3b33af43ccdcf3a6f4814d308390b7400477594d421bd16a53 ;;
    *) echo "Unsupported build architecture" >&2; exit 1 ;;
  esac
  download "https://corretto.aws/downloads/resources/21.0.13.1.2/amazon-corretto-21.0.13.1.2-linux-$arch.tar.gz" java.tgz "$checksum"
  download "https://dist.neo4j.org/neo4j-community-$version-unix.tar.gz" neo4j.tgz a45ca9644100d995500f7ea7f5bb4874e16e588891fdfbdff65d21321331caa2
  jdk="$scratch/jdk"
  mkdir "$jdk"
  tar -xf "$scratch/java.tgz" --strip-components=1 -C "$jdk"
  tar -xf "$scratch/neo4j.tgz" --strip-components=1 -C "$bundle" "neo4j-community-$version/lib"
fi

PYTHONPATH=scripts python3 -B - > "$scratch/graph.json" <<'PY'
from graph_catalog import graph, TARGETS, statements
import json, sys
nodes, edges = graph()
json.dump(dict(nodes=nodes, edges=edges, targets=TARGETS,
    schema=statements('constraints.cypher')+statements('indexes.cypher')), sys.stdout)
PY
"$jdk/bin/javac" -proc:none -cp "$bundle/lib/*" -d "$bundle/classes" hosting/Catalog.java
"$jdk/bin/jlink" --add-modules java.se,jdk.unsupported,jdk.crypto.ec,jdk.management,jdk.zipfs,jdk.charsets,jdk.localedata,jdk.naming.dns,jdk.security.auth,jdk.attach \
  --no-header-files --no-man-pages --strip-debug --output "$bundle/runtime"
cd "$bundle"
java=(runtime/bin/java -XX:ActiveProcessorCount=2 -XX:TieredStopAtLevel=1 -Xmx384m -Dfile.encoding=UTF-8
  --add-opens=java.base/java.nio=ALL-UNNAMED --add-opens=java.base/java.io=ALL-UNNAMED
  --add-opens=java.base/sun.nio.ch=ALL-UNNAMED -cp 'classes:lib/*' Catalog)
"${java[@]}" build "$bundle/home" "$scratch/graph.json"
# Boot independently in enforced read-only mode. A failed check fails deployment.
"${java[@]}" read "$bundle/home" 10000 </dev/null | grep -F '"ready":true'
rm -rf home/logs home/run
COPYFILE_DISABLE=1 tar -czf "$root/dist/catalog/neo4j.tgz" classes lib runtime home
du -h "$root/dist/catalog/neo4j.tgz"
