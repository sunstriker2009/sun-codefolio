#!/usr/bin/env bash
set -euo pipefail

site_regex_dir=${1:?Pass the staged CodeFolio Regex directory}
trypane_commit=98364c99672bbce79f064300f9b4b1f4242bd971
trypane_version=0.2.0-dev.0
trypane_sha256=842c2190f921e9d5eb68419fa209a05ed5e0915f603d73884cda6dc03559fe7e
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
source_dir="$scratch/source"
consumer_dir="$scratch/consumer"
host="$site_regex_dir/trypane-host.mjs"
test -s "$host"

git init -q "$source_dir"
git -C "$source_dir" fetch -q --depth=1 https://github.com/sunstriker2009/sun-trypane.git "$trypane_commit"
git -C "$source_dir" checkout -q --detach FETCH_HEAD
test "$(git -C "$source_dir" rev-parse HEAD)" = "$trypane_commit"
npm --prefix "$source_dir" ci --ignore-scripts --no-audit --no-fund
(cd "$source_dir" && npm pack --pack-destination "$scratch")
tarball="$scratch/trypane-$trypane_version.tgz"
printf '%s  %s\n' "$trypane_sha256" "$tarball" | sha256sum -c -

mkdir "$consumer_dir"
printf '{"private":true,"type":"module"}\n' > "$consumer_dir/package.json"
npm --prefix "$consumer_dir" install --offline --ignore-scripts --no-audit --no-fund "$tarball"
package_dir="$consumer_dir/node_modules/trypane"
test "$(node -p 'require(process.argv[1]).version' "$package_dir/package.json")" = "$trypane_version"

# Keep the runtime assets separate from the installed npm package.
bash "$source_dir/tools-build-runtime.sh"
bash "$source_dir/tools-package-preview.sh" "$trypane_commit"
runtime_bundle="trypane-regex-$trypane_version"
module_path="trypane/npm-$trypane_version-${trypane_commit:0:12}"
runtime_path="trypane/runtime-$trypane_commit"
mkdir -p "$site_regex_dir/$module_path/dist" "$site_regex_dir/$runtime_path"
cp -R "$package_dir/dist/src" "$site_regex_dir/$module_path/dist/"
cp "$package_dir/LICENSE" "$package_dir/NOTICE.md" "$site_regex_dir/$module_path/"
tar -xzf "$source_dir/dist/package/$runtime_bundle.tar.gz" \
  -C "$site_regex_dir/$runtime_path" --strip-components=1 \
  "$runtime_bundle/runtime" "$runtime_bundle/manifest.json" "$runtime_bundle/LICENSE" "$runtime_bundle/NOTICE.md"
test -s "$site_regex_dir/$runtime_path/runtime/wwwroot/_framework/dotnet.js"
test -s "$site_regex_dir/$runtime_path/runtime/wwwroot/regex-worker.mjs"

# Stage the pinned operation alongside the verified, shared Pyodide assets.
python_path="trypane/python-$trypane_commit"
python_source="$source_dir/prototype/browser-python"
mkdir -p "$site_regex_dir/$python_path"
test -s "$site_regex_dir/_python/314.0.8/pyodide.mjs"
test -s "$site_regex_dir/_python/314.0.8/pyodide.asm.wasm"
cp "$python_source"/{regex-worker.mjs,regex.py} "$site_regex_dir/$python_path/"
printf '{"pyodide":"314.0.8","cpython":"3.14.2","sourceCommit":"%s"}\n' "$trypane_commit" \
  > "$site_regex_dir/$python_path/VERSIONS.json"

# Stage the fixed JavaScript worker from the verified npm package.
javascript_path="trypane/javascript-$trypane_commit"
mkdir -p "$site_regex_dir/$javascript_path"
cp "$package_dir/runtime/javascript-regex/regex-worker.mjs" "$site_regex_dir/$javascript_path/"

