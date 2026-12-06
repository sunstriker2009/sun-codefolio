# CodeFolio CSV

CodeFolio provides the examples and usage snippets for quoted commas, escaped
quotes, and multiline fields. The pinned TryPane worker parses those examples
and custom CSV with the selected C#, JavaScript, Python, or Go parser. It
normalizes a leading BOM and line endings, treats all cells as data, and
preserves each parser's existing behavior. Inputs and JSON results are bounded.

Select **Use the previous CSV runner** (or add `trypane-csv=0`) to compare using
the same recipe and platform. The default loads its browser runtime on demand.
