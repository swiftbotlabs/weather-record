#!/bin/sh
# Embed miner.yaml into the Worker (served at /miner.yaml) so the published YAML and the code ship together.
cd "$(dirname "$0")/.." && python3 -I -c "
import json;s=open('miner.yaml').read()
open('src/yaml.js','w').write('// Generated from miner.yaml by tools/sync_yaml.sh: do not edit here.\nexport const MINER_YAML = '+json.dumps(s)+';\n')"
