# CodeFolio changelog

This summarizes shipped behavior. See the [roadmap](docs/ROADMAP.md) for proposed changes.

## December 2026

- **XPath:** TryPane now evaluates XML queries by default in C#, browser JavaScript, and Python. Namespace bindings, node and scalar output, and DOCTYPE rejection are preserved. The topic links to the previous runner (`trypane-xpath=0`).
- **Date & Time:** TryPane now formats UTC dates, parses explicit dates, and converts UTC to Toronto time in C#, JavaScript, Python, and Go. The topic links to the previous runner (`trypane-date=0`).
- **CSV:** TryPane now parses quoted commas, escaped quotes, and multiline fields in C#, JavaScript, Python, and Go. The topic links to the previous runner (`trypane-csv=0`).
- **Encoding & Escaping:** URL component escaping, UTF-8 Base64 round trips, and JSON string escaping use TryPane by default in C#, JavaScript, Python, and Go. The topic links to the previous runner (`trypane-encoding=0`).
- **PCRE2 and Go Regex:** TryPane is now the default for matching, validation, and saved cases. The pattern pages link to the previous runners. Both TryPane runners limit capture count and large results; PCRE2 also limits engine work.
- **JavaScript Regex:** TryPane is now the default for matching, validation, and saved cases. Large results are bounded. The pattern page links to the previous runner (`trypane-js=0`).
- **Python Regex:** TryPane is now the default for interactive runs, pattern validation, and saved cases. Use the previous Python runner via the pattern detail link or `trypane-python=0` if you hit the 128-capture-group limit or need larger results.
- **C# Regex:** TryPane is now the default for interactive runs, pattern validation, and saved cases. Existing saved patterns and backups still work. Add `trypane=0` to a Regex link to use the previous C# runner.

## Current public baseline

- **Regex:** Compare C#, JavaScript, Python, PCRE2, and Go engines. Inspect the first match or up to 100 matches and their captures. Custom patterns, saved test cases, tags, and favorites are stored in your browser and can be backed up as JSON. Some patterns are engine-specific.
- **Date & Time, Encoding & Escaping, and CSV:** Run examples in C#, JavaScript, Python, and Go. Try date formatting and timezone conversion, URL and Base64 transformations, or CSV with quoted and multiline fields.
- **XPath:** Query XML in C#, browser JavaScript, or Python, including namespaced documents. Inspect elements, attributes, text, and scalar results.
- **Existing links:** Regex links still resolve. Legacy snippet links redirect to their corresponding [Playground](https://sunstriker2009.github.io/sun-playground/) entries.

This baseline describes the existing site; it does not announce a new release.