# Reuse CodeFolio's checksum-verified PCRE2 runtime for the pinned TryPane operation.
pcre2_path="trypane/pcre2-$trypane_commit"
mkdir -p "$site_regex_dir/$pcre2_path"
test -s "$site_regex_dir/_pcre2/10.49.3/lib/index.js"
test -s "$site_regex_dir/_pcre2/10.49.3/dist/pcre2.js"
cp "$source_dir/prototype/browser-pcre2/"{regex-worker.mjs,operation.mjs} "$site_regex_dir/$pcre2_path/"

# Build only the fixed Go Regex operation from the pinned TryPane source.
go_path="trypane/go-$trypane_commit"
bash "$source_dir/runtime/go-regex/build.sh" "$site_regex_dir/$go_path"
test -s "$site_regex_dir/$go_path/regex.wasm"

# Stage fixed Encoding operations using the same verified .NET/Python assets.
encoding_path="trypane/encoding-$trypane_commit"
mkdir -p "$site_regex_dir/$encoding_path"
cp "$source_dir/runtime/encoding/"{encoding-worker.mjs,javascript.mjs,operation.py} "$site_regex_dir/$encoding_path/"
bash "$source_dir/runtime/encoding/go/build.sh" "$site_regex_dir/$encoding_path/go"
test -s "$site_regex_dir/$encoding_path/go/encoding.wasm"

# Stage fixed CSV parsing with the existing .NET/Python assets.
csv_path="trypane/csv-$trypane_commit"
mkdir -p "$site_regex_dir/$csv_path"
cp "$source_dir/runtime/csv/"{csv-worker.mjs,parser.mjs,operation.py} "$site_regex_dir/$csv_path/"
bash "$source_dir/runtime/csv/go/build.sh" "$site_regex_dir/$csv_path/go"
test -s "$site_regex_dir/$csv_path/go/csv.wasm"

# Stage fixed Date & Time operations using the verified .NET/Python assets.
date_path="trypane/date-$trypane_commit"
mkdir -p "$site_regex_dir/$date_path"
cp "$source_dir/runtime/date-time/"{date-worker.mjs,javascript.mjs,operation.py} "$site_regex_dir/$date_path/"
bash "$source_dir/runtime/date-time/go/build.sh" "$site_regex_dir/$date_path/go"
test -s "$site_regex_dir/$date_path/go/date.wasm"

# Stage XPath workers and the native browser XPath module from TryPane.
xpath_path="trypane/xpath-$trypane_commit"
lxml_wheel=lxml-6.1.3-cp314-cp314-pyemscripten_2026_0_wasm32.whl
test -s "$site_regex_dir/../xpath/_python/$lxml_wheel"
mkdir -p "$site_regex_dir/$xpath_path"
cp "$source_dir/runtime/xpath/"{xpath-worker.mjs,browser.mjs,protocol.mjs,operation.py} "$site_regex_dir/$xpath_path/"

# Rewrite only the staged files; no worker operations are implemented by the host.
node --input-type=module - "$host" "$package_dir" "$module_path" "$runtime_path" "$trypane_commit" "$trypane_version" "$python_path" "$javascript_path" "$pcre2_path" "$go_path" "$encoding_path" "$csv_path" "$date_path" "$xpath_path" "$lxml_wheel" <<'JS'
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const [host, packageDir, modulePath, runtimePath, sourceCommit, version, pythonPath, javascriptPath, pcre2Path, goPath, encodingPath, csvPath, datePath, xpathPath, lxmlWheel] = process.argv.slice(2);
const installed = JSON.parse(readFileSync(join(packageDir, 'package.json')));
const runtime = JSON.parse(readFileSync(join(dirname(host), runtimePath, 'manifest.json')));
if (runtime.name !== installed.name || runtime.version !== version || runtime.sourceCommit !== sourceCommit) {
  throw new Error('The Regex runtime does not match the installed TryPane package.');
}
const existing = './trypane/trypane-regex-0.1.0-preview.1/';
let code = readFileSync(host, 'utf8');
function replace(oldPath, newPath) {
  if (code.split(oldPath).length !== 2) throw new Error('Expected exactly one preview import: ' + oldPath);
  code = code.replace(oldPath, newPath);
}
for (const [subpath, oldPath] of [['./pane', 'src/pane.js'], ['./core', 'src/runner.js'], ['./adapters/regex', 'src/adapters/regex.js']]) {
  const target = installed.exports[subpath]?.import;
  if (!/^\.\/dist\/src\/(?:[a-z-]+\/)*[a-z-]+\.js$/.test(target ?? '')) {
    throw new Error('Unexpected TryPane package export: ' + subpath);
  }
  const staged = modulePath + '/' + target.slice(2);
  if (!statSync(join(dirname(host), staged)).isFile()) throw new Error('Missing package export: ' + target);
  replace(existing + oldPath, './' + staged);
}
replace(existing + 'runtime/wwwroot/regex-worker.mjs', './' + runtimePath + '/runtime/wwwroot/regex-worker.mjs');
replace('const packagedRegex = false;', 'const packagedRegex = true;');
replace('./trypane/python-preview/regex-worker.mjs', './' + pythonPath + '/regex-worker.mjs');
replace('./trypane/javascript-preview/regex-worker.mjs', './' + javascriptPath + '/regex-worker.mjs');
replace('./trypane/pcre2-preview/regex-worker.mjs', './' + pcre2Path + '/regex-worker.mjs');
replace('./trypane/go-preview/regex-worker.mjs', './' + goPath + '/regex-worker.mjs');
if (code.includes(existing)) throw new Error('Unexpected dependency on the legacy preview bundle.');
writeFileSync(host, code);

