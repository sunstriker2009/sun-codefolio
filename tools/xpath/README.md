# CodeFolio XPath

CodeFolio owns the XML samples, examples, namespace input, and result display.
The pinned TryPane implementation evaluates XPath in C#, browser JavaScript,
and Python. The C# and Python engines run in workers and reuse the verified
runtime assets. JavaScript uses the browser's native XPath APIs on a detached
XML document. Query and XML strings are input, not executable JavaScript.

DOCTYPE declarations are rejected before parsing. C# and Python retain their
parser restrictions, and XML is never inserted into the page. Node previews,
counts, and result size are bounded. Each engine keeps its existing XPath
semantics.

Select **Use the previous XPath runner** on the topic page (or add
`trypane-xpath=0`) to open the same recipe and platform with the previous
runner.
