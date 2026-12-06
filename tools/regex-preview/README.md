# CodeFolio Regex reference

The Regex reference runs C#, JavaScript, Python, PCRE2, and Go in browser workers. The first test or validation for C# loads .NET 10 WebAssembly. Python loads Pyodide and runs CPython’s standard `re` module. PCRE2 loads its WebAssembly runtime and accepts raw expressions in UTF-8 mode. Go runs the standard library’s `regexp` package in WebAssembly and converts byte offsets to the UTF-16 units shown in Try It. Test text and custom expressions stay in the browser. Custom patterns have a title and an expression for each platform you supply. Each engine validates its expressions before save or import. Regex backups include custom patterns, saved test cases, personal tags, and favorites. The catalog provides built-in validator and extractor tags. Use **Filters → Tags** to delete a personal tag from every pattern.

Try It defaults to **First match**. Select **Find all** to highlight up to 100 matches in a copy of the input and inspect the numbered and named captures of each match. The preview marks empty matches with `∅`. Partial-character matches reported by an engine appear in the match inspector.

On CodeFolio’s published site, C# Regex uses the pinned TryPane package (`0.2.0-dev.0`) and its matching runtime for interactive runs, custom-pattern validation (including backup import), and saved cases. CodeFolio still owns the catalog, saved data, and case expectations. Existing `?trypane=1` links still work. Add `trypane=0` to the Regex URL to use CodeFolio’s previous C# runner. The bypass carries through in-app navigation and copied pattern links.

On a custom pattern, open the **Saved test cases** tab and edit the pattern to add up to 20 named cases with input and an expected match or no-match result. **Run cases** uses the selected engine and works while you edit the pattern. Saving the pattern stores its test cases in this browser and includes them in Regex backups. Ordinary Try It input stays in the current page.

### Python Regex

CodeFolio uses TryPane by default for interactive Python Regex runs, pattern
validation (including backup import), and saved cases. It uses the same pinned
Pyodide runtime and runs Regex operations, not editable Python scripts. TryPane
accepts up to 128 capture groups and limits large results. If you hit a limit,
select **Use the previous Python runner** in the pattern detail, or add
`trypane-python=0` to the Regex URL. This choice carries through navigation and
copied links and does not affect C#. Older `trypane-python=1` links still work.

### JavaScript Regex

CodeFolio uses TryPane for JavaScript Regex matching, validation (including
backups), and saved cases. It uses the browser's RegExp engine and does not
execute editable JavaScript. TryPane limits large results. To use the previous
runner, select **Use the previous JavaScript runner** on the pattern page or add
`trypane-js=0` to its URL. This choice carries through navigation and copied
links; older `trypane-js=1` links still work.

### PCRE2 and Go Regex

TryPane handles matching, validation (including backups), and saved cases for
PCRE2 and Go Regex. PCRE2 reuses the existing WebAssembly runtime; TryPane's
Go worker runs the precompiled Go `regexp` engine, not editable Go scripts.
Both cap patterns at 128 capture groups and limit large results. PCRE2 also
uses tighter match and depth limits. Select **Use the previous PCRE2 runner**
or **Use the previous Go runner** in the pattern detail to opt out. The links
add `trypane-pcre2=0` or `trypane-go=0`, which carry through navigation and
copied pattern links. Older `trypane-pcre2=1` links still work.

## Build and run

Use Node.js 24, the .NET 10 SDK with its WebAssembly workload, and the Go SDK version in [`.go-version`](.go-version). The build downloads and verifies the pinned [Pyodide core runtime](https://github.com/pyodide/pyodide/tree/314.0.8) and [PCRE2 WebAssembly package](https://github.com/gudoshnikovn/pcre2-wasm). It builds the Go runtime and the pinned TryPane bundle from source and publishes all runtime assets alongside the site. Build into a fresh output directory and serve it over HTTP.

```sh
dotnet workload install wasm-tools
preview_dir=$(mktemp -d)
CODEFOLIO_TRYPANE_PREVIEW=package bash tools/regex-preview/build-preview.sh "$preview_dir"
python3 -m http.server 8000 --directory "$preview_dir"
```

Open [the Topics index](http://localhost:8000/sun-codefolio/) to browse [Regex](http://localhost:8000/sun-codefolio/regex/), [Date & Time](http://localhost:8000/sun-codefolio/date-time/), [Encoding & Escaping](http://localhost:8000/sun-codefolio/encoding/), [XPath](http://localhost:8000/sun-codefolio/xpath/), and [CSV](http://localhost:8000/sun-codefolio/csv/). The [preview workflow](../../.github/workflows/regex-preview.yml) tests and uploads the same site build. The topics share the .NET, Python, and Go packages. The Date & Time worker reads Toronto time-zone data from the pinned Go SDK’s zone database. Python XPath loads a checksum-pinned lxml wheel only when requested.

### Compare C# Regex builds

For the packaged C# Regex preview, build into a fresh directory with
`CODEFOLIO_TRYPANE_PREVIEW=package bash tools/regex-preview/build-preview.sh "$preview_dir"`, then open
`/sun-codefolio/regex/`. The build packs TryPane from a pinned commit,
checks the tarball SHA-256, installs it offline, and serves the separately built
Regex worker and WebAssembly from the same source commit. No npm publication or
registry credentials are required. In Actions, run **Regex preview** manually
and choose `package` to test it and download the
`codefolio-regex-package-preview` artifact. Automatic pull-request checks and
Pages also build this variant. Choose `legacy` for a comparison build using the
previous TryPane preview bundle. The legacy build keeps that preview opt-in;
use `trypane=0` to exercise CodeFolio’s previous runner in either build.

## Publish

The [Pages workflow](../../.github/workflows/publish-pages.yml) publishes the Topics index and all five topic pages. It runs on changes to site files when the repository’s Pages source is set to **GitHub Actions**.