// Bump the staged entry points together so a previously cached host does not
// keep pointing at the old bundle after updating the packaged runner.
const versionTag = 'trypane-package-' + sourceCommit.slice(0, 12) + '-all-regex1';
function replaceEntry(file, from, to) {
  const path = join(dirname(host), file);
  const content = readFileSync(path, 'utf8');
  if (content.split(from).length !== 2) throw new Error('Expected exactly one preview entry: ' + from);
  writeFileSync(path, content.replace(from, to));
}
replaceEntry('preview.mjs', './trypane-host.mjs?v=trypane-preview-9', './trypane-host.mjs?v=' + versionTag);
replaceEntry('index.html', './preview.mjs?v=trypane-preview-9', './preview.mjs?v=' + versionTag);
replaceEntry('preview.mjs', 'const defaultTryPane = false;', 'const defaultTryPane = true;');
replaceEntry('preview.mjs', 'const defaultPythonTryPane = false;', 'const defaultPythonTryPane = true;');
replaceEntry('preview.mjs', 'const defaultJavaScriptTryPane = false;', 'const defaultJavaScriptTryPane = true;');
replaceEntry('preview.mjs', 'const defaultPcre2TryPane = false;', 'const defaultPcre2TryPane = true;');
replaceEntry('preview.mjs', 'const defaultGoTryPane = false;', 'const defaultGoTryPane = true;');
replaceEntry(pcre2Path + '/operation.mjs', './_pcre2/10.49.3/', '../../_pcre2/10.49.3/');
replaceEntry(pythonPath + '/regex-worker.mjs', './_python/314.0.8/', '../../_python/314.0.8/');
const encodingTag = 'trypane-encoding-' + sourceCommit.slice(0, 12) + '-1';
replaceEntry(encodingPath + '/encoding-worker.mjs', './_python/314.0.8/', '../../_python/314.0.8/');
replaceEntry(encodingPath + '/encoding-worker.mjs', './csharp/_framework/dotnet.js',
  '../runtime-' + sourceCommit + '/runtime/wwwroot/_framework/dotnet.js');
const encodingHost = '../encoding/trypane-encoding.mjs';
replaceEntry(encodingHost, '../regex/trypane/npm-preview/dist/src/index.js', '../regex/' + modulePath + '/dist/src/index.js');
replaceEntry(encodingHost, '../regex/trypane/encoding-preview/encoding-worker.mjs', '../regex/' + encodingPath + '/encoding-worker.mjs');
replaceEntry('../encoding/app.mjs', 'const defaultTryPaneEncoding = false;', 'const defaultTryPaneEncoding = true;');
replaceEntry('../encoding/app.mjs', './trypane-encoding.mjs?v=encoding-stage-1', './trypane-encoding.mjs?v=' + encodingTag);
replaceEntry('../encoding/index.html', './app.mjs?v=encoding-stage-1', './app.mjs?v=' + encodingTag);
const csvTag = 'trypane-csv-' + sourceCommit.slice(0, 12) + '-1';
replaceEntry(csvPath + '/csv-worker.mjs', './_python/314.0.8/', '../../_python/314.0.8/');
replaceEntry(csvPath + '/csv-worker.mjs', './csharp/_framework/dotnet.js',
  '../runtime-' + sourceCommit + '/runtime/wwwroot/_framework/dotnet.js');
