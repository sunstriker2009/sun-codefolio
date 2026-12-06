# CodeFolio Encoding & Escaping

The topic owns its recipes, examples, and copyable usage snippets. The pinned
TryPane runner executes URL component escaping, UTF-8 Base64 round trips, and
JSON string escaping with the selected C#, JavaScript, Python, or Go runtime.
The text is input data, not executable code. JSON strings may look different
between engines but decode to the same input. The default build normalizes
malformed UTF-16 like the previous runner and preserves a leading byte-order mark.
Inputs are limited to 10,000 UTF-16 units. Results are bounded.

Use **Use the previous Encoding runner** on the topic page (or
`trypane-encoding=0`) to compare the previous runner with the selected recipe
and platform. The package build shares the verified .NET and Python assets with
Regex and loads each worker on demand.