const csvHost = '../csv/trypane-csv.mjs';
replaceEntry(csvHost, '../regex/trypane/npm-preview/dist/src/index.js', '../regex/' + modulePath + '/dist/src/index.js');
replaceEntry(csvHost, '../regex/trypane/csv-preview/csv-worker.mjs', '../regex/' + csvPath + '/csv-worker.mjs');
replaceEntry('../csv/app.mjs', 'const defaultTryPaneCsv = false;', 'const defaultTryPaneCsv = true;');
replaceEntry('../csv/app.mjs', './trypane-csv.mjs?v=csv-stage-1', './trypane-csv.mjs?v=' + csvTag);
replaceEntry('../csv/index.html', './app.mjs?v=csv-stage-1', './app.mjs?v=' + csvTag);
const dateTag = 'trypane-date-' + sourceCommit.slice(0, 12) + '-1';
replaceEntry(datePath + '/date-worker.mjs', './_python/314.0.8/', '../../_python/314.0.8/');
replaceEntry(datePath + '/date-worker.mjs', './csharp/_framework/dotnet.js',
  '../runtime-' + sourceCommit + '/runtime/wwwroot/_framework/dotnet.js');
const dateHost = '../date-time/trypane-date.mjs';
replaceEntry(dateHost, '../regex/trypane/npm-preview/dist/src/index.js', '../regex/' + modulePath + '/dist/src/index.js');
replaceEntry(dateHost, '../regex/trypane/date-preview/date-worker.mjs', '../regex/' + datePath + '/date-worker.mjs');
replaceEntry('../date-time/app.mjs', 'const defaultTryPaneDate = false;', 'const defaultTryPaneDate = true;');
replaceEntry('../date-time/app.mjs', './trypane-date.mjs?v=date-stage-1', './trypane-date.mjs?v=' + dateTag);
replaceEntry('../date-time/index.html', './app.mjs?v=date-stage-1', './app.mjs?v=' + dateTag);
const xpathTag = 'trypane-xpath-' + sourceCommit.slice(0, 12) + '-1';
replaceEntry(xpathPath + '/xpath-worker.mjs', './_python/314.0.8/', '../../_python/314.0.8/');
replaceEntry(xpathPath + '/xpath-worker.mjs', './_python/' + lxmlWheel, '../../../xpath/_python/' + lxmlWheel);
replaceEntry(xpathPath + '/xpath-worker.mjs', './csharp/_framework/dotnet.js',
  '../runtime-' + sourceCommit + '/runtime/wwwroot/_framework/dotnet.js');
const xpathHost = '../xpath/trypane-xpath.mjs';
replaceEntry(xpathHost, '../regex/trypane/npm-preview/dist/src/index.js', '../regex/' + modulePath + '/dist/src/index.js');
replaceEntry(xpathHost, '../regex/trypane/xpath-preview/xpath-worker.mjs', '../regex/' + xpathPath + '/xpath-worker.mjs');
replaceEntry(xpathHost, '../regex/trypane/xpath-preview/browser.mjs', '../regex/' + xpathPath + '/browser.mjs');
replaceEntry('../xpath/app.mjs', 'const defaultTryPaneXPath = false;', 'const defaultTryPaneXPath = true;');
replaceEntry('../xpath/app.mjs', './trypane-xpath.mjs?v=xpath-stage-1', './trypane-xpath.mjs?v=' + xpathTag);
replaceEntry('../xpath/index.html', './app.mjs?v=xpath-stage-1', './app.mjs?v=' + xpathTag);
JS
